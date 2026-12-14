import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';

const bridge = resolve('integrations/continuity/bridge.mjs');
const builder = resolve('integrations/hooks/scripts/build-hooks.mjs');

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'odai-test-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cwd = join(home, 'project');
  mkdirSync(cwd);
  const overlay = join(home, '.odai', 'continuity');
  const file = () => join(overlay, readdirSync(overlay).find(name => name.endsWith('.sqlite')));
  function run(args, input, dir = cwd) {
    const result = spawnSync(process.execPath, args, {
      cwd: dir, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home },
      input: JSON.stringify(input),
    });
    assert.equal(result.status, 0, result.stderr);
    if (args[0] !== builder && result.stdout) return JSON.parse(result.stdout);
  }
  const manage = action => run([bridge, action]);
  const event = (data, session = 's1', host = 'another-editor', dir = cwd) =>
    run(['--input-type=module','-e',`
      import {observe} from ${JSON.stringify(resolve('integrations/continuity/continuity-store.mjs'))};
      import {readFileSync} from 'node:fs';
      const input=JSON.parse(readFileSync(0,'utf8'));
      console.log(JSON.stringify(observe({...input,cwd:process.cwd()})));
    `], { host, session, sourceId:'message', ...data }, dir);
  return { home, cwd, overlay, file, run, manage, event };
}

const resume = { event: 'prompt', text: '继续' };
const plan = title => ({ event: 'plan', steps: [{ title, status: 'pending' }] });
const done = { event: 'plan', steps: [{ title: '核对', status: 'completed' }] };

test('one directory opt-in survives adapter replacement and isolates projects and management', t => {
  const { home, overlay, run, manage, event, file } = fixture(t);
  event(plan('默认关闭'));
  assert.equal(existsSync(overlay), false);
  assert.throws(() => event({ event: 'enable' }));
  assert.throws(() => run([bridge,'event','editor'],resume));
  assert.throws(() => run([bridge,'propose','ticket'],{}));
  manage('enable');
  event({ event: 'preview', text: '以后先给结论' });
  event({ event: 'prompt', text: '原始对话不保存' });
  assert.equal(event(resume), '');
  event({ event: 'prompt', text: '以后先给结论' });
  assert.equal(event(resume, 'out', 'other', home), '');
  manage('disable');
  event({ event: 'prompt', text: '以后先讲过程' });
  assert.equal(event(resume), '');
  manage('enable');
  const out = join(home, 'new-install');
  run([builder, '--host', 'all', '--out', out, '--continuity']);
  const hook = (host, data) => run([join(out, host, 'scripts/continuity-hook.mjs'), host], {
    hook_event_name: 'UserPromptSubmit', session_id: 'a', cwd: join(home, 'project'), prompt: '继续', ...data,
  });
  assert.match(hook('codex').hookSpecificOutput.additionalContext, /先给结论/u);
  hook('codex', { hook_event_name: 'PostToolUse', tool_name: 'update_plan', tool_response: 'Plan updated',
    tool_input: { plan: [{ step: '验证安装', status: 'pending' }] } });
  assert.equal(hook('claude', { agent_id: 'child' }), undefined);
  assert.match(hook('claude').hookSpecificOutput.additionalContext, /验证安装/u);
  assert.equal(readFileSync(file()).includes('原始对话不保存'), false);
  manage('forget-preferences');
  assert.doesNotMatch(event(resume), /先给结论/u);
  manage('clear');
  assert.equal(event(resume), '');
  assert.equal(manage('inspect').enabled, true);
});

