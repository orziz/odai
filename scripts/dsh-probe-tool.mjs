import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const anchor = process.env.DSH_PACKAGE_ROOT
  ? resolve(process.env.DSH_PACKAGE_ROOT, "package.json")
  : realpathSync(process.env.DSH_BIN ?? execFileSync(process.platform === "win32" ? "where" : "which", ["dsh"], { encoding: "utf8" }).trim().split(/\r?\n/u)[0]);
const { ToolStep } = await import(pathToFileURL(createRequire(anchor).resolve("@deepseek-ai/dsh-tools/pipeline")).href);

export const captureStep = (ctx, agent) => ToolStep.capture(ctx.tools, agent);

export async function assembleProbePrompt(ctx, { agent, scope = agent, signal = new AbortController().signal }) {
  return ctx.systemPrompt.assemble({ agent, scope, signal, toolStep: captureStep(ctx, scope) });
}

// Invoke a tool through the real host executor without appending model-step events.
export async function runProbeTool(ctx, { callId, name, arguments: args, agent, signal, resolveAdmission = true, toolStep }) {
  const batch = await ctx.tools.execute({
    calls: [{ type: "tool-call", id: callId, name, arguments: JSON.stringify(args) }],
    agent,
    signal,
    toolStep: toolStep ?? (resolveAdmission ? captureStep(ctx, agent) : undefined),
  });
  const entry = batch.results.find((item) => item.callId === callId);
  if (!entry) throw new Error(`DSH did not settle probe tool call ${callId}`);
  return entry.result;
}
