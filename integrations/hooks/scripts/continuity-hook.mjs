import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { enabledFor, observe, needsProposal, sameDirectory } from './continuity-store.mjs';

function record(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return; }
}
function run(input, host) {
  const { session_id: session, cwd, hook_event_name: event, tool_name: tool } = input;
  if (!['codex','claude'].includes(host) || !session || !cwd || input.agent_id ||
      input.parent_session_id || input.subagent_type || input.is_subagent || !enabledFor(cwd)) return;
  const identity = { cwd, session, host };
  if (event === 'UserPromptSubmit') {
    const text = input.prompt;
    if (typeof text !== 'string' || /<\/?(?:task-notification|subagent_notification|system-reminder|teammate-message)\b/iu.test(text)) return;
    const ticket = randomUUID();
    const context = observe({ ...identity, event:'prompt', text, ticket });
    const additionalContext = [
      needsProposal(text) ? 'odai_propose ticket=' + ticket : '', context,
    ].filter(Boolean).join('\n');
    if (!additionalContext) return;
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName:event, additionalContext } }));
    return;
  }
  if (event !== 'PostToolUse' && event !== 'PostToolUseFailure') return;
  const args = record(input.tool_input);
  // Codex Bash can deliver arbitrary stdout, including JSON. It is not a receipt.
  const raw = input.tool_response;
  const result = tool === 'Bash' || tool === 'exec_command' || tool === 'shell_command' ? raw : record(raw);
  const failed = event === 'PostToolUseFailure' || result?.is_error || result?.error || result?.success === false;
  function mirror(update) {
    const notice = observe({ ...identity, ...update });
    if (notice) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName:event, additionalContext:notice } }));
  }
  if (['update_plan','TodoWrite'].includes(tool)) {
    const plan = args?.plan ?? args?.todos;
    if (failed || !Array.isArray(plan) || raw == null) return;
    if (!result && !(host === 'claude' && tool === 'TodoWrite' && /^Todos? (?:have been |were )?(?:modified|updated)/iu.test(raw)) &&
        !/^Plan updated\.?$/iu.test(String(raw).trim())) return;
    mirror({ event:'plan', steps:plan.map(item => ({ title:item?.step ?? item?.content, status:item?.status })) });
  }
  if (host === 'claude' && !failed && tool === 'TaskCreate' && result?.task?.id) {
    mirror({ event:'item', item:result.task.id, title:result.task.subject, status:'pending' });
  }
  if (host === 'claude' && !failed && tool === 'TaskUpdate' && result?.success === true && result.taskId === args?.taskId) {
    const status = result.statusChange?.to ?? (Array.isArray(result.updatedFields) && result.updatedFields.includes('status') ? args.status : undefined);
    mirror({ event:'item', item:result.taskId, title:args.subject, status:status === 'deleted' ? 'completed' : status });
  }
  if (['Bash','exec_command','shell_command'].includes(tool)) {
    const method = args?.command ?? args?.cmd;
    const code = result?.exit_code ?? result?.exitCode;
    if (typeof method !== 'string' || args.run_in_background || result?.session_id || result?.interrupted ||
        !sameDirectory(cwd,args.workdir) || !sameDirectory(cwd,args.cwd)) return;
    if (result?.backgroundTaskId != null || result?.returnCodeInterpretation != null || (!failed && !Number.isInteger(code))) return;
    observe({ ...identity, event:'check', method, success:!failed && code === 0 });
  }
}
try { run(JSON.parse(readFileSync(0,'utf8')),process.argv[2]); }
catch { console.error('Odai local continuity unavailable. No recovery assumed.'); }
