import test from 'node:test'
import assert from 'node:assert/strict'
import {decide,dispatch} from '../integrations/orchestration/dispatch.mjs'

const w={key:'demo/art',goal:'art',milestone:'demo',acceptance:'png',evidence:'independent file'}
const r={host:'h',channel:'c',model:'m',capability:'image'}
const p={enabled:true,child:true,crossAgents:true,routes:[r]}
test('default, bounded, coupled, disabled and dependency cases',async()=>{
  assert.equal(decide({goal:'fix'}).mode,'direct')
  assert.equal(decide(w,p).mode,'direct')
  assert.equal(decide({...w,parallel:true,coupled:true},p).mode,'direct')
  assert.equal(decide({...w,depends:[3]},p).reason,'dependency')
  assert.equal(decide({...w,handoff:true},{enabled:true}).reason,'cross-host-disabled')
  assert.equal(decide({...w,otherEnvironment:true},p).mode,'blocked')
  assert.equal(decide(w,{...p,budgetAvailable:false}).mode,'blocked')
  assert.throws(()=>decide({...w,model:'unknown'},p))
  const result=await dispatch({...w,independent:true},p,{child:async job=>job.goal})
  assert.equal(result.result,'art')
})
test('tool and child routes are exact and require matching receipts',async()=>{
  const input={...w,capability:'image'}
  const tool=async job=>({route:job.route,receipt:'id',artifact:'file'})
  assert.equal((await dispatch(input,{...p,local:[r]},{tool})).result.route.model,'m')
  assert.equal(decide({...input,independent:true},{...p,childRoutes:[r]}).mode,'child')
  for(const k of Object.keys(r)){
    const route={...r,[k]:'other'}
    assert.equal(decide({...w,route},p).mode,'blocked')
    await assert.rejects(dispatch(input,{...p,local:[r]},{tool:async()=>({...await tool(input),route})}),/Unconfirmed/)
  }
  assert.equal(decide(input,p).reason,'queue')
})
test('parallel work needs available capacity, handoff reuses the same task',async()=>{
  const work={...w,parallel:true,writes:['Src/file']}
  const board={me:'a',sessions:[{id:'b',presence:'working',offers:[]}],tasks:[]}
  assert.equal(decide(work,{...p,child:false},board).mode,'direct')
  board.sessions[0].presence='monitoring'
  const host={call(op,job){
    if(op==='status')return board
    assert.equal(op,'post')
    return board.tasks.push({...job,id:1,state:'working'})
  }}
  const policy={...p,child:false}
  assert.equal((await dispatch(work,policy,host)).task,1)
  assert.equal((await dispatch(work,policy,host)).mode,'track')
  assert.equal((await dispatch({...work,goal:'new'},policy,host)).reason,'scope-changed')
  assert.equal(board.tasks.length,1)
})
test('choose reachable authorized route, retaining explicit pins and existing work',()=>{
  const alt={...r,model:'second'}
  const policy={...p,routes:[r,alt],local:[alt]}
  const work={...w,capability:'image'}
  assert.deepEqual(decide(work,policy).job.route,alt)
  assert.deepEqual(decide({...work,route:r},policy).job.route,r)
  const board={sessions:[{id:'z',presence:'monitoring',offers:[alt]}],tasks:[]}
  const queued=decide({...work,handoff:true},policy,board)
  assert.deepEqual(queued.job.route,alt)
  board.tasks.push({...queued.job,id:7,state:'working'})
  assert.equal(decide(work,{...policy,local:[r]},board).task,7)
})

test('worktree scope survives routing and cannot be changed on a tracked package',async()=>{
  const input={...w,handoff:true,writes:['package.json','tests/api.spec.ts'],worktree:true}
  const board={sessions:[],tasks:[]}
  const host={call(op,job){
    if(op==='status')return board
    assert.equal(op,'post')
    assert.equal(job.worktree,true)
    board.tasks.push({...job,id:11,state:'open'})
    return 11
  }}
  assert.equal((await dispatch(input,p,host)).task,11)
  assert.equal(decide(input,p,board).mode,'track')
  assert.equal(decide({...input,worktree:false},p,board).reason,'scope-changed')
  assert.equal(decide({...w,worktree:false},p).job.worktree,false)
  assert.throws(()=>decide({...w,worktree:'true'},p))
  for(const path of ['../outside','/tmp/file','src/*','C:/path'])
    assert.throws(()=>decide({...w,writes:[path]},p))
})

test('no board is consulted for standalone execution; unavailable handoff never runs locally',async()=>{
  const host={direct:job=>job.goal,call(){assert.fail('unexpected board access')}}
  assert.equal((await dispatch(w,{enabled:true},host)).result,w.goal)
  assert.equal((await dispatch({...w,handoff:true},p,{})).reason,'board-unavailable')
  const decision=decide({...w,route:r,handoff:true},p)
  assert.deepEqual(decision.job.route,r)
  assert.equal(decision.mode,'crossagents')
})