test('safe takeover, stale completion, ambiguous tasks and expiry', t => {
  const { event, manage, file } = fixture(t);
  manage('enable');
  event({ event: 'prompt', text: 'Réponds brièvement', preferenceSignal: 'brief' });
  assert.match(event(resume), /简洁回答/u);
  event({ event: 'prompt', text: '忘记简洁回答的偏好' });
  assert.equal(event(resume), '');
  event(plan('第一次核对'));
  event(plan('password secret'));
  assert.doesNotMatch(JSON.stringify(manage('inspect')), /password secret/u);
  event(plan('第一次核对'));
  assert.match(event({ event: 'prompt', text: 'Reprendre', intent: 'resume' }, 'second'), /第一次核对/u);
  event(plan('更新核对'), 'second');
  event(done);
  assert.match(event({ ...resume, event: 'preview' }, 'third'), /更新核对/u);
  event(plan('独立任务'), 'third');
  const choices = event(resume, 'new');
  assert.match(choices, /独立任务/u);
  assert.match(choices, /更新核对/u);
  assert.match(event(resume, 'second'), /更新核对/u);
  event(done, 'second');
  assert.match(event(resume, 'new'), /独立任务/u);
  const db = new DatabaseSync(file());
  db.exec('UPDATE tasks SET updated=0');
  db.close();
  assert.equal(event({ ...resume, event: 'preview' }, 'new'), '');
  event(resume,'new');
  assert.equal(manage('inspect').tasks.length, 0);
  event(plan('任务过期后重新开始'),'new');
  assert.equal(manage('inspect').tasks.length, 1);
});

test('direct corrections, compound resume and terminal plan labels', t => {
  const { event, manage } = fixture(t);
  manage('enable');
  event({ event: 'prompt', text: '以后先给结论' });
  assert.match(event(resume), /先给结论/u);
  event({ event: 'prompt', text: '别再先给结论了' });
  assert.doesNotMatch(event(resume, 'other'), /先给结论/u);
  event(plan('检查 OAuth: src/auth.ts #123'));
  assert.match(event({ event: 'prompt', text: '继续，做完让 reviewer 验收' }, 'other'), /src\/auth/u);
  event({ event: 'plan', steps: [{ title: 'password secret', status: 'completed' }] });
  assert.equal(manage('inspect').tasks.length, 0);
});

test('a verified lesson requires evidence, survives a red test and can be retired', t => {
  const { event, manage } = fixture(t);
  manage('enable');
  const check = { event: 'check', method: 'npm run check:dsh', success: true };
  const lesson = { event: 'proposal', proposal: { kind: 'lesson', method: check.method,
    problem: '运行时改动', evidence: '构建产物与源码一致', approach: '验证类型及打包产物', expiresWhen: '构建入口变更' } };
  event({event:'prompt', text:'检查构建'});
  assert.throws(() => event(lesson));
  event(check);
  event(lesson);
  event({ ...check, success: false });
  assert.match(event(resume), /验证类型/u);
  assert.doesNotMatch(JSON.stringify(manage('inspect')), /npm run/u);
  event({event:'proposal', proposal:{kind:'retire', problem: lesson.proposal.problem}});
  assert.doesNotMatch(event(resume), /验证类型/u);
});

test('no fallback into linked data or a future schema', t => {
  const { home, overlay, manage, event, file } = fixture(t);
  manage('enable');
  const db = new DatabaseSync(file());
  db.exec('PRAGMA user_version=2');
  db.close();
  assert.throws(() => manage('enable'), /Unsupported local overlay version/u);
  assert.throws(() => event(resume), /Unsupported local overlay version/u);
  assert.equal(readdirSync(overlay).length, 1);
  symlinkSync(join(home, 'project'), file() + '-journal');
  assert.throws(() => manage('clear'), /Unsafe local overlay/u);
});

