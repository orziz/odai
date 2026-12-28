import {waves} from './waves.mjs'
import {schedule,runTask} from './schedule.mjs'
import {exact,writeConflict,validWrites} from './dispatch.mjs'
export {boardStage,decide,dispatch} from './dispatch.mjs'

// Host owns permissions, workspace isolation, tools and acceptance checks.
export async function runFlow(tasks,host){
  if(typeof host?.execute!=='function'||typeof host.verify!=='function'||
     (host.review!==undefined && (typeof host.review!=='function'||typeof host.reviewers!=='function')))
    throw Error('Expected execute, verify and configured review callbacks')
  const retries=host.retries??0
  if(!Number.isInteger(retries)||retries<0||retries>2)throw Error('Invalid retry limit')
  const layers=waves(structuredClone(tasks))
  for(const layer of layers){
    const prior=[]
    for(const t of layer){
      if(('route' in t && !exact(t.route)) || !validWrites(t.writes??[]) || ('worktree' in t && typeof t.worktree!=='boolean') ||
         ('executor' in t && (typeof t.executor!=='string'||!t.executor.trim())))
        throw Error('Invalid task scope: '+t.id)
      if(prior.some(other=>writeConflict(t,other)))throw Error('Conflicting writes: '+t.id)
      prior.push(t)
    }
  }
  const results=new Map()
  await schedule(layers,async task=>{
    const depends=task.depends.map(id=>results.get(id).ref)
    let result
    const execute=async context=>result=await runTask(task,host,context)
    let ref=task.id
    if(host.stage)ref=await host.stage({...task,depends},execute)
    else await execute()
    if(ref==null)throw Error('Missing stage reference: '+task.id)
    results.set(task.id,{ref,result})
  },host)
  return results
}
