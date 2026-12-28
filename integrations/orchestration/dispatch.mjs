// Optional host bridge. Only the embedding host supplies executors and policy.
import { isDeepStrictEqual as same } from 'node:util'
import { pathToFileURL } from 'node:url'
import { isAbsolute } from 'node:path'
import { readFileSync } from 'node:fs'

const text = s => typeof s === 'string' && !!s.trim()
const blocked = reason => ({ mode: 'blocked', reason })
const fields = ['host','channel','model','capability']
export function exact(r) {
  return r && typeof r==='object' && !Array.isArray(r) && Object.keys(r).length === fields.length && fields.every(k => text(r[k]) && r[k].length <= 180)
}

function packet(w,route) {
  return {key:w.key, goal:w.goal, milestone:w.milestone, acceptance:w.acceptance,
    writes:[...(w.writes ?? [])].sort(), depends:w.depends ?? [], replay:w.replay ?? false,
    ...(w.worktree===undefined ? {} : {worktree:w.worktree}),
    ...(w.dest===undefined ? {} : {dest:w.dest}), ...(route ? {route} : {})}
}

export function overlap(a,b){
  const key = path => path.normalize('NFC').toLowerCase()+'/'
  return key(a).startsWith(key(b)) || key(b).startsWith(key(a))
}

export function writeConflict(a,b){
  if(a.worktree===true && b.worktree===true)return false
  return a.writes?.some(path=>b.writes?.some(other=>overlap(path,other)))??false
}

export function validWrites(paths){
  return Array.isArray(paths) && paths.every(p=>text(p) && !/[\\\0:*?]/.test(p) &&
    !p.split('/').some(s=>['','.','..'].includes(s)))
}

// Work describes evidence-derived needs, never an executable, credential or permission.
export function decide(w, policy = {}, board = {sessions:[],tasks:[]}) {
  if (!text(w?.goal)) throw Error('Missing goal')
  const flags = ['parallel','independent','handoff','otherEnvironment','coupled','replay','worktree']
  const allowed = [...flags,'key','goal','milestone','acceptance','depends','writes','route','capability','evidence','dest']
  if (Object.keys(w).some(k=>!allowed.includes(k)) ||
      flags.some(k=>k in w && typeof w[k] !== 'boolean') ||
      ('dest' in w && (!text(w.dest) || w.route || w.capability)) ||
      ('route' in w && !exact(w.route)) || ('capability' in w && !text(w.capability)) ||
      (w.route && w.capability && w.route.capability !== w.capability))
    throw Error('Invalid work requirements')
  if (w.otherEnvironment && !w.route && !w.capability) return blocked('environment-route-required')
  const routes = policy.routes ?? []
  if (!Array.isArray(routes) || !routes.every(exact)) throw Error('Invalid route registry')
  const available = board.sessions.filter(s=>s.id!==board.me && s.presence==='monitoring' && !s.pending)
  const previous = board.tasks.find(t=>t.key===w.key)?.route
  const matches = routes.filter(r=>r.capability===w.capability)
  const reachable = r => {
    const local = !w.handoff && !w.otherEnvironment
    if (local && !w.independent && policy.local?.some(o=>same(o,r))) return true
    if (local && !w.coupled && (w.independent || w.parallel) && policy.child===true &&
        policy.childRoutes?.some(o=>same(o,r))) return true
    return !w.coupled && policy.crossAgents===true && available.some(s=>s.offers.some(o=>same(o,r)))
  }
  const route = w.route ?? (w.capability && previous?.capability===w.capability
    ? previous : matches.find(reachable) ?? matches[0])
  if ((w.route || w.capability) && !routes.some(r=>same(r,route))) return blocked('route-unconfigured')
  if (policy.enabled !== true) {
    return route || w.dest || w.worktree || w.handoff || w.otherEnvironment || w.independent || w.depends?.length
      ? blocked('orchestration-disabled') : {mode:'direct',reason:'default'}
  }
  if (![w.key,w.milestone,w.acceptance].every(text) ||
      !Array.isArray(w.depends ?? []) || !validWrites(w.writes ?? []) ||
      !(w.depends ?? []).every(n=>Number.isSafeInteger(n) && n>0))
    throw Error('Invalid project packet')
  if (!/^[a-zA-Z0-9._/-]{1,160}$/.test(w.key)) throw Error('Invalid work key')
  const job = packet(w,route)
  const existing = board.tasks.find(t=>t.key===w.key)
  if (existing) {
    if (!same({...packet(existing,existing.route),worktree:existing.worktree??false},{...job,worktree:job.worktree??false})) return blocked('scope-changed')
    return {mode:'track',task:existing.id,state:existing.state,coordinator:existing.coordinator,blockedBy:existing.blocked_by,conflicts:existing.conflicts}
  }
  const conflict = board.tasks.some(t=>['working','submitted','held'].includes(t.state) &&
    writeConflict(t,job))
  if (conflict) return blocked('write-conflict')
  if (job.depends.some(id=>!board.tasks.some(t=>t.id===id && t.state==='done'))) return blocked('dependency')
  if (policy.budgetAvailable === false) return blocked('budget')
  if ((w.dest || w.handoff || w.independent || w.parallel || w.otherEnvironment) && !text(w.evidence))
    return blocked('missing-evidence')
  const local = !route || policy.local?.some(r=>same(r,route))
  const remote = w.handoff || w.otherEnvironment || !!w.dest
  if (w.coupled && (remote || !local || w.independent)) return blocked('split-scope-first')
  const child = !w.coupled && (w.independent || w.parallel) && !remote &&
    policy.child === true && (!route || policy.childRoutes?.some(r=>same(r,route)))
  if (child) return {mode:'child',reason:w.independent?'independent':'parallel',job}
  const peers = available.filter(s=>(!w.dest || s.id===w.dest) && (!route || s.offers.some(o=>same(o,route))))
  if (remote || !local || w.independent || (w.parallel && !w.coupled && peers.length && policy.crossAgents === true)) {
    if (policy.crossAgents !== true) return blocked('cross-host-disabled')
    return {mode:'crossagents',reason:peers.length?'available':'queue',available:peers.length,job}
  }
  return {mode:route?'tool':'direct',reason:route?'local-route':'local-context',job}
}

