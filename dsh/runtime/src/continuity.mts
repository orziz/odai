import { enabledFor, observe, needsProposal, sameDirectory } from "./continuity-store.mjs";
import { isUnknownRecord } from "./runtime-types.mjs";
import type { DshSession, ToolExecution, ToolResult } from "./runtime-types.mjs";

export function identity(session: DshSession) {
  const cwd = session.header.cwd;
  const id = session.id ?? session.header.id;
  return cwd && id ? { cwd, session: id, host: "dsh" } : undefined;
}

export function continuityPrompt(session: DshSession, text: string, committed: boolean, sourceId?: string): string {
  const key = identity(session);
  if (!key || !enabledFor(key.cwd)) return "";
  const note = observe({ ...key, text, sourceId, event: committed ? "prompt" : "preview" });
  return [needsProposal(text) ? "可用 odai_memory.share 提交本轮共享提案。" : "", note].filter(Boolean).join("\n");
}

export function sharing(session: DshSession): boolean {
  const key = identity(session);
  return !!key && enabledFor(key.cwd);
}

export function canOfferSharing(session: DshSession): boolean {
  try { return sharing(session); } catch { return false; }
}

export function continuityResult(session: DshSession, execution: ToolExecution, result: ToolResult) {
  const key = identity(session);
  const args = execution.arguments;
  if (!key || !isUnknownRecord(args)) return;
  if (execution.name === "todo_write" && !result.isError && !result.error && Array.isArray(args.todos)) {
    const steps = args.todos.map((item: unknown) => isUnknownRecord(item)
      ? { title: item.content ?? item.title ?? item.text, status: item.status }
      : { title: undefined, status: undefined });
    return observe({ ...key, event: "plan", steps });
  }
  if (["bash", "pwsh"].includes(execution.name) && typeof args.command === "string"
      && !args.run_in_background && sameDirectory(key.cwd, args.workdir) && sameDirectory(key.cwd, args.cwd) && isUnknownRecord(result.value)
      && Number.isInteger(result.value.exitCode)) {
    observe({ ...key, event: "check", method: args.command, success: !result.isError && !result.error && result.value.exitCode === 0 });
  }
}