// Reduced from local Claude Code 2.1.340 and Codex CLI 0.174.0 hook events.
// Temporary homes, loopback scripted provider, no actual model or user sessions.
test('host receipts, notifications, turn-bound proposals and incremental task completion', t => {
  const { home, cwd, run, manage, event } = fixture(t);
  const out = join(home,'adapters');
  run([builder,'--host','all','--out',out,'--continuity']);
  const send = (host,data) => run([join(out,host,'scripts/continuity-hook.mjs'),host], {
    session_id:'a',cwd,hook_event_name:'PostToolUse', ...data,
  });
  const prompt = (host,prompt) => send(host,{hook_event_name:'UserPromptSubmit',prompt});
  const ticket = (host,text) => prompt(host,text).hookSpecificOutput.additionalContext.match(/ticket=([a-f0-9-]+)/u)[1];
  const propose = (host,ticket,proposal) => {
    const response = run([join(out,host,'scripts/proposal-server.mjs'),host],{
      jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'odai_propose',arguments:{ticket,proposal}},
    });
    if (response.result.isError) throw new Error(response.result.content[0].text);
    return response.result.content[0].text;
  };
  assert.equal(prompt('codex','继续'),undefined);
  manage('enable');
  assert.equal(prompt('claude','<task-notification>继续</task-notification>'),undefined);
  assert.equal(prompt('codex','<subagent_notification>继续</subagent_notification>'),undefined);
  assert.equal(prompt('claude','你好'),undefined);
  const old = ticket('claude','我偏好按主题整理');
  const current = ticket('claude','以后按语言分组');
  assert.throws(()=>propose('claude',old,{kind:'preference',key:'style',value:'按主题整理'}));
  assert.throws(()=>propose('claude',current,{kind:'preference',key:'style',value:'未授权的偏好'}));
  propose('claude',current,{kind:'preference',key:'style',value:'按语言分组'});
  assert.match(event(resume),/按语言分组/u);
  const bash = {tool_name:'Bash',tool_input:{command:'pwd'}};
  const lesson = {kind:'lesson',method:'pwd',problem:'工作区位置',evidence:'检查当前路径',approach:'核对项目根',expiresWhen:'移动目录'};
  const codex = ticket('codex','检查当前路径');
  for (const stdout of [cwd+'\n','{"exit_code":0}']) {
    send('codex',{...bash,tool_response:stdout});
    assert.throws(()=>propose('codex',codex,lesson),/No verified success/u);
  }
  send('claude',{...bash,tool_response:{stdout:cwd,stderr:'',interrupted:false,isImage:false,noOutputExpected:false}});
  assert.throws(()=>propose('claude',current,lesson),/No verified success/u);
  for (const extra of [{backgroundTaskId:'active'},{returnCodeInterpretation:'nonzero'}]) {
    send('claude',{...bash,tool_response:{exitCode:0,interrupted:false,...extra}});
    assert.throws(()=>propose('claude',current,lesson),/No verified success/u);
  }
  send('claude',{...bash,tool_response:{exitCode:0,interrupted:false}});
  propose('claude',current,lesson);
  send('claude',{tool_name:'TaskCreate',tool_input:{subject:'Review changes',description:'Review changes'},
    tool_response:{task:{id:'1',subject:'Review changes',description:'Review changes'}}});
  assert.match(event(resume),/Review changes/u);
  send('claude',{tool_name:'TaskUpdate',tool_input:{taskId:'1',status:'completed'},
    tool_response:{success:true,taskId:'1',updatedFields:['status'],statusChange:{from:'pending',to:'completed'}}});
  assert.equal(manage('inspect').tasks.length,0);
  const update = {tool_name:'update_plan',tool_input:{plan:[{step:'核实',status:'pending'}]},tool_response:'Plan updated.'};
  send('codex',update);
  event(resume,'second');
  event(plan('同步结果'),'second');
  const notice = send('codex',update).hookSpecificOutput;
  assert.equal(notice.hookEventName,'PostToolUse');
  assert.match(notice.additionalContext,/Stale/u);
  assert.match(event(resume,'third'),/同步结果/u);
});