export async function dispatch(work, policy, host = {}) {
  const board = policy?.enabled===true && policy.crossAgents===true && host.call
    ? await host.call('status',{}) : undefined
  const choice = decide(work,policy,board)
  if (policy?.enabled !== true) return choice
  if (choice.mode==='crossagents') {
    if (!host.call) return blocked('board-unavailable')
    if (choice.job.dest && !board.sessions.some(s=>s.id===choice.job.dest && s.id!==board.me))
      return blocked('recipient-unavailable')
    return {...choice, task:await host.call('post',choice.job)}
  }
  if (!['child','tool','direct'].includes(choice.mode) || !host[choice.mode]) return choice
  const job = choice.job
  const durable = policy.crossAgents === true && policy.reserveLocal === true
  if (!durable) return {...choice,result:await execute(host,choice)}
  if (!host.call) return blocked('board-unavailable')
  if (job.replay) return blocked('local-replay-not-supported')
  const {task,token} = await host.call('reserve',job)
  if (!token) return decide(work,policy,await host.call('status',{}))
  const lease = {task,token}
  let renewalError
  const timer = setInterval(async()=>{
    try { await host.call('renew',lease) } catch (error) { renewalError = error }
  }, 240000)
  try {
    const result = await execute(host,choice,{boardTask:task})
    if (renewalError) throw renewalError
    if (result == null) throw Error('Missing execution result')
    await host.call('submit',{...lease,result:typeof result==='string'?result:JSON.stringify(result)})
    return {...choice,task,state:'submitted',result}
  } catch (error) {
    try { await host.call('release',lease) } catch (releaseError) {
      throw new AggregateError([error,releaseError],'Check task '+task+' before retry')
    }
    throw error
  } finally { clearInterval(timer) }
}

async function execute(host,choice,context) {
  const job = choice.job
  const result = await host[choice.mode](structuredClone(job),context)
  confirmRoute(job.route,result)
  return result
}

export function confirmRoute(route,result){
  if (route && (!same(result?.route,route) || !text(result.receipt) || !text(result.artifact)))
    throw Error('Unconfirmed route or artifact; reconcile before retry')
}

// stdin supplies data. Only an explicitly selected trusted module can publish.
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const [modulePath,root,sid,...extra] = process.argv.slice(2)
  const {work,policy} = JSON.parse(readFileSync(0,'utf8'))
  let hub
  try {
    if (modulePath) {
      if (!isAbsolute(modulePath) || !root || !sid || extra.length) throw Error('Expected absolute hub module, project root and session ID')
      const {Hub} = await import(pathToFileURL(modulePath))
      hub = new Hub(root)
    }
    const result = hub ? await dispatch(work,policy,{call:(op,args)=>hub.call(sid,op,args)}) : decide(work,policy)
    console.log(JSON.stringify(result))
  } finally { hub?.close() }
}

// Record a host execution under a board lease. Only a checked result may be released.
export function boardStage({key,call}) {
  if(!text(key) || typeof call!=='function') throw Error('Missing board key or call')
  return async ({id,goal,depends,writes,acceptance,worktree,route,dest},execute)=>{
    if(dest!==undefined)throw Error('Use dispatch for directed handoffs')
    const job={key:key+'/'+id,goal,milestone:key,depends,writes,acceptance,
      ...(route ? {route} : {}),
      ...(worktree===undefined?{}:{worktree})}
    // Only the host's pre-bound executor runs here. The route constrains the
    // reservation and its receipt; it never selects an external provider.
    const routes=route?[route]:[]
    const run=async (_,context)=>{
      const result=await execute(context)
      if(!result?.verdict || !result.evidence || (!route && !worktree))return result
      // Keep the review intact, exposing only the proof fields CA validates.
      const proof={...result}
      for(const field of ['commit','headCommit','branch','route','receipt','artifact']){
        if(Object.hasOwn(result.evidence,field))proof[field]=result.evidence[field]
      }
      return proof
    }
    const r=await dispatch(job,{enabled:true,crossAgents:true,reserveLocal:true,routes,local:routes},
      {call,direct:run,tool:run})
    if(r.mode==='track' && r.state==='done') return r.task
    if(!['direct','tool'].includes(r.mode)||r.state!=='submitted')
      throw Error('Cannot execute '+id+': '+(r.reason||r.state||r.mode))
    await call('verify',{task:r.task})
    return r.task
  }
}
