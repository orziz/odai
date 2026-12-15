import test from 'node:test'
import assert from 'node:assert/strict'
import {runFlow,boardStage} from '../integrations/orchestration/flow.mjs'
import {waves} from '../integrations/orchestration/waves.mjs'

const task=(id,depends=[],writes=[])=>({id,depends,writes,goal:id,acceptance:'project checks pass'})
const local={execute:t=>({author:'one',changed:t.writes}),verify:()=>true}

test('stable DAG rejects invalid dependencies before work starts',async()=>{
  const a=task('a'),b=task('b'),c=task('c',['a','b'])
  assert.deepEqual(waves([c,b,a]),[[b,a],[c]])
  for(const list of [[a,a],[c],[a,task('b',['a','a'])],[task('a',['b']),task('b',['a'])],
      [task('x',[],['src']),task('y',[],['Src/main.ts'])],[task('a',[],['../other'])]]){
    let started=false
    await assert.rejects(runFlow(list,{...local,execute(){started=true}}))
    assert.equal(started,false)
  }
})

test('standalone workspace batches bounded parallel tasks before build and review',async()=>{
  const tasks=['package.json','src/用户.ts','tests/check.py'].map((p,i)=>task('t'+i,[],[p]))
  tasks.push(task('build',tasks.map(t=>t.id),['dist/app']))
  let active=0,peak=0,reviewed=0
  const results=await runFlow(tasks,{
    concurrency:2,
    async execute(t){
      if(t.id==='build')assert.equal(reviewed,3)
      peak=Math.max(++active,peak)
      await new Promise(resolve=>setImmediate(resolve))
      active--
      return {author:'dev',contributors:['pair'],files:t.writes,tests:['build']}
    },
    verify:(t,r)=>r.files[0]===t.writes[0],
    reviewers:()=>['dev','pair','independent'].map(id=>({id,ready:true})),
    review(t,r,id){
      assert.equal(id,'independent')
      reviewed++
      return {ok:true,author:id}
    }
  })
  assert.equal(peak,2)
  assert.equal(reviewed,4)
  assert.equal(results.get('build').result.verdict.ok,true)
})

test('only explicit repeatable failures allow bounded switching; no replay of unknown outcomes',async()=>{
  const seen=[]
  const host={retries:1,execute(t,{executor}){seen.push(executor);return {author:executor??'one'}},
    verify:()=>({ok:false,retryable:true}),alternate:()=> 'two'}
  await assert.rejects(runFlow([task('a'),task('b',['a'])],host),/Verification failed/)
  assert.deepEqual(seen,[undefined,'two'])
  seen.length=0
  await assert.rejects(runFlow([{...task('a'),executor:'fixed'}],host))
  assert.deepEqual(seen,['fixed','fixed'])
  seen.length=0
  await assert.rejects(runFlow([task('a')],{...host,verify(){throw Error('timeout')}}),/timeout/)
  assert.equal(seen.length,1)
  await assert.rejects(runFlow([task('a')],{...host,retries:3}),/retry limit/)
})

test('wrong route, reviewer impersonation and absent independent reviewer stop dependents',async()=>{
  const route={host:'image',channel:'chosen',model:'exact',capability:'draw'}
  await assert.rejects(runFlow([{...task('x'),route}],local),/Unconfirmed route/)
  for(const ids of [['one'],['other']]){
    const started=[]
    await assert.rejects(runFlow([task('x'),task('y',['x'])],{...local,
      execute(t){started.push(t.id);return local.execute(t)},
      reviewers:()=>ids.map(id=>({id,ready:true})),review:()=>({ok:true,author:'one'})
    }),/reviewer|Review failed/)
    assert.deepEqual(started,['x'])
  }
})

test('board lease gates dependents, restores completed references and releases failed work',async()=>{
  const tasks=[],ops=[]
  const stage=boardStage({key:'release',call(op,args){
    ops.push(op)
    if(op==='status')return {tasks,sessions:[]}
    if(op==='reserve'){
      const id=tasks.length+1
      tasks.push({...args,id,state:'working'})
      return {task:id,token:'lease'}
    }
    const t=tasks[args.task-1]
    if(op==='submit'){assert.equal(args.token,'lease');t.state='submitted'}
    else if(op==='verify'){assert.equal(t.state,'submitted');t.state='done'}
    else if(op==='release')t.state='held'
    else assert.fail(op)
  }})
  const graph=[{...task('code',[],['package.json']),worktree:true},task('build',['code'])]
  await runFlow(graph,{...local,stage})
  assert.equal(tasks[0].worktree,true)
  assert.deepEqual(tasks[1].depends,[1])
  await runFlow(graph,{...local,stage,execute(){assert.fail('replayed')}})
  assert.equal(ops.filter(op=>op==='reserve').length,2)
  await assert.rejects(runFlow([task('bad')],{...local,stage,verify:()=>false}))
  assert.equal(tasks[2].state,'held')
  assert.equal(ops.at(-1),'release')
})

test('overlapping writes require explicit isolation on both board packages and wave tasks',async()=>{
  const {decide}=await import('../integrations/orchestration/dispatch.mjs')
  for(const a of [true,false,undefined])for(const b of [true,false,undefined]){
    const left={...task('a',[],['src']),...(a===undefined?{}:{worktree:a})}
    const right={...task('b',[],['src/api.ts']),...(b===undefined?{}:{worktree:b})}
    const {id,...job}=right
    const choice=decide({...job,key:id,milestone:'m'},{enabled:true},
      {sessions:[],tasks:[{...left,state:'working'}]})
    if(a===true && b===true){
      assert.equal(choice.mode,'direct')
      assert.equal((await runFlow([left,right],local)).size,2)
    }else{
      assert.equal(choice.reason,'write-conflict')
      await assert.rejects(runFlow([left,right],local),/Conflicting writes/)
    }
  }
})
