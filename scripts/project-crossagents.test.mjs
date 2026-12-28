// Optional integration suite. Resolve only an explicitly supplied installation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,mkdtempSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const install=process.env.ODAI_CA_TEST_ROOT
const options={skip:!install && 'Set ODAI_CA_TEST_ROOT to an installation containing crossagents'}
const route={host:'dsh',channel:'example',model:'pinned',capability:'check'}
async function workspace(t) {
  const require=createRequire(resolve(install,'package.json'))
  const load=name=>import(pathToFileURL(require.resolve(name)))
  const {Hub}=await load('crossagents')
  const gitTools=await load('crossagents/worktree')
  const adapter=process.env.ODAI_TEST_PACKAGE
  const api=adapter ? await load(adapter+'/orchestration') : await import('../integrations/orchestration/flow.mjs')
  const root=realpathSync(mkdtempSync(join(tmpdir(),'odai-board-')))
  let hub
  t.after(()=>{
    hub?.close()
    rmSync(root,{recursive:true,force:true})
  })
  const git=(cwd,...args)=>execFileSync('git',args,{cwd,encoding:'utf8'}).trim()
  git(root,'init','-q')
  git(root,'config','user.name','Integration test')
  git(root,'config','user.email','test@example.invalid')
  git(root,'commit','-qm','base','--allow-empty')
  hub=new Hub(Hub.init(root))
  const sid=hub.join('coordinator')
  return {api,root,hub,git,gitTools,call:(op,args)=>hub.call(sid,op,args)}
}

test('CA reserves parallel worktrees, checks reviewed route and SHA, then merges once',options,async t=>{
  const {api,root,call,git,gitTools}=await workspace(t)
  const graph=['one','two'].map(id=>({id,goal:id,depends:[],writes:['src'],worktree:true,
    acceptance:'valid syntax',...(id==='one'?{route}:{})}))
  graph.push({id:'merge',goal:'merge',depends:['one','two'],writes:['src'],acceptance:'both files present'})
  const ids=new Map()
  const stage=api.boardStage({key:'build',call})
  const host={
    stage,
    async execute(task,{boardTask}){
      assert.ok(Number.isSafeInteger(boardTask))
      if(task.id==='merge'){
        for(const [id,n] of ids){
          const row=call('task',{task:n})
          assert.equal(row.state,'done')
          const proof=JSON.parse(row.result)
          assert.equal(proof.verdict.author,'reviewer')
          assert.equal(proof.commit,proof.evidence.commit)
          if(id==='one'){
            assert.deepEqual(row.route,route)
            assert.deepEqual(proof.route,route)
            assert.equal(proof.receipt,'checked')
          }
          gitTools.mergeWorktree(root,n,{cleanup:true})
        }
        return {author:'integrator'}
      }
      ids.set(task.id,boardTask)
      const {path,branch}=gitTools.createWorktree(root,boardTask)
      await new Promise(done=>setImmediate(done))
      assert.equal(ids.size,2)
      const file='src/'+task.id+'.mjs'
      mkdirSync(join(path,'src'))
      writeFileSync(join(path,file),'export default true\n')
      git(path,'add',file)
      git(path,'commit','-qm',task.id)
      return {author:'worker',branch,commit:git(path,'rev-parse','HEAD'),artifact:file,
        ...(task.route?{route:task.route,receipt:'checked'}:{})}
    },
    verify(task,evidence){
      if(task.id==='merge')return [...ids.keys()].every(id=>readFileSync(join(root,'src',id+'.mjs'),'utf8').includes('true'))
      execFileSync(process.execPath,['--check',join(gitTools.worktreePath(root,ids.get(task.id)),evidence.artifact)])
      return true
    },
    reviewers:()=>['worker','reviewer'].map(id=>({id,ready:true})),
    review(task,evidence,author){
      if(task.worktree)assert.equal(gitTools.diffWorktree(root,ids.get(task.id)).headCommit,evidence.commit)
      return {ok:author!==evidence.author,author}
    },
  }
  const result=await api.runFlow(graph,host)
  assert.deepEqual(call('task',{task:result.get('merge').ref}).depends,[...ids.values()])
  const never=()=>assert.fail('unexpected replay')
  await api.runFlow(graph,{...host,execute:never})
  await assert.rejects(api.runFlow([{...graph[0],route:{...route,model:'changed'}}],{...host,execute:never}),/scope-changed/)
  assert.equal(call('status').tasks.length,3)
  assert.deepEqual(gitTools.listWorktrees(root),[])
})

test('CA directed handoff cannot be stolen, silently retargeted or reserved locally',options,async t=>{
  const {api,hub,call}=await workspace(t)
  const dest=hub.join('peer'),other=hub.join('peer')
  const spec={key:'release',goal:'check',milestone:'release',acceptance:'verified',evidence:'specific workspace'}
  const policy={enabled:true,crossAgents:true,child:true,reserveLocal:true,routes:[route]}
  const send=work=>api.dispatch(work,policy,{call,direct:()=>assert.fail('unexpected direct execution')})
  const {task}=await send({...spec,dest})
  assert.equal(call('task',{task}).dest,dest)
  assert.throws(()=>hub.call(other,'claim',{task}),/another session/)
  assert.equal((await send({...spec,dest:other})).reason,'scope-changed')
  assert.equal((await send(spec)).reason,'scope-changed')
  assert.equal((await send({...spec,dest})).mode,'track')
  await assert.rejects(send({...spec,dest,route}),/Invalid work/)
  const token=hub.call(dest,'claim',{task})
  hub.call(dest,'submit',{task,token,result:'checked'})
  call('verify',{task})
  assert.equal((await send({...spec,dest})).state,'done')
  assert.equal((await send({...spec,key:'gone',dest:'missing'})).reason,'recipient-unavailable')
  assert.equal(call('status').tasks.length,1)
})

test('CA routed handoff checks the provider offer and receipt before acceptance',options,async t=>{
  const {api,hub,call}=await workspace(t)
  const provider=hub.join('provider')
  const wrong={...route,channel:'unselected'}
  hub.call(provider,'offer',{route:wrong})
  const spec={key:'job',goal:'check',milestone:'release',acceptance:'receipt',route,handoff:true,evidence:'provider only'}
  const policy={enabled:true,crossAgents:true,routes:[route,wrong]}
  const {task}=await api.dispatch(spec,policy,{call})
  assert.throws(()=>hub.call(provider,'claim',{task}),/Route does not match/)
  hub.call(provider,'offer',{route})
  const token=hub.call(provider,'claim',{task})
  const submit=channel=>hub.call(provider,'submit',{task,token,
    result:JSON.stringify({route:channel,receipt:'checked',artifact:'out'})})
  assert.throws(()=>submit(wrong),/route receipt/)
  submit(route)
  assert.equal((await api.dispatch(spec,policy,{call})).state,'submitted')
  call('verify',{task})
  assert.equal((await api.dispatch(spec,policy,{call})).state,'done')
})
