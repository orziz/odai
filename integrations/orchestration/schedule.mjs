import {confirmRoute} from './dispatch.mjs'

// A failed wave drains started operations before reporting the error.
export async function schedule(layers, run, {concurrency=4,signal}={}){
  if(!Number.isSafeInteger(concurrency)||concurrency<1)throw Error('Invalid concurrency')
  for(const layer of layers){
    const queue=layer.values()
    let stopped=false
    async function worker(){
      for(const task of queue){
        if(stopped)return
        signal?.throwIfAborted()
        try{await run(task)}catch(error){stopped=true;throw error}
      }
    }
    const results=await Promise.allSettled(Array.from({length:Math.min(layer.length,concurrency)},worker))
    const failed=results.find(r=>r.status==='rejected')
    if(failed)throw failed.reason
    signal?.throwIfAborted()
  }
}

export function selectReviewer(candidates,contributors){
  const exclude=new Set(contributors)
  const match=candidates.find(s=>s.ready===true && typeof s.id==='string' && s.id.trim() && !exclude.has(s.id))
  if(!match)throw Error('No independent reviewer available')
  return match.id
}

const passed=value=>value===true || value?.ok===true

// A host can explicitly authorize another attempt after a known, repeatable failure.
// Exceptions, unknown outcomes, failed reviews and pinned routes never trigger switching.
export async function runTask(task,host,{boardTask}={}){
  const contributors=new Set()
  let executor=task.executor, failure
  for(let attempt=0;;attempt++){
    host.signal?.throwIfAborted()
    if(executor)contributors.add(executor)
    const evidence=await host.execute(task,{executor,attempt,failure,signal:host.signal,
      ...(boardTask===undefined?{}:{boardTask})})
    if(evidence==null || (executor && evidence.author!==executor))throw Error('Unconfirmed execution: '+task.id)
    confirmRoute(task.route,evidence)
    if(evidence.author)contributors.add(evidence.author)
    for(const id of evidence.contributors??[])contributors.add(id)
    host.signal?.throwIfAborted()
    const check=await host.verify(task,evidence)
    host.signal?.throwIfAborted()
    if(!passed(check)){
      if(check?.ok!==false || check.retryable!==true || attempt>=(host.retries??0))
        throw Error('Verification failed: '+task.id)
      failure=check
      if(host.alternate && !task.executor && !task.route){
        executor=await host.alternate(task,{attempt,failure,contributors:[...contributors]})
        if(typeof executor!=='string'||!executor.trim()||contributors.has(executor))
          throw Error('No alternate executor')
      }
      continue
    }
    if(!host.review)return evidence
    if(typeof evidence.author!=='string'||!evidence.author.trim())throw Error('Missing execution author')
    const reviewer=selectReviewer(await host.reviewers(task),contributors)
    host.signal?.throwIfAborted()
    const verdict=await host.review(task,evidence,reviewer)
    host.signal?.throwIfAborted()
    if(verdict?.author!==reviewer || verdict.ok!==true)throw Error('Review failed: '+task.id)
    return {evidence,verdict}
  }
}