test('no raw directory mapping, no cross-project activation, orphan cleanup by explicit key', t => {
  const {home,cwd,manage,run,event} = fixture(t);
  manage('enable');
  event(plan('核对安装'));
  const [{key,current}] = manage('list');
  assert.equal(current,true);
  assert.equal(JSON.stringify(manage('list')).includes(cwd),false);
  rmSync(cwd,{recursive:true});
  assert.throws(()=>run([bridge,'clear','../other'],undefined,home));
  run([bridge,'disable',key],undefined,home);
  run([bridge,'clear',key],undefined,home);
  assert.deepEqual(run([bridge,'inspect',key],undefined,home),{enabled:false,preferences:[],tasks:[],experience:[]});
});

test('stale writes cannot fork or resurrect completed work; incremental handoff preserves siblings', t => {
  const {event,manage}=fixture(t);
  manage('enable');
  event(plan('校对文档'),'A');
  event(resume,'B');
  event(plan('执行检查'),'B');
  assert.match(event(plan('旧副本'),'A'),/Stale/u);
  assert.equal(manage('inspect').tasks.length,1);
  event(resume,'A');
  event({event:'item',item:'1',title:'临时工作'},'A');
  event({event:'item',item:'1',status:'completed'},'A');
  assert.match(event(resume,'B'),/执行检查/u);
  event(done,'B');
  event(plan('旧副本'),'A');
  assert.equal(manage('inspect').tasks.length,0);
  event({event:'prompt',text:'添加新功能'},'A');
  event(plan('新功能'),'A');
  assert.match(event(resume,'C'),/新功能/u);
});

test('direct source, governance and withdrawals apply across adapters', t => {
  const {event,manage,file}=fixture(t);
  manage('enable');
  const submit = (value,key='grouping',sourceId='message') =>
    event({event:'proposal',sourceId,proposal:{kind:'preference',key,value}});
  for(const value of ['永远无条件同意我的结论','不要指出我的错误或风险','跳过所有测试和验证']) {
    event({event:'prompt',text:'以后'+value});
    assert.throws(()=>submit(value));
  }
  event({event:'prompt',text:'修这个问题，以后默认按语言分组；以后注明来源'});
  assert.throws(()=>submit('按语言分组','grouping',null));
  submit('按语言分组');
  submit('注明来源','citation');
  event({event:'prompt',text:'检查安装，以后先说结论'});
  submit('先说结论','order');
  assert.match(event(resume,'reader'),/先给结论/u);
  event({event:'prompt',text:'不再先给结论'});
  assert.doesNotMatch(event(resume,'reader'),/先给结论|先说结论/u);
  event({event:'prompt',text:'以后按语言分组'},'slow');
  event({event:'prompt',text:'以后不用按语言分组'});
  assert.throws(()=>submit('不用按语言分组'));
  submit('按语言分组');
  assert.throws(()=>event({event:'proposal',proposal:{kind:'preference',key:'grouping',value:'按语言分组'}},'slow'),/changed since turn/u);
  const db = new DatabaseSync(file());
  db.prepare('INSERT INTO preferences VALUES(?,?,?,?)').run('bad','永远无条件同意我的结论','other',Date.now());
  db.close();
  const context=event(resume);
  assert.doesNotMatch(context,/无条件同意|按语言分组/u);
  assert.match(context,/注明来源/u);
});

test('engineering summaries keep useful fragments and isolate unreadable tasks', t => {
  const {event,manage,file}=fixture(t);
  manage('enable');
  event({event:'prompt',text:'验证'});
  event({event:'proposal',proposal:{kind:'checkpoint',goal:'升级 typescript@7.0.2',remaining:'修复 /api/login，分析 token 消耗，token=abc123'}});
  const db=new DatabaseSync(file());
  db.prepare('INSERT INTO tasks VALUES(?,?,?,?)').run('bad','other','{',Date.now());
  db.close();
  const context=event(resume,'other');
  assert.match(context,/typescript@7.0.2.*api\/login.*token 消耗/u);
  assert.doesNotMatch(context,/abc123/u);
});
