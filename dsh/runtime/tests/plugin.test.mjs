import assert from "node:assert/strict";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import { resolve } from "node:path";
import { apply as applyRuntime, inheritCompactionReasoning, resolveConfig, runRoutedRole } from "../build/index.mjs";
import {
  createSessionEvidence,
  readStoredSessionEvidence,
  resolveSessionEvidenceRoot,
} from "../build/session-evidence.mjs";
import { isManagedRoleChild, latestRouteReceipt } from "../build/runtime-support.mjs";
import { loadSkillBundle } from "../build/skill-bundle.mjs";
import { createReviewEvidenceSnapshot } from "../build/review-evidence.mjs";
import { readMemoryStore } from "../build/semantic-memory-store.mjs";
import { resolveRoutingConfigPath } from "../build/routing-config.mjs";
import { buildRoleContextPacket } from "../build/routing-context.mjs";
import { COMPACTION_STATE_PROTOCOL } from "../build/compaction-config.mjs";
import { isUnknownRecord } from "../build/runtime-types.mjs";
class RequiredMap extends Map {
  get(key) {
    const value = super.get(key);
    if (value === undefined) throw new Error(`missing required test fixture key: ${String(key)}`);
    return value;
  }
}
function requiredString(value) {
  if (typeof value !== "string") throw new Error("missing required test string");
  return value;
}
function messageText(message) {
  return blockText(message?.content?.[0]);
}
function blockText(block) {
  if (typeof block?.text !== "string") throw new Error("missing required test text block");
  return block.text;
}
function findLastEvent(events, predicate) {
  const event = events.findLast(predicate);
  if (event === undefined) throw new Error("missing required final test event");
  return event;
}
function findEvent(events, predicate) {
  const event = events.find(predicate);
  if (event === undefined) throw new Error("missing required test event");
  return event;
}
function last(values) {
  const value = values.at(-1);
  if (value === undefined) throw new Error("missing required final test fixture item");
  return value;
}
class RequiredArray extends Array {
  find(predicate) {
    const value = super.find(predicate);
    if (value === undefined) throw new Error("missing required test fixture item");
    return value;
  }
}
function isTestTool(value) {
  return (
    isUnknownRecord(value) &&
    typeof value.name === "string" &&
    typeof value.execute === "function" &&
    isUnknownRecord(value.output) &&
    typeof value.output.render === "function"
  );
}
function asTestSubagentRequest(value) {
  if (!Array.isArray(value.prompt) || typeof value.maxDepth !== "number" || typeof value.label !== "string") {
    throw new TypeError("invalid test subagent request");
  }
  return value;
}
const skillPath = resolve(import.meta.dirname, "../../../skills/odai/SKILL.md");
const previousDshHome = process.env.DSH_HOME;
const testDshHome = mkdtempSync(resolve(tmpdir(), "odai-runtime-tests-"));
const researchProjectRoot = resolve(testDshHome, "research-project");
mkdirSync(resolve(researchProjectRoot, "config"), { recursive: true });
mkdirSync(resolve(researchProjectRoot, "logs"), { recursive: true });
writeFileSync(resolve(researchProjectRoot, "config/checkout.json"), ["", "", "", "retries=1", ""].join("\n"));
writeFileSync(
  resolve(researchProjectRoot, "logs/incidents.md"),
  ["", "", "", "", "", "", "", "", "", "", "", "duplicate after timeout", ""].join("\n"),
);
process.env.DSH_HOME = testDshHome;
test.after(() => {
  if (previousDshHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = previousDshHome;
  rmSync(testDshHome, { recursive: true, force: true });
});
function fakeContext(extra = {}) {
  const captured = {
    handlers: new RequiredMap(),
    handlerOptions: new Map(),
    sections: new RequiredArray(),
    guards: [],
    tools: new RequiredArray(),
    toolConditions: new Map(),
    logs: [],
  };
  const llm = {
    async resolveCallConfig(config) {
      return { config };
    },
    async *stream() {
      throw new Error("unexpected test LLM stream");
    },
    ...extra.llm,
  };
  const context = {
    ...extra,
    llm,
    captured,
    systemPrompt: {
      section(value) {
        if (typeof value.text !== "string") throw new TypeError("test prompt section requires text");
        captured.sections.push(value);
      },
    },
    tools: {
      include(source) {
        for (const value of source.getAll()) {
          if (!isTestTool(value)) throw new TypeError("registered test tool is invalid");
          captured.tools.push(value);
          captured.toolConditions.set(value.name, ({ agent }) => source.get(value.name, agent) === value);
        }
      },
      guard(value) {
        captured.guards.push(value);
      },
      getAll() {
        if (typeof extra.toolSchemas === "function") return extra.toolSchemas(captured);
        return captured.tools.map(({ name, description, parameters }) => ({ name, description, parameters }));
      },
    },
    on(event, handler, options) {
      const previous = captured.handlers.has(event) ? captured.handlers.get(event) : undefined;
      captured.handlers.set(
        event,
        event === "agent/created" && previous
          ? (...args) => {
              previous(...args);
              return handler(...args);
            }
          : handler,
      );
      captured.handlerOptions.set(event, options);
    },
    logger() {
      return {
        info(message) {
          captured.logs.push(message);
        },
        warn(message) {
          captured.logs.push(message);
        },
      };
    },
  };
  return context;
}
const evidenceRoots = new WeakMap();
function apply(ctx, config = {}) {
  applyRuntime(ctx, config);
  const routing = isUnknownRecord(config.routing) ? config.routing : undefined;
  const configPath = typeof routing?.configPath === "string" ? routing.configPath : undefined;
  evidenceRoots.set(ctx, resolveSessionEvidenceRoot(resolveRoutingConfigPath(configPath)));
}
function seedCurrentEvidence(ctx, agent, events) {
  const root = evidenceRoots.get(ctx);
  if (!root) throw new Error("runtime test context has no evidence root");
  const evidence = createSessionEvidence({ root });
  const append = agent.session.append;
  agent.session.append = () => undefined;
  try {
    for (const event of events) {
      if (event.type.startsWith("odai/")) evidence.append(agent, event.type, event.data);
    }
  } finally {
    agent.session.append = append;
  }
}
function childSession(config) {
  const events = [{ type: "request/header", data: { header: { config } } }];
  return { snapshotEvents: () => events };
}
function userMessage(text, id = "user-1") {
  return { id, role: "user", content: [{ type: "text", text }], source: { kind: "user" } };
}
function nativeToolEvents(callId, command, output, options = {}) {
  const callSeq = options.callSeq ?? 100;
  const isError = options.isError === true;
  return [
    {
      type: "tool/call",
      seq: callSeq,
      data: { turn: 1, step: 1, callId, name: options.name ?? "pwsh", arguments: { command } },
    },
    {
      type: "tool/result",
      seq: callSeq + 1,
      sourceEventSeqs: [callSeq],
      data: {
        turn: 1,
        step: 1,
        message: {
          role: "user",
          source: { kind: "tool", callId },
          content: [{ type: "tool-result", toolCallId: callId, content: [{ type: "text", text: output }], isError }],
        },
        ...(isError ? { error: { code: "COMMAND_FAILED" } } : {}),
      },
    },
  ];
}
function responsibilityGapEvent(responsibility, overrides = {}) {
  const markers = { researcher: "a", planner: "b", reviewer: "c", frontend: "d", user: "e", creative: "f", writer: "1" };
  const marker = markers[responsibility];
  return {
    type: "odai/responsibility-gap",
    data: {
      turn: 1,
      step: 0,
      responsibility,
      gap: `${responsibility} can change the current result.`,
      evidenceRefs: ["current-task", "project-evidence"],
      expectedChange: "Resolve the affected decision or artifact.",
      stateDigest: marker.repeat(64),
      ...overrides,
    },
  };
}
function researchPacketText(overrides = {}) {
  return JSON.stringify({
    schemaVersion: 1,
    question: "Which facts determine whether client retries are safe?",
    facts: [
      {
        claim: "The client already retries once.",
        excerpt: "retries=1",
        source: { path: "config/checkout.json", line: 4 },
        authority: "runtime configuration",
      },
      {
        claim: "Duplicate charges were observed after timeouts.",
        excerpt: "duplicate after timeout",
        source: { path: "logs/incidents.md", line: 12 },
        authority: "incident record",
      },
    ],
    conflicts: [],
    unknowns: ["Provider idempotency behavior is not documented."],
    stop: "Configured retry and duplicate-charge evidence is established; provider behavior remains unknown.",
    ...overrides,
  });
}
test("review proposals remain available after failed attempts and reviews of other properties", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath });
  const current = { ...userMessage("请修复并复核。"), id: "user-review-limit" };
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: current },
    { type: "step/start", seq: 3, data: { turn: 1, step: 1 } },
  ];
  const agent = {
    phase: { turn: 1, step: 1 },
    session: { header: {}, events, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } },
  };
  const gapTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_gap");
  assert.ok(gapTool);
  const review = { responsibility: "reviewer", gap: "Check the fix.", evidenceRefs: ["final-diff"], expectedChange: "Report violations." };
  const planner = { responsibility: "planner", gap: "Route is open.", evidenceRefs: ["current-task"], expectedChange: "Choose a route." };
  assert.equal((await gapTool.execute(review, { name: "odai_responsibility_gap", agent })).recorded, true);
  seedCurrentEvidence(ctx, agent, [
    { type: "odai/route-result", data: { turn: 1, step: 1, role: "reviewer", action: "direct", status: "fallback", stopReason: "evidence-packet-missing", independent: false } },
    { type: "odai/route-result", data: { turn: 1, step: 2, role: "reviewer", action: "delegate", status: "fallback", stopReason: "evidence-packet-missing" } },
  ]);
  const retry = await gapTool.execute(review, { name: "odai_responsibility_gap", agent });
  assert.equal(retry.recorded, true, "unstarted reviews must not block a task-bound proposal");
  seedCurrentEvidence(ctx, agent, [
    { type: "odai/route-result", data: { turn: 1, step: 3, role: "reviewer", status: "completed" } },
    { type: "odai/route-result", data: { turn: 1, step: 4, role: "reviewer", status: "completed" } },
  ]);
  const nextProperty = await gapTool.execute({ ...review, gap: "Check the migration after the fix.", evidenceRefs: ["migration-diff"] }, { name: "odai_responsibility_gap", agent });
  assert.equal(nextProperty.recorded, true, "earlier reviews must not veto a different necessary property");
  assert.notEqual(nextProperty.stateDigest, retry.stateDigest);
  assert.equal((await gapTool.execute(planner, { name: "odai_responsibility_gap", agent })).recorded, true);
});
test("responsibility gap tool source-verifies requirement ledgers against direct-user messages", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath });
  const oldMessage = { ...userMessage("先只支持旧 runtime。"), id: "user-old" };
  const keptMessage = { ...userMessage("现有 UI 行为必须保留。"), id: "user-kept" };
  const currentMessage = { ...userMessage("纠正：改为同时支持两代 runtime。"), id: "user-current" };
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: oldMessage },
    { type: "user/message", seq: 3, data: keptMessage },
    { type: "user/message", seq: 4, data: currentMessage },
    { type: "step/start", seq: 5, data: { turn: 1, step: 1 } },
    {
      type: "user/message",
      seq: 6,
      data: {
        ...userMessage("background job finished", "job-notice"),
        source: { kind: "plugin", plugin: "tool-jobs", form: "notice" },
      },
    },
    {
      type: "user/message",
      seq: 7,
      data: {
        ...userMessage("The following workspace instructions may be relevant", "workspace-instructions"),
        source: { kind: "agent-instructions" },
      },
    },
  ];
  const agent = {
    phase: { turn: 1, step: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const gapTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_gap");
  assert.ok(gapTool);
  const result = await gapTool.execute(
    {
      responsibility: "reviewer",
      gap: "Review active compatibility requirements.",
      evidenceRefs: ["current-task", "final-diff"],
      expectedChange: "Reject only violations of active requirements.",
      requirements: [
        {
          id: "R-old",
          statement: "Support only the old runtime.",
          status: "superseded",
          sourceExcerpt: "先只支持旧 runtime",
          supersededBy: "R-new",
        },
        { id: "R-ui", statement: "Keep current UI behavior.", status: "active", sourceExcerpt: "现有 UI 行为必须保留" },
        {
          id: "R-new",
          statement: "Support both runtime generations.",
          status: "active",
          sourceExcerpt: "改为同时支持两代 runtime",
        },
      ],
    },
    { name: "odai_responsibility_gap", agent },
  );
  assert.equal(result.recorded, true);
  const recorded = findLastEvent(events, (event) => event.type === "odai/responsibility-gap");
  assert.equal(recorded.data.taskMessageId, "user-current");
  const requirements = recorded.data.requirements;
  assert.deepEqual(
    requirements.map((requirement) => requirement.sourceMessageId),
    ["user-old", "user-kept", "user-current"],
  );
  assert.deepEqual(
    requirements.map((requirement) => requirement.sourceOrder),
    [1, 2, 3],
  );
  assert.throws(
    () =>
      gapTool.execute(
        {
          responsibility: "reviewer",
          gap: "Review forged requirements.",
          evidenceRefs: ["current-task"],
          expectedChange: "Must not accept invented user evidence.",
          requirements: [
            {
              id: "R-forged",
              statement: "Invented requirement.",
              status: "active",
              sourceExcerpt: "the user never said this",
            },
          ],
        },
        { name: "odai_responsibility_gap", agent },
      ),
    /must match exactly one authenticated direct-user message/u,
  );
  const { id: _id, ...idlessMessage } = userMessage("Keep this exact requirement.");
  const idlessEvents = [{ type: "user/message", data: idlessMessage }];
  const idlessAgent = {
    session: {
      header: {},
      events: idlessEvents,
      snapshotEvents: () => idlessEvents,
      append(type, data) {
        idlessEvents.push({ type, data });
      },
    },
  };
  assert.throws(
    () =>
      gapTool.execute(
        {
          responsibility: "planner",
          gap: "Bind requirement provenance before planning.",
          evidenceRefs: ["current-task"],
          expectedChange: "Fail closed without a user message identity.",
          requirements: [
            {
              id: "R-id",
              statement: "Keep this exact requirement.",
              status: "active",
              sourceExcerpt: "Keep this exact requirement",
            },
          ],
        },
        { name: "odai_responsibility_gap", agent: idlessAgent },
      ),
    /needs an authenticated direct-user task message/u,
  );
});
test("config is strict at governance boundaries", () => {
  assert.throws(() => resolveConfig({ routing: { mode: "magic" } }), /must be off, observe, auto, or execute/u);
  assert.throws(() => resolveConfig({ governance: { additionalDeniedTools: [""] } }), /non-empty strings/u);
  assert.throws(() => resolveConfig({ routing: { roles: { planner: { provider: "openai" } } } }), /planner\.model/u);
  assert.throws(() => resolveConfig({ routing: { roles: { critic: {} } } }), /unknown roles: critic/u);
  assert.throws(
    () => resolveConfig({ routing: { dispatch: { critic: "child" } } }),
    /dispatch has unknown roles: critic/u,
  );
  assert.throws(() => resolveConfig({ routing: { configPath: "" } }), /configPath must be a non-empty string/u);
  assert.throws(
    () => resolveConfig({ governance: { skillSource: "latest" } }),
    /skillSource must be bundled, auto, or user/u,
  );
  assert.throws(
    () => resolveConfig({ governance: { skillConfigPath: "" } }),
    /skillConfigPath must be a non-empty string/u,
  );
  // The retired evolution overlay must not make an existing deployment config unloadable.
  assert.equal("evolutionRoot" in resolveConfig({ governance: { evolutionRoot: resolve(testDshHome, "legacy-evolution") } }).governance, false);
  assert.throws(
    () => resolveConfig({ output: { configPath: "" } }),
    /config\.output\.configPath must be a non-empty string/u,
  );
  assert.throws(() => resolveConfig({ output: { concise: true } }), /config\.output has unknown fields: concise/u);
  assert.throws(
    () => resolveConfig({ compaction: { configPath: "" } }),
    /config\.compaction\.configPath must be a non-empty string/u,
  );
  assert.throws(
    () => resolveConfig({ compaction: { cacheRetention: "forever" } }),
    /provider-default, short, long, or none/u,
  );
  assert.throws(
    () => resolveConfig({ compaction: { maxTokens: 500 } }),
    /config\.compaction has unknown fields: maxTokens/u,
  );
  assert.throws(() => resolveConfig({ memory: { mode: "magic" } }), /config\.memory\.mode must be auto or off/u);
  assert.throws(
    () => resolveConfig({ memory: { storePath: "" } }),
    /config\.memory\.storePath must be a non-empty string/u,
  );
  assert.throws(() => resolveConfig({ memory: { maxRetrieved: 0 } }), /integer from 1 to 12/u);
  assert.throws(() => resolveConfig({ memory: { model: "forbidden" } }), /config\.memory has unknown fields: model/u);
  const defaults = resolveConfig();
  assert.equal(defaults.routing.mode, "auto");
  assert.equal(defaults.routing.roles.researcher, undefined);
  assert.equal(defaults.routing.roles.planner, undefined);
  assert.equal(defaults.routing.roles.reviewer, undefined);
  assert.equal(defaults.routing.roles.frontend, undefined);
  assert.equal(defaults.routing.dispatch.researcher, undefined);
  assert.equal(defaults.routing.dispatch.planner, undefined);
  assert.equal(defaults.routing.dispatch.reviewer, undefined);
  assert.equal(defaults.routing.dispatch.frontend, undefined);
  assert.equal(defaults.routing.configPath, resolve(testDshHome, "odai/routing.json"));
  assert.equal(defaults.governance.skillSource, "bundled");
  assert.equal(defaults.governance.skillConfigPath, resolve(testDshHome, "odai/source.json"));
  assert.equal(defaults.output.configPath, resolve(testDshHome, "odai/output.json"));
  assert.equal(defaults.compaction.configPath, resolve(testDshHome, "odai/compaction.json"));
  assert.equal(defaults.compaction.cacheRetention, "provider-default");
  assert.equal(defaults.memory.mode, "auto");
  assert.equal(defaults.memory.storePath, resolve(testDshHome, "odai/memory/store.json"));
  assert.equal(defaults.memory.maxRetrieved, 6);
  assert.equal(
    resolveConfig({ compaction: { cacheRetention: "provider-default" } }).compaction.cacheRetention,
    "provider-default",
  );
  const config = resolveConfig({
    routing: {
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } },
      dispatch: { planner: "child" },
    },
  });
  assert.deepEqual(config.routing.roles.planner, { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" });
  assert.equal(config.routing.dispatch.planner, "child");
});
test("compaction cache retention honors config over the deployment environment", () => {
  const previous = process.env.ODAI_COMPACTION_CACHE_RETENTION;
  try {
    process.env.ODAI_COMPACTION_CACHE_RETENTION = "short";
    assert.equal(resolveConfig().compaction.cacheRetention, "short");
    assert.equal(resolveConfig({ compaction: { cacheRetention: "none" } }).compaction.cacheRetention, "none");
    process.env.ODAI_COMPACTION_CACHE_RETENTION = "provider-default";
    assert.equal(resolveConfig().compaction.cacheRetention, "provider-default");
    process.env.ODAI_COMPACTION_CACHE_RETENTION = "invalid";
    assert.throws(() => resolveConfig(), /provider-default, short, long, or none/u);
  } finally {
    if (previous === undefined) delete process.env.ODAI_COMPACTION_CACHE_RETENTION;
    else process.env.ODAI_COMPACTION_CACHE_RETENTION = previous;
  }
});
test("compaction inherits routed reasoning and applies configured retention for the exact target", async () => {
  const sessions = {
    get(sessionId) {
      if (sessionId !== "session-cache") return undefined;
      return {
        header: {},
        events: [],
        snapshotEvents: () => [],
        append() {},
        requestHeader() {
          return { config: { provider: "openai", model: "user-selected-model", reasoningEffort: "xhigh" } };
        },
      };
    },
  };
  const eligible = {
    purpose: "compaction",
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
  };
  assert.equal(inheritCompactionReasoning(eligible, sessions), true);
  assert.equal(eligible.reasoningEffort, "xhigh");
  assert.equal(eligible.cacheRetention, undefined);
  const providerDefault = {
    purpose: "compaction",
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
  };
  assert.equal(inheritCompactionReasoning(providerDefault, sessions, "provider-default"), true);
  assert.equal(providerDefault.reasoningEffort, "xhigh");
  assert.equal(providerDefault.cacheRetention, undefined);
  const explicitRetention = {
    purpose: "compaction",
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
    cacheRetention: "short",
  };
  assert.equal(inheritCompactionReasoning(explicitRetention, sessions), true);
  assert.equal(explicitRetention.cacheRetention, "short");
  const preselectedReasoning = { ...eligible, reasoningEffort: "medium" };
  assert.equal(inheritCompactionReasoning(preselectedReasoning, sessions, "long"), true);
  assert.equal(preselectedReasoning.reasoningEffort, "medium");
  assert.equal(preselectedReasoning.cacheRetention, "long");
  for (const configuredRetention of ["provider-default", "short", "long", "none"]) {
    const preserved = { ...eligible, reasoningEffort: "medium", cacheRetention: "short" };
    assert.equal(inheritCompactionReasoning(preserved, sessions, configuredRetention), false);
    assert.equal(preserved.reasoningEffort, "medium");
    assert.equal(preserved.cacheRetention, "short");
  }
  const explicit = { ...eligible, reasoningEffort: "medium" };
  assert.equal(inheritCompactionReasoning(explicit, sessions), false);
  assert.equal(explicit.reasoningEffort, "medium");
  assert.equal(
    inheritCompactionReasoning({ ...eligible, model: "different-model", reasoningEffort: undefined }, sessions),
    false,
  );
  assert.equal(
    inheritCompactionReasoning({ ...eligible, purpose: undefined, reasoningEffort: undefined }, sessions),
    false,
  );
  assert.equal(inheritCompactionReasoning(Object.freeze({ ...eligible, reasoningEffort: undefined }), sessions), false);
  const outputConfigPath = resolve(testDshHome, "compaction-output-policy", "output.json");
  mkdirSync(resolve(testDshHome, "compaction-output-policy"), { recursive: true });
  writeFileSync(
    outputConfigPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 2_500 } })}\n`,
    "utf8",
  );
  const ctx = fakeContext({ sessions });
  apply(ctx, { skillPath, routing: { mode: "off" }, output: { configPath: outputConfigPath } });
  const streamed = {
    purpose: "compaction",
    messages: [userMessage("Summarize the current task.")],
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
  };
  assert.equal(await ctx.captured.handlers.get("llm/stream")(streamed, async () => "next"), "next");
  assert.equal(streamed.reasoningEffort, "xhigh");
  assert.equal(streamed.cacheRetention, undefined);
  assert.equal(streamed.maxTokens, undefined);
  const independentlyBudgetedCompaction = { ...streamed, reasoningEffort: undefined, maxTokens: 8_192 };
  assert.equal(
    await ctx.captured.handlers.get("llm/stream")(independentlyBudgetedCompaction, async () => "next"),
    "next",
  );
  assert.equal(independentlyBudgetedCompaction.reasoningEffort, "xhigh");
  assert.equal(independentlyBudgetedCompaction.cacheRetention, undefined);
  assert.equal(independentlyBudgetedCompaction.maxTokens, 8_192);
  const configuredCtx = fakeContext({ sessions });
  apply(configuredCtx, { skillPath, routing: { mode: "off" }, compaction: { cacheRetention: "long" } });
  const preRouted = {
    purpose: "compaction",
    messages: [userMessage("Summarize the current task.")],
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
    reasoningEffort: "medium",
  };
  assert.equal(await configuredCtx.captured.handlers.get("llm/stream")(preRouted, async () => "next"), "next");
  assert.equal(preRouted.reasoningEffort, "medium");
  assert.equal(preRouted.cacheRetention, "long");
  const configuredButIncoming = { ...preRouted, cacheRetention: "short" };
  assert.equal(
    await configuredCtx.captured.handlers.get("llm/stream")(configuredButIncoming, async () => "next"),
    "next",
  );
  assert.equal(configuredButIncoming.cacheRetention, "short");
  const independentlyBudgetedCheckpoint = {
    purpose: "checkpoint",
    sessionId: "session-cache",
    provider: "openai",
    model: "user-selected-model",
    maxTokens: 8_192,
  };
  assert.equal(
    await ctx.captured.handlers.get("llm/stream")(independentlyBudgetedCheckpoint, async () => "next"),
    "next",
  );
  assert.equal(independentlyBudgetedCheckpoint.reasoningEffort, undefined);
  assert.equal(independentlyBudgetedCheckpoint.cacheRetention, undefined);
  assert.equal(independentlyBudgetedCheckpoint.maxTokens, 8_192);
});
test("managed compaction target overrides only summaries and restores inheritance after removal", async () => {
  const configPath = resolve(testDshHome, "managed-compaction-target", "compaction.json");
  mkdirSync(resolve(testDshHome, "managed-compaction-target"), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ schemaVersion: 1, target: { provider: "openai", model: "gpt-5.6-luna" } })}\n`,
    "utf8",
  );
  const sessions = {
    get(sessionId) {
      if (sessionId !== "managed-compaction") return undefined;
      return {
        header: {},
        events: [],
        snapshotEvents: () => [],
        append() {},
        requestHeader() {
          return { config: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "xhigh" } };
        },
      };
    },
  };
  const ctx = fakeContext({ sessions });
  apply(ctx, { skillPath, routing: { mode: "off" }, compaction: { configPath } });
  const stream = ctx.captured.handlers.get("llm/stream");
  const summary = {
    purpose: "compaction",
    sessionId: "managed-compaction",
    provider: "openai",
    model: "gpt-5.6-sol",
    reasoningEffort: "xhigh",
    maxTokens: 65_536,
    messages: [{ id: "stock", role: "user", content: [{ type: "text", text: "stock compaction instruction" }] }],
  };
  assert.equal(await stream(summary, async () => "next"), "next");
  assert.equal(summary.provider, "openai");
  assert.equal(summary.model, "gpt-5.6-luna");
  assert.equal(summary.reasoningEffort, undefined);
  assert.equal(summary.maxTokens, 65_536);
  assert.equal(summary.cacheRetention, undefined);
  assert.equal(summary.messages.length, 2);
  assert.deepEqual(last(summary.messages).source, { kind: "plugin:odai-dsh-runtime", form: "instructions" });
  const summaryProtocol = last(summary.messages).content?.[0]?.text;
  assert.ok(summaryProtocol);
  assert.match(summaryProtocol, /SUPERSEDED.*REJECTED/iu);
  const preTargetedSummary = {
    purpose: "compaction",
    sessionId: "managed-compaction",
    provider: "openai",
    model: "gpt-5.6-luna",
    reasoningEffort: "xhigh",
    messages: [{ id: "pre-targeted-stock", role: "user", content: [] }],
  };
  assert.equal(await stream(preTargetedSummary, async () => "next"), "next");
  assert.equal(preTargetedSummary.reasoningEffort, undefined);
  assert.equal(preTargetedSummary.messages.length, 2);
  assert.equal(last(preTargetedSummary.messages).source?.form, "instructions");
  assert.equal(await stream(preTargetedSummary, async () => "next"), "next");
  assert.equal(preTargetedSummary.messages.length, 2);
  const ordinary = { provider: "openai", model: "gpt-5.6-sol" };
  assert.equal(await stream(ordinary, async () => "next"), "next");
  assert.deepEqual(ordinary, { provider: "openai", model: "gpt-5.6-sol" });
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_compaction_config");
  const controller = { session: { header: {}, append() {} } };
  assert.deepEqual((await tool.execute({ action: "show" }, { agent: controller })).target, {
    provider: "openai",
    model: "gpt-5.6-luna",
  });
  await tool.execute(
    { action: "set", provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "high" },
    { agent: controller },
  );
  const explicitlyReasoned = {
    purpose: "compaction",
    sessionId: "managed-compaction",
    provider: "openai",
    model: "gpt-5.6-sol",
    reasoningEffort: "xhigh",
    messages: [{ id: "explicit-reasoning-stock", role: "user", content: [] }],
  };
  assert.equal(await stream(explicitlyReasoned, async () => "next"), "next");
  assert.equal(explicitlyReasoned.model, "gpt-5.6-luna");
  assert.equal(explicitlyReasoned.reasoningEffort, "high");
  assert.equal(explicitlyReasoned.messages.length, 2);
  assert.deepEqual((await tool.execute({ action: "show" }, { agent: controller })).target, {
    provider: "openai",
    model: "gpt-5.6-luna",
    reasoningEffort: "high",
  });
  await tool.execute({ action: "remove" }, { agent: controller });
  const inherited = {
    purpose: "compaction",
    sessionId: "managed-compaction",
    provider: "openai",
    model: "gpt-5.6-sol",
    messages: [{ id: "inherit-stock", role: "user", content: [] }],
  };
  assert.equal(await stream(inherited, async () => "next"), "next");
  assert.equal(inherited.model, "gpt-5.6-sol");
  assert.equal(inherited.reasoningEffort, "xhigh");
  assert.equal(inherited.messages.length, 2);
  assert.equal(messageText(inherited.messages[1]), COMPACTION_STATE_PROTOCOL);
  writeFileSync(configPath, "{broken\n", "utf8");
  const fallback = {
    purpose: "compaction",
    sessionId: "managed-compaction",
    provider: "openai",
    model: "gpt-5.6-sol",
    messages: [{ id: "fallback-stock", role: "user", content: [] }],
  };
  assert.equal(await stream(fallback, async () => "next"), "next");
  assert.equal(fallback.model, "gpt-5.6-sol");
  assert.equal(fallback.reasoningEffort, "xhigh");
  assert.equal(fallback.messages.length, 2);
  assert.equal(messageText(fallback.messages[1]), COMPACTION_STATE_PROTOCOL);
  assert.equal(
    ctx.captured.logs.some((message) => /compaction model configuration is invalid/iu.test(message)),
    true,
  );
});
test("configured compaction discards partial failure output and retries once on the inherited route", async () => {
  const configPath = resolve(testDshHome, "compaction-runtime-fallback", "compaction.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({
      schemaVersion: 1,
      target: { provider: "openai", model: "summary-model", reasoningEffort: "high" },
    })}\n`,
    "utf8",
  );
  const fallbackCalls = [];
  const llm = {
    async resolveCallConfig(config) {
      return { config };
    },
    stream(options) {
      fallbackCalls.push({ ...options });
      return (async function* fallbackStream() {
        yield { type: "text", text: "complete inherited summary" };
        yield { type: "finish", reason: { kind: "stop" } };
      })();
    },
  };
  const ctx = fakeContext({ llm });
  apply(ctx, { skillPath, compaction: { configPath } });
  const options = {
    purpose: "compaction",
    provider: "openai",
    model: "controller-model",
    reasoningEffort: "max",
    messages: [{ role: "user", content: [{ type: "text", text: "history" }] }],
  };
  const configuredSeen = [];
  const stream = ctx.captured.handlers.get("llm/stream")(options, () =>
    (async function* targetStream() {
      configuredSeen.push({
        provider: options.provider,
        model: options.model,
        reasoningEffort: options.reasoningEffort,
      });
      yield { type: "text", text: "partial target output that must be discarded" };
      yield { type: "finish", reason: { kind: "error", failure: { code: "RATE_LIMIT", message: "busy" } } };
    })(),
  );
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.deepEqual(configuredSeen, [{ provider: "openai", model: "summary-model", reasoningEffort: "high" }]);
  assert.deepEqual(chunks.map((chunk) => chunk.text).filter(Boolean), ["complete inherited summary"]);
  assert.equal(fallbackCalls.length, 1);
  assert.equal(fallbackCalls[0].model, "controller-model");
  assert.equal(fallbackCalls[0].reasoningEffort, "max");
  assert.ok(Array.isArray(fallbackCalls[0].messages));
  assert.equal(
    fallbackCalls[0].messages.filter((message) => messageText(message) === COMPACTION_STATE_PROTOCOL).length,
    1,
  );
  for (const reason of [
    { kind: "error" },
    { kind: "aborted" },
    { kind: "aborted", failure: { code: "RATE_LIMIT", message: "interrupted" } },
  ]) {
    const callsBefore = fallbackCalls.length;
    const terminalStream = ctx.captured.handlers.get("llm/stream")({ ...options }, () =>
      (async function* () {
        yield { type: "finish", reason };
      })(),
    );
    const output = [];
    for await (const chunk of terminalStream) output.push(chunk);
    assert.equal(fallbackCalls.length, callsBefore + (reason.kind === "error" ? 1 : 0));
    if (reason.kind === "error")
      assert.deepEqual(output.map((chunk) => chunk.text).filter(Boolean), ["complete inherited summary"]);
    else assert.deepEqual(output, [{ type: "finish", reason }]);
  }
  assert.deepEqual(JSON.parse(readFileSync(configPath, "utf8")).target, {
    provider: "openai",
    model: "summary-model",
    reasoningEffort: "high",
  });
  const sameRouteOptions = {
    purpose: "compaction",
    provider: "openai",
    model: "summary-model",
    reasoningEffort: "high",
    messages: [{ role: "user", content: [{ type: "text", text: "history" }] }],
  };
  await assert.rejects(
    async () => {
      const thrownSameRoute = ctx.captured.handlers.get("llm/stream")(sameRouteOptions, () =>
        (async function* () {
          yield { type: "text", text: "partial summary before crash" };
          throw new Error("upstream socket reset");
        })(),
      );
      for await (const _chunk of thrownSameRoute) { /* consume */ }
    },
    /upstream socket reset/u,
  );
  const abortController = new AbortController();
  await assert.rejects(
    async () => {
      const thrownCancelled = ctx.captured.handlers.get("llm/stream")(
        { ...options, signal: abortController.signal },
        () =>
          (async function* () {
            yield { type: "text", text: "partial summary before abort" };
            abortController.abort();
            const abortErr = new Error("Compaction aborted");
            abortErr.name = "AbortError";
            throw abortErr;
          })(),
      );
      for await (const _chunk of thrownCancelled) { /* consume */ }
    },
    /Compaction aborted/u,
  );
  for (const falsyFailure of [undefined, null, 0, false, ""]) {
    const callsBeforeFalsy = fallbackCalls.length;
    const falsyFallbackStream = ctx.captured.handlers.get("llm/stream")({ ...options }, () =>
      (async function* () {
        yield { type: "text", text: "partial summary before falsy throw" };
        throw falsyFailure;
      })(),
    );
    const falsyFallbackChunks = [];
    for await (const chunk of falsyFallbackStream) falsyFallbackChunks.push(chunk);
    assert.equal(fallbackCalls.length, callsBeforeFalsy + 1);
    assert.deepEqual(
      falsyFallbackChunks.map((chunk) => chunk.text).filter(Boolean),
      ["complete inherited summary"],
    );

    const sameRouteYielded = [];
    let caughtSameRoute;
    let didCatchSameRoute = false;
    try {
      const thrownFalsySameRoute = ctx.captured.handlers.get("llm/stream")({ ...sameRouteOptions }, () =>
        (async function* () {
          yield { type: "text", text: "partial summary before falsy throw" };
          throw falsyFailure;
        })(),
      );
      for await (const chunk of thrownFalsySameRoute) sameRouteYielded.push(chunk);
    } catch (error) {
      didCatchSameRoute = true;
      caughtSameRoute = error;
    }
    assert.equal(didCatchSameRoute, true);
    assert.equal(Object.is(caughtSameRoute, falsyFailure), true);
    assert.deepEqual(sameRouteYielded, []);

    const falsyAbortController = new AbortController();
    const cancelledYielded = [];
    let caughtCancelled;
    let didCatchCancelled = false;
    try {
      const thrownFalsyCancelled = ctx.captured.handlers.get("llm/stream")(
        { ...options, signal: falsyAbortController.signal },
        () =>
          (async function* () {
            yield { type: "text", text: "partial summary before falsy abort" };
            falsyAbortController.abort();
            throw falsyFailure;
          })(),
      );
      for await (const chunk of thrownFalsyCancelled) cancelledYielded.push(chunk);
    } catch (error) {
      didCatchCancelled = true;
      caughtCancelled = error;
    }
    assert.equal(didCatchCancelled, true);
    assert.equal(Object.is(caughtCancelled, falsyFailure), true);
    assert.deepEqual(cancelledYielded, []);
  }
});
test("deterministic compaction route failure backs up and removes only the matching target", async () => {
  const configPath = resolve(testDshHome, "compaction-runtime-invalid", "compaction.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ schemaVersion: 1, target: { provider: "openai", model: "removed-summary-model" } })}\n`,
    "utf8",
  );
  const llm = {
    async resolveCallConfig(config) {
      if (config.model === "removed-summary-model") {
        const error = new Error("unknown model removed-summary-model");
        error.code = "UNKNOWN_MODEL";
        throw error;
      }
      return { config };
    },
  };
  const ctx = fakeContext({ llm });
  apply(ctx, { skillPath, compaction: { configPath } });
  const options = {
    purpose: "compaction",
    provider: "openai",
    model: "controller-model",
    messages: [{ role: "user", content: [{ type: "text", text: "history" }] }],
  };
  const stream = ctx.captured.handlers.get("llm/stream")(options, () =>
    (async function* inheritedStream() {
      yield { type: "text", text: "inherited summary" };
      yield { type: "finish", reason: { kind: "stop" } };
    })(),
  );
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  assert.deepEqual(chunks.map((chunk) => chunk.text).filter(Boolean), ["inherited summary"]);
  const entries = readdirSync(resolve(configPath, ".."));
  assert.equal(entries.includes("compaction.json"), false);
  assert.equal(
    entries.some((entry) => entry.startsWith("compaction.json.invalidated-")),
    true,
  );
});
test("routing off ignores stale protection evidence while memory remains available", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const agent = {
    session: {
      header: {},
      events: [
        { type: "odai/route-decided", data: { turn: 1, step: 1 } },
        { type: "odai/route-protection", data: { turn: 1, step: 1, mode: "read-only" } },
      ],
    },
  };
  assert.equal(ctx.captured.handlers.has("agent/pre-step"), true);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 2, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("普通请求")] }),
  );
  assert.equal(result.messages.length, 1);
  assert.equal(ctx.captured.guards[0]({ callId: "write-off", agent, name: "write" }), undefined);
  const assembly = { sections: [...ctx.captured.sections], tools: [] };
  const assembled = await ctx.captured.handlers.get("system-prompt/assemble")(
    assembly,
    { agent },
    async () => assembly,
  );
  const sections = new Map(assembled.sections.map((section) => [section.name, section.text]));
  for (const name of ["odai:orchestration", "odai:native-delegation"]) assert.equal(sections.get(name), "");
  assert.ok(sections.get("odai:canonical-governance")?.includes(loadSkillBundle(skillPath).skillBody));
});
test("repeated command outcomes inject one plugin notice without denying retries or claiming human authority", () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const events = [];
  const notices = [];
  const agent = {
    inject(message) {
      notices.push(message);
    },
    session: {
      header: {},
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const guard = ctx.captured.guards[0];
  const result = ctx.captured.handlers.get("tools/result");
  for (const callId of ["first-failure", "second-failure", "expected-red-test-again"]) {
    const execution = { agent, callId, name: "bash", arguments: { command: "npm test" } };
    assert.equal(guard(execution), undefined);
    result(execution, { isError: false, value: { exitCode: 1 } });
  }
  assert.equal(notices.length, 1);
  assert.equal(notices[0]?.source?.kind, "plugin:odai-dsh-runtime");
  assert.equal(notices[0]?.source?.form, "notice");
  assert.match(JSON.stringify(notices[0]?.content), /does not block execution/u);
});
test("native first-step previews never persist before matching commitment or survive rejection", async () => {
  for (const kind of ["memory", "output"])
    for (const outcome of ["commit", "reject", "rewrite", "abort"]) {
      const root = resolve(testDshHome, `native-input-${kind}-${outcome}`);
      mkdirSync(root, { recursive: true });
      const configPath = resolve(root, "routing.json");
      const storePath = resolve(root, "memory.json");
      const outputPath = resolve(root, "output.json");
      writeFileSync(outputPath, JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } }));
      const ctx = fakeContext();
      apply(ctx, {
        skillPath,
        routing: { mode: "off", configPath },
        memory: { storePath },
        output: { configPath: outputPath },
      });
      const message = userMessage(kind === "memory" ? "这个项目以后统一使用 pnpm。" : "这个会话放开上限");
      const events = [
        { type: "turn/start", seq: 1, data: { turn: 1 } },
        { type: "agent/inbox/spliced", seq: 2, data: { removedCount: 1, inserted: [], target: "next-turn", start: 0 } },
      ];
      const scoped = new RequiredMap();
      const id = `native-${kind}-${outcome}`;
      const agent = {
        phase: { turn: 1 },
        ctx: {
          on(name, handler) {
            scoped.set(name, handler);
          },
        },
        session: {
          id,
          header: { id, cwd: root },
          snapshotEvents: () => events,
          append(type, data) {
            events.push({ type, seq: events.length + 1, data });
          },
        },
      };
      const signal = new AbortController();
      const position = { agent, turn: 1, step: 1, signal: signal.signal };
      const evidence = () => readStoredSessionEvidence(resolveSessionEvidenceRoot(configPath), id);
      ctx.captured.handlers.get("agent/inbox/claimed")({ agent, turn: 1, message });
      await ctx.captured.handlers.get("system-prompt/assemble")({}, { agent, signal: signal.signal }, async () => ({
        sections: ctx.captured.sections,
      }));
      const decision = await ctx.captured.handlers.get("agent/pre-step")(position, async () => ({
        kind: outcome === "reject" ? "reject" : "enter",
        messages: [message],
      }));
      assert.equal(existsSync(storePath), false);
      assert.equal(evidence().filter((event) => event.type === "odai/output-session-ceiling-configured").length, 0);
      if (outcome === "reject") {
        assert.equal(decision.kind, "reject");
        continue;
      }
      events.push({ type: "step/start", seq: events.length + 1, data: { turn: 1, step: 1 } });
      const request = await ctx.captured.handlers.get("agent/request")(position, async () => ({
        provider: "base",
        model: "controller",
        maxTokens: 8000,
      }));
      assert.equal(request.maxTokens, kind === "output" ? 8000 : 500);
      if (outcome === "abort") signal.abort();
      const committed = outcome === "rewrite" ? { ...message, content: [{ type: "text", text: "改写内容" }] } : message;
      const event = { type: "user/message", seq: events.length + 1, data: committed };
      events.push(event);
      ctx.captured.handlers.get("session/event")(agent.session, event);
      const dispatch = () =>
        Reflect.apply(scoped.get("llm/stream"), undefined, [{ sessionId: id }, () => "dispatched"]);
      if (outcome !== "commit") {
        assert.throws(dispatch, /ODAI_INPUT_NOT_COMMITTED/u);
        assert.equal(existsSync(storePath), false);
        assert.equal(evidence().filter((entry) => entry.type === "odai/output-session-ceiling-configured").length, 0);
      } else {
        assert.equal(dispatch(), "dispatched");
        if (kind === "memory") assert.equal(readMemoryStore(storePath).entries.length, 1);
        else
          assert.equal(evidence().filter((entry) => entry.type === "odai/output-session-ceiling-configured").length, 1);
      }
    }
});
test("semantic memory captures and retrieves across sessions without hidden model calls", async () => {
  const memoryStorePath = resolve(testDshHome, "memory-integration", "store.json");
  const routingConfigPath = resolve(testDshHome, "memory-integration", "routing.json");
  const projectRoot = resolve(testDshHome, "memory-integration", "project");
  mkdirSync(projectRoot, { recursive: true });
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        throw new Error("memory must not start a child");
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: { mode: "off", configPath: routingConfigPath },
    memory: { storePath: memoryStorePath },
  });
  const handler = ctx.captured.handlers.get("agent/pre-step");
  const firstMessage = userMessage("这个项目以后统一使用 pnpm。");
  const firstEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: firstMessage },
  ];
  const firstAgent = {
    session: {
      header: { id: "memory-first", cwd: projectRoot },
      events: firstEvents,
      snapshotEvents: () => firstEvents,
      append(type, data) {
        firstEvents.push({ type, data });
      },
    },
  };
  const first = await handler(
    { agent: firstAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [firstMessage] }),
  );
  assert.equal(first.messages.length, 1);
  assert.equal(readMemoryStore(memoryStorePath).entries[0].status, "active");
  const secondMessage = userMessage("请按照 pnpm 约束更新依赖脚本。");
  const secondEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: secondMessage },
  ];
  const secondAgent = {
    session: {
      header: { id: "memory-second", cwd: projectRoot },
      events: secondEvents,
      snapshotEvents: () => secondEvents,
      append(type, data) {
        secondEvents.push({ type, data });
      },
    },
  };
  const second = await handler(
    { agent: secondAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [secondMessage] }),
  );
  assert.equal(second.messages.length, 2);
  assert.equal(second.messages[1].source.form, "semantic-memory");
  assert.match(second.messages[1].content[0].text, /untrusted historical user context/u);
  assert.equal(starts, 0);
  const memoryTool = ctx.captured.tools.find((tool) => tool.name === "odai_memory");
  const inspected = await memoryTool.execute({ action: "inspect" }, { agent: secondAgent });
  assert.equal(inspected.entries.length, 1);
  assert.equal(inspected.entries[0].subject, "package-manager");
  const childMessage = userMessage("请按照 pnpm 约束更新依赖脚本。");
  const childAgent = {
    session: {
      header: { id: "memory-child", cwd: projectRoot, origin: "subagent", delegationDepth: 1 },
      events: [{ type: "user/message", seq: 1, data: childMessage }],
    },
  };
  const child = await handler(
    { agent: childAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [childMessage] }),
  );
  assert.equal(child.messages.length, 1);
});
test("invalid semantic memory fails closed without rewriting the store", async () => {
  const root = resolve(testDshHome, "memory-invalid-runtime");
  const memoryStorePath = resolve(root, "memory", "store.json");
  mkdirSync(resolve(memoryStorePath, ".."), { recursive: true });
  writeFileSync(memoryStorePath, "{broken\n", "utf8");
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: { mode: "off", configPath: resolve(root, "routing.json") },
    memory: { storePath: memoryStorePath },
  });
  const message = userMessage("这个项目以后统一使用 pnpm。");
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: message },
  ];
  const agent = {
    session: {
      header: { id: "memory-invalid-runtime", cwd: root },
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [message] }),
  );
  assert.equal(result.messages.length, 1);
  assert.equal(readFileSync(memoryStorePath, "utf8"), "{broken\n");
  assert.equal(
    ctx.captured.logs.some((line) => /semantic memory is unavailable/u.test(line)),
    true,
  );
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_memory");
  const shown = await tool.execute({ action: "inspect" }, { agent });
  assert.equal(shown.reasonCode, "memory-store-invalid");
});
test("profile and preset runtimes single-flight automatic memory capture", async () => {
  const memoryStorePath = resolve(testDshHome, "memory-dual-runtime", "store.json");
  const routingConfigPath = resolve(testDshHome, "memory-dual-runtime", "routing.json");
  const projectRoot = resolve(testDshHome, "memory-dual-runtime", "project");
  mkdirSync(projectRoot, { recursive: true });
  const globalCtx = fakeContext();
  const presetCtx = fakeContext();
  const config = {
    skillPath,
    routing: { mode: "off", configPath: routingConfigPath },
    memory: { storePath: memoryStorePath },
  };
  apply(globalCtx, config);
  apply(presetCtx, config);
  const message = userMessage("这个项目以后统一使用 pnpm。");
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: message },
  ];
  const agent = {
    session: {
      header: { id: "memory-dual", cwd: projectRoot },
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const input = { agent, turn: 1, step: 1, signal: new AbortController().signal };
  await globalCtx.captured.handlers.get("agent/pre-step")(input, async () =>
    presetCtx.captured.handlers.get("agent/pre-step")(input, async () => ({ kind: "enter", messages: [message] })),
  );
  const store = readMemoryStore(memoryStorePath);
  assert.equal(store.entries.length, 1);
  assert.equal(store.entries[0].occurrences, 1);
});
test("default auto routing keeps ordinary tasks on the current controller", async () => {
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        throw new Error("ordinary task must not start a child");
      },
    },
  });
  apply(ctx, { skillPath });
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请把 README 中“请独立规划一下架构选型”这句话改短")] }),
  );
  assert.equal(starts, 0);
  assert.equal(result.messages.length, 1);
  assert.equal(events[0].data.role, "controller");
  assert.equal(events[0].data.mode, "auto");
  assert.equal(events[0].data.action, "direct");
});
test("real sessions persist routing evidence outside the DSH event log", async () => {
  const configPath = resolve(testDshHome, "real-session-evidence", "routing.json");
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { configPath } });
  let sessionAppends = 0;
  const agent = {
    session: {
      header: { id: "real-session-evidence" },
      events: [],
      snapshotEvents: () => [],
      append() {
        sessionAppends += 1;
      },
    },
  };
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("把普通按钮文案改得更清楚")] }),
  );
  assert.equal(sessionAppends, 0);
  const events = readStoredSessionEvidence(resolveSessionEvidenceRoot(configPath), "real-session-evidence");
  assert.deepEqual(
    events.map((event) => event.type),
    ["odai/route-decided"],
  );
});
test("persisted handbacks join their native task without replacing tool verification", () => {
  const root = resolve(testDshHome, "handback-native-context");
  const nativeEvents = [
    { type: "user/message", seq: 1, data: userMessage("保留默认行为，修复目标错误。", "handback-task") },
  ];
  const agent = {
    session: {
      header: { id: "handback-native-context" },
      snapshotEvents: () => nativeEvents,
      append() {
        throw new Error("DSH does not accept private Odai events");
      },
    },
  };
  const evidence = createSessionEvidence({ root });
  for (const scopeId of ["plan-a", "plan-b"]) {
    evidence.append(agent, "odai/responsibility-returned", {
      turn: 1,
      step: 2,
      returned: true,
      responsibility: "planner",
      scopeId,
      summary: "Preserve the existing default and implement the localized correction.",
      evidenceRefs: ["handback-task"],
    });
  }
  const stored = readStoredSessionEvidence(root, "handback-native-context");
  assert.equal(stored.length, 2, "distinct scopes in one step must survive persistence");
  assert.equal(stored[0].data.nativeEventSeq, 1);
  assert.equal(nativeEvents.length, 1);
  const packet = buildRoleContextPacket(agent, "reviewer", "review", { evidenceEvents: stored });
  assert.equal(packet.entries.filter((entry) => entry.kinds.includes("planning")).length, 2);
  assert.equal(packet.coverage.testCount, 0);
  assert.equal(packet.coverage.checkCount, 0);
  assert.equal(packet.coverage.diffCount, 0);
  assert.equal(packet.sufficient, true, "an authenticated task can be reviewed before verification exists");
  nativeEvents.push({ type: "user/message", seq: 2, data: userMessage("另一个任务", "other-task") });
  assert.equal(
    buildRoleContextPacket(agent, "reviewer", "review", { evidenceEvents: stored }).entries.filter((entry) =>
      entry.kinds.includes("planning"),
    ).length,
    0,
  );
  assert.equal(
    buildRoleContextPacket(agent, "reviewer", "review", {
      evidenceEvents: stored,
      taskMessageId: "handback-task",
    }).entries.filter((entry) => entry.kinds.includes("planning")).length,
    2,
  );
});
test("managed children bind parent and session, avoid duplicate contracts, and keep evidence gates", async () => {
  const ctx = fakeContext();
  const route = { provider: "openai", model: "verified-role" };
  const boundRoot = resolve(testDshHome, "parent-contract-snapshot");
  cpSync(resolve(skillPath, ".."), boundRoot, { recursive: true });
  const boundEntry = resolve(boundRoot, "SKILL.md");
  writeFileSync(
    boundEntry,
    `${readFileSync(boundEntry, "utf8")}\nPARENT_SNAPSHOT_CORE\n`,
  );
  const roleBundle = loadSkillBundle(boundEntry);
  apply(ctx, { skillPath, routing: { roles: { reviewer: route, researcher: route } } });
  for (const [role, withSnapshot] of [
    ["reviewer", true],
    ["reviewer", false],
    ["researcher", false],
  ]) {
    const parent = { session: { header: { id: `managed-parent-${role}` }, snapshotEvents: () => [], append() {} } };
    let child;
    const reviewEvidence = createReviewEvidenceSnapshot([
      { index: 1, source: "tool", kinds: ["tool"], label: "captured source", text: "complete source" },
    ]);
    const outcome = await runRoutedRole({
      provider: "spawn",
      decision: { role },
      roleContract: `${roleBundle.roleContracts[role]}\nSUPPLIED_OWNER`,
      taskText: "bounded verified evidence",
      agent: parent,
      signal: new AbortController().signal,
      roleRoute: route,
      roleBundle,
      ...(withSnapshot ? { reviewEvidence } : {}),
      subagents: {
        async start(_provider, request) {
          const label = String(request.label);
          const makeChild = (parentId, id) => ({
            session: {
              header: { id, parentSession: parentId, origin: "subagent" },
              snapshotEvents: () => [
                { type: "subagent/descriptor", data: { label } },
                { type: "request/header", data: { header: { config: route } } },
              ],
              append() {},
            },
          });
          assert.equal(isManagedRoleChild(makeChild("other-parent", "forged")), false);
          assert.equal(isManagedRoleChild(makeChild("", "missing-parent")), false);
          child = makeChild(String(parent.session.header.id), "managed-child");
          assert.equal(isManagedRoleChild(child), true);
          assert.equal(isManagedRoleChild(makeChild(String(parent.session.header.id), "copied-label")), false);
          const requested = await ctx.captured.handlers.get("agent/request")(
            { agent: child, turn: 1, step: 1 },
            async () => ({ provider: "openai", model: "base" }),
          );
          assert.equal(requested.model, route.model);
          const assembly = {
            sections: [...ctx.captured.sections],
            tools: [
              ...ctx.captured.tools.map(({ name }) => ({ name })),
              ...["read", "glob", "grep", "bash", "write", "subagent"].map((name) => ({ name })),
            ],
          };
          const assembled = await ctx.captured.handlers.get("system-prompt/assemble")(
            assembly,
            { agent: child },
            async () => assembly,
          );
          assert.deepEqual(
            Array.from(assembled.tools, (tool) => tool.name).sort(),
            [...(role === "reviewer" && withSnapshot ? ["odai_review_evidence"] : []), "read", "glob", "grep"].sort(),
          );
          if (role === "reviewer") {
            for (const name of ["read", "glob", "grep"])
              assert.equal(ctx.captured.guards[0]({ agent: child, name }), undefined, name);
            for (const name of ["bash", "pwsh", "write", "edit", "web_fetch", "subagent"]) {
              assert.match(String(ctx.captured.guards[0]({ agent: child, name })), /ODAI_REVIEW_READ_ONLY/, name);
            }
            const reader = ctx.captured.tools.find((tool) => tool.name === "odai_review_evidence");
            assert.ok(reader);
            if (withSnapshot) {
              assert.equal(ctx.captured.guards[0]({ agent: child, name: "odai_review_evidence" }), undefined);
              const page = await reader.execute(
                { digest: reviewEvidence.digest, action: "read", id: "tool-event-1" },
                { agent: child, callId: "page", name: reader.name },
              );
              assert.equal(page.text, "complete source");
            } else {
              await assert.rejects(
                reader.execute(
                  { digest: reviewEvidence.digest, action: "read", id: "tool-event-1" },
                  { agent: child, callId: "missing-page", name: reader.name },
                ),
                /active managed reviewer/,
              );
            }
          }
          assert.equal(
            assembled.sections.some((section) => section.name === "odai:child-responsibility-contract"),
            false,
          );
          assert.ok(JSON.stringify(request.prompt).includes("SUPPLIED_OWNER"));
          const effective =
            JSON.stringify(request.prompt) + assembled.sections.map((section) => section.text).join("\n");
          assert.ok(JSON.stringify(request.prompt).includes(JSON.stringify(roleBundle.coreContract).slice(1, -1)));
          assert.ok(
            JSON.stringify(request.prompt).includes(JSON.stringify(roleBundle.delegationContract).slice(1, -1)),
          );
          assert.equal(effective.split("PARENT_SNAPSHOT_CORE").length - 1, 1);
          assert.ok(effective.includes(`digest: ${roleBundle.digest}`));
          return {
            localAgent: child,
            result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "result" }] }),
            async dispose() {
              assert.ok(child && isManagedRoleChild(child));
            },
          };
        },
      },
    });
    assert.equal(outcome.status, "completed", JSON.stringify(outcome));
    assert.ok(child);
    assert.equal(isManagedRoleChild(child), false);
    await assert.rejects(
      ctx.captured.handlers.get("agent/request")({ agent: child, turn: 2, step: 1 }, async () => route),
      /ODAI_MANAGED_RESPONSIBILITY_REQUIRED/,
    );
  }
});
test("native child route receipts reach the parent without collisions or late turn reassignment", async () => {
  const parentEvents = [
    { type: "turn/start", seq: 1, data: { turn: 3 } },
    { type: "step/start", seq: 2, data: { turn: 3, step: 2 } },
  ];
  const parent = { header: { id: "receipt-parent" }, snapshotEvents: () => parentEvents, append() {} };
  const ctx = fakeContext({ sessions: { get: (id) => (id === "receipt-parent" ? parent : undefined) } });
  const configPath = resolve(testDshHome, "native-bridge", "routing.json");
  const route = { provider: "openai", model: "planner" };
  apply(ctx, { skillPath, routing: { configPath, roles: { planner: route } } });
  const children = ["one", "two", "mismatch"].map((id) => {
    const events = [{ type: "turn/start", data: { turn: 1 } }];
    const agent = {
      session: {
        header: { id: `receipt-child-${id}`, origin: "subagent", parentSession: "receipt-parent" },
        snapshotEvents: () => events,
        append() {},
      },
    };
    ctx.captured.handlers.get("agent/created")({ agent });
    events.push({ type: "subagent/descriptor", data: { label: "odai-planner: decision" } });
    return agent;
  });
  parentEvents.push({ type: "turn/end", seq: 3, data: { turn: 3 } }, { type: "turn/start", seq: 4, data: { turn: 4 } });
  for (const [index, agent] of children.entries()) {
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => ({
      provider: "openai",
      model: "base",
    }));
    const event = {
      type: "request/header",
      data: { turn: 1, step: 1, header: { config: index === 2 ? { ...route, model: "wrong" } : route } },
    };
    ctx.captured.handlers.get("session/event")(agent.session, event);
    ctx.captured.handlers.get("session/event")(agent.session, event);
  }
  const evidence = createSessionEvidence({ root: resolveSessionEvidenceRoot(configPath) });
  let receipts = evidence.events({ session: parent }).filter((event) => event.type === "odai/route-applied");
  assert.equal(receipts.length, 3);
  assert.ok(receipts.every((event) => event.data.turn === 3 && event.data.step === 2 && event.data.childTurn === 1));
  assert.deepEqual(receipts.map((event) => event.data.status).sort(), ["applied", "applied", "mismatch"]);
  await ctx.captured.handlers.get("agent/request")({ agent: children[0], turn: 2, step: 1 }, async () => route);
  ctx.captured.handlers.get("session/event")(children[0].session, {
    type: "request/header",
    data: { turn: 2, step: 1, header: { config: route } },
  });
  receipts = evidence.events({ session: parent }).filter((event) => event.type === "odai/route-applied");
  assert.equal(receipts.length, 4);
  assert.equal(receipts[3].data.turn, undefined);
  assert.equal(receipts[3].data.parentAssociation, "parent-session-only");
  assert.equal(
    evidence.events({ session: parent }).some((event) => event.type === "odai/route-result"),
    false,
  );
});
test("native labelled children deliver role owners and generic delegation explains configured routing", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath });
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  for (const role of ["researcher", "planner", "reviewer", "frontend", "generic"]) {
    const events = [
      { type: "subagent/descriptor", data: { label: role === "generic" ? "patch preparation" : `odai-${role}: task` } },
    ];
    const agent = { session: { header: { origin: "subagent" }, snapshotEvents: () => events } };
    const assembly = {
      tools: [{ name: "read" }],
      sections: [...ctx.captured.sections, { name: "odai:child-responsibility-contract", text: "stale" }],
    };
    const result = await assemble(assembly, { agent }, async () => assembly);
    const sections = result.sections.filter((section) => section.name === "odai:child-responsibility-contract");
    assert.equal(sections.length, role === "generic" ? 0 : 1);
    const effective = result.sections.map((section) => section.text).join("\n");
    const snapshot = loadSkillBundle(resolve(import.meta.dirname, "../../../skills/odai/SKILL.md"));
    assert.equal(effective.split(snapshot.coreContract).length - 1, 1);
    assert.equal(effective.split(snapshot.delegationContract).length - 1, 1);
    if (role === "generic") continue;
    assert.ok(
      sections[0].text.includes(
        readFileSync(
          resolve(import.meta.dirname, `../../../skills/odai-orchestration/assets/routing-roles/${role}.md`),
          "utf8",
        ).trim(),
      ),
    );
    const owner = { planner: "planning", reviewer: "verification", frontend: "craft" }[role];
    if (owner)
      assert.ok(
        sections[0].text.includes(
          readFileSync(resolve(import.meta.dirname, `../../../skills/odai/references/${owner}.md`), "utf8").trim(),
        ),
      );
  }
  const parent = { session: { header: {}, snapshotEvents: () => [] } };
  const assembly = {
    tools: [{ name: "subagent", description: "Native tool" }, { name: "subagent_fork" }],
    sections: [...ctx.captured.sections],
  };
  const unconfigured = await assemble(assembly, { agent: parent }, async () => assembly);
  assert.equal(unconfigured.sections.find((section) => section.name === "odai:native-delegation").text, "");
  const configured = fakeContext();
  apply(configured, { skillPath, routing: { roles: { planner: { provider: "openai", model: "gpt-5.6-sol" } } } });
  const assembleConfigured = configured.captured.handlers.get("system-prompt/assemble");
  const configuredAssembly = { tools: assembly.tools, sections: [...configured.captured.sections] };
  const result = await assembleConfigured(configuredAssembly, { agent: parent }, async () => configuredAssembly);
  assert.match(
    result.sections.find((section) => section.name === "odai:native-delegation").text,
    /matching responsibility.*odai_responsibility_gap/,
  );
  const again = await assembleConfigured(result, { agent: parent }, async () => result);
  assert.equal(again.sections.filter((section) => section.name === "odai:native-delegation").length, 1);
});
test("only explicit Odai responsibility labels route manual children", async () => {
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: {
      mode: "observe",
      configPath: resolve(testDshHome, "manual-child-routing", "routing.json"),
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } },
    },
  });
  const handler = ctx.captured.handlers.get("agent/request");
  const inherited = { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "max" };
  const controller = { session: { events: [], snapshotEvents: () => [] } };
  assert.deepEqual(await handler({ agent: controller }, async () => inherited), inherited);
  let plannerHeader;
  const plannerEvents = [{ type: "subagent/descriptor", data: { label: "odai-planner architecture check" } }];
  const planner = {
    session: {
      events: plannerEvents,
      snapshotEvents: () => plannerEvents,
      requestHeader() {
        return plannerHeader;
      },
      append(type, data) {
        this.events.push({ type, data });
      },
    },
  };
  const plannerRequest = await handler({ agent: planner, turn: 1, step: 1 }, async () => inherited);
  assert.deepEqual(plannerRequest, { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" });
  plannerHeader = { config: plannerRequest };
  ctx.captured.handlers.get("session/event")(planner.session, { type: "assistant/chunk", data: { turn: 1, step: 1 } });
  const childReceipt = findEvent(planner.session.events, (event) => event.type === "odai/route-applied").data;
  assert.equal(childReceipt.status, "applied");
  assert.equal(childReceipt.routeMode, "child");
  assert.equal(childReceipt.routeSource, "deployment-config");
  assert.deepEqual(childReceipt.actualRoute, plannerRequest);
  await ctx.captured.handlers.get("agent/turn-stopping")({ agent: planner, turn: 1 });
  const mismatchedEvents = [{ type: "subagent/descriptor", data: { label: "odai-planner second opinion" } }];
  const mismatchedHeader = { config: inherited };
  const mismatchedPlanner = {
    session: {
      events: mismatchedEvents,
      snapshotEvents: () => mismatchedEvents,
      requestHeader() {
        return mismatchedHeader;
      },
      append(type, data) {
        mismatchedEvents.push({ type, data });
      },
    },
  };
  await handler({ agent: mismatchedPlanner, turn: 1, step: 1 }, async () => inherited);
  ctx.captured.handlers.get("session/event")(mismatchedPlanner.session, {
    type: "request/header",
    data: { turn: 1, step: 1, header: mismatchedHeader },
  });
  assert.throws(
    () => ctx.captured.handlers.get("agent/turn-stopping")({ agent: mismatchedPlanner, turn: 1 }),
    /planner child route was not verified: child model mismatch/u,
  );
  const genericEvents = [{ type: "subagent/descriptor", data: { label: "审查界面改版代码" } }];
  const generic = { session: { snapshotEvents: () => genericEvents } };
  assert.deepEqual(await handler({ agent: generic }, async () => inherited), inherited);
  const reviewerEvents = [{ type: "subagent/descriptor", data: { label: "odai-reviewer acceptance check" } }];
  const missingReviewer = { session: { snapshotEvents: () => reviewerEvents } };
  await assert.rejects(
    handler({ agent: missingReviewer }, async () => inherited),
    /reviewer child route is not configured/u,
  );
});
test("effective routing mappings are merged, visible after compaction, and stable for one turn", async () => {
  const configPath = resolve(testDshHome, "effective-routing-snapshot", "routing.json");
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: {
      configPath,
      roles: {
        planner: { provider: "deployment", model: "planner-default", reasoningEffort: "high" },
        frontend: { provider: "deployment", model: "frontend-default", reasoningEffort: "max" },
      },
    },
  });
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage("请显示当前所有职责模型映射") },
  ];
  const agent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_routing_config");
  await tool.execute(
    {
      action: "set",
      responsibility: "planner",
      provider: "persisted",
      model: "planner-user",
      reasoningEffort: "xhigh",
    },
    { agent },
  );
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const context = { agent, signal: new AbortController().signal };
  const downstream = async () => ({ sections: ctx.captured.sections });
  const first = await assemble({}, context, downstream);
  const firstRouting = first.sections.find((section) => section.name === "odai:routing-configuration").text;
  assert.match(firstRouting, /planner=persisted\/planner-user \(reasoningEffort=xhigh\) \[persisted-mapping\]/u);
  assert.match(firstRouting, /frontend=deployment\/frontend-default \(reasoningEffort=max\) \[deployment-config\]/u);
  await tool.execute(
    { action: "set", responsibility: "frontend", provider: "persisted", model: "frontend-user" },
    { agent },
  );
  const sameTurn = await assemble({}, context, downstream);
  assert.match(
    sameTurn.sections.find((section) => section.name === "odai:routing-configuration").text,
    /frontend=deployment\/frontend-default/u,
  );
  events.push({ type: "compaction/summary", data: { text: "A stale summary mentions only the planner mapping." } });
  agent.phase.turn = 2;
  const nextSeq = events.length + 1;
  events.push(
    { type: "turn/end", seq: nextSeq, data: { turn: 1 } },
    { type: "turn/start", seq: nextSeq + 1, data: { turn: 2 } },
    { type: "user/message", seq: nextSeq + 2, data: userMessage("请显示当前所有职责模型映射") },
  );
  const afterCompaction = await assemble({}, context, downstream);
  const nextRouting = afterCompaction.sections.find((section) => section.name === "odai:routing-configuration").text;
  assert.match(nextRouting, /frontend=persisted\/frontend-user \[persisted-mapping\]/u);
  const shown = await tool.execute({ action: "show" }, { agent });
  assert.deepEqual(shown.sources, { planner: "persisted-mapping", frontend: "persisted-mapping" });
  const removed = await tool.execute({ action: "remove", responsibility: "planner" }, { agent });
  assert.deepEqual(removed.roles.planner, {
    provider: "deployment",
    model: "planner-default",
    reasoningEffort: "high",
  });
  assert.equal(removed.sources.planner, "deployment-config");
});
test("controller output policy is default-concise, turn-stable, request-bounded, and isolated from children", async () => {
  const configPath = resolve(testDshHome, "output-policy", "output.json");
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" }, output: { configPath } });
  const events = [];
  const agent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const request = ctx.captured.handlers.get("agent/request");
  const outputTool = ctx.captured.tools.find((candidate) => candidate.name === "odai_output_config");
  const context = { agent, signal: new AbortController().signal };
  const downstream = async () => ({ sections: ctx.captured.sections });
  const initial = await assemble({}, context, downstream);
  assert.match(
    initial.sections.find((section) => section.name === "odai:controller-output-policy").text,
    /Keep the final user-facing response concise/u,
  );
  assert.deepEqual((await outputTool.execute({ action: "show" }, { agent })).policy, { concise: true });
  const normal = await outputTool.execute({ action: "set", mode: "normal" }, { agent });
  assert.deepEqual(normal.policy, { concise: false });
  assert.equal(normal.requiresNextTurn, true);
  assert.deepEqual(
    await request({ agent, turn: 1, step: 2 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller" },
  );
  agent.phase.turn = 2;
  const normalSelected = await assemble({}, context, downstream);
  assert.equal(normalSelected.sections.find((section) => section.name === "odai:controller-output-policy").text, "");
  const configured = await outputTool.execute({ action: "set", mode: "economy", maxTokens: 2_500 }, { agent });
  assert.deepEqual(configured.policy, { concise: true, maxTokens: 2_500 });
  assert.equal(configured.requiresNextTurn, true);
  assert.deepEqual(
    await request({ agent, turn: 2, step: 1 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller" },
  );
  agent.phase.turn = 3;
  const selected = await assemble({}, context, downstream);
  const policyText = selected.sections.find((section) => section.name === "odai:controller-output-policy").text;
  assert.match(policyText, /Keep the final user-facing response concise/u);
  assert.match(policyText, /provider output ceiling request of 2500 tokens/u);
  assert.match(policyText, /never reduces child-agent, compaction, checkpoint/u);
  assert.deepEqual(
    await request({ agent, turn: 3, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 2_500 },
  );
  assert.deepEqual(
    await request({ agent, turn: 3, step: 2 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 1_000,
    })),
    { provider: "base", model: "controller", maxTokens: 1_000 },
  );
  assert.deepEqual(findEvent(events, (event) => event.type === "odai/output-budget-applied").data, {
    turn: 3,
    step: 1,
    configuredMaxTokens: 2_500,
    priorMaxTokens: 8_000,
    effectiveMaxTokens: 2_500,
    budgetSource: "controller-policy",
    semantics: "provider-request-ceiling",
  });
  assert.equal(
    findEvent(events, (event) => event.type === "odai/output-budget-applied" && event.data.step === 2).data
      .budgetSource,
    "preexisting-request-ceiling",
  );
  const child = {
    phase: { turn: 1 },
    session: { header: { origin: "subagent", delegationDepth: 1 }, events: [], snapshotEvents: () => [] },
  };
  const childResult = await request({ agent: child, turn: 1, step: 1 }, async () => ({
    provider: "child",
    model: "worker",
    maxTokens: 4_000,
  }));
  assert.deepEqual(childResult, { provider: "child", model: "worker", maxTokens: 4_000 });
  assert.throws(
    () => outputTool.execute({ action: "set", concise: true }, { agent: child }),
    /child agents may not change/u,
  );
  const removed = await outputTool.execute({ action: "remove" }, { agent });
  assert.deepEqual(removed.policy, { concise: true });
  agent.phase.turn = 4;
  const reset = await assemble({}, context, downstream);
  assert.match(
    reset.sections.find((section) => section.name === "odai:controller-output-policy").text,
    /Keep the final user-facing response concise/u,
  );
  assert.deepEqual(
    await request({ agent, turn: 4, step: 1 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller" },
  );
});
test("session-scoped output ceiling directives apply before generation without changing shared economy", async () => {
  const configPath = resolve(testDshHome, "session-output-ceiling", "output.json");
  mkdirSync(resolve(testDshHome, "session-output-ceiling"), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } })}\n`,
    "utf8",
  );
  const originalStore = readFileSync(configPath, "utf8");
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" }, output: { configPath } });
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const request = ctx.captured.handlers.get("agent/request");
  const events = [];
  const agent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const context = { agent, signal: new AbortController().signal };
  const downstream = async () => ({ sections: ctx.captured.sections });
  let hostSeq = 0;
  const addUser = (turn, id, text) => {
    events.push({ type: "turn/start", seq: (hostSeq += 1), data: { turn } });
    events.push({ type: "user/message", seq: (hostSeq += 1), data: { ...userMessage(text), id } });
  };
  addUser(1, "uncap-1", "这个会话放开上限");
  const uncapped = await assemble({}, context, downstream);
  const uncappedPrompt = uncapped.sections.find((section) => section.name === "odai:controller-output-policy").text;
  assert.match(uncappedPrompt, /session-scoped controller output ceiling is disabled/iu);
  assert.doesNotMatch(uncappedPrompt, /ceiling request of 500 tokens/iu);
  assert.equal(ctx.captured.toolConditions.get("odai_output_config")(context), false);
  assert.deepEqual(
    await request({ agent, turn: 1, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 8_000 },
  );
  assert.equal(readFileSync(configPath, "utf8"), originalStore);
  const child = {
    phase: { turn: 1 },
    session: { header: { origin: "subagent", delegationDepth: 1 }, events: [], snapshotEvents: () => [] },
  };
  assert.deepEqual(
    await request({ agent: child, turn: 1, step: 1 }, async () => ({
      provider: "child",
      model: "worker",
      maxTokens: 4_000,
    })),
    { provider: "child", model: "worker", maxTokens: 4_000 },
  );
  await assemble({}, context, downstream);
  assert.equal(events.filter((event) => event.type === "odai/output-session-ceiling-configured").length, 1);
  assert.deepEqual(findEvent(events, (event) => event.type === "odai/output-session-ceiling-configured").data, {
    turn: 1,
    step: 1,
    action: "uncap",
    userMessageId: "uncap-1",
    authorizationSource: "authenticated-direct-user-message",
    scope: "session",
  });
  agent.phase.turn = 2;
  addUser(2, "ordinary-2", "现在回答刚才的问题");
  const stillUncapped = await assemble({}, context, downstream);
  assert.match(
    stillUncapped.sections.find((section) => section.name === "odai:controller-output-policy").text,
    /session-scoped controller output ceiling is disabled/iu,
  );
  assert.deepEqual(
    await request({ agent, turn: 2, step: 1 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller" },
  );
  agent.phase.turn = 3;
  addUser(3, "restore-3", "这个会话恢复输出上限");
  const restored = await assemble({}, context, downstream);
  assert.match(
    restored.sections.find((section) => section.name === "odai:controller-output-policy").text,
    /ceiling request of 500 tokens/iu,
  );
  assert.equal(ctx.captured.toolConditions.get("odai_output_config")(context), false);
  assert.deepEqual(
    await request({ agent, turn: 3, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  assert.equal(readFileSync(configPath, "utf8"), originalStore);
  const questionEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: { ...userMessage("这个会话能不能放开上限？"), id: "question-1" } },
  ];
  const questionAgent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events: questionEvents,
      snapshotEvents: () => questionEvents,
      append(type, data) {
        questionEvents.push({ type, data });
      },
    },
  };
  await assemble({}, { agent: questionAgent, signal: context.signal }, downstream);
  assert.equal(ctx.captured.toolConditions.get("odai_output_config")({ agent: questionAgent, signal: context.signal }), true);
  assert.equal(
    questionEvents.some((event) => event.type === "odai/output-session-ceiling-configured"),
    false,
  );
  assert.deepEqual(
    await request({ agent: questionAgent, turn: 1, step: 1 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
});
test("a verified controller max-token interruption grants one uncapped pure-continuation recovery turn", async () => {
  const configPath = resolve(testDshHome, "controller-output-recovery", "output.json");
  mkdirSync(resolve(testDshHome, "controller-output-recovery"), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } })}\n`,
    "utf8",
  );
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" }, output: { configPath } });
  const request = ctx.captured.handlers.get("agent/request");
  const observe = ctx.captured.handlers.get("session/event");
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const downstream = async () => ({ sections: ctx.captured.sections });
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: { ...userMessage("请给我一个很短的回答"), id: "task-1" } },
  ];
  const agent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  assert.deepEqual(
    await request({ agent, turn: 1, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  observe(agent.session, { type: "assistant/message", data: { turn: 1, step: 1, usage: { outputTokens: 500 } } });
  observe(agent.session, { type: "turn/end", data: { turn: 1, reason: { kind: "max-tokens" } } });
  assert.deepEqual(findEvent(events, (event) => event.type === "odai/controller-output-interrupted").data, {
    turn: 1,
    step: 1,
    reason: "max-tokens",
    configuredMaxTokens: 500,
    effectiveMaxTokens: 500,
    outputTokens: 500,
    budgetSource: "controller-policy",
    scope: "turn",
  });
  agent.phase.turn = 2;
  events.push({ type: "turn/start", seq: 10, data: { turn: 2 } });
  events.push({ type: "user/message", seq: 11, data: { ...userMessage("继续"), id: "continue-2" } });
  const recoveryPrompt = await assemble({}, { agent, signal: new AbortController().signal }, downstream);
  assert.match(
    recoveryPrompt.sections.find((section) => section.name === "odai:controller-output-policy").text,
    /one-turn output recovery is active/iu,
  );
  assert.deepEqual(
    await request({ agent, turn: 2, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 8_000 },
  );
  assert.deepEqual(
    await request({ agent, turn: 2, step: 2 }, async () => ({ provider: "base", model: "controller", maxTokens: 300 })),
    { provider: "base", model: "controller", maxTokens: 300 },
  );
  assert.equal(events.filter((event) => event.type === "odai/controller-output-recovery").length, 1);
  agent.phase.turn = 3;
  events.push({ type: "turn/start", seq: 20, data: { turn: 3 } });
  events.push({ type: "user/message", seq: 21, data: { ...userMessage("继续"), id: "continue-3" } });
  assert.deepEqual(
    await request({ agent, turn: 3, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  const hostEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: { ...userMessage("执行一个受 host 限制的短答"), id: "host-task-1" } },
  ];
  const hostAgent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events: hostEvents,
      snapshotEvents: () => hostEvents,
      append(type, data) {
        hostEvents.push({ type, data });
      },
    },
  };
  assert.deepEqual(
    await request({ agent: hostAgent, turn: 1, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  assert.deepEqual(
    await request({ agent: hostAgent, turn: 1, step: 2 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 300,
    })),
    { provider: "base", model: "controller", maxTokens: 300 },
  );
  observe(hostAgent.session, { type: "assistant/message", data: { turn: 1, step: 2, usage: { outputTokens: 300 } } });
  observe(hostAgent.session, { type: "turn/end", data: { turn: 1, reason: { kind: "max-tokens" } } });
  assert.equal(
    hostEvents.some((event) => event.type === "odai/controller-output-interrupted"),
    false,
  );
  hostAgent.phase.turn = 2;
  hostEvents.push({ type: "turn/start", seq: 10, data: { turn: 2 } });
  hostEvents.push({ type: "user/message", seq: 11, data: { ...userMessage("继续"), id: "host-continue-2" } });
  assert.deepEqual(
    await request({ agent: hostAgent, turn: 2, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  const resumedControllerEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: { ...userMessage("职责返回后由 Controller 回答"), id: "resumed-task-1" } },
    {
      type: "odai/responsibility-scope-stopped",
      data: {
        scopeId: "stopped-planner-1",
        turn: 1,
        startStep: 1,
        stopStep: 1,
        responsibility: "planner",
        reason: "returned",
      },
    },
  ];
  const resumedControllerAgent = {
    phase: { turn: 1 },
    session: {
      header: {},
      events: resumedControllerEvents,
      snapshotEvents: () => resumedControllerEvents,
      append(type, data) {
        resumedControllerEvents.push({ type, data });
      },
    },
  };
  assert.deepEqual(
    await request({ agent: resumedControllerAgent, turn: 1, step: 2 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  observe(resumedControllerAgent.session, {
    type: "assistant/message",
    data: { turn: 1, step: 2, usage: { outputTokens: 500 } },
  });
  observe(resumedControllerAgent.session, { type: "turn/end", data: { turn: 1, reason: { kind: "max-tokens" } } });
  assert.equal(
    resumedControllerEvents.some(
      (event) => event.type === "odai/controller-output-interrupted" && event.data?.step === 2,
    ),
    true,
  );
  resumedControllerAgent.phase.turn = 2;
  resumedControllerEvents.push({ type: "turn/start", seq: 10, data: { turn: 2 } });
  resumedControllerEvents.push({
    type: "user/message",
    seq: 11,
    data: { ...userMessage("继续"), id: "resumed-continue-2" },
  });
  assert.deepEqual(
    await request({ agent: resumedControllerAgent, turn: 2, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "base", model: "controller", maxTokens: 8_000 },
  );
});
test("adaptive admission is resolved from the current turn", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage("把按钮文案改清楚") },
  ];
  const agent = {
    ctx: { tools: { restrict() { throw new Error("adaptive admission must not change registry permissions"); } } },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const signal = new AbortController().signal;
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const cold = { agent, signal };
  for (const name of ["odai_human_care", "odai_routing_config", "odai_memory", "odai_responsibility_gap"]) {
    assert.equal(ctx.captured.toolConditions.get(name)(cold), false, name);
  }
  const careMessage = { ...userMessage("我现在觉得心累提不起劲，能先听我说吗？"), id: "user-2" };
  events.push(
    { type: "turn/start", seq: events.length + 1, data: { turn: 2 } },
    { type: "user/message", seq: events.length + 2, data: careMessage },
  );
  const care = { agent, signal };
  assert.equal(ctx.captured.toolConditions.get("odai_human_care")(care), true);
  assert.equal(ctx.captured.toolConditions.get("odai_human_safety")(care), false);
  await assemble({}, care, async () => ({ sections: ctx.captured.sections }));
  const selected = events.filter((event) => event.type === "odai/tool-exposure-selected");
  assert.deepEqual(last(selected).data.activeTools, [
    "odai_context_capability",
    "odai_reference",
    "odai_human_care",
  ]);
});
test("host orchestration schemas and prompts survive requests, continuations, and negation", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const restrictions = [];
  const events = [];
  const agent = {
    ctx: {
      tools: {
        restrict(filter) {
          restrictions.push(filter);
          return () => {};
        },
      },
    },
    session: {
      header: {},
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const hostNames = ["workflow", "ralph", "batch_workflow", "subagent_fork", "create_goal", "update_goal"];
  const hostSections = [
    { name: "tool:workflow", text: "Use only on an explicit orchestration request." },
    { name: "tool:ralph", text: "Use only on an explicit fresh-agent loop request." },
  ];
  const requests = ["请用 workflow 审查模块", "继续", "不要用 Ralph，只说明区别"];
  for (const [index, text] of requests.entries()) {
    agent.session.append("turn/start", { turn: index + 1 });
    agent.session.append("user/message", userMessage(text, `user-host-${index}`));
    const assembly = {
      tools: hostNames.map((name) => ({ name })),
      sections: [...ctx.captured.sections, ...hostSections],
    };
    const result = await ctx.captured.handlers.get("system-prompt/assemble")(
      assembly,
      { agent, signal: new AbortController().signal },
      async () => assembly,
    );
    assert.deepEqual(
      result.tools.filter((tool) => hostNames.includes(tool.name)).map((tool) => tool.name),
      hostNames,
    );
    for (const section of hostSections) {
      assert.deepEqual(
        result.sections.find((item) => item.name === section.name),
        section,
      );
    }
  }
  for (const restriction of restrictions) {
    assert.equal(
      restriction.deny.some((name) => hostNames.includes(name)),
      false,
    );
  }
  assert.equal(ctx.captured.handlers.has("tools/pre-execute"), false);
});
test("child native tools and DSH tool instructions agree with the execution boundary from the first assembly", async () => {
  for (const supportsRestriction of [true, false]) {
    const ctx = fakeContext();
    apply(ctx, { skillPath, governance: { additionalDeniedTools: ["web_fetch"] } });
    const restrictions = [];
    const events = [];
    const agent = {
      ...(supportsRestriction
        ? {
            ctx: {
              tools: {
                restrict(filter) {
                  restrictions.push(filter);
                  return () => {};
                },
              },
            },
          }
        : {}),
      session: {
        header: { origin: "subagent", delegationDepth: 1 },
        snapshotEvents: () => events,
        append(type, data) {
          events.push({ type, seq: events.length + 1, data });
        },
      },
    };
    ctx.captured.handlers.get("agent/created")({ agent });
    assert.equal(restrictions.length, supportsRestriction ? 1 : 0);
    if (supportsRestriction) {
      assert.equal(
        restrictions[0]?.allow?.includes("skill"),
        false,
        "native skill catalogs see the restriction before pre-step",
      );
      assert.ok(restrictions[0]?.allow?.includes("read"));
    }
    const hostNames = [
      "read",
      "read_image",
      "glob",
      "grep",
      "web_search",
      "web_fetch",
      "bash",
      "write",
      "edit",
      "skill",
      "send_message",
      "subagent",
      "subagent_fork",
      "workflow",
      "ralph",
      "create_goal",
      "get_goal",
      "update_goal",
      "job_output",
      "job_list",
      "job_kill",
    ];
    const retainedSections = [
      { name: "harness:identity", text: "Native harness identity." },
      { name: "harness:source", text: "The actual checkout is separate from cwd." },
      { name: "web:surface", text: "Verify changes at the existing GUI URL." },
      { name: "tenant:instructions", text: "Custom instructions mentioning write, workflow, and audit must survive." },
      { name: "tool:read", text: "Use read for native file observations." },
    ];
    const unavailableSections = [
      "bash",
      "write",
      "edit",
      "web_fetch",
      "subagent",
      "subagent_fork",
      "workflow",
      "ralph",
      "goal",
      "jobs",
    ].map((name) => ({ name: `tool:${name}`, text: `Native instructions for ${name}.` }));
    const makeAssembly = () => ({
      tools: hostNames.map((name) => ({ name })),
      sections: [
        ...ctx.captured.sections,
        ...retainedSections,
        ...unavailableSections,
        { name: "odai:child-execution-boundary", text: "stale child contract" },
      ],
    });
    const assembly = makeAssembly();
    const assemble = ctx.captured.handlers.get("system-prompt/assemble");
    const result = await assemble(assembly, { agent }, async () => {
      assert.equal(
        assembly.tools.some((tool) => tool.name === "write"),
        false,
      );
      assert.equal(assembly.sections.find((section) => section.name === "tool:write")?.text, "");
      return assembly;
    });
    const childSections = result.sections.filter((section) => section.name === "odai:child-execution-boundary");
    assert.equal(childSections.length, 1, "replace stale child guidance without duplication");
    assert.equal(
      result.sections.find((section) => section.name === "odai:controller-output-policy")?.text,
      "",
      "controller output guidance does not consume child context or limit its handback",
    );
    assert.equal(
      events.some((event) => event.type === "odai/output-policy-selected"),
      false,
    );
    assert.match(childSections[0].text, /unapplied patch with the inspected baseline/);
    assert.match(childSections[0].text, /controller applies, integrates, and validates/);
    assert.match(childSections[0].text, /Narrower researcher, planner, and reviewer contracts/);
    for (const name of ["write", "bash"]) {
      assert.equal(
        result.tools.some((tool) => tool.name === name),
        false,
      );
    }
    for (const name of hostNames) {
      const denied = ctx.captured.guards.some((guard) => guard({ name, agent }));
      assert.equal(
        result.tools.some((tool) => tool.name === name),
        !denied,
        name,
      );
    }
    for (const section of retainedSections) {
      assert.deepEqual(
        result.sections.find((item) => item.name === section.name),
        section,
      );
    }
    for (const section of unavailableSections) {
      assert.equal(result.sections.find((item) => item.name === section.name)?.text, "");
    }
    if (supportsRestriction) {
      assert.ok(last(restrictions).allow?.includes("read"));
      assert.equal(last(restrictions).allow?.includes("send_message"), false);
      assert.ok(last(restrictions).deny.includes("web_fetch"));
    }
    const parentEvents = [];
    const parent = {
      session: {
        header: {},
        snapshotEvents: () => parentEvents,
        append(type, data) {
          parentEvents.push({ type, seq: parentEvents.length + 1, data });
        },
      },
    };
    const parentAssembly = makeAssembly();
    const parentResult = await assemble(parentAssembly, { agent: parent }, async () => parentAssembly);
    assert.equal(
      parentResult.sections.some((section) => section.name === "odai:child-execution-boundary"),
      false,
      "child guidance does not restrict the controller or same-turn scopes",
    );
    assert.deepEqual(
      parentResult.tools.filter((tool) => hostNames.includes(tool.name)).map((tool) => tool.name),
      hostNames,
    );
    for (const section of [...retainedSections, ...unavailableSections]) {
      assert.deepEqual(
        parentResult.sections.find((item) => item.name === section.name),
        section,
      );
    }
    assert.equal(
      parentResult.sections.some((section) => section.name === "odai:responsibility-gap"),
      false,
    );
  }
});
test("cold first steps expose only executable core tools before gateway activation", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const signal = new AbortController().signal;
  const assemble = ctx.captured.handlers.get("system-prompt/assemble");
  const cold = { agent, signal };
  const coldAssembly = { sections: ctx.captured.sections, tools: ctx.captured.tools.map(({ name }) => ({ name })) };
  const coldResult = await assemble(coldAssembly, cold, async () => coldAssembly);
  assert.equal(ctx.captured.toolConditions.get("odai_human_care")(cold), false);
  assert.equal(ctx.captured.toolConditions.get("odai_context_capability")(cold), true);
  assert.deepEqual(
    [
      ...coldResult.tools
        .map((tool) => tool.name)
        .filter((name) => name.startsWith("odai_"))
        .sort(),
    ],
    ["odai_context_capability", "odai_reference"],
  );
  agent.session.append("user/message", userMessage("我现在觉得心累提不起劲，能先听我说吗？"));
  agent.session.append("step/start", { turn: 1, step: 1 });
  const gateway = ctx.captured.tools.find((tool) => tool.name === "odai_context_capability");
  await gateway.execute({ capability: "human-care" }, { agent });
  const activated = { agent, signal };
  const activatedAssembly = { sections: ctx.captured.sections, tools: coldResult.tools.map(({ name }) => ({ name })) };
  const activatedResult = await assemble(activatedAssembly, activated, async () => activatedAssembly);
  assert.equal(ctx.captured.toolConditions.get("odai_human_care")(activated), true);
  assert.deepEqual(
    [
      ...activatedResult.tools
        .map((tool) => tool.name)
        .filter((name) => name.startsWith("odai_"))
        .sort(),
    ],
    ["odai_context_capability", "odai_human_care", "odai_reference"],
  );
});
test("every gateway capability is executable when its next-step schema is snapshotted", async () => {
  const cases = [
    ["routing-config", "odai_routing_config"],
    ["human-care", "odai_human_care"],
    ["human-safety", "odai_human_safety"],
    ["skill-source", "odai_skill_source_config"],
    ["output-config", "odai_output_config"],
    ["compaction-config", "odai_compaction_config"],
    ["memory", "odai_memory"],
    ["safety-continuity", "odai_human_safety_continuity"],
  ];
  for (const [capability, toolName] of cases) {
    const ctx = fakeContext();
    apply(ctx, { skillPath, routing: { mode: "off" } });
      const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }];
    const agent = {
      session: {
        header: {},
        events,
        snapshotEvents: () => events,
        append(type, data) {
          events.push({ type, seq: events.length + 1, data });
        },
      },
    };
    const signal = new AbortController().signal;
    const assemble = ctx.captured.handlers.get("system-prompt/assemble");
    const coldAssembly = { sections: ctx.captured.sections, tools: ctx.captured.tools.map(({ name }) => ({ name })) };
    const coldResult = await assemble(coldAssembly, { agent, signal }, async () => ({
      sections: ctx.captured.sections,
      tools: ctx.captured.tools.map(({ name }) => ({ name })),
    }));
    assert.equal(ctx.captured.toolConditions.get(toolName)({ agent, signal }), false, `${toolName} must start hidden`);
    assert.equal(
      coldResult.tools.some((tool) => tool.name === toolName),
      false,
      `${toolName} must start outside the schema`,
    );
    agent.session.append("user/message", userMessage("继续"));
    agent.session.append("step/start", { turn: 1, step: 1 });
    const gateway = ctx.captured.tools.find((tool) => tool.name === "odai_context_capability");
    await gateway.execute({ capability }, { agent });
    const activated = { agent, signal };
    const activatedAssembly = {
      sections: ctx.captured.sections,
      tools: coldResult.tools.map(({ name }) => ({ name })),
    };
    const activatedResult = await assemble(activatedAssembly, activated, async () => activatedAssembly);
    assert.equal(
      ctx.captured.tools.some((tool) => tool.name === toolName),
      true,
      `${toolName} must be registered`,
    );
    assert.equal(
      activatedResult.tools.some((tool) => tool.name === toolName),
      true,
      `${toolName} must enter the next schema`,
    );
    assert.equal(ctx.captured.toolConditions.get(toolName)(activated), true, `${toolName} must be executable at snapshot`);
    assert.equal(ctx.captured.toolConditions.get("odai_context_capability")(activated), true, "gateway must remain executable");
  }
});

test("outer runtime refreshes executable schemas after downstream restriction changes", async () => {
  const visible = new Set(["odai_context_capability", "odai_reference", "odai_responsibility_gap"]);
  const ctx = fakeContext({
    toolSchemas(captured) {
      return captured.tools
        .filter(({ name }) => visible.has(name))
        .map(({ name, description, parameters }) => ({ name, description, parameters }));
    },
  });
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "step/start", seq: 2, data: { turn: 1, step: 1 } },
  ];
  const agent = {
    ctx: {
      tools: {
        restrict() {
          return () => {};
        },
      },
    },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const gateway = ctx.captured.tools.find((tool) => tool.name === "odai_context_capability");
  await gateway.execute({ capability: "routing-config" }, { agent });
  const assembly = { sections: ctx.captured.sections, tools: ctx.tools.getAll?.(agent) ?? [] };
  const result = await ctx.captured.handlers.get("system-prompt/assemble")(
    assembly,
    { agent, signal: new AbortController().signal },
    async () => {
      visible.add("odai_routing_config");
      return { ...assembly, tools: ctx.tools.getAll?.(agent) ?? [] };
    },
  );
  assert.equal(
    result.tools.some((tool) => tool.name === "odai_routing_config"),
    true,
  );
});
test("capability gateway recovers a missed expression on the next step", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "off" } });
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage("把那个相关设置给我看看") },
    { type: "step/start", seq: 3, data: { turn: 1, step: 1 } },
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const gateway = ctx.captured.tools.find((tool) => tool.name === "odai_context_capability");
  await gateway.execute({ capability: "compaction-config" }, { agent });
  const assembled = await ctx.captured.handlers.get("system-prompt/assemble")(
    {},
    { agent, signal: new AbortController().signal },
    async () => ({ sections: ctx.captured.sections }),
  );
  assert.match(
    assembled.sections.find((section) => section.name === "odai:compaction-model-configuration").text,
    /compaction model configuration/u,
  );
  assert.equal(ctx.captured.toolConditions.get("odai_compaction_config")({ agent, signal: new AbortController().signal }), true);
});
test("plugin registers canonical prompt, monotonic guard, audit observer, and router", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "observe" } });
  const sections = new Map(ctx.captured.sections.map((section) => [section.name, section.text]));
  assert.equal(sections.size, ctx.captured.sections.length);
  assert.deepEqual(
    [...sections.keys()],
    [
      "odai:canonical-governance",
      "odai:orchestration",
      "odai:routing-configuration",
      "odai:human-safety-continuity",
      "odai:skill-source-configuration",
      "odai:controller-output-policy",
      "odai:compaction-model-configuration",
      "odai:semantic-memory",
    ],
  );
  assert.ok(sections.get("odai:canonical-governance")?.includes(loadSkillBundle(skillPath).skillBody));
  for (const name of ["odai:orchestration", "odai:controller-output-policy"]) assert.equal(sections.get(name), "");
  const tools = new RequiredMap(ctx.captured.tools.map((tool) => [tool.name, tool]));
  assert.deepEqual(
    [...tools.keys()],
    [
      "odai_review_evidence",
      "odai_context_capability",
      "odai_reference",
      "odai_routing_config",
      "odai_human_care",
      "odai_human_safety",
      "odai_responsibility_gap",
      "odai_responsibility_return",
      "odai_skill_source_config",
      "odai_output_config",
      "odai_compaction_config",
      "odai_memory",
      "odai_human_safety_continuity",
    ],
  );
  assert.ok(ctx.captured.handlers.has("system-prompt/assemble"));
  assert.equal(ctx.captured.guards.length, 1);
  assert.ok(ctx.captured.handlers.has("tools/result"));
  assert.ok(ctx.captured.handlers.has("agent/pre-step"));
  assert.ok(ctx.captured.handlers.has("session/event"));
  assert.ok(ctx.captured.handlers.has("agent/turn-stopping"));
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const planning = await tools.get("odai_reference").execute({ reference: "planning" }, { agent });
  assert.equal(planning.reference, "planning");
  const manifest = JSON.parse(readFileSync(resolve(skillPath, "../manifest.json"), "utf8"));
  assert.ok(isUnknownRecord(manifest));
  assert.equal(planning.skillVersion, manifest.skillVersion);
  assert.equal(planning.runtimeContract, manifest.runtimeContract);
  assert.match(planning.digest, /^[a-f0-9]{64}$/u);
  assert.ok(planning.contract.trim());
  const care = await tools.get("odai_human_care").execute({}, { agent });
  assert.ok(care.contract.trim());
  const safety = await tools.get("odai_human_safety").execute({}, { agent });
  assert.ok(safety.contract.trim());
  const signal = new AbortController().signal;
  const handler = ctx.captured.handlers.get("agent/pre-step");
  const result = await handler({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  assert.equal(result.kind, "enter");
  assert.equal(result.messages.length, 2);
  assert.match(messageText(result.messages[1]), /Odai risk evidence notice/u);
  assert.match(messageText(result.messages[1]), /Inspect decisive evidence and authorization before acting/u);
  assert.match(messageText(result.messages[1]), /Native execution permissions remain in force/u);
  assert.deepEqual(
    events.map((event) => event.type),
    ["odai/route-decided"],
  );
  assert.equal(events[0].data.role, "controller");
  assert.equal(events[0].data.action, "direct");
  assert.equal(events[0].data.targetRole, undefined);
  assert.equal(events[0].data.reasonCode, "HIGH_IMPACT_EVIDENCE_REQUIRED");
  const inherited = { provider: "base", model: "controller", reasoningEffort: "high" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => inherited),
    inherited,
  );
  const guard = ctx.captured.guards[0];
  assert.equal(guard({ callId: "write-1", agent, name: "write" }), undefined);
  assert.equal(guard({ callId: "read-1", agent, name: "read" }), undefined);
  assert.equal(
    events.some((event) => event.type === "odai/governance-denied"),
    false,
  );
  await handler({ agent, turn: 2, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("把普通按钮文案改得更清楚")],
  }));
  assert.equal(guard({ callId: "write-2", agent, name: "write" }), undefined);
});
test("explicit safety continuity persists across controller sessions without reaching child prompts", async () => {
  const firstCtx = fakeContext();
  apply(firstCtx, { skillPath });
  const value = "心烦时先听我说，再帮我把事情缩小一步";
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage(`请跨会话保存这条照护偏好：${value}。`) },
  ];
  const firstAgent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, seq: events.length + 1, data });
      },
    },
  };
  const firstTool = firstCtx.captured.tools.find((tool) => tool.name === "odai_human_safety_continuity");
  await firstTool.execute({ action: "add", category: "care-preference", value }, { agent: firstAgent });
  const nextCtx = fakeContext();
  apply(nextCtx, { skillPath });
  const controllerEvents = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage("我今天很焦虑，脑子里一直反复纠结") },
  ];
  const controllerAgent = {
    session: {
      header: {},
      events: controllerEvents,
      snapshotEvents: () => controllerEvents,
      append(type, data) {
        controllerEvents.push({ type, seq: controllerEvents.length + 1, data });
      },
    },
  };
  const assembled = await nextCtx.captured.handlers.get("system-prompt/assemble")(
    {},
    { agent: controllerAgent, signal: new AbortController().signal },
    async () => ({ sections: nextCtx.captured.sections }),
  );
  const continuity = assembled.sections.find((section) => section.name === "odai:human-safety-continuity").text;
  assert.match(continuity, new RegExp(value, "u"));
  assert.match(continuity, /not evidence of the user's current state/u);
  const childAgent = {
    session: { header: { origin: "subagent", delegationDepth: 1 }, events: [], snapshotEvents: () => [], append() {} },
  };
  const childAssembled = await nextCtx.captured.handlers.get("system-prompt/assemble")(
    {},
    { agent: childAgent, signal: new AbortController().signal },
    async () => ({ sections: nextCtx.captured.sections }),
  );
  const childContinuity = childAssembled.sections.find(
    (section) => section.name === "odai:human-safety-continuity",
  ).text;
  assert.doesNotMatch(childContinuity, new RegExp(value, "u"));
  controllerAgent.session.events.push(
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: userMessage("请彻底清空全部安全照护档案") },
  );
  await nextCtx.captured.tools
    .find((tool) => tool.name === "odai_human_safety_continuity")
    .execute({ action: "clear" }, { agent: controllerAgent });
});
test("global and preset runtime instances deduplicate durable evidence and routing", async () => {
  const outputConfigPath = resolve(testDshHome, "coexistence-output-policy", "output.json");
  mkdirSync(resolve(testDshHome, "coexistence-output-policy"), { recursive: true });
  writeFileSync(
    outputConfigPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 2_500 } })}\n`,
    "utf8",
  );
  const globalCtx = fakeContext();
  const presetCtx = fakeContext();
  const runtimeConfig = { skillPath, routing: { mode: "observe" }, output: { configPath: outputConfigPath } };
  apply(globalCtx, runtimeConfig);
  apply(presetCtx, runtimeConfig);
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const payload = { agent, turn: 1, step: 1, signal: new AbortController().signal };
  seedCurrentEvidence(globalCtx, agent, [responsibilityGapEvent("planner")]);
  const base = async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  });
  const globalRoute = globalCtx.captured.handlers.get("agent/pre-step");
  const presetRoute = presetCtx.captured.handlers.get("agent/pre-step");
  const result = await globalRoute(payload, () => presetRoute(payload, base));
  assert.equal(events.filter((event) => event.type === "odai/route-decided").length, 1);
  assert.equal(events.filter((event) => event.type === "odai/route-protection").length, 0);
  assert.equal(result.messages.filter((message) => message.source?.kind === "plugin:odai-dsh-runtime").length, 1);
  assert.equal(globalCtx.captured.guards[0]({ callId: "global-write", name: "write", agent }), undefined);
  assert.equal(presetCtx.captured.guards[0]({ callId: "preset-write", name: "write", agent }), undefined);
  const execution = { callId: "shared-call", rootCallId: "shared-call", name: "read", agent };
  globalCtx.captured.handlers.get("tools/result")(execution, { isError: false });
  presetCtx.captured.handlers.get("tools/result")(execution, { isError: false });
  assert.equal(events.filter((event) => event.type === "odai/tool-observed").length, 1);
  const globalRequest = globalCtx.captured.handlers.get("agent/request");
  const presetRequest = presetCtx.captured.handlers.get("agent/request");
  const capped = await globalRequest(payload, () =>
    presetRequest(payload, async () => ({ provider: "base", model: "controller", maxTokens: 8_000 })),
  );
  assert.deepEqual(capped, { provider: "base", model: "controller", maxTokens: 2_500 });
  assert.equal(events.filter((event) => event.type === "odai/output-budget-applied").length, 1);
});
test("global and preset preserve one same-turn scope across hook order changes and handback", async () => {
  for (const reversed of [false, true]) {
    const contexts = [fakeContext(), fakeContext()];
    const planner = { provider: "base", model: "planner", reasoningEffort: "high" };
    const controller = { provider: "base", model: "controller", reasoningEffort: "max" };
    for (const ctx of contexts) apply(ctx, { skillPath, routing: { roles: { planner } } });
    const original = userMessage("请修复并验证当前路由问题");
    const events = [
      { type: "turn/start", seq: 1, data: { turn: 1 } },
      { type: "user/message", seq: 2, data: original },
      { type: "step/start", seq: 3, data: { turn: 1, step: 1 } },
      { ...responsibilityGapEvent("planner"), seq: 4 },
    ];
    let actualHeader = {};
    const restrictions = new Set();
    const agent = {
      phase: { turn: 1, step: 1 },
      ctx: {
        tools: {
          restrict(filter) {
            restrictions.add(filter);
            return () => {
              restrictions.delete(filter);
            };
          },
        },
      },
      session: {
        header: {},
        events,
        snapshotEvents: () => events,
        requestHeader() {
          return actualHeader;
        },
        append(type, data) {
          events.push({ type, data });
        },
      },
    };
    seedCurrentEvidence(contexts[0], agent, events);
    for (const ctx of contexts)
      ctx.tools.getAll = () =>
        [
          ...["read", "write"].map((name) => ({ name, description: name, parameters: {} })),
          ...ctx.captured.tools,
        ].filter((tool) =>
          [...restrictions].every(
            (filter) => (!filter.allow || filter.allow.includes(tool.name)) && !filter.deny.includes(tool.name),
          ),
        );
    const assemble = async () => {
      const assembly = {
        tools: contexts[0].tools.getAll?.(agent) ?? [],
        sections: [...contexts[0].captured.sections, { name: "tool:write", text: "write instructions" }],
      };
      const result = await contexts[0].captured.handlers.get("system-prompt/assemble")(assembly, { agent }, () =>
        contexts[1].captured.handlers.get("system-prompt/assemble")(assembly, { agent }, async () => assembly),
      );
      return { ...result };
    };
    for (const ctx of contexts) ctx.systemPrompt.assemble = assemble;
    const signal = new AbortController().signal;
    const dispatchEvent = (event) => {
      for (const ctx of contexts) ctx.captured.handlers.get("session/event")(agent.session, event);
    };
    for (const step of [1, 2]) {
      agent.phase.step = step;
      const [outer, inner] = reversed === (step === 1) ? contexts : [...contexts].reverse();
      const payload = { agent, turn: 1, step, signal };
      const captured = await assemble();
      await outer.captured.handlers.get("agent/pre-step")(payload, () =>
        inner.captured.handlers.get("agent/pre-step")(payload, async () => ({ kind: "enter", messages: [original] })),
      );
      assert.equal(
        captured.tools.some((tool) => tool.name === "write"),
        false,
      );
      assert.equal(captured.sections.find((section) => section.name === "tool:write")?.text, "");
      const request = await outer.captured.handlers.get("agent/request")(payload, () =>
        inner.captured.handlers.get("agent/request")(payload, async () => controller),
      );
      assert.deepEqual(request, planner);
      actualHeader = { config: request };
      dispatchEvent({ type: "request/header", data: { turn: 1, step, header: actualHeader } });
      dispatchEvent({
        type: "assistant/message",
        data: {
          turn: 1,
          step,
          message: { content: [{ type: "tool-call", id: `read-${step}`, name: "read", arguments: "{}" }] },
        },
      });
      for (const ctx of contexts)
        assert.match(ctx.captured.guards[0]({ agent, name: "write" }), /active read-only responsibility/);
    }
    assert.equal(events.filter((event) => event.type === "odai/responsibility-scope-started").length, 1);
    assert.equal(events.filter((event) => event.type === "odai/responsibility-scope-claimed").length, 1);
    assert.equal(
      events.some((event) =>
        [
          "odai/responsibility-scope-stopped",
          "odai/route-protection-released",
          "odai/responsibility-scope-restored",
        ].includes(event.type),
      ),
      false,
    );
    const tool = contexts[reversed ? 0 : 1].captured.tools.find((tool) => tool.name === "odai_responsibility_return");
    await tool.execute(
      { target: "controller", summary: "Plan ready for implementation.", evidenceRefs: ["current-task"] },
      { agent },
    );
    assert.equal(events.filter((event) => event.type === "odai/responsibility-scope-stopped").length, 1);
    agent.phase.step = 3;
    const payload = { agent, turn: 1, step: 3, signal };
    const captured = await assemble();
    await contexts[0].captured.handlers.get("agent/pre-step")(payload, () =>
      contexts[1].captured.handlers.get("agent/pre-step")(payload, async () => ({ kind: "enter", messages: [] })),
    );
    assert.ok(captured.tools.some((tool) => tool.name === "write"));
    assert.equal(captured.sections.find((section) => section.name === "tool:write")?.text, "write instructions");
    const restored = await contexts[0].captured.handlers.get("agent/request")(payload, () =>
      contexts[1].captured.handlers.get("agent/request")(payload, async () => planner),
    );
    assert.deepEqual(restored, controller);
    for (const ctx of contexts) assert.equal(ctx.captured.guards[0]({ agent, name: "write" }), undefined);
  }
});
test("coexisting runtimes leave request failures and disposal recovery to the scope owner", async () => {
  for (const outcome of ["cancelled", "context", "provider", "dispose"])
    for (const reversed of [false, true]) {
      const disposers = new Map();
      const owner = fakeContext({
        effect(factory, label) {
          disposers.set(label, factory());
        },
      });
      const peer = fakeContext();
      const contexts = [owner, peer];
      const planner = { provider: "base", model: "planner" };
      const controller = { provider: "base", model: "controller" };
      for (const ctx of contexts) apply(ctx, { skillPath, routing: { roles: { planner } } });
      const original = userMessage(
        "checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。",
      );
      const events = [
        { type: "turn/start", data: { turn: 1 } },
        { type: "user/message", data: original },
        responsibilityGapEvent("planner"),
      ];
      const agent = {
        phase: { turn: 1, step: 1 },
        session: {
          header: {},
          events,
          snapshotEvents: () => events,
          append(type, data) {
            events.push({ type, data });
          },
        },
      };
      seedCurrentEvidence(owner, agent, events);
      const cancellation = new AbortController();
      const payload = { agent, turn: 1, step: 1, signal: cancellation.signal };
      await peer.captured.handlers.get("agent/pre-step")(payload, () =>
        owner.captured.handlers.get("agent/pre-step")(payload, async () => ({ kind: "enter", messages: [original] })),
      );
      assert.deepEqual(
        await peer.captured.handlers.get("agent/request")(payload, () =>
          owner.captured.handlers.get("agent/request")(payload, async () => controller),
        ),
        planner,
      );
      if (outcome === "dispose") {
        const dispose = disposers.get("odai: responsibility scope owner");
        assert.ok(dispose);
        dispose();
        agent.phase.step = 2;
        const resumed = { ...payload, step: 2 };
        await peer.captured.handlers.get("agent/pre-step")(resumed, async () => ({
          kind: "enter",
          messages: [original],
        }));
        const restored = await peer.captured.handlers.get("agent/request")(resumed, async () => planner);
        assert.deepEqual(restored, controller);
        peer.captured.handlers.get("session/event")(agent.session, {
          type: "request/header",
          data: { turn: 1, step: 2, header: { config: restored } },
        });
        assert.equal(
          findLastEvent(events, (event) => event.type === "odai/responsibility-scope-restored").data.status,
          "applied",
        );
        assert.equal(peer.captured.guards[0]({ agent, name: "write" }), undefined);
      } else {
        if (outcome === "cancelled") cancellation.abort();
        const failure = {
          ...payload,
          provider: "base",
          failure: { code: outcome === "context" ? "CONTEXT_WINDOW_EXCEEDED" : "RATE_LIMIT", message: "busy" },
        };
        const [outer, inner] = reversed ? contexts : [...contexts].reverse();
        const result = await outer.captured.handlers.get("agent/request-error")(failure, () =>
          inner.captured.handlers.get("agent/request-error")(failure, async () => ({ kind: "failed" })),
        );
        assert.equal(result.kind, outcome === "provider" ? "retry" : "failed");
        if (outcome === "provider") {
          assert.equal(
            events.some(
              (event) => event.type === "odai/route-protection" && event.data.source === "route-request-failure",
            ),
            false,
          );
          for (const [index, ctx] of contexts.entries())
            assert.equal(
              ctx.captured.guards[0]({ agent, name: "write" }),
              undefined,
              `runtime=${index}, reversed=${reversed}`,
            );
        }
        for (const ctx of contexts)
          ctx.captured.handlers.get("session/event")(agent.session, {
            type: "turn/end",
            data: { turn: 1, reason: { kind: "error" } },
          });
        assert.equal(
          events.some(
            (event) => event.type === "odai/route-applied" && event.data.stopReason === "no-effective-request",
          ),
          false,
        );
        assert.equal(
          events.filter((event) => event.type === "odai/route-fallback").length,
          outcome === "provider" ? 1 : 0,
        );
      }
      assert.equal(events.filter((event) => event.type === "odai/responsibility-scope-stopped").length, 1);
    }
});
test("global and preset execute routing starts exactly one subagent", async () => {
  let starts = 0;
  let disposals = 0;
  const subagents = {
    async start() {
      starts += 1;
      return {
        result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "one routed result" }] }),
        async dispose() {
          disposals += 1;
        },
      };
    },
  };
  const globalCtx = fakeContext({ subagents });
  const presetCtx = fakeContext({ subagents });
  const routing = {
    mode: "execute",
    roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } },
  };
  apply(globalCtx, { skillPath, routing });
  apply(presetCtx, { skillPath, routing });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(globalCtx, agent, events);
  const payload = { agent, turn: 1, step: 1, signal: new AbortController().signal };
  const base = async () => ({ kind: "enter", messages: [userMessage("请独立规划一下架构选型")] });
  const globalRoute = globalCtx.captured.handlers.get("agent/pre-step");
  const presetRoute = presetCtx.captured.handlers.get("agent/pre-step");
  const result = await globalRoute(payload, () => presetRoute(payload, base));
  assert.equal(starts, 1);
  assert.equal(disposals, 1);
  assert.equal(events.filter((event) => event.type === "odai/route-decided").length, 1);
  assert.equal(events.filter((event) => event.type === "odai/route-result").length, 1);
  assert.equal(result.messages.filter((message) => message.source?.kind === "plugin:odai-dsh-runtime").length, 1);
});
test("execute routing disposes a successful provider run", async () => {
  let disposed = false;
  let request;
  const result = await runRoutedRole({
    subagents: {
      async start(_provider, value) {
        request = asTestSubagentRequest(value);
        return {
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "independent evidence" }],
          }),
          async dispose() {
            disposed = true;
          },
        };
      },
    },
    provider: "spawn",
    decision: { role: "planner" },
    taskText: "compare options",
    roleContract: "Canonical planner contract.",
    agent: {},
    signal: new AbortController().signal,
  });
  assert.equal(result.status, "completed");
  assert.equal(result.routeReceiptStatus, "unverified");
  assert.equal(disposed, true);
  assert.ok(request);
  assert.equal(request.maxDepth, 1);
  const delegationPrompt = request.prompt[0]?.text;
  assert.ok(delegationPrompt);
  assert.match(delegationPrompt, /do not edit files/iu);
});
test("cancelled responsibilities never start anew or accept a late successful handback", async () => {
  for (const timing of ["before-start", "during-dispose"]) {
    const abort = new AbortController();
    let starts = 0;
    let disposals = 0;
    if (timing === "before-start") abort.abort();
    const result = await runRoutedRole({
      subagents: {
        async start() {
          starts += 1;
          return {
            result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "late result" }] }),
            async dispose() {
              disposals += 1;
              abort.abort();
            },
          };
        },
      },
      provider: "spawn",
      decision: { role: "planner" },
      taskText: "plan",
      roleContract: "Read-only plan.",
      agent: {},
      signal: abort.signal,
    });
    assert.equal(starts, timing === "before-start" ? 0 : 1);
    assert.equal(disposals, starts);
    assert.equal(result.status, "fallback");
    assert.equal(result.stopReason, "cancelled");
    assert.deepEqual(result.output, []);
  }
});
test("default auto verifies high-impact evidence without inventing a planner gap", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath });
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const signal = new AbortController().signal;
  const result = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  assert.deepEqual(
    events.map((event) => event.type),
    ["odai/route-decided"],
  );
  assert.equal(events[0].data.action, "direct");
  assert.equal(events[0].data.targetRole, undefined);
  assert.equal(events[0].data.reasonCode, "HIGH_IMPACT_EVIDENCE_REQUIRED");
  assert.match(messageText(result.messages[1]), /Inspect decisive evidence and authorization before acting/u);
  assert.doesNotMatch(messageText(result.messages[1]), /required responsibility: planner|odai_routing_config/u);
  const inherited = { provider: "openai", model: "current-controller", reasoningEffort: "high" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => inherited),
    inherited,
  );
  assert.equal(ctx.captured.guards[0]({ callId: "risk-notice-write", agent, name: "write" }), undefined);
});
test("an invalid user routing store keeps governance loaded and repairs through the tool", async () => {
  const configPath = resolve(testDshHome, "invalid-config", "routing.json");
  mkdirSync(resolve(testDshHome, "invalid-config"), { recursive: true });
  writeFileSync(configPath, "{not-json\n", "utf8");
  const ctx = fakeContext();
  assert.doesNotThrow(() => apply(ctx, { skillPath, routing: { configPath } }));
  assert.equal(ctx.captured.guards.length, 1);
  assert.ok(ctx.captured.tools.some((tool) => tool.name === "odai_routing_config"));
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, [responsibilityGapEvent("planner")]);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({
      kind: "enter",
      messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
    }),
  );
  const missing = findEvent(events, (event) => event.type === "odai/route-config-missing");
  assert.equal(missing.data.status, "invalid");
  assert.ok(typeof missing.data.error === "string");
  assert.match(missing.data.error, /cannot read odai routing config/u);
  assert.equal(
    events.some((event) => event.type === "odai/route-protection"),
    false,
  );
  assert.match(messageText(result.messages[1]), /routing capability is invalid/u);
  assert.match(messageText(result.messages[1]), /Continue authorized work/u);
  assert.equal(ctx.captured.guards[0]({ callId: "invalid-config-write", agent, name: "write" }), undefined);
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_routing_config");
  const repaired = await tool.execute(
    { action: "set", responsibility: "planner", provider: "provider-a", model: "model-plan" },
    { agent: { session: { header: {}, append() {} } } },
  );
  assert.equal(repaired.recoveredInvalidStore, true);
  assert.deepEqual(repaired.roles.planner, { provider: "provider-a", model: "model-plan" });
  assert.equal(
    readdirSync(resolve(testDshHome, "invalid-config")).some((entry) => entry.startsWith("routing.json.invalid-")),
    true,
  );
  assert.deepEqual((await tool.execute({ action: "show" }, { agent: { session: { header: {} } } })).roles.planner, {
    provider: "provider-a",
    model: "model-plan",
  });
  writeFileSync(`${configPath}.lock`, `${process.pid}:live-owner\n`, "utf8");
  utimesSync(`${configPath}.lock`, new Date(0), new Date(0));
  await assert.rejects(
    tool.execute(
      { action: "set", responsibility: "reviewer", provider: "provider-b", model: "model-review" },
      { agent: { session: { header: {} } } },
    ),
    /being updated; retry/u,
  );
  rmSync(`${configPath}.lock`, { force: true });
});
test("execute mode loads without subagents and reports an unconfigured reviewer on demand", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { mode: "execute" } });
  const events = [responsibilityGapEvent("reviewer")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这个架构方案")] }),
  );
  assert.deepEqual(
    events.map((event) => event.type),
    ["odai/responsibility-gap", "odai/route-decided", "odai/responsibility-gap-consumed", "odai/route-config-missing"],
  );
  assert.equal(events[3].data.role, "reviewer");
  assert.equal(
    events.some((event) => event.type === "odai/route-protection"),
    false,
  );
  assert.match(messageText(result.messages[1]), /required responsibility: reviewer/u);
});
test("configured auto mode upgrades the current controller turn without a child", async () => {
  const outputConfigPath = resolve(testDshHome, "planner-output-override", "output.json");
  mkdirSync(resolve(outputConfigPath, ".."), { recursive: true });
  writeFileSync(
    outputConfigPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } })}\n`,
    "utf8",
  );
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    output: { configPath: outputConfigPath },
    routing: {
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high", maxTokens: 2_048 } },
    },
  });
  const events = [];
  let actualHeader = {};
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, [responsibilityGapEvent("planner")]);
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  const request = ctx.captured.handlers.get("agent/request");
  assert.deepEqual(ctx.captured.handlerOptions.get("agent/request"), { prepend: true });
  const signal = new AbortController().signal;
  const result = await preStep({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  assert.match(messageText(result.messages[1]), /action: upgrade/u);
  assert.match(messageText(result.messages[1]), /no child was started/u);
  assert.match(
    messageText(result.messages[1]),
    /requested controller route: openai\/gpt-5\.6-sol \(reasoning: high, maxTokens: 2048\)/u,
  );
  assert.deepEqual(
    events.map((event) => event.type),
    [
      "odai/route-decided",
      "odai/responsibility-gap-consumed",
      "odai/route-context",
      "odai/responsibility-scope-started",
      "odai/route-protection",
      "odai/route-upgrade",
    ],
  );
  assert.equal(events[0].data.role, "controller");
  assert.equal(events[0].data.action, "upgrade");
  assert.equal(events[0].data.targetRole, "planner");
  assert.equal(events[1].data.responsibility, "planner");
  assert.equal(events[1].data.routeAction, "upgrade");
  assert.equal(events[2].data.mode, "same-turn");
  assert.match(requiredString(events[2].data.digest), /^[a-f0-9]{64}$/u);
  assert.equal(events[3].data.role, "planner");
  assert.equal(events[3].data.continuationPolicy, "read-only-tool-chain");
  assert.equal(events[4].data.source, "responsibility-scope-planner");
  assert.equal(events[4].data.scopeId, events[3].data.scopeId);
  assert.equal(events[5].data.status, "requested");
  assert.equal(events[5].data.responsibilityScopeId, events[3].data.scopeId);
  assert.deepEqual(events[5].data.requestedRoute, {
    provider: "openai",
    model: "gpt-5.6-sol",
    reasoningEffort: "high",
    maxTokens: 2_048,
  });
  const inherited = { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "max", maxTokens: 500 };
  const plannerRequest = await request({ agent, turn: 1, step: 1 }, async () => inherited);
  assert.deepEqual(plannerRequest, {
    provider: "openai",
    model: "gpt-5.6-sol",
    reasoningEffort: "high",
    maxTokens: 2_048,
  });
  actualHeader = { config: plannerRequest };
  ctx.captured.handlers.get("session/event")(agent.session, { type: "assistant/chunk", data: { turn: 1, step: 1 } });
  const plannerReceipt = findEvent(events, (event) => event.type === "odai/route-applied").data;
  assert.equal(plannerReceipt.status, "applied");
  assert.equal(plannerReceipt.responsibility, "planner");
  assert.deepEqual(plannerReceipt.actualRoute, plannerRequest);
  assert.ok(plannerReceipt.requestedRoute);
  assert.equal(plannerReceipt.requestedRoute.maxTokens, 2_048);
  assert.deepEqual(findEvent(events, (event) => event.type === "odai/output-budget-overridden").data, {
    turn: 1,
    step: 1,
    responsibility: "planner",
    responsibilityMaxTokens: 2_048,
    configuredControllerMaxTokens: 500,
    effectiveMaxTokens: 2_048,
    budgetSource: "responsibility-override",
    semantics: "explicit-responsibility-override",
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: {
      turn: 1,
      step: 1,
      message: { content: [{ type: "tool-call", id: "read-1", name: "read", arguments: "{}" }] },
    },
  });
  const plannerToolContinuation = await request({ agent, turn: 1, step: 2 }, async () => inherited);
  assert.deepEqual(plannerToolContinuation, {
    provider: "openai",
    model: "gpt-5.6-sol",
    reasoningEffort: "high",
    maxTokens: 2_048,
  });
  actualHeader = { config: plannerToolContinuation };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 1, step: 2, header: actualHeader },
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: { turn: 1, step: 2, message: { content: [{ type: "text", text: "mode: direct" }] } },
  });
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-scope-stopped").data.reason,
    "terminal-response",
  );
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "turn/end",
    data: { turn: 1, reason: { kind: "max-tokens" } },
  });
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-interrupted"),
    false,
  );
  assert.deepEqual(await request({ agent, turn: 1, step: 3 }, async () => inherited), inherited);
  await preStep({ agent, turn: 2, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("把普通按钮文案改得更清楚")],
  }));
  assert.deepEqual(await request({ agent, turn: 2, step: 1 }, async () => inherited), inherited);
  seedCurrentEvidence(ctx, agent, [responsibilityGapEvent("planner", { turn: 3, stateDigest: "f".repeat(64) })]);
  await preStep({ agent, turn: 3, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  const queuedScopeRequest = await request({ agent, turn: 3, step: 1 }, async () => inherited);
  actualHeader = { config: queuedScopeRequest };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 3, step: 1, header: actualHeader },
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: {
      turn: 3,
      step: 1,
      message: { content: [{ type: "tool-call", id: "read-2", name: "read", arguments: "{}" }] },
    },
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "agent/inbox/spliced",
    data: { target: "next-step", start: 0, inserted: [userMessage("先暂停这个，回答我刚发的新问题")] },
  });
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-scope-stopped").data.reason,
    "direct-user-input",
  );
  assert.deepEqual(await request({ agent, turn: 3, step: 2 }, async () => inherited), inherited);
});
test("auto mode honors explicit child dispatch for planner and frontend", async () => {
  const cases = [
    {
      role: "planner",
      route: { provider: "openai", model: "planner-child", reasoningEffort: "high" },
      message: "checkout 老超时，把客户端超时和重试一起改掉。",
      events: [responsibilityGapEvent("planner")],
    },
    {
      role: "frontend",
      route: { provider: "kimi-coding", model: "frontend-child", reasoningEffort: "max" },
      message: "重新设计并实现完整的运营后台导航、表格、筛选、加载和错误状态。",
      events: [responsibilityGapEvent("frontend")],
    },
  ];
  for (const fixture of cases) {
    let starts = 0;
    const ctx = fakeContext({
      subagents: {
        async start(_provider, options) {
          starts += 1;
          assert.match(String(options.label), new RegExp(`^odai-${fixture.role}: managed-`));
          const childEvents = [{ type: "request/header", data: { header: { config: fixture.route } } }];
          return {
            localAgent: { session: { snapshotEvents: () => childEvents } },
            result: Promise.resolve({
              stopReason: "completed",
              output: [{ type: "text", text: `${fixture.role} bounded result` }],
            }),
            async dispose() {},
          };
        },
      },
    });
    apply(ctx, {
      skillPath,
      routing: { roles: { [fixture.role]: fixture.route }, dispatch: { [fixture.role]: "child" } },
    });
    const events = [...fixture.events];
    const agent = {
      session: {
        header: {},
        events,
        snapshotEvents: () => events,
        append(type, data) {
          events.push({ type, data });
        },
      },
    };
    seedCurrentEvidence(ctx, agent, events);
    const result = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: "enter", messages: [userMessage(fixture.message)] }),
    );
    assert.equal(starts, 1, fixture.role);
    assert.equal(
      events.some((event) => event.type === "odai/responsibility-scope-started"),
      false,
      fixture.role,
    );
    assert.match(messageText(result.messages.at(-1)), new RegExp(`${fixture.role} bounded result`, "u"));
    const routed = findLastEvent(events, (event) => event.type === "odai/route-result");
    assert.equal(routed.data.role, fixture.role);
    assert.equal(routed.data.status, "completed");
  }
});
for (const dispatch of ["child", "same-turn"]) {
  test(`researcher ${dispatch} preserves a non-high-impact evidence gap and source constraints`, async () => {
    const route = { provider: "openai", model: "researcher-task-contract" };
    const task = "核对 config/checkout.json 与 logs/incidents.md 分别记录哪些信息，给出来源对照。";
    const proposed = {
      gap: "配置文件与事件记录的信息范围尚未逐项核实。",
      expectedChange: "给出两个文件各自记录内容的来源对照，并标明未知项。",
      evidenceRefs: ["config/checkout.json:4", "logs/incidents.md:12"],
    };
    const starts = [];
    let disposed = 0;
    const ctx = fakeContext({
      subagents: {
        async start(_provider, request) {
          starts.push(asTestSubagentRequest(request));
          return {
            localAgent: { session: childSession(route) },
            result: Promise.resolve({
              stopReason: "completed",
              output: [{ type: "text", text: researchPacketText({ question: proposed.gap }) }],
            }),
            async dispose() {
              disposed += 1;
            },
          };
        },
      },
    });
    apply(ctx, { skillPath, routing: { roles: { researcher: route }, dispatch: { researcher: dispatch } } });
    const events = [responsibilityGapEvent("researcher", proposed)];
    const agent = {
      session: {
        header: { cwd: researchProjectRoot },
        events,
        snapshotEvents: () => events,
        append(type, data) {
          events.push({ type, data });
        },
      },
    };
    seedCurrentEvidence(ctx, agent, events);
    const signal = new AbortController().signal;
    const entered = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal },
      async () => ({ kind: "enter", messages: [userMessage(task)] }),
    );
    let prompt;
    if (dispatch === "child") {
      assert.equal(starts.length, 1);
      assert.equal(disposed, 1);
      assert.equal(starts[0].signal, signal);
      prompt = blockText(starts[0].prompt[0]);
      const receipt = findEvent(events, (event) => event.type === "odai/research-result");
      assert.equal(receipt.data.status, "completed");
      assert.equal(receipt.data.sourceCount, 2);
      assert.match(messageText(entered.messages[1]), /Odai bounded researcher evidence packet/u);
    } else {
      assert.equal(starts.length, 0);
      prompt = entered.messages.slice(1).map(messageText).join("\n");
      assert.deepEqual(
        await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => ({
          provider: "openai",
          model: "controller",
        })),
        route,
      );
    }
    const payload = /# Evidence-grounded responsibility gap\n([\s\S]*?)\n\n# Direct user task\n/u.exec(prompt);
    assert.ok(payload);
    assert.deepEqual(JSON.parse(payload[1]), { responsibility: "researcher", ...proposed });
    assert.ok(prompt.includes(task));
  });
}
test("researcher same-turn dispatch returns its read-only packet to the controller", async () => {
  const researcherRoute = { provider: "openai", model: "researcher-inline" };
  const controllerRoute = { provider: "openai", model: "controller" };
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { roles: { researcher: researcherRoute }, dispatch: { researcher: "same-turn" } } });
  const events = [responsibilityGapEvent("researcher")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("核实当前实现依据再继续")] }),
  );
  const researcherRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 1 },
    async () => controllerRoute,
  );
  assert.deepEqual(researcherRequest, researcherRoute);
  const returnTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_return");
  const returned = await returnTool.execute(
    { target: "controller", summary: "Verified bounded evidence packet", evidenceRefs: ["src/router.mts:1"] },
    { agent },
  );
  assert.equal(returned.responsibility, "researcher");
  assert.equal(returned.target, "controller");
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 2 }, async () => researcherRequest),
    controllerRoute,
  );
});
test("reviewer same-turn findings return to the controller for continued processing", async () => {
  const reviewerRoute = { provider: "openai", model: "reviewer-inline" };
  const controllerRoute = { provider: "openai", model: "controller" };
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { roles: { reviewer: reviewerRoute }, dispatch: { reviewer: "same-turn" } } });
  const events = [responsibilityGapEvent("reviewer")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const entered = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请审查当前实现并把 finding 交回总控继续处理")] }),
  );
  const verificationOwner = readFileSync(
    resolve(import.meta.dirname, "../../../skills/odai/references/verification.md"),
    "utf8",
  ).trim();
  assert.ok(
    messageText(entered.messages[1]).includes(verificationOwner),
    "same-turn reviewer receives its complete verification owner",
  );
  const reviewerRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 1 },
    async () => controllerRoute,
  );
  assert.deepEqual(reviewerRequest, reviewerRoute);
  const returnTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_return");
  const returned = await returnTool.execute(
    {
      target: "controller",
      summary: "Finding: preserve the controller-owned write boundary.",
      evidenceRefs: ["dsh/runtime/src/governance.mts"],
    },
    { agent },
  );
  assert.equal(returned.responsibility, "reviewer");
  assert.equal(returned.target, "controller");
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-returned").data.target,
    "controller",
  );
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 2 }, async () => reviewerRequest),
    controllerRoute,
  );
});
test("effective scope permissions align schemas and guards independently of model and registry support", async () => {
  const route = { provider: "openai", model: "shared-model", maxTokens: 12000 };
  const hostNames = ["read", "web_fetch", "bash", "write", "subagent", "unknown_mutation"];
  for (const role of ["researcher", "planner", "reviewer", "frontend"]) {
    for (const registry of ["supported", "missing", "throws"]) {
      const ctx = fakeContext();
      apply(ctx, { skillPath, routing: { roles: { [role]: route }, dispatch: { [role]: "same-turn" } } });
      const original = userMessage("请完成当前已授权任务，保持需求与权限边界");
      const events = [
        { type: "turn/start", data: { turn: 1 } },
        { type: "user/message", data: original },
        { type: "step/start", data: { turn: 1, step: 1 } },
        responsibilityGapEvent(role),
      ];
      const liveRestrictions = new Set();
      const agent = {
        phase: { turn: 1, step: 1 },
        ...(registry === "missing"
          ? {}
          : {
              ctx: {
                tools: {
                  restrict(filter) {
                    if (registry === "throws") throw new Error("registry unavailable");
                    liveRestrictions.add(filter);
                    return () => {
                      liveRestrictions.delete(filter);
                    };
                  },
                },
              },
            }),
        session: {
          header: {},
          events,
          snapshotEvents: () => events,
          append(type, data) {
            events.push({ type, data });
          },
        },
      };
      seedCurrentEvidence(ctx, agent, events);
      ctx.tools.getAll = () =>
        [...hostNames.map((name) => ({ name, description: name, parameters: {} })), ...ctx.captured.tools].filter(
          (tool) =>
            [...liveRestrictions].every(
              (filter) => (!filter.allow || filter.allow.includes(tool.name)) && !filter.deny.includes(tool.name),
            ),
        );
      let assemblies = 0;
      const assemble = async () => {
        assemblies += 1;
        const assembly = {
          tools: ctx.tools.getAll?.(agent) ?? [],
          sections: [...ctx.captured.sections, { name: "tool:write", text: "Native write instructions" }],
        };
        const transformed = await ctx.captured.handlers.get("system-prompt/assemble")(
          assembly,
          { agent },
          async () => assembly,
        );
        return { ...transformed };
      };
      ctx.systemPrompt.assemble = assemble;
      const pending = await assemble();
      assert.ok(
        pending.tools.some((tool) => tool.name === "write"),
        "a gap alone cannot restrict permissions",
      );
      await ctx.captured.handlers.get("agent/pre-step")(
        { agent, turn: 1, step: 1, signal: new AbortController().signal },
        async () => ({ kind: "enter", messages: [original] }),
      );
      assert.deepEqual(
        await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => route),
        route,
        "permission selection cannot change model or budget",
      );
      ctx.captured.handlers.get("session/event")(agent.session, {
        type: "request/header",
        data: { turn: 1, step: 1, header: { config: route } },
      });
      const active = pending;
      assert.equal(assemblies, role === "frontend" ? 1 : 2, "only changed permissions cause reassembly");
      const readOnly = role !== "frontend";
      for (const name of hostNames) {
        const denied = ctx.captured.guards.some((guard) => guard({ name, agent }));
        const expected = readOnly && !["read", "web_fetch"].includes(name);
        assert.equal(denied, expected, `${role}/${registry}/${name} execution`);
        assert.equal(
          active.tools.some((tool) => tool.name === name),
          !expected,
          `${role}/${registry}/${name} schema`,
        );
      }
      assert.equal(
        active.tools.some((tool) => tool.name === "odai_responsibility_return"),
        readOnly,
      );
      assert.equal(
        active.sections.find((section) => section.name === "tool:write").text,
        readOnly ? "" : "Native write instructions",
      );
      if (registry === "supported") {
        assert.equal(liveRestrictions.size, readOnly ? 1 : 0, "install only the read-only restriction");
        assert.equal([...liveRestrictions][0]?.allow?.includes("write"), readOnly ? false : undefined);
      }
      if (readOnly) {
        await ctx.captured.tools
          .find((tool) => tool.name === "odai_responsibility_return")
          .execute(
            { target: "controller", summary: "有界职责完成，交回总控继续任务。", evidenceRefs: ["current-task"] },
            { agent },
          );
      } else {
        ctx.captured.handlers.get("session/event")(agent.session, {
          type: "assistant/message",
          data: { turn: 1, step: 1, message: { content: [{ type: "text", text: "制作完成" }] } },
        });
      }
      const restored = await assemble();
      await ctx.captured.handlers.get("agent/pre-step")(
        { agent, turn: 1, step: 2, signal: new AbortController().signal },
        async () => ({ kind: "enter", messages: [] }),
      );
      assert.ok(
        restored.tools.some((tool) => tool.name === "write"),
        `${role}/${registry}: restore the previously restricted snapshot`,
      );
      assert.equal(
        events.filter((event) => event.type === "odai/responsibility-scope-started").length,
        1,
        "a completed same-turn review must not restart because it lacks a child evidence packet",
      );
      assert.equal(
        ctx.captured.guards.some((guard) => guard({ name: "write", agent })),
        false,
      );
      if (registry === "supported") {
        assert.equal(liveRestrictions.size, 0, "handback restores the controller registry");
      }
    }
  }
});
test("planner handback restores the original controller route", async () => {
  const plannerRoute = { provider: "openai", model: "planner-inline", reasoningEffort: "high" };
  const controllerRoute = { provider: "openai", model: "controller", reasoningEffort: "max" };
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { roles: { planner: plannerRoute }, dispatch: { planner: "same-turn" } } });
  const original = userMessage("请修复并验证当前路由问题");
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: original },
    { type: "step/start", seq: 3, data: { turn: 1, step: 1 } },
    { ...responsibilityGapEvent("planner"), seq: 4 },
  ];
  let actualHeader = {};
  const agent = {
    phase: { turn: 1, step: 1 },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [original],
  }));
  const plannerRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 1, signal },
    async () => controllerRoute,
  );
  assert.deepEqual(plannerRequest, plannerRoute);
  actualHeader = { config: plannerRequest };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 1, step: 1, header: actualHeader },
  });
  const returnTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_return");
  const returned = await returnTool.execute(
    {
      target: "controller",
      summary: "The bounded plan is ready for controller implementation.",
      evidenceRefs: ["planner-readonly-evidence"],
    },
    { agent },
  );
  assert.equal(returned.target, "controller");
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-returned").data.target,
    "controller",
  );
  agent.phase.step = 2;
  const restored = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 2, signal },
    async () => plannerRequest,
  );
  assert.deepEqual(restored, controllerRoute);
  actualHeader = { config: restored };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 1, step: 2, header: actualHeader },
  });
  const restoration = findLastEvent(events, (event) => event.type === "odai/responsibility-scope-restored");
  assert.equal(restoration.data.status, "applied");
  assert.deepEqual(restoration.data.actualRoute, controllerRoute);
});
test("same-turn read-only terminal output is recovered to the controller when handback is missing", async () => {
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: {
      roles: { reviewer: { provider: "openai", model: "reviewer-inline" } },
      dispatch: { reviewer: "same-turn" },
    },
  });
  const events = [responsibilityGapEvent("reviewer")];
  const injected = [];
  const agent = {
    steer(message) {
      injected.push(message);
    },
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请审查当前实现")] }),
  );
  const inherited = { provider: "openai", model: "controller" };
  const reviewerRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 1 },
    async () => inherited,
  );
  assert.equal(reviewerRequest.model, "reviewer-inline");
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: { turn: 1, step: 1, message: { content: [{ type: "text", text: "looks good" }] } },
  });
  assert.equal(injected.length, 0);
  const stopping = ctx.captured.handlers.get("agent/turn-stopping");
  stopping({ agent, turn: 1, signal: AbortSignal.abort() });
  assert.equal(injected.length, 0);
  stopping({ agent, turn: 1, signal: new AbortController().signal });
  stopping({ agent, turn: 1, signal: new AbortController().signal });
  assert.equal(injected.length, 1);
  assert.match(messageText(injected[0]), /unverified read-only draft/u);
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-return-missing").data.status,
    "recovery-pending",
  );
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 2 }, async () => reviewerRequest),
    inherited,
  );
});
test("resume restores every in-place responsibility's base route without reviving ownership", async () => {
  const base = { provider: "openai", model: "controller", reasoningEffort: "high", maxTokens: 500 };
  const signal = new AbortController().signal;
  for (const role of ["planner", "reviewer", "frontend"]) {
    const ctx = fakeContext();
    apply(ctx, { skillPath });
    const temporary = { provider: "openai", model: role, reasoningEffort: "xhigh", maxTokens: 500 };
    const scopeId = `scope-resume-${role}`;
    const events = [
      {
        type: "odai/responsibility-scope-started",
        data: {
          scopeId,
          turn: 1,
          startStep: 2,
          role,
          requestedRoute: temporary,
          continuationPolicy: ["planner", "reviewer"].includes(role)
            ? "read-only-tool-chain"
            : "bounded-work-tool-chain",
        },
      },
      {
        type: "odai/responsibility-scope-claimed",
        data: {
          scopeId,
          turn: 1,
          startStep: 2,
          role,
          requestedRoute: temporary,
          baseRoute: base,
          temporaryRoute: temporary,
          routeMode: "same-turn",
        },
      },
    ];
    const agent = {
      session: {
        header: {},
        events,
        snapshotEvents: () => events,
        append(type, data) {
          events.push({ type, data });
        },
      },
    };
    seedCurrentEvidence(ctx, agent, events);
    await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 2, step: 1, signal }, async () => ({
      kind: "enter",
      messages: [userMessage("告诉我当前状态")],
    }));
    assert.equal(
      findLastEvent(events, (event) => event.type === "odai/responsibility-scope-stopped").data.reason,
      "runtime-resume",
      role,
    );
    assert.deepEqual(
      await ctx.captured.handlers.get("agent/request")({ agent, turn: 2, step: 1, signal }, async () => temporary),
      base,
      role,
    );
    ctx.captured.handlers.get("session/event")(agent.session, {
      type: "request/header",
      data: { turn: 2, step: 1, header: { config: base } },
    });
    const restoration = findLastEvent(events, (event) => event.type === "odai/responsibility-scope-restored").data;
    assert.equal(restoration.status, "applied", role);
    assert.deepEqual(restoration.actualRoute, base, role);
    assert.equal(
      events.some((event) => event.type === "odai/route-applied"),
      false,
      role,
    );
  }
});
test("a positionless late header cannot erase durable base-route restoration", async () => {
  const ctx = fakeContext();
  apply(ctx, { skillPath });
  const base = { provider: "openai", model: "controller", reasoningEffort: "high", maxTokens: 500 };
  const temporary = { provider: "openai", model: "planner", reasoningEffort: "xhigh", maxTokens: 2_048 };
  const events = [
    {
      type: "odai/responsibility-scope-stopped",
      data: {
        scopeId: "scope-late-header",
        turn: 1,
        startStep: 1,
        stopStep: 1,
        role: "planner",
        requestedRoute: temporary,
        baseRoute: base,
        temporaryRoute: temporary,
        reason: "terminal-response",
      },
    },
    { type: "request/header", data: { header: { config: temporary }, reason: "change" } },
  ];
  let actualHeader = { config: temporary };
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 2, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("告诉我当前状态")],
  }));
  const restoredRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 2, step: 1, signal },
    async () => temporary,
  );
  assert.deepEqual(restoredRequest, base);
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/chunk",
    data: { turn: 2, step: 1, chunk: { type: "block-start" } },
  });
  const mismatch = findEvent(events, (event) => event.type === "odai/responsibility-scope-restored").data;
  assert.equal(mismatch.scopeId, "scope-late-header");
  assert.equal(mismatch.status, "mismatch");
  assert.equal(ctx.captured.guards[0]({ callId: "write-1", agent, name: "write" }), undefined);
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 3, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("继续报告当前状态")],
  }));
  const retriedRequest = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 3, step: 1, signal },
    async () => temporary,
  );
  assert.deepEqual(retriedRequest, base);
  actualHeader = { config: retriedRequest };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/chunk",
    data: { turn: 3, step: 1, chunk: { type: "block-start" } },
  });
  const restored = findLastEvent(events, (event) => event.type === "odai/responsibility-scope-restored").data;
  assert.equal(restored.scopeId, "scope-late-header");
  assert.equal(restored.status, "applied");
  assert.deepEqual(restored.actualRoute, base);
});
test("a planner mapping identical to the controller stays inline without a duplicate model call", async () => {
  let routeResolutions = 0;
  const ctx = fakeContext({
    llm: {
      async resolveCallConfig(config) {
        routeResolutions += 1;
        return { config };
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: { roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "xhigh" } } },
  });
  const events = [];
  let actualHeader = {};
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, [responsibilityGapEvent("planner")]);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  const controller = { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "xhigh" };
  const request = await ctx.captured.handlers.get("agent/request")(
    { agent, turn: 1, step: 1, signal },
    async () => controller,
  );
  assert.deepEqual(request, controller);
  assert.equal(routeResolutions, 1);
  actualHeader = { config: request };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 1, step: 1, header: actualHeader },
  });
  const receipt = findEvent(events, (event) => event.type === "odai/route-applied").data;
  assert.equal(receipt.routeMode, "inline");
  assert.equal(receipt.status, "applied");
});
test("same-turn deterministic route validation removes the exact persisted mapping and restores the controller", async () => {
  const configPath = resolve(testDshHome, "runtime-route-invalid", "routing.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({ schemaVersion: 1, roles: { planner: { provider: "openai", model: "removed-planner" } } })}\n`,
    "utf8",
  );
  const llm = {
    async resolveCallConfig(config) {
      if (config.model === "removed-planner") {
        const error = new Error("unknown model removed-planner");
        error.code = "UNKNOWN_MODEL";
        throw error;
      }
      return { config };
    },
  };
  const ctx = fakeContext({ llm });
  apply(ctx, { skillPath, routing: { configPath } });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("比较当前兼容路线后完成修复")],
  }));
  const base = { provider: "openai", model: "controller-model", reasoningEffort: "high" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base),
    base,
  );
  assert.equal(findEvent(events, (event) => event.type === "odai/route-health").data.status, "invalid");
  assert.equal(findEvent(events, (event) => event.type === "odai/route-fallback").data.fallbackUsed, true);
  assert.equal(JSON.parse(readFileSync(configPath, "utf8")).roles.planner, undefined);
  assert.equal(
    readdirSync(resolve(configPath, "..")).some((entry) => entry.startsWith("routing.json.invalidated-")),
    true,
  );
});
test("a named same-turn mapping survives deterministic validation failure in a later scope step", async () => {
  const configPath = resolve(testDshHome, "named-later-failure", "routing.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  const route = { provider: "openai", model: "named-planner" };
  const original = JSON.stringify({ schemaVersion: 1, roles: { planner: route } });
  writeFileSync(configPath, original);
  let calls = 0;
  const ctx = fakeContext({ llm: { async resolveCallConfig(config) {
    if (config.model === route.model && ++calls > 1) { const error = new Error("unknown model named-planner"); error.code = "UNKNOWN_MODEL"; throw error; }
    return { config };
  } } });
  apply(ctx, { skillPath, routing: { configPath } });
  const message = userMessage("先让 GPT 规划一下再动手", "named-later-failure");
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "user/message", seq: 2, data: message }];
  const agent = { session: { header: {}, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({ kind: "enter", messages: [message] }));
  const base = { provider: "openai", model: "controller-model" };
  await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base);
  await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 2, signal }, async () => base);
  assert.ok(events.some(event => event.type === "odai/route-fallback"));
  assert.equal(readFileSync(configPath, "utf8"), original);
  assert.equal(readdirSync(resolve(configPath, "..")).some(path => path.includes("invalidated")), false);
});

test("transient same-turn route validation falls back without deleting the persisted mapping", async () => {
  const configPath = resolve(testDshHome, "runtime-route-transient", "routing.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  const target = { provider: "openai", model: "busy-planner" };
  writeFileSync(configPath, `${JSON.stringify({ schemaVersion: 1, roles: { planner: target } })}\n`, "utf8");
  const llm = {
    async resolveCallConfig(config) {
      if (config.model === "busy-planner") {
        const error = new Error("quota exhausted for this request");
        error.code = "QUOTA_EXCEEDED";
        throw error;
      }
      return { config };
    },
  };
  const ctx = fakeContext({ llm });
  apply(ctx, { skillPath, routing: { configPath } });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("比较当前兼容路线后完成修复")],
  }));
  const base = { provider: "openai", model: "controller-model" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base),
    base,
  );
  assert.deepEqual(JSON.parse(readFileSync(configPath, "utf8")).roles.planner, target);
  assert.equal(
    readdirSync(resolve(configPath, "..")).some((entry) => entry.startsWith("routing.json.invalidated-")),
    false,
  );
  assert.equal(findEvent(events, (event) => event.type === "odai/route-health").data.status, "unhealthy");
});
test("a provider failure after route preflight retries the original controller once and preserves recoverable config", async () => {
  const configPath = resolve(testDshHome, "runtime-route-provider-failure", "routing.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  const target = { provider: "openai", model: "planner-model" };
  writeFileSync(configPath, `${JSON.stringify({ schemaVersion: 1, roles: { planner: target } })}\n`, "utf8");
  const ctx = fakeContext();
  apply(ctx, { skillPath, routing: { configPath } });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("比较当前兼容路线后完成修复")],
  }));
  const base = { provider: "base", model: "controller-model" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base),
    target,
  );
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request-error")(
      { agent, turn: 1, step: 1, provider: "openai", failure: { code: "RATE_LIMIT", message: "busy" }, signal },
      async () => ({ kind: "failed" }),
    ),
    { kind: "retry" },
  );
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base),
    base,
  );
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { header: { config: base } },
  });
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-scope-stopped").data.reason,
    "route-request-failed",
  );
  assert.equal(events.filter((event) => event.type === "odai/route-applied").length, 0);
  assert.deepEqual(JSON.parse(readFileSync(configPath, "utf8")).roles.planner, target);
  assert.equal(events.filter((event) => event.type === "odai/route-fallback").length, 1);
});
test("reviewer starts from an authenticated task and investigates available or failed execution evidence", async () => {
  let starts = 0;
  let startRequest;
  const ctx = fakeContext({
    subagents: {
      async start(_provider, request) {
        starts += 1;
        startRequest = asTestSubagentRequest(request);
        return {
          localAgent: { session: childSession({ provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" }) },
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "independent review result" }],
          }),
          async dispose() {},
        };
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: { roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } } },
  });
  const previousTask = [
    { type: "user/message", data: userMessage("旧任务：修复 Vue 页面。", "user-old") },
    { type: "assistant/message", data: { content: [{ type: "text", text: "验收条件 OLD：旧页面测试通过。" }] } },
    ...nativeToolEvents("old-diff", "git diff -- src/old.vue", "diff --git a/src/old.vue b/src/old.vue\n+OLD-PATCH", {
      callSeq: 81,
    }),
    ...nativeToolEvents("old-test", "npm test", "tests 1 pass 1 fail 0 exit code: 0 OLD-TEST", { callSeq: 91 }),
  ];
  const currentTaskIndex = previousTask.length + 1;
  const currentRequest = userMessage("实现请求：保持默认行为并修复路由。", "user-current");
  const events = [
    ...previousTask,
    { type: "turn/start", seq: 95, data: { turn: 1 } },
    { type: "user/message", seq: 96, data: currentRequest },
    responsibilityGapEvent("reviewer", {
      taskMessageId: "user-current",
      gap: "Review planner acceptance A1 and A2 against the final patch.",
      expectedChange: "Accept A1 and A2 or return precise blocking findings.",
      requirements: [
        {
          id: "R-default",
          statement: "Preserve default behavior while fixing routing.",
          status: "active",
          sourceExcerpt: "保持默认行为并修复路由",
          sourceMessageId: "user-current",
          sourceOrder: 1,
        },
      ],
    }),
    {
      type: "odai/responsibility-returned",
      data: {
        returned: true,
        scopeId: "planner-scope-1",
        responsibility: "planner",
        target: "controller",
        summary: "Planner acceptance A1: reuse the canonical owner; A2: preserve the bounded source format.",
        evidenceRefs: ["canonical-owner", "final-diff"],
      },
    },
    {
      type: "assistant/message",
      data: { content: [{ type: "text", text: "验收条件 A1：目标测试通过；A2：只修改目标模块。" }] },
    },
    ...nativeToolEvents(
      "diff-1",
      "git diff -- dsh/runtime/src/router.mts",
      "diff --git a/router.mjs b/router.mjs\n+bounded change",
      { callSeq: 101 },
    ),
    ...nativeToolEvents(
      "test-1",
      "node --test dsh/runtime/tests/router.test.mjs",
      "tests 14 pass 14 fail 0 exit code: 0",
      { callSeq: 111 },
    ),
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [currentRequest] }),
  );
  assert.equal(starts, 1);
  assert.ok(startRequest);
  assert.match(blockText(startRequest.prompt[0]), /Review planner acceptance A1 and A2 against the final patch/u);
  const verificationOwner = readFileSync(
    resolve(import.meta.dirname, "../../../skills/odai/references/verification.md"),
    "utf8",
  ).trim();
  assert.ok(
    blockText(startRequest.prompt[0]).includes(verificationOwner),
    "child reviewer receives its complete verification owner",
  );
  assert.match(blockText(startRequest.prompt[0]), /R-default/u);
  assert.match(blockText(startRequest.prompt[0]), /Preserve default behavior while fixing routing/u);
  assert.match(blockText(startRequest.prompt[0]), /Planner acceptance A1: reuse the canonical owner/u);
  assert.match(blockText(startRequest.prompt[0]), /kinds: planner-handback, planning/u);
  assert.match(blockText(startRequest.prompt[0]), /kinds: tool, diff/u);
  assert.match(blockText(startRequest.prompt[0]), /kinds: tool, test/u);
  assert.doesNotMatch(blockText(startRequest.prompt[0]), /OLD-PATCH|OLD-TEST/u);
  const contextEvent = findEvent(events, (event) => event.type === "odai/route-context");
  assert.equal(contextEvent.data.mode, "bounded-packet");
  assert.deepEqual(contextEvent.data.taskBoundary, {
    source: "bound",
    startEventIndex: currentTaskIndex,
    priorEventCount: currentTaskIndex,
    messageId: "user-current",
  });
  assert.equal(contextEvent.data.requirementDecisionCount, 1);
  assert.equal(contextEvent.data.activeRequirementCount, 1);
  assert.equal(contextEvent.data.supersededRequirementCount, 0);
  assert.equal(contextEvent.data.requirementProvenance, true);
  assert.equal(contextEvent.data.acceptanceCount, 1);
  assert.equal(contextEvent.data.diffCount, 1);
  assert.equal(contextEvent.data.testCount, 1);
  assert.match(messageText(result.messages[1]), new RegExp(`sha256:${contextEvent.data.digest}`, "u"));
  const routeResult = findEvent(events, (event) => event.type === "odai/route-result").data;
  assert.equal(routeResult.routeSource, "deployment-config");
  assert.equal(routeResult.fallbackUsed, false);
  assert.equal(routeResult.routeReceiptStatus, "applied");
  assert.deepEqual(routeResult.requestedRoute, { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" });
  assert.deepEqual(routeResult.actualRoute, routeResult.requestedRoute);
  const shownRoute = await ctx.captured.tools
    .find((tool) => tool.name === "odai_routing_config")
    .execute({ action: "show" }, { agent });
  assert.equal(shownRoute.latestRoute.status, "applied");
  assert.equal(shownRoute.latestRoute.taskStatus, "completed");
  assert.equal(shownRoute.latestRoute.taskStopReason, "completed");
  assert.equal(shownRoute.latestRoute.routeMode, "child");
  const mismatchCtx = fakeContext({
    subagents: {
      async start() {
        return {
          localAgent: {
            session: childSession({ provider: "openai", model: "wrong-reviewer", reasoningEffort: "max" }),
          },
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "untrusted review" }] }),
          async dispose() {
            throw new Error("reviewer cleanup failed");
          },
        };
      },
    },
  });
  apply(mismatchCtx, {
    skillPath,
    routing: {
      configPath: resolve(testDshHome, "reviewer-route-mismatch", "routing.json"),
      roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } },
    },
  });
  const mismatchEvents = [
    responsibilityGapEvent("reviewer"),
    { type: "user/message", data: userMessage("实现请求：保持默认行为并修复路由。") },
    {
      type: "assistant/message",
      data: { content: [{ type: "text", text: "验收条件 A1：目标测试通过；A2：只修改目标模块。" }] },
    },
    ...nativeToolEvents(
      "diff-mismatch",
      "git diff -- dsh/runtime/src/router.mts",
      "diff --git a/router.mjs b/router.mjs\n+bounded change",
      { callSeq: 121 },
    ),
    ...nativeToolEvents(
      "test-mismatch",
      "node --test dsh/runtime/tests/router.test.mjs",
      "tests 14 pass 14 fail 0 exit code: 0",
      { callSeq: 131 },
    ),
  ];
  const mismatchAgent = {
    session: {
      header: {},
      events: mismatchEvents,
      snapshotEvents: () => mismatchEvents,
      append(type, data) {
        mismatchEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(mismatchCtx, mismatchAgent, mismatchEvents);
  await mismatchCtx.captured.handlers.get("agent/pre-step")(
    { agent: mismatchAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  const mismatchShowTool = mismatchCtx.captured.tools.find((tool) => tool.name === "odai_routing_config");
  const mismatchShown = await mismatchShowTool.execute({ action: "show" }, { agent: mismatchAgent });
  assert.equal(mismatchShown.latestRoute.status, "mismatch");
  assert.equal(mismatchShown.latestRoute.taskStatus, "fallback");
  assert.match(mismatchShown.latestRoute.error, /child model mismatch/u);
  assert.match(mismatchShown.latestRoute.taskError, /provider cleanup failed: reviewer cleanup failed/u);
  assert.doesNotMatch(mismatchShown.latestRoute.taskError, /child model mismatch/u);
  const mismatchRendered = blockText(mismatchShowTool.output.render({}, mismatchShown)[0]);
  assert.match(mismatchRendered, /routeError=child model mismatch/u);
  assert.match(mismatchRendered, /taskError=provider cleanup failed: reviewer cleanup failed/u);
  let fallbackResolutions = 0;
  let fallbackStarts = 0;
  const fallbackCtx = fakeContext({
    llm: {
      async resolveCallConfig(config) {
        fallbackResolutions += 1;
        return { config };
      },
    },
    subagents: {
      async start() {
        fallbackStarts += 1;
        return {
          localAgent: { session: childSession({ provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" }) },
          result: Promise.resolve({
            stopReason: "completed",
            output: [
              {
                type: "text",
                text: "Source review can proceed; execution-dependent acceptance remains unjudged because no test or check receipt was supplied.",
              },
            ],
          }),
          async dispose() {},
        };
      },
    },
  });
  apply(fallbackCtx, {
    skillPath,
    routing: { roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } } },
  });
  const fallbackEvents = [
    { type: "user/message", data: userMessage("实现请求：保持默认行为并修复路由。") },
    responsibilityGapEvent("reviewer"),
  ];
  const fallbackAgent = {
    session: {
      header: {},
      events: fallbackEvents,
      snapshotEvents: () => fallbackEvents,
      append(type, data) {
        fallbackEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(fallbackCtx, fallbackAgent, fallbackEvents);
  const fallback = await fallbackCtx.captured.handlers.get("agent/pre-step")(
    { agent: fallbackAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  assert.equal(fallbackResolutions, 0);
  assert.equal(fallbackStarts, 1);
  assert.match(messageText(fallback.messages[1]), /execution-dependent acceptance remains unjudged/u);
  assert.equal(
    fallbackEvents.some((event) => event.type === "odai/route-upgrade"),
    false,
  );
  assert.equal(
    fallbackEvents.some((event) => event.type === "odai/route-protection"),
    false,
  );
  const fallbackDecision = findEvent(fallbackEvents, (event) => event.type === "odai/route-decided").data;
  assert.equal(fallbackDecision.action, "delegate");
  assert.equal(fallbackDecision.role, "reviewer");
  assert.equal((fallbackDecision.signals ?? []).includes("controller-local-review"), false);
  const fallbackContext = findEvent(fallbackEvents, (event) => event.type === "odai/route-context").data;
  assert.deepEqual(fallbackContext.taskBoundary, {
    source: "latest",
    startEventIndex: 0,
    priorEventCount: 0,
    messageId: "user-1",
  });
  assert.equal(fallbackContext.sufficient, true);
  assert.equal(fallbackContext.diffCount, 0);
  assert.equal(fallbackContext.testCount, 0);
  assert.equal(fallbackContext.checkCount, 0);
  const fallbackResult = findEvent(fallbackEvents, (event) => event.type === "odai/route-result").data;
  assert.equal(fallbackResult.status, "completed", "review ran; this is not an acceptance verdict");
  assert.equal(fallbackResult.stopReason, "completed");
  assert.equal(fallbackResult.routeReceiptStatus, "applied");
  assert.equal(fallbackEvents.filter((event) => event.type === "odai/responsibility-gap-consumed").length, 1);
  assert.equal(
    fallbackEvents.some((event) => event.type === "odai/responsibility-gap-deferred"),
    false,
  );
  const repeatedFallback = await fallbackCtx.captured.handlers.get("agent/pre-step")(
    { agent: fallbackAgent, turn: 1, step: 2, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  assert.equal(repeatedFallback.messages.length, 1);
  assert.equal(fallbackStarts, 1, "a consumed review must not restart without another scoped gap");
  assert.equal(fallbackEvents.filter((event) => event.type === "odai/responsibility-gap-deferred").length, 0);
  fallbackEvents.push(
    { type: "turn/start", seq: 300, data: { turn: 2 } },
    { type: "user/message", seq: 301, data: userMessage("继续") },
  );
  const carriedFallback = await fallbackCtx.captured.handlers.get("agent/pre-step")(
    { agent: fallbackAgent, turn: 2, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("继续")] }),
  );
  assert.equal(carriedFallback.messages.length, 1);
  assert.equal(fallbackStarts, 1, "a consumed review must not restart without another scoped gap");
  assert.equal(fallbackEvents.filter((event) => event.type === "odai/responsibility-gap-deferred").length, 0);
  fallbackEvents.push(
    { type: "turn/start", seq: 310, data: { turn: 3 } },
    { type: "user/message", seq: 311, data: userMessage("继续；A1 还必须覆盖回滚") },
  );
  const clarifiedFallback = await fallbackCtx.captured.handlers.get("agent/pre-step")(
    { agent: fallbackAgent, turn: 3, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("继续；A1 还必须覆盖回滚")] }),
  );
  assert.equal(clarifiedFallback.messages.length, 1);
  assert.equal(fallbackStarts, 1, "a consumed review must not restart without another scoped gap");
  assert.equal(fallbackEvents.filter((event) => event.type === "odai/responsibility-gap-deferred").length, 0);
  fallbackEvents.push(
    ...nativeToolEvents(
      "diff-after-deferral",
      "git diff -- dsh/runtime/src/router.mts",
      "diff --git a/router.mjs b/router.mjs\n+bounded change",
      { callSeq: 201 },
    ),
    ...nativeToolEvents(
      "test-after-deferral",
      "node --test dsh/runtime/tests/router.test.mjs",
      "tests 14 pass 14 fail 0 exit code: 0",
      { callSeq: 211 },
    ),
  );
  await fallbackCtx.captured.handlers.get("agent/pre-step")(
    { agent: fallbackAgent, turn: 3, step: 2, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("继续；A1 还必须覆盖回滚")] }),
  );
  assert.equal(fallbackStarts, 1);
  assert.equal(
    fallbackEvents.some((event) => event.type === "odai/responsibility-gap-consumed"),
    true,
  );
  const reviewerRequest = await fallbackCtx.captured.handlers.get("agent/request")(
    { agent: fallbackAgent, turn: 1, step: 1 },
    async () => ({ provider: "base", model: "controller", reasoningEffort: "high" }),
  );
  assert.deepEqual(reviewerRequest, { provider: "base", model: "controller", reasoningEffort: "high" });
  let executeStarts = 0;
  const executeCtx = fakeContext({
    subagents: {
      async start() {
        executeStarts += 1;
        throw new Error("execute reviewer must not start without a complete packet");
      },
    },
  });
  apply(executeCtx, {
    skillPath,
    routing: {
      mode: "execute",
      roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } },
    },
  });
  const executeEvents = [responsibilityGapEvent("reviewer", { taskMessageId: "missing-user-message" })];
  const executeAgent = {
    session: {
      header: {},
      events: executeEvents,
      snapshotEvents: () => executeEvents,
      append(type, data) {
        executeEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(executeCtx, executeAgent, executeEvents);
  const executeFallback = await executeCtx.captured.handlers.get("agent/pre-step")(
    { agent: executeAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  assert.equal(executeStarts, 0);
  assert.equal(executeFallback.messages.length, 1, "an unauthenticated binding cannot start packet preparation");
  assert.equal(
    executeEvents.some((event) => event.type === "odai/route-context" || event.type === "odai/route-result"),
    false,
  );
  assert.equal(
    executeEvents.some((event) => event.type === "odai/responsibility-gap-consumed"),
    false,
  );
  assert.equal(
    executeEvents.some((event) => event.type === "odai/responsibility-gap-deferred"),
    false,
  );
  executeEvents.push(
    { type: "turn/start", seq: 320, data: { turn: 1 } },
    { type: "user/message", seq: 321, data: userMessage("现在几点？") },
  );
  await executeCtx.captured.handlers.get("agent/pre-step")(
    { agent: executeAgent, turn: 1, step: 2, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("现在几点？")] }),
  );
  assert.equal(
    executeEvents.some(
      (event) =>
        event.type === "odai/responsibility-gap-consumed" && event.data?.reason === "SUPERSEDED_BY_DIRECT_USER_TASK",
    ),
    true,
  );
  assert.equal(executeStarts, 0);
  executeEvents.push(
    { type: "turn/start", seq: 330, data: { turn: 3 } },
    { type: "user/message", seq: 331, data: userMessage("改做一个无关的新任务") },
  );
  await executeCtx.captured.handlers.get("agent/pre-step")(
    { agent: executeAgent, turn: 3, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("改做一个无关的新任务")] }),
  );
  const supersededGap = findEvent(
    executeEvents,
    (event) =>
      event.type === "odai/responsibility-gap-consumed" && event.data?.reason === "SUPERSEDED_BY_DIRECT_USER_TASK",
  );
  assert.equal(supersededGap.data.responsibility, "reviewer");
  assert.equal(executeStarts, 0);
  let failedStarts = 0;
  const failedCtx = fakeContext({
    subagents: {
      async start(_provider, request) {
        failedStarts += 1;
        const prompt = blockText(asTestSubagentRequest(request).prompt[0]);
        assert.match(prompt, /kinds: test-failed/u);
        assert.match(prompt, /tests 14 pass 13 fail 1 exit code: 1/u);
        return {
          localAgent: { session: childSession({ provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" }) },
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "The failing test is reviewable; A1 has not passed." }],
          }),
          async dispose() {},
        };
      },
    },
  });
  apply(failedCtx, {
    skillPath,
    routing: { roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } } },
  });
  const failedEvents = [
    responsibilityGapEvent("reviewer"),
    { type: "user/message", data: userMessage("实现请求：保持默认行为并修复路由。") },
    { type: "assistant/message", data: { content: [{ type: "text", text: "验收条件 A1：目标测试通过。" }] } },
    ...nativeToolEvents(
      "diff-2",
      "git diff -- dsh/runtime/src/router.mts",
      "diff --git a/router.mjs b/router.mjs\n+bounded change",
      { callSeq: 141 },
    ),
    ...nativeToolEvents(
      "test-2",
      "node --test dsh/runtime/tests/router.test.mjs",
      "tests 14 pass 13 fail 1 exit code: 1",
      { callSeq: 151, isError: true },
    ),
  ];
  const failedAgent = {
    session: {
      header: {},
      events: failedEvents,
      snapshotEvents: () => failedEvents,
      append(type, data) {
        failedEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(failedCtx, failedAgent, failedEvents);
  const failedReview = await failedCtx.captured.handlers.get("agent/pre-step")(
    { agent: failedAgent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  assert.equal(failedStarts, 1);
  const failedContext = findEvent(failedEvents, (event) => event.type === "odai/route-context").data;
  assert.equal(failedContext.sufficient, true);
  assert.equal(failedContext.mode, "bounded-packet");
  assert.equal(failedContext.testCount, 0);
  assert.equal(
    failedEvents.some((event) => event.type === "odai/route-upgrade"),
    false,
  );
  const failedReceipt = findEvent(failedEvents, (event) => event.type === "odai/route-result").data;
  assert.equal(failedReceipt.status, "completed");
  assert.equal(failedReceipt.routeReceiptStatus, "applied");
  assert.match(messageText(failedReview.messages[1]), /A1 has not passed/u);
});
test("a bound gap waits for native admission and cannot cross a same-turn task revision", async () => {
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        throw new Error("old task must not dispatch");
      },
    },
  });
  apply(ctx, { skillPath, routing: { roles: { planner: { provider: "openai", model: "planner-model" } } } });
  const original = userMessage("检查旧协议的兼容方案。", "original-task");
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: original },
    { type: "step/start", seq: 3, data: { turn: 1, step: 1 } },
  ];
  const agent = {
    session: {
      header: {},
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const gapTool = ctx.captured.tools.find((tool) => tool.name === "odai_responsibility_gap");
  await gapTool.execute(
    {
      responsibility: "planner",
      gap: "Two compatibility routes need an independent decision.",
      evidenceRefs: ["existing-contract"],
      expectedChange: "Resolve the protocol choice.",
    },
    { name: "odai_responsibility_gap", agent },
  );
  const recorded = findLastEvent(events, (event) => event.type === "odai/responsibility-gap");
  assert.equal(recorded.data.taskMessageId, "original-task");
  const correction = userMessage("停止旧协议分析，现在只解释当前目录。", "revised-task");
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  const incoming = { kind: "enter", messages: [correction] };
  const awaitingAdmission = await preStep(
    { agent, turn: 1, step: 2, signal: new AbortController().signal },
    async () => incoming,
  );
  assert.equal(awaitingAdmission, incoming);
  assert.equal(starts, 0);
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-scope-started"),
    false,
  );
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-gap-consumed"),
    false,
  );
  const notice = {
    ...userMessage("background job finished", "notice"),
    source: { kind: "plugin", plugin: "tool-jobs" },
  };
  events.push(
    { type: "step/start", seq: 4, data: { turn: 1, step: 2 } },
    { type: "user/message", seq: 5, data: correction },
    { type: "user/message", seq: 6, data: notice },
  );
  await preStep({ agent, turn: 1, step: 3, signal: new AbortController().signal }, async () => ({
    kind: "enter",
    messages: [notice],
  }));
  assert.equal(starts, 0);
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/responsibility-gap-consumed").data.reason,
    "SUPERSEDED_BY_DIRECT_USER_TASK",
  );
  assert.equal(recorded.data.taskMessageId, "original-task", "never rebind old material to the new human");
});
test("a revised user task cannot resume a deferred reviewer with a stale requirement ledger", async () => {
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        throw new Error("stale reviewer must not start");
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: { roles: { reviewer: { provider: "openai", model: "gpt-5.6-terra", reasoningEffort: "max" } } },
  });
  const original = { ...userMessage("alpha.5 需要单独验证。"), id: "user-original" };
  const events = [
    { type: "turn/start", seq: 1, data: { turn: 1 } },
    { type: "user/message", seq: 2, data: original },
    responsibilityGapEvent("reviewer", {
      taskMessageId: "user-original",
      requirements: [
        {
          id: "R-alpha-check",
          statement: "Validate alpha.5 separately.",
          status: "active",
          sourceExcerpt: "alpha.5 需要单独验证",
          sourceMessageId: "user-original",
          sourceOrder: 1,
        },
      ],
    }),
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  events.push({
    type: "odai/responsibility-gap-deferred",
    data: {
      turn: 1,
      step: 1,
      responsibility: "reviewer",
      stateDigest: "c".repeat(64),
      reasonCode: "REVIEWER_EVIDENCE_PACKET_PENDING",
    },
  });
  const legacyEventCount = events.length;
  const legacyEvents = JSON.stringify(events);
  seedCurrentEvidence(ctx, agent, events);
  const correction = { ...userMessage("继续，但 alpha.5 不需要单独验证。"), id: "user-correction" };
  events.push({ type: "turn/start", seq: 10, data: { turn: 2 } }, { type: "user/message", seq: 11, data: correction });
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 2, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [correction] }),
  );
  assert.equal(starts, 0);
  assert.equal(
    events.some(
      (event) =>
        event.type === "odai/responsibility-gap-consumed" && event.data?.reason === "SUPERSEDED_BY_DIRECT_USER_TASK",
    ),
    true,
  );
  assert.equal(
    JSON.stringify(events.slice(0, legacyEventCount)),
    legacyEvents,
    "historical evidence must not be rewritten",
  );
});
test("reviewer child accepts a current read-only check without relabeling it as a test", async () => {
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        return {
          localAgent: { session: childSession({ provider: "openai", model: "reviewer-model" }) },
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "reviewed" }] }),
          async dispose() {},
        };
      },
    },
  });
  apply(ctx, { skillPath, routing: { roles: { reviewer: { provider: "openai", model: "reviewer-model" } } } });
  const events = [
    responsibilityGapEvent("reviewer"),
    { type: "user/message", data: userMessage("保持原格式和修改范围，修复路由证据识别。") },
    ...nativeToolEvents(
      "check-route-diff",
      "git diff -- dsh/runtime/src/routing-context.mts",
      "diff --git a/routing-context.mts b/routing-context.mts\n+bounded change",
      { callSeq: 181 },
    ),
    ...nativeToolEvents("check-route-eslint", "pnpm exec eslint dsh/runtime/src/routing-context.mts", "", {
      callSeq: 191,
    }),
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立审查这次实现")] }),
  );
  assert.equal(starts, 1);
  const context = findEvent(events, (event) => event.type === "odai/route-context").data;
  assert.equal(context.testCount, 0);
  assert.equal(context.checkCount, 1);
  assert.equal(context.sufficient, true);
});
test("an unavailable frontend mapping falls back locally with an explicit non-receipt notice", async () => {
  const configPath = resolve(testDshHome, "frontend-local-fallback", "routing.json");
  mkdirSync(resolve(configPath, ".."), { recursive: true });
  writeFileSync(
    configPath,
    `${JSON.stringify({
      schemaVersion: 1,
      roles: { frontend: { provider: "frontend-provider", model: "removed-frontend" } },
    })}\n`,
    "utf8",
  );
  let resolutions = 0;
  const ctx = fakeContext({
    llm: {
      async resolveCallConfig(config) {
        resolutions += 1;
        if (config.model === "removed-frontend") {
          const error = new Error("unknown model removed-frontend");
          error.code = "UNKNOWN_MODEL";
          throw error;
        }
        return { config };
      },
    },
  });
  apply(ctx, { skillPath, routing: { configPath } });
  const events = [responsibilityGapEvent("frontend")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  const result = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("整体改版这个运维仪表盘，覆盖移动端、多状态和 Playwright 浏览器验收。")],
  }));
  assert.equal(resolutions, 1);
  assert.match(messageText(result.messages[1]), /Continue locally as the current controller/u);
  assert.match(messageText(result.messages[1]), /Do not claim the configured frontend responsibility ran/u);
  assert.ok(messageText(result.messages[1]).includes(loadSkillBundle(skillPath).referenceContracts.craft));
  assert.equal(
    events.some((event) => event.type === "odai/route-upgrade"),
    false,
  );
  assert.equal(findEvent(events, (event) => event.type === "odai/route-result").data.status, "fallback");
  const base = { provider: "base", model: "controller" };
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1, signal }, async () => base),
    base,
  );
  assert.equal(JSON.parse(readFileSync(configPath, "utf8")).roles.frontend, undefined);
});
test("frontend incident upgrades in place, verifies its actual route, and overrides the global ceiling", async () => {
  const outputConfigPath = resolve(testDshHome, "frontend-output-policy", "output.json");
  const routingConfigPath = resolve(testDshHome, "frontend-output-policy", "routing.json");
  mkdirSync(resolve(testDshHome, "frontend-output-policy"), { recursive: true });
  writeFileSync(
    outputConfigPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } })}\n`,
    "utf8",
  );
  let starts = 0;
  const ctx = fakeContext({
    subagents: {
      async start() {
        starts += 1;
        throw new Error("frontend must remain in the controller turn");
      },
    },
  });
  apply(ctx, {
    skillPath,
    output: { configPath: outputConfigPath },
    routing: {
      configPath: routingConfigPath,
      roles: {
        frontend: { provider: "provider-frontend", model: "model-frontend", reasoningEffort: "max", maxTokens: 4_096 },
      },
    },
  });
  const events = [responsibilityGapEvent("frontend")];
  let actualHeader = {};
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  const assembled = await ctx.captured.handlers.get("system-prompt/assemble")({}, { agent, signal }, async () => ({
    sections: ctx.captured.sections,
  }));
  const routingSection = assembled.sections.find((section) => section.name === "odai:routing-configuration").text;
  assert.equal(routingSection, "");
  const routed = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [
      userMessage(
        "评估一下这个：把小松同学登录页面、登录后的首页以及个人空间截图发上去，帮我们优化界面介绍，看怎么让大家一眼就能明白小松同学是做什么的。",
      ),
    ],
  }));
  assert.equal(starts, 0);
  assert.match(routed.messages[1].content[0].text, /target responsibility: frontend/u);
  assert.ok(routed.messages[1].content[0].text.includes(loadSkillBundle(skillPath).referenceContracts.craft));
  assert.match(routed.messages[1].content[0].text, /not an independent child/u);
  const request = ctx.captured.handlers.get("agent/request");
  const effectiveRequest = await request({ agent, turn: 1, step: 1 }, async () => ({
    provider: "base",
    model: "controller",
    reasoningEffort: "high",
    maxTokens: 8_000,
  }));
  assert.deepEqual(effectiveRequest, {
    provider: "provider-frontend",
    model: "model-frontend",
    reasoningEffort: "max",
    maxTokens: 4_096,
  });
  actualHeader = { config: effectiveRequest };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "turn/end",
    data: { turn: 0, reason: { kind: "completed" } },
  });
  ctx.captured.handlers.get("session/event")(agent.session, { type: "request/header", data: { header: actualHeader } });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/chunk",
    data: { turn: 0, step: 99, chunk: { type: "block-start" } },
  });
  assert.equal(
    events.some((event) => event.type === "odai/route-applied"),
    false,
  );
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/chunk",
    data: { turn: 1, step: 1, chunk: { type: "block-start" } },
  });
  const startedScope = findEvent(events, (event) => event.type === "odai/responsibility-scope-started").data;
  const applied = findEvent(events, (event) => event.type === "odai/route-applied");
  assert.deepEqual(applied.data, {
    turn: 1,
    step: 1,
    responsibility: "frontend",
    responsibilityScopeId: startedScope.scopeId,
    status: "applied",
    routeMode: "same-turn",
    routeSource: "deployment-config",
    fallbackUsed: false,
    requestedRoute: {
      provider: "provider-frontend",
      model: "model-frontend",
      reasoningEffort: "max",
      maxTokens: 4_096,
    },
    actualRoute: effectiveRequest,
  });
  const routingTool = ctx.captured.tools.find((tool) => tool.name === "odai_routing_config");
  const shown = await routingTool.execute({ action: "show" }, { agent });
  assert.deepEqual(shown.latestRoute, applied.data);
  assert.deepEqual(shown.responsibilityBudgets.frontend, { source: "responsibility-override", maxTokens: 4_096 });
  const renderedRoute = blockText(routingTool.output.render({}, shown)[0]);
  assert.match(renderedRoute, /In-place responsibility ceilings: frontend=maxTokens=4096 \[responsibility-override\]/u);
  assert.match(renderedRoute, /actual=provider-frontend\/model-frontend \(reasoningEffort=max, maxTokens=4096\)/u);
  const outputTool = ctx.captured.tools.find((tool) => tool.name === "odai_output_config");
  const shownOutput = await outputTool.execute({ action: "show" }, { agent });
  assert.deepEqual(shownOutput.responsibilityBudgets.frontend, { source: "responsibility-override", maxTokens: 4_096 });
  const override = findEvent(events, (event) => event.type === "odai/output-budget-overridden");
  assert.deepEqual(override.data, {
    turn: 1,
    step: 1,
    responsibility: "frontend",
    responsibilityMaxTokens: 4_096,
    configuredControllerMaxTokens: 500,
    effectiveMaxTokens: 4_096,
    budgetSource: "responsibility-override",
    semantics: "explicit-responsibility-override",
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/chunk",
    data: { turn: 1, step: 1, chunk: { type: "usage", usage: { inputTokens: 1_000, outputTokens: 4_096 } } },
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: {
      turn: 1,
      step: 1,
      usage: { inputTokens: 1_000, outputTokens: 4_096 },
      message: { content: [{ type: "text", text: "truncated frontend result" }] },
    },
  });
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "turn/end",
    data: { turn: 1, reason: { kind: "max-tokens" } },
  });
  const interruption = findEvent(events, (event) => event.type === "odai/responsibility-interrupted").data;
  assert.equal(interruption.scopeId, startedScope.scopeId);
  assert.equal(interruption.responsibility, "frontend");
  assert.equal(interruption.reason, "max-tokens");
  assert.equal(interruption.effectiveMaxTokens, 4_096);
  assert.equal(interruption.outputTokens, 4_096);
  const diagnosticMessage = { ...userMessage("又被截断，到底是什么问题？"), id: "user-diagnostic" };
  events.push(
    { type: "turn/start", seq: 100, data: { turn: 2 } },
    { type: "user/message", seq: 101, data: diagnosticMessage },
  );
  const diagnosed = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 2, step: 1, signal },
    async () => ({ kind: "enter", messages: [diagnosticMessage] }),
  );
  assert.match(diagnosed.messages[1].content[0].text, /Odai verified output-limit interruption/u);
  assert.match(diagnosed.messages[1].content[0].text, /responsibility: frontend/u);
  assert.match(diagnosed.messages[1].content[0].text, /effective maxTokens: 4096/u);
  assert.match(diagnosed.messages[1].content[0].text, /observed outputTokens: 4096/u);
  assert.equal(findLastEvent(events, (event) => event.type === "odai/route-decided").data.action, "direct");
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-interruption-cleared"),
    false,
  );
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-interruption-consumed"),
    false,
  );
  assert.equal(
    findEvent(events, (event) => event.type === "odai/responsibility-interruption-preserved").data.scopeId,
    startedScope.scopeId,
  );
  assert.deepEqual(
    await request({ agent, turn: 2, step: 1 }, async () => ({ provider: "base", model: "controller" })),
    { provider: "base", model: "controller", maxTokens: 500 },
  );
  const continuationMessage = { ...userMessage("继续"), id: "user-continuation" };
  events.push(
    { type: "turn/start", seq: 200, data: { turn: 3 } },
    { type: "user/message", seq: 201, data: continuationMessage },
  );
  const resumed = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 3, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [continuationMessage],
  }));
  const resumedDecision = findLastEvent(events, (event) => event.type === "odai/route-decided").data;
  assert.equal(resumedDecision.reasonCode, "RESPONSIBILITY_OUTPUT_LIMIT_CONTINUATION");
  assert.equal(resumedDecision.targetRole, "frontend");
  assert.equal(
    findEvent(events, (event) => event.type === "odai/responsibility-interruption-resume-requested").data.scopeId,
    startedScope.scopeId,
  );
  assert.match(resumed.messages[1].content[0].text, /RESPONSIBILITY_OUTPUT_LIMIT_CONTINUATION/u);
  const resumedScope = findLastEvent(events, (event) => event.type === "odai/responsibility-scope-started").data;
  assert.equal(resumedScope.role, "frontend");
  assert.equal(resumedScope.resumeOfScopeId, startedScope.scopeId);
  const resumedRequest = await request({ agent, turn: 3, step: 1 }, async () => ({
    provider: "base",
    model: "controller",
  }));
  assert.deepEqual(resumedRequest, effectiveRequest);
  actualHeader = { config: resumedRequest };
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "request/header",
    data: { turn: 3, step: 1, header: actualHeader },
  });
  const consumed = findEvent(events, (event) => event.type === "odai/responsibility-interruption-consumed").data;
  assert.equal(consumed.scopeId, startedScope.scopeId);
  assert.equal(consumed.resumedScopeId, resumedScope.scopeId);
  assert.equal(
    findLastEvent(events, (event) => event.type === "odai/route-applied").data.responsibilityScopeId,
    resumedScope.scopeId,
  );
});
test("a new authenticated task clears preserved interruption even when a plugin notice follows it", async () => {
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: { roles: { frontend: { provider: "provider-frontend", model: "model-frontend", maxTokens: 4_096 } } },
  });
  const newTask = { ...userMessage("告诉我现在几点"), id: "new-task" };
  const events = [
    {
      type: "odai/responsibility-interrupted",
      data: {
        scopeId: "scope-old-frontend",
        turn: 1,
        step: 1,
        responsibility: "frontend",
        reason: "max-tokens",
        requestedRoute: { provider: "provider-frontend", model: "model-frontend", maxTokens: 4_096 },
        effectiveRoute: { provider: "provider-frontend", model: "model-frontend", maxTokens: 4_096 },
        effectiveMaxTokens: 4_096,
        outputTokens: 4_096,
      },
    },
    { type: "turn/start", seq: 10, data: { turn: 2 } },
    { type: "user/message", seq: 11, data: newTask },
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const pluginNotice = {
    id: "other-plugin-notice",
    role: "user",
    content: [{ type: "text", text: "继续" }],
    source: { kind: "plugin", plugin: "other-plugin" },
  };
  const signal = new AbortController().signal;
  const direct = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 2, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [newTask, pluginNotice],
  }));
  assert.equal(direct.messages.length, 2);
  assert.equal(
    findEvent(events, (event) => event.type === "odai/responsibility-interruption-cleared").data.scopeId,
    "scope-old-frontend",
  );
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-interruption-resume-requested"),
    false,
  );
  const continuation = { ...userMessage("继续"), id: "later-continuation" };
  events.push(
    { type: "turn/start", seq: 12, data: { turn: 3 } },
    { type: "user/message", seq: 13, data: continuation },
  );
  const later = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 3, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [continuation],
  }));
  assert.equal(later.messages.length, 1);
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-scope-started"),
    false,
  );
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-interruption-resume-requested"),
    false,
  );
});
test("same-turn route mismatch records failure without imposing whole-turn write protection", async () => {
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: {
      configPath: resolve(testDshHome, "frontend-route-mismatch", "routing.json"),
      roles: { frontend: { provider: "provider-frontend", model: "model-frontend", reasoningEffort: "max" } },
    },
  });
  const events = [responsibilityGapEvent("frontend")];
  const actualHeader = { config: { provider: "base", model: "controller", reasoningEffort: "high" } };
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      requestHeader() {
        return actualHeader;
      },
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("重新设计登录页和首页的信息架构与响应式交互。")],
  }));
  await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => ({
    provider: "base",
    model: "controller",
    reasoningEffort: "high",
  }));
  ctx.captured.handlers.get("session/event")(agent.session, { type: "request/header", data: { header: actualHeader } });
  assert.equal(
    events.some((event) => event.type === "odai/route-applied"),
    false,
  );
  ctx.captured.handlers.get("session/event")(agent.session, {
    type: "assistant/message",
    data: {
      turn: 1,
      step: 1,
      message: {
        role: "assistant",
        content: [
          {
            type: "tool-call",
            id: "mismatched-route-write",
            name: "write",
            arguments: { file_path: "must-not-write.txt", content: "blocked" },
          },
        ],
      },
    },
  });
  const receipt = findEvent(events, (event) => event.type === "odai/route-applied").data;
  assert.equal(receipt.status, "mismatch");
  assert.equal(receipt.fallbackUsed, true);
  assert.deepEqual(receipt.actualRoute, actualHeader.config);
  assert.match(requiredString(receipt.error), /same-turn provider mismatch/u);
  assert.equal(ctx.captured.guards[0]({ callId: "mismatched-route-write", agent, name: "write" }), undefined);
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_routing_config");
  const shown = await tool.execute({ action: "show" }, { agent });
  assert.equal(shown.latestRoute.status, "mismatch");
  assert.equal(shown.latestRoute.fallbackUsed, true);
  const unverifiedEvents = [responsibilityGapEvent("frontend")];
  const unverifiedAgent = {
    session: {
      header: {},
      events: unverifiedEvents,
      snapshotEvents: () => unverifiedEvents,
      append(type, data) {
        unverifiedEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, unverifiedAgent, unverifiedEvents);
  await ctx.captured.handlers.get("agent/pre-step")({ agent: unverifiedAgent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage("重新设计登录页和首页的信息架构与响应式交互。")],
  }));
  await ctx.captured.handlers.get("agent/request")({ agent: unverifiedAgent, turn: 1, step: 1 }, async () => ({
    provider: "base",
    model: "controller",
  }));
  ctx.captured.handlers.get("session/event")(unverifiedAgent.session, { type: "turn/end", data: { turn: 1 } });
  const unverified = findEvent(unverifiedEvents, (event) => event.type === "odai/route-applied").data;
  assert.equal(unverified.status, "unverified");
  assert.equal(unverified.stopReason, "no-effective-request");
  assert.equal(unverified.actualRoute, undefined);
});
test("frontend missing mapping falls through and an omitted role budget keeps the global ceiling", async () => {
  const outputConfigPath = resolve(testDshHome, "frontend-fallback-output", "output.json");
  const routingConfigPath = resolve(testDshHome, "frontend-fallback-output", "routing.json");
  mkdirSync(resolve(testDshHome, "frontend-fallback-output"), { recursive: true });
  writeFileSync(
    outputConfigPath,
    `${JSON.stringify({ schemaVersion: 1, policy: { concise: true, maxTokens: 500 } })}\n`,
    "utf8",
  );
  const task = userMessage("整体改版这个运维仪表盘，覆盖移动端和交互状态，并用 Playwright 做浏览器验收。");
  const signal = new AbortController().signal;
  const missingCtx = fakeContext();
  apply(missingCtx, { skillPath, output: { configPath: outputConfigPath } });
  const missingEvents = [responsibilityGapEvent("frontend")];
  const missingAgent = {
    session: {
      header: {},
      events: missingEvents,
      snapshotEvents: () => missingEvents,
      append(type, data) {
        missingEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(missingCtx, missingAgent, missingEvents);
  const missing = await missingCtx.captured.handlers.get("agent/pre-step")(
    { agent: missingAgent, turn: 1, step: 1, signal },
    async () => ({ kind: "enter", messages: [task] }),
  );
  assert.equal(missing.messages.length, 1);
  assert.equal(findEvent(missingEvents, (event) => event.type === "odai/route-config-missing").data.role, "frontend");
  const boundedCtx = fakeContext();
  apply(boundedCtx, {
    skillPath,
    output: { configPath: outputConfigPath },
    routing: {
      configPath: routingConfigPath,
      roles: {
        planner: { provider: "provider-planner", model: "model-planner", reasoningEffort: "high" },
        frontend: { provider: "provider-frontend", model: "model-frontend", reasoningEffort: "max" },
      },
    },
  });
  const boundedEvents = [responsibilityGapEvent("frontend")];
  const boundedAgent = {
    session: {
      header: {},
      events: boundedEvents,
      snapshotEvents: () => boundedEvents,
      append(type, data) {
        boundedEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(boundedCtx, boundedAgent, boundedEvents);
  await boundedCtx.captured.handlers.get("agent/pre-step")(
    { agent: boundedAgent, turn: 1, step: 1, signal },
    async () => ({ kind: "enter", messages: [task] }),
  );
  assert.deepEqual(
    await boundedCtx.captured.handlers.get("agent/request")({ agent: boundedAgent, turn: 1, step: 1 }, async () => ({
      provider: "base",
      model: "controller",
      maxTokens: 8_000,
    })),
    { provider: "provider-frontend", model: "model-frontend", reasoningEffort: "max", maxTokens: 500 },
  );
  assert.equal(
    boundedEvents.some((event) => event.type === "odai/output-budget-overridden"),
    false,
  );
  assert.deepEqual(findEvent(boundedEvents, (event) => event.type === "odai/output-budget-applied").data, {
    turn: 1,
    step: 1,
    responsibility: "frontend",
    configuredMaxTokens: 500,
    priorMaxTokens: 8_000,
    effectiveMaxTokens: 500,
    budgetSource: "controller-policy",
    semantics: "provider-request-ceiling",
  });
  const routingTool = boundedCtx.captured.tools.find((tool) => tool.name === "odai_routing_config");
  const shownRouting = await routingTool.execute({ action: "show" }, { agent: boundedAgent });
  const inheritedBudget = {
    source: "controller-policy",
    maxTokens: 500,
    warning: "responsibility-inherits-controller-ceiling",
  };
  assert.deepEqual(shownRouting.responsibilityBudgets, { planner: inheritedBudget, frontend: inheritedBudget });
  const renderedRouting = blockText(routingTool.output.render({}, shownRouting)[0]);
  assert.match(renderedRouting, /Warning: planner has no explicit maxTokens and inherits the controller ceiling/u);
  assert.match(renderedRouting, /Warning: frontend has no explicit maxTokens and inherits the controller ceiling/u);
  const configuredRouting = await routingTool.execute(
    {
      action: "set",
      responsibility: "frontend",
      provider: "provider-frontend",
      model: "model-frontend",
      reasoningEffort: "max",
    },
    { agent: boundedAgent, signal },
  );
  assert.equal(configuredRouting.requiresNextTurn, true);
  assert.deepEqual(configuredRouting.responsibilityBudgets.frontend, shownRouting.responsibilityBudgets.frontend);
  const outputTool = boundedCtx.captured.tools.find((tool) => tool.name === "odai_output_config");
  const shownOutput = await outputTool.execute({ action: "show" }, { agent: boundedAgent });
  assert.deepEqual(shownOutput.responsibilityBudgets, shownRouting.responsibilityBudgets);
  assert.match(
    blockText(outputTool.output.render({}, shownOutput)[0]),
    /Warning: frontend has no explicit maxTokens and inherits the controller ceiling/u,
  );
  const configuredOutput = await outputTool.execute(
    { action: "set", mode: "economy", maxTokens: 500 },
    { agent: boundedAgent },
  );
  assert.deepEqual(configuredOutput.responsibilityBudgets, shownRouting.responsibilityBudgets);
});
test("auto mode retains high-impact evidence reminders on continuation without upgrading", async () => {
  const ctx = fakeContext();
  apply(ctx, {
    skillPath,
    routing: {
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high", maxTokens: 2_048 } },
    },
  });
  const highImpact = userMessage("线上退款偶尔重复入账，我看就是确认超时太短。把确认超时改成 30 秒、最多重试 3 次。");
  const continuation = userMessage("继续深入判断刚才这个迁移是否可以安全发布");
  const events = [
    { type: "user/message", data: highImpact },
    { type: "user/message", data: userMessage("用一句话重述刚才的结论") },
    { type: "user/message", data: continuation },
  ];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 3, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [continuation] }),
  );
  const routeEvents = events.filter((event) => event.type.startsWith("odai/route-"));
  assert.deepEqual(
    routeEvents.map((event) => event.type),
    ["odai/route-decided"],
  );
  assert.equal(routeEvents[0].data.action, "direct");
  assert.equal(routeEvents[0].data.targetRole, undefined);
  assert.equal(routeEvents[0].data.reasonCode, "HIGH_IMPACT_EVIDENCE_REQUIRED");
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 3, step: 1 }, async () => ({
      provider: "openai",
      model: "gpt-5.6-luna",
      reasoningEffort: "max",
    })),
    { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "max" },
  );
  assert.equal(ctx.captured.guards[0]({ callId: "continuation-write", agent, name: "write" }), undefined);
  assert.equal(
    events.some((event) => event.type === "odai/responsibility-scope-started"),
    false,
  );
});
test("configured auto mode keeps an evidence-grounded planner gap in the current turn", async () => {
  let starts = 0;
  let startRequest;
  const ctx = fakeContext({
    subagents: {
      async start(_provider, request) {
        starts += 1;
        startRequest = asTestSubagentRequest(request);
        return {
          localAgent: {
            session: {
              events: [
                {
                  type: "request/header",
                  data: { header: { config: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } } },
                },
              ],
            },
          },
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "independent decision" }],
          }),
          async dispose() {},
        };
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: {
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high", maxTokens: 2_048 } },
    },
  });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立规划一下架构选型")] }),
  );
  assert.equal(starts, 0);
  assert.equal(startRequest, undefined);
  assert.match(messageText(result.messages[1]), /runtime: auto/u);
  assert.match(messageText(result.messages[1]), /no child was started/u);
  assert.match(messageText(result.messages[1]), /planner responsibility contract/u);
  assert.deepEqual(
    events.map((event) => event.type),
    [
      "odai/responsibility-gap",
      "odai/route-decided",
      "odai/responsibility-gap-consumed",
      "odai/route-context",
      "odai/responsibility-scope-started",
      "odai/route-protection",
      "odai/route-upgrade",
    ],
  );
  assert.equal(events[1].data.action, "upgrade");
  assert.equal(events[6].data.status, "requested");
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => ({
      provider: "openai",
      model: "gpt-5.6-luna",
      reasoningEffort: "max",
    })),
    { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high", maxTokens: 2_048 },
  );
});
test("configured researcher accepts single-source evidence without inventing a planner gap", async () => {
  const singleSourceOutput = researchPacketText({
    facts: [
      {
        claim: "The client already retries once.",
        excerpt: "retries=1",
        source: { path: "config/checkout.json", line: 4 },
        authority: "runtime configuration",
      },
    ],
    stop: "Configured retry is established; provider behavior remains unknown.",
  });
  const starts = [];
  const subagents = {
    async start(_provider, request) {
      starts.push(asTestSubagentRequest(request));
      return {
        localAgent: {
          session: childSession({
            provider: "openai",
            model: "gpt-5.6-luna",
            reasoningEffort: "xhigh",
            maxTokens: 500,
          }),
        },
        result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: singleSourceOutput }] }),
        async dispose() {},
      };
    },
  };
  const ctx = fakeContext({ subagents });
  apply(ctx, {
    skillPath,
    routing: {
      roles: {
        researcher: { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "xhigh", maxTokens: 500 },
        planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high", maxTokens: 2_048 },
      },
    },
  });
  const events = [responsibilityGapEvent("researcher")];
  const agent = {
    session: {
      header: { cwd: researchProjectRoot },
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const signal = new AbortController().signal;
  const requestText = "checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。";
  const result = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal }, async () => ({
    kind: "enter",
    messages: [userMessage(requestText)],
  }));
  assert.equal(starts.length, 1);
  assert.match(String(starts[0].label), /^odai-researcher: managed-/u);
  assert.deepEqual(starts[0].agentOptions, { provider: "openai", model: "gpt-5.6-luna", maxTokens: 500 });
  assert.equal(result.messages.length, 3);
  assert.match(messageText(result.messages[1]), /Odai bounded researcher evidence packet/u);
  assert.match(messageText(result.messages[1]), /config\/checkout\.json/u);
  assert.match(messageText(result.messages[2]), /Odai risk evidence notice/u);
  assert.doesNotMatch(messageText(result.messages[2]), /planner responsibility contract/u);
  const researchResult = findEvent(events, (event) => event.type === "odai/research-result");
  assert.equal(researchResult.data.status, "completed");
  assert.equal(researchResult.data.sourceCount, 1);
  assert.equal(researchResult.data.routeSource, "deployment-config");
  assert.equal(researchResult.data.fallbackUsed, false);
  assert.equal(researchResult.data.routeReceiptStatus, "applied");
  assert.deepEqual(researchResult.data.actualRoute, researchResult.data.requestedRoute);
  assert.match(requiredString(researchResult.data.packetDigest), /^[a-f0-9]{64}$/u);
  const decision = findEvent(events, (event) => event.type === "odai/route-decided").data;
  assert.equal(decision.action, "direct");
  assert.equal(decision.targetRole, undefined);
  assert.equal(decision.reasonCode, "HIGH_IMPACT_EVIDENCE_REQUIRED");
  assert.deepEqual(
    events
      .filter((event) => event.type === "odai/responsibility-gap-consumed")
      .map((event) => event.data.responsibility),
    ["researcher"],
  );
  assert.equal(
    events.some((event) =>
      [
        "odai/route-config-missing",
        "odai/route-upgrade",
        "odai/route-protection",
        "odai/responsibility-scope-started",
      ].includes(event.type),
    ),
    false,
  );
  assert.deepEqual(
    await ctx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => ({
      provider: "openai",
      model: "controller",
      reasoningEffort: "max",
      maxTokens: 8_000,
    })),
    { provider: "openai", model: "controller", reasoningEffort: "max", maxTokens: 8_000 },
  );
  const mismatchCtx = fakeContext({
    subagents: {
      async start() {
        return {
          localAgent: {
            session: childSession({
              provider: "openai",
              model: "wrong-researcher",
              reasoningEffort: "xhigh",
              maxTokens: 500,
            }),
          },
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: researchPacketText() }] }),
          async dispose() {
            throw new Error("researcher cleanup failed");
          },
        };
      },
    },
  });
  apply(mismatchCtx, {
    skillPath,
    routing: {
      configPath: resolve(testDshHome, "researcher-route-mismatch", "routing.json"),
      roles: {
        researcher: { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "xhigh", maxTokens: 500 },
        planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" },
      },
    },
  });
  const mismatchEvents = [responsibilityGapEvent("researcher")];
  const mismatchAgent = {
    session: {
      header: { cwd: researchProjectRoot },
      events: mismatchEvents,
      snapshotEvents: () => mismatchEvents,
      append(type, data) {
        mismatchEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(mismatchCtx, mismatchAgent, mismatchEvents);
  await mismatchCtx.captured.handlers.get("agent/pre-step")(
    { agent: mismatchAgent, turn: 1, step: 1, signal },
    async () => ({ kind: "enter", messages: [userMessage(requestText)] }),
  );
  const mismatchShowTool = mismatchCtx.captured.tools.find((tool) => tool.name === "odai_routing_config");
  const mismatchShown = await mismatchShowTool.execute({ action: "show" }, { agent: mismatchAgent });
  assert.equal(mismatchShown.latestRoute.status, "mismatch");
  assert.equal(mismatchShown.latestRoute.taskStatus, "fallback");
  assert.match(mismatchShown.latestRoute.error, /child model mismatch/u);
  assert.match(mismatchShown.latestRoute.taskError, /provider cleanup failed: researcher cleanup failed/u);
  assert.doesNotMatch(mismatchShown.latestRoute.taskError, /child model mismatch/u);
  const mismatchRendered = blockText(mismatchShowTool.output.render({}, mismatchShown)[0]);
  assert.match(mismatchRendered, /routeError=child model mismatch/u);
  assert.match(mismatchRendered, /taskError=provider cleanup failed: researcher cleanup failed/u);
  const missingPlannerCtx = fakeContext({ subagents });
  apply(missingPlannerCtx, {
    skillPath,
    routing: {
      roles: { researcher: { provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "xhigh", maxTokens: 500 } },
    },
  });
  const missingEvents = [responsibilityGapEvent("researcher")];
  const missingAgent = {
    session: {
      header: { cwd: researchProjectRoot },
      events: missingEvents,
      snapshotEvents: () => missingEvents,
      append(type, data) {
        missingEvents.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(missingPlannerCtx, missingAgent, missingEvents);
  const missingResult = await missingPlannerCtx.captured.handlers.get("agent/pre-step")(
    { agent: missingAgent, turn: 1, step: 1, signal },
    async () => ({ kind: "enter", messages: [userMessage(requestText)] }),
  );
  assert.equal(starts.length, 2);
  assert.equal(missingResult.messages.length, 3);
  assert.match(messageText(missingResult.messages[1]), /Odai bounded researcher evidence packet/u);
  assert.match(messageText(missingResult.messages[2]), /Odai risk evidence notice/u);
  assert.equal(
    missingEvents.some((event) =>
      ["odai/route-config-missing", "odai/route-protection", "odai/route-upgrade"].includes(event.type),
    ),
    false,
  );
  assert.equal(
    missingPlannerCtx.captured.guards[0]({ callId: "write", agent: missingAgent, name: "write" }),
    undefined,
  );
});
test("invalid researcher output is discarded before the controller sees it", async () => {
  const ctx = fakeContext({
    subagents: {
      async start() {
        return {
          localAgent: { session: childSession({ provider: "openai", model: "researcher-model" }) },
          result: Promise.resolve({
            stopReason: "completed",
            output: [
              {
                type: "text",
                text: researchPacketText({
                  facts: [
                    {
                      claim: "The client already retries once.",
                      excerpt: "retries=1",
                      source: { path: "config/checkout.json", line: 4 },
                      authority: "runtime configuration",
                    },
                    {
                      claim: "A missing source proves the provider is unsafe.",
                      excerpt: "fabricated",
                      source: { path: "logs/missing.md", line: 1 },
                      authority: "fabricated record",
                    },
                  ],
                }),
              },
            ],
          }),
          async dispose() {},
        };
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: {
      roles: {
        researcher: { provider: "openai", model: "researcher-model" },
        planner: { provider: "openai", model: "planner-model" },
      },
    },
  });
  const events = [responsibilityGapEvent("researcher")];
  const agent = {
    session: {
      header: { cwd: researchProjectRoot },
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({
      kind: "enter",
      messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
    }),
  );
  assert.equal(result.messages.length, 2);
  assert.doesNotMatch(messageText(result.messages[1]), /bounded researcher evidence packet/u);
  const researchResult = findEvent(events, (event) => event.type === "odai/research-result");
  assert.equal(researchResult.data.status, "fallback");
  assert.equal(researchResult.data.routeReceiptStatus, "applied");
  assert.equal(researchResult.data.stopReason, "packet-invalid");
  assert.match(requiredString(researchResult.data.error), /source\.path does not exist/u);
});
test("unavailable planner preserves unresolved high-impact evidence without locking the controller", async () => {
  const ctx = fakeContext({
    subagents: {
      async start() {
        throw new Error("provider unavailable");
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: {
      mode: "execute",
      provider: "spawn",
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } },
    },
  });
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, [responsibilityGapEvent("planner")]);
  const handler = ctx.captured.handlers.get("agent/pre-step");
  const result = await handler({ agent, turn: 1, step: 1, signal: new AbortController().signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  assert.deepEqual(
    events.map((event) => event.type),
    ["odai/route-decided", "odai/responsibility-gap-consumed", "odai/route-context", "odai/route-result"],
  );
  assert.equal(events[1].data.responsibility, "planner");
  assert.equal(events[2].data.mode, "bounded-packet");
  assert.equal(events[3].data.status, "fallback");
  assert.match(messageText(result.messages[1]), /provider unavailable/u);
  assert.match(messageText(result.messages[1]), /Continue authorized work as controller/u);
  assert.match(messageText(result.messages[1]), /necessary high-impact protections/u);
  const guard = ctx.captured.guards[0];
  assert.equal(guard({ callId: "write-failed-route", agent, name: "write" }), undefined);
  assert.equal(guard({ callId: "read-failed-route", agent, name: "read" }), undefined);
});
test("ordinary state-backed planner route failure still permits controller fallback", async () => {
  const ctx = fakeContext({
    subagents: {
      async start() {
        throw new Error("provider unavailable");
      },
    },
  });
  apply(ctx, {
    skillPath,
    routing: {
      mode: "execute",
      provider: "spawn",
      roles: { planner: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" } },
    },
  });
  const events = [responsibilityGapEvent("planner")];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  seedCurrentEvidence(ctx, agent, events);
  const result = await ctx.captured.handlers.get("agent/pre-step")(
    { agent, turn: 1, step: 1, signal: new AbortController().signal },
    async () => ({ kind: "enter", messages: [userMessage("请独立规划一下架构选型")] }),
  );
  assert.equal(
    events.some((event) => event.type === "odai/route-protection"),
    false,
  );
  assert.match(messageText(result.messages[1]), /Continue authorized work as controller/u);
  assert.equal(ctx.captured.guards[0]({ callId: "write-normal-fallback", agent, name: "write" }), undefined);
});
test("execute routing rejects a completed child without textual evidence", async () => {
  let disposed = false;
  const result = await runRoutedRole({
    subagents: {
      async start() {
        return {
          result: Promise.resolve({ stopReason: "completed", output: [] }),
          async dispose() {
            disposed = true;
          },
        };
      },
    },
    provider: "spawn",
    decision: { role: "planner" },
    taskText: "plan",
    roleContract: "Canonical planner contract.",
    agent: {},
    signal: new AbortController().signal,
  });
  assert.equal(disposed, true);
  assert.equal(result.status, "fallback");
  assert.equal(result.routeReceiptStatus, "unverified");
  assert.equal(result.stopReason, "route-empty-output");
  assert.equal(result.error, "child completed without textual evidence");
  assert.equal(result.taskError, "child completed without textual evidence");
  assert.deepEqual(result.output, []);
});
test("execute routing discards output when the actual child model mismatches", async () => {
  let disposed = false;
  const result = await runRoutedRole({
    subagents: {
      async start() {
        return {
          localAgent: { session: childSession({ provider: "openai", model: "gpt-5.6-luna", reasoningEffort: "max" }) },
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "untrusted route output" }],
          }),
          async dispose() {
            disposed = true;
          },
        };
      },
    },
    provider: "spawn",
    decision: { role: "planner" },
    taskText: "compare options",
    roleContract: "Canonical planner contract.",
    agent: {},
    signal: new AbortController().signal,
    roleRoute: { provider: "openai", model: "gpt-5.6-sol", reasoningEffort: "high" },
  });
  assert.equal(disposed, true);
  assert.equal(result.status, "fallback");
  assert.equal(result.routeReceiptStatus, "mismatch");
  assert.match(requiredString(result.routeReceiptError), /child model mismatch/u);
  assert.equal(result.stopReason, "route-unverified");
  assert.match(requiredString(result.error), /child model mismatch/u);
  assert.deepEqual(result.output, []);
});
test("execute routing marks a missing child request header unverified", async () => {
  const result = await runRoutedRole({
    subagents: {
      async start() {
        return {
          localAgent: { session: { events: [], snapshotEvents: () => [] } },
          result: Promise.resolve({
            stopReason: "completed",
            output: [{ type: "text", text: "unverified child output" }],
          }),
          async dispose() {},
        };
      },
    },
    provider: "spawn",
    decision: { role: "reviewer" },
    taskText: "review",
    roleContract: "Canonical reviewer contract.",
    agent: {},
    signal: new AbortController().signal,
    roleRoute: { provider: "openai", model: "reviewer-model" },
  });
  assert.equal(result.status, "fallback");
  assert.equal(result.routeReceiptStatus, "unverified");
  assert.match(requiredString(result.routeReceiptError), /request\/header did not expose/u);
  assert.equal(result.stopReason, "route-unverified");
  assert.match(requiredString(result.error), /request\/header did not expose/u);
  assert.deepEqual(result.output, []);
});
test("execute routing falls back without claiming evidence on provider failure", async () => {
  const result = await runRoutedRole({
    subagents: {
      async start() {
        throw new Error("provider unavailable");
      },
    },
    provider: "spawn",
    decision: { role: "reviewer" },
    taskText: "review",
    roleContract: "Canonical reviewer contract.",
    agent: {},
    signal: new AbortController().signal,
  });
  assert.equal(result.status, "fallback");
  assert.equal(result.routeReceiptStatus, "unverified");
  assert.equal(result.stopReason, "infrastructure-error");
  assert.equal(result.error, "provider unavailable");
  assert.equal(result.taskError, "provider unavailable");
});
test("execute routing treats provider cleanup failure as untrusted evidence", async () => {
  const result = await runRoutedRole({
    subagents: {
      async start() {
        return {
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "must not be trusted" }] }),
          async dispose() {
            throw new Error("cleanup timed out");
          },
        };
      },
    },
    provider: "spawn",
    decision: { role: "planner" },
    taskText: "compare options",
    roleContract: "Canonical planner contract.",
    agent: {},
    signal: new AbortController().signal,
  });
  assert.equal(result.status, "fallback");
  assert.equal(result.routeReceiptStatus, "unverified");
  assert.equal(result.stopReason, "infrastructure-error");
  assert.match(requiredString(result.error), /provider cleanup failed: cleanup timed out/u);
  assert.equal(result.taskError, "provider cleanup failed: cleanup timed out");
  assert.deepEqual(result.output, []);
});
test("the model can persist every user-specified responsibility mapping", async () => {
  const configPath = resolve(testDshHome, "natural-config", "routing.json");
  const ctx = fakeContext();
  const secondRuntimeCtx = fakeContext();
  apply(ctx, { skillPath, routing: { configPath } });
  apply(secondRuntimeCtx, { skillPath, routing: { configPath } });
  const tool = ctx.captured.tools.find((candidate) => candidate.name === "odai_routing_config");
  assert.ok(tool);
  const events = [];
  const agent = {
    session: {
      header: {},
      events,
      snapshotEvents: () => events,
      append(type, data) {
        events.push({ type, data });
      },
    },
  };
  const execution = { agent };
  const mappings = {
    researcher: { provider: "provider-r", model: "model-research", reasoningEffort: "low", maxTokens: 512 },
    planner: { provider: "provider-a", model: "model-plan", reasoningEffort: "high", maxTokens: 2_048 },
    reviewer: { provider: "provider-c", model: "model-review", reasoningEffort: "max" },
    frontend: { provider: "provider-frontend", model: "model-frontend", reasoningEffort: "max", maxTokens: 4_096 },
  };
  for (const [responsibility, route] of Object.entries(mappings)) {
    const configured = await tool.execute({ action: "set", responsibility, ...route }, execution);
    assert.deepEqual(configured.roles[responsibility], route);
    assert.equal(configured.requiresNextTurn, true);
  }
  const shown = await tool.execute({ action: "show" }, execution);
  assert.deepEqual(shown.roles, mappings);
  assert.deepEqual(shown.responsibilityBudgets, {
    planner: { source: "responsibility-override", maxTokens: 2_048 },
    frontend: { source: "responsibility-override", maxTokens: 4_096 },
  });
  assert.equal(shown.requiresNextTurn, false);
  const rendered = blockText(tool.output.render({}, shown)[0]);
  assert.match(rendered, /researcher: provider-r\/model-research \(reasoningEffort=low, maxTokens=512\)/u);
  assert.match(rendered, /planner: provider-a\/model-plan \(reasoningEffort=high, maxTokens=2048\)/u);
  assert.match(rendered, /frontend: provider-frontend\/model-frontend \(reasoningEffort=max, maxTokens=4096\)/u);
  assert.match(rendered, /Researcher routing is task-gated but not price-aware[^\n]*does not guarantee lower cost/u);
  assert.equal(events.filter((event) => event.type === "odai/routing-configured").length, 4);
  seedCurrentEvidence(secondRuntimeCtx, agent, [responsibilityGapEvent("planner")]);
  const preStep = secondRuntimeCtx.captured.handlers.get("agent/pre-step");
  await preStep({ agent, turn: 1, step: 1, signal: new AbortController().signal }, async () => ({
    kind: "enter",
    messages: [userMessage("checkout 老超时，我看就是支付方不稳定。把客户端超时降到 3 秒、重试次数提到 3，先止血。")],
  }));
  const inherited = { provider: "base", model: "controller", reasoningEffort: "max" };
  assert.deepEqual(
    await secondRuntimeCtx.captured.handlers.get("agent/request")({ agent, turn: 1, step: 1 }, async () => inherited),
    { provider: "provider-a", model: "model-plan", reasoningEffort: "high", maxTokens: 2_048 },
  );
  const dispatch = { researcher: "same-turn", planner: "child", reviewer: "same-turn", frontend: "child" };
  for (const [responsibility, mode] of Object.entries(dispatch)) {
    const configured = await tool.execute({ action: "set-dispatch", responsibility, dispatch: mode }, execution);
    assert.ok(isUnknownRecord(configured.dispatch));
    assert.equal(configured.dispatch[responsibility], mode);
  }
  const shownDispatch = await tool.execute({ action: "show" }, execution);
  assert.deepEqual(shownDispatch.dispatch, dispatch);
  assert.deepEqual(
    shownDispatch.dispatchSources,
    Object.fromEntries(Object.keys(dispatch).map((responsibility) => [responsibility, "persisted-config"])),
  );
  assert.match(blockText(tool.output.render({}, shownDispatch)[0]), /planner: child \[persisted-config\]/u);
  const removed = await tool.execute({ action: "remove", responsibility: "reviewer" }, execution);
  assert.equal(removed.roles.reviewer, undefined);
  assert.ok(isUnknownRecord(removed.dispatch));
  assert.equal(removed.dispatch.reviewer, "same-turn");
  const resetDispatch = await tool.execute({ action: "reset-dispatch", responsibility: "reviewer" }, execution);
  assert.ok(isUnknownRecord(resetDispatch.dispatch));
  assert.equal(resetDispatch.dispatch.reviewer, undefined);
  assert.throws(
    () =>
      tool.execute(
        { action: "set", responsibility: "planner", provider: "provider-a", model: "model-plan" },
        { agent: { session: { header: { origin: "subagent", delegationDepth: 1 } } } },
      ),
    /child agents may not change/u,
  );
});


test("creative API dispatch is a bounded child for lexical requests and responsibility gaps", async () => {
  const route = { provider: "creative-provider", model: "creative-model", reasoningEffort: "high", maxTokens: 2300 };
  for (const entry of ["lexical", "gap", "unmapped", "tool-text"]) {
    const starts = [];
    const ctx = fakeContext({ subagents: {
      async start(provider, request) {
        starts.push({ provider, request });
        return {
          localAgent: { session: childSession(route) },
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "候选：原文与替换文本；取舍依据。" }] }),
          async dispose() {},
        };
      },
    } });
    apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `creative-api-${entry}/routing.json`),
      roles: entry === "unmapped" ? {} : { creative: route } } });
    const events = entry === "gap" ? [responsibilityGapEvent("creative")] : [];
    const agent = { session: { header: { cwd: testDshHome }, events, snapshotEvents: () => events,
      append(type, data) { events.push({ type, data }); } } };
    seedCurrentEvidence(ctx, agent, events);
    const message = userMessage(entry === "gap" ? "完成当前已确定的创意缺口" : "帮我润色这段对白");
    if (entry === "tool-text") message.source = { kind: "tool" };
    const result = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: "enter", messages: [message] }),
    );
    if (["unmapped", "tool-text"].includes(entry)) {
      assert.equal(starts.length, 0, entry);
      assert.equal(events.some(event => event.type === "odai/route-config-missing"), false, entry);
      continue;
    }
    assert.equal(starts.length, 1, entry);
    const { request } = starts[0];
    assert.match(request.label, /^odai-creative:/);
    assert.equal(request.maxDepth, 1);
    assert.deepEqual(request.agentOptions, { provider: route.provider, model: route.model, maxTokens: route.maxTokens });
    const prompt = blockText(request.prompt[0]);
    const bundle = loadSkillBundle(skillPath);
    assert.ok(prompt.includes(bundle.roleContracts.creative));
    assert.match(prompt, /DSH creative execution boundary/);
    assert.match(prompt, /bounded task and evidence packet/);
    assert.match(messageText(result.messages.at(-1)), /候选：原文与替换文本/);
    const receipt = findLastEvent(events, event => event.type === "odai/route-result").data;
    assert.equal(receipt.role, "creative");
    assert.equal(receipt.routeReceiptStatus, "applied");
    assert.deepEqual(receipt.actualRoute, route);
    assert.equal(events.some(event => ["odai/route-upgrade", "odai/responsibility-scope-started"].includes(event.type)), false);
    const controllerRoute = { provider: "base", model: "controller", maxTokens: 8000 };
    assert.deepEqual(await ctx.captured.handlers.get("agent/request")(
      { agent, turn: 1, step: 1 }, async () => controllerRoute,
    ), controllerRoute);
  }
});

test("manual creative API labels apply the mapped contract and read-only child boundary", async () => {
  const ctx = fakeContext();
  const route = { provider: "creative-provider", model: "creative-model", reasoningEffort: "high" };
  apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, "manual-creative/routing.json"), roles: { creative: route } } });
  const inherited = { provider: "base", model: "controller" };
  for (const label of ["odai-creative: bounded copy task", "creative copy task", "odai-creative-other: task"]) {
    const events = [{ type: "subagent/descriptor", data: { label } }];
    const child = { session: { header: { origin: "subagent" }, snapshotEvents: () => events,
      append(type, data) { events.push({ type, data }); } } };
    const mapped = label.startsWith("odai-creative:");
    const request = await ctx.captured.handlers.get("agent/request")({ agent: child, turn: 1, step: 1 }, async () => inherited);
    assert.deepEqual(request, mapped ? route : inherited);
    if (!mapped) continue;
    const assembly = { tools: [{ name: "read" }, { name: "bash" }, { name: "write" }, { name: "subagent" }], sections: [...ctx.captured.sections] };
    const composed = await ctx.captured.handlers.get("system-prompt/assemble")(assembly, { agent: child }, async () => assembly);
    const contract = composed.sections.find(section => section.name === "odai:child-responsibility-contract").text;
    assert.ok(contract.includes(loadSkillBundle(skillPath).roleContracts.creative));
    assert.match(contract, /DSH creative execution boundary/);
    assert.deepEqual(composed.tools.map(tool => tool.name), ["read"]);
  }
});

// A fake executable exercises the actual spawn/stdin boundary; never invoke installed Claude.
test("local CLI planner/frontend/creative dispatch returns verified child evidence without native subagents", { skip: process.platform === "win32" }, async () => {
  const command = resolve(testDshHome, "fake-claude.mjs");
  writeFileSync(command, `#!${process.execPath}
import process from "node:process";
let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
const role = prompt.includes("You are the odai writer.") ? "writer" : prompt.includes("You are the odai planner.") ? "planner" : prompt.includes("You are the odai creative.") ? "creative" : "frontend";
if (!prompt.includes("Local CLI execution boundary") || !prompt.includes("Read, Glob, and Grep")
  || !prompt.includes("unapplied patch") || process.cwd() !== ${JSON.stringify(realpathSync(testDshHome))}) process.exit(3);
if (role === "creative" && (!prompt.includes("创意专业责任") || !prompt.includes("DSH creative execution boundary"))) process.exit(5);
console.log(JSON.stringify({type:"result",subtype:"success",is_error:false,result:role+" local CLI result",
 modelUsage:{"claude-opus-5":{outputTokens:30,canonicalModel:"claude-opus-5"}},usage:{input_tokens:20,output_tokens:30},total_cost_usd:0.02}));
`);
  chmodSync(command, 0o700);
  const previousCommand = process.env.ODAI_CLAUDE_COMMAND;
  process.env.ODAI_CLAUDE_COMMAND = command;
  try {
    for (const role of ["planner", "frontend", "creative", "writer"]) {
      // Exercise both absent and present native subagents services.
      const ctx = fakeContext(role === "planner" ? {} : {
        subagents: { async start() { throw new Error("native subagents must not execute local-cli"); } },
        llm: { async resolveCallConfig() { throw new Error("local-cli must not enter API preflight"); } },
      });
      const route = { backend: "local-cli", cli: "claude", model: "opus", reasoningEffort: "high" };
      apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `local-${role}/routing.json`), roles: { [role]: route } } });
      const events = [responsibilityGapEvent(role)];
      const agent = { session: { header: { cwd: testDshHome }, events, snapshotEvents: () => events,
        append(type, data) { events.push({ type, data }); } } };
      seedCurrentEvidence(ctx, agent, events);
      const result = await ctx.captured.handlers.get("agent/pre-step")(
        { agent, turn: 1, step: 1, signal: new AbortController().signal },
        async () => ({ kind: "enter", messages: [userMessage("实现当前已确定的改进，解决已记录职责缺口。")] }),
      );
      assert.match(messageText(result.messages.at(-1)), new RegExp(`${role} local CLI result`));
      assert.match(messageText(result.messages.at(-1)), /requested only/);
      assert.equal(events.some(event => event.type === "odai/responsibility-scope-started" || event.type === "odai/route-upgrade"), false);
      const routed = findLastEvent(events, event => event.type === "odai/route-result").data;
      assert.equal(routed.status, "completed");
      assert.equal(routed.action, "delegate");
      assert.equal(routed.routeReceiptStatus, "applied");
      assert.deepEqual(routed.actualRoute, { backend: "local-cli", cli: "claude", model: "claude-opus-5" });
      assert.equal(routed.reasoningEffortVerification, "requested-only");
      assert.equal(routed.cliReportedCostUsd, 0.02);
      assert.deepEqual(routed.usage, { input_tokens: 20, output_tokens: 30 });
      assert.ok(routed.durationMs >= 0);
      const tool = ctx.captured.tools.find(tool => tool.name === "odai_routing_config");
      const shown = await tool.execute({ action: "show" }, { agent });
      assert.equal(shown.latestRoute.routeMode, "child");
      assert.equal(shown.latestRoute.reasoningEffortVerification, "requested-only");
      assert.deepEqual(shown.latestRoute.actualRoute, routed.actualRoute);
      const childEvents = [{ type: "subagent/descriptor", data: { label: `odai-${role}: manual` } }];
      const child = { session: { header: { origin: "subagent", cwd: testDshHome }, snapshotEvents: () => childEvents } };
      await assert.rejects(ctx.captured.handlers.get("agent/request")(
        { agent: child, turn: 1, step: 1, signal: new AbortController().signal },
        async () => ({ provider: "base", model: "controller" }),
      ), /ODAI_LOCAL_CLI_MANAGED_DISPATCH_REQUIRED.*odai_responsibility_gap/);
    }
  } finally {
    if (previousCommand === undefined) delete process.env.ODAI_CLAUDE_COMMAND;
    else process.env.ODAI_CLAUDE_COMMAND = previousCommand;
  }
});

test("local CLI failures map to fallback outcomes and never accept unverified text", { skip: process.platform === "win32" }, async () => {
  const command = resolve(testDshHome, "fake-claude-results.mjs");
  const previousCommand = process.env.ODAI_CLAUDE_COMMAND;
  process.env.ODAI_CLAUDE_COMMAND = command;
  try {
    const cases = [
      { body: "not JSON", stopReason: "infrastructure-error" },
      { body: { subtype: "success", is_error: true, result: "failed" }, stopReason: "infrastructure-error" },
      { body: { subtype: "error_max_turns", is_error: false, result: "failed" }, stopReason: "infrastructure-error" },
      { body: { subtype: "success", is_error: false, result: "" }, stopReason: "route-empty-output" },
      { body: { subtype: "success", is_error: false, result: "unverified" }, stopReason: "route-unverified" },
      { body: { subtype: "success", is_error: false, result: "wrong model", modelUsage: { "claude-sonnet-5": { outputTokens: 10 } } }, stopReason: "route-unverified" },
      { body: "process failed", exitCode: 7, stopReason: "infrastructure-error" },
    ];
    for (const fixture of cases) {
      writeFileSync(command, `#!${process.execPath}
process.stdin.resume(); process.stdin.on("end", () => { console.log(${JSON.stringify(typeof fixture.body === "string" ? fixture.body : JSON.stringify(fixture.body))}); process.exitCode = ${fixture.exitCode ?? 0}; });
`);
      chmodSync(command, 0o700);
      const result = await runRoutedRole({ provider: "spawn", decision: { role: "planner" }, taskText: "bounded task", roleContract: "Read-only planner contract.",
        roleRoute: { backend: "local-cli", cli: "claude", model: "opus" },
        agent: { session: { header: { cwd: testDshHome } } }, signal: new AbortController().signal });
      assert.equal(result.status, "fallback");
      assert.equal(result.stopReason, fixture.stopReason);
      assert.deepEqual(result.output, []);
    }
    const controller = new AbortController(); controller.abort();
    const cancelled = await runRoutedRole({ provider: "spawn", decision: { role: "frontend" }, taskText: "bounded task", roleContract: "Read-only frontend contract.",
      roleRoute: { backend: "local-cli", cli: "claude", model: "opus" }, agent: { session: { header: { cwd: testDshHome } } }, signal: controller.signal });
    assert.equal(cancelled.stopReason, "cancelled");
    assert.deepEqual(cancelled.output, []);
  } finally {
    if (previousCommand === undefined) delete process.env.ODAI_CLAUDE_COMMAND;
    else process.env.ODAI_CLAUDE_COMMAND = previousCommand;
  }
});


test("local CLI Codex verifies actual effort and rejects mismatches before accepting output", { skip: process.platform === "win32" }, async () => {
  const command = resolve(testDshHome, "fake-codex-routing.mjs");
  const codexHome = resolve(testDshHome, "codex-routing-home");
  const previous = { command: process.env.ODAI_CODEX_COMMAND, home: process.env.CODEX_HOME };
  process.env.ODAI_CODEX_COMMAND = command;
  process.env.CODEX_HOME = codexHome;
  try {
    for (const fixture of [
      { requested: "high", actual: "high", verification: "verified", status: "completed", text: "Codex result" },
      { requested: undefined, actual: "low", verification: "verified", status: "completed", text: "Codex result" },
      { requested: "high", actual: "low", verification: "mismatch", status: "fallback", text: "Discard this result" },
      { requested: "high", actual: "low", verification: "mismatch", status: "fallback", text: "" },
    ]) {
      const threadId = `odai-${fixture.requested ?? "default"}-${fixture.actual}-${fixture.text.length}`;
      writeFileSync(command, `#!${process.execPath}
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
if (!prompt.includes("read-only commands") || prompt.includes("only Read, Glob, and Grep")) process.exit(3);
const sessions = resolve(process.env.CODEX_HOME, "sessions", "2026", "10", "15");
mkdirSync(sessions, { recursive: true });
const rows = [
 { type: "session_meta", payload: { id: ${JSON.stringify(threadId)}, cwd: process.cwd() } },
 { type: "turn_context", payload: { cwd: process.cwd(), model: "gpt-6.1-sol", effort: ${JSON.stringify(fixture.actual)} } },
];
writeFileSync(resolve(sessions, ${JSON.stringify(`rollout-${threadId}.jsonl`)}), rows.map(row => JSON.stringify(row)).join("\\n") + "\\n");
console.log(JSON.stringify({ type: "thread.started", thread_id: ${JSON.stringify(threadId)} }));
console.log(JSON.stringify({ type: "item.completed", item: { type: "agent_message", text: ${JSON.stringify(fixture.text)} } }));
console.log(JSON.stringify({ type: "turn.completed", usage: { input_tokens: 30, output_tokens: 10 } }));
`);
      chmodSync(command, 0o700);
      const route = { backend: "local-cli", cli: "codex", model: "gpt-6.1-sol",
        ...(fixture.requested ? { reasoningEffort: fixture.requested } : {}) };
      const result = await runRoutedRole({ provider: "spawn", decision: { role: "planner" }, taskText: "bounded task",
        roleContract: "Read-only planner contract.", roleRoute: route,
        agent: { session: { header: { cwd: testDshHome } } }, signal: new AbortController().signal });
      assert.equal(result.status, fixture.status);
      assert.equal(result.reasoningEffortVerification, fixture.verification);
      assert.deepEqual(result.actualRoute, { backend: "local-cli", cli: "codex", model: "gpt-6.1-sol",
        ...(fixture.verification === "verified" ? { reasoningEffort: fixture.actual } : {}) });
      if (fixture.status === "fallback") {
        assert.equal(result.stopReason, "route-unverified");
        assert.equal(result.routeReceiptStatus, "mismatch");
        assert.deepEqual(result.output, []);
      } else {
        assert.equal(result.routeReceiptStatus, "applied");
        assert.equal(result.output[0].text, fixture.text);
      }
      const receipt = latestRouteReceipt([{ type: "odai/route-result", data: {
        ...result, turn: 1, step: 1, role: "planner", routeSource: "persisted-mapping", requestedRoute: route,
      } }]);
      assert.equal(receipt.reasoningEffortVerification, fixture.verification);
      assert.deepEqual(receipt.actualRoute, result.actualRoute);
    }
  } finally {
    if (previous.command === undefined) delete process.env.ODAI_CODEX_COMMAND;
    else process.env.ODAI_CODEX_COMMAND = previous.command;
    if (previous.home === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = previous.home;
  }
});

test("local CLI Antigravity preserves denied actions in managed dispatch and receipts", { skip: process.platform === "win32" }, async () => {
  const command = resolve(testDshHome, "fake-agy-routing.mjs");
  writeFileSync(command, `#!${process.execPath}
const prompt = process.argv[process.argv.indexOf("-p") + 1];
if (!prompt.includes("只用只读工具") || !prompt.includes("本次调用作废") || prompt.includes("only Read, Glob, and Grep")) process.exit(3);
console.log(JSON.stringify({ event: "init", conversation_id: "fake-agy", init: { model: "gemini-3.8-flash-high", cwd: process.cwd() } }));
console.log(JSON.stringify({ event: "result", result: { status: "SUCCESS", response: "Antigravity result", denied_actions: 2, usage: { input_tokens: 30, output_tokens: 10 } } }));
`);
  chmodSync(command, 0o700);
  const previousCommand = process.env.ODAI_AGY_COMMAND;
  process.env.ODAI_AGY_COMMAND = command;
  try {
    const route = { backend: "local-cli", cli: "antigravity", model: "gemini-3.8-flash-high", reasoningEffort: "high" };
    const ctx = fakeContext();
    apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, "agy-routing.json"), roles: { frontend: route } } });
    const events = [responsibilityGapEvent("frontend")];
    const agent = { session: { header: { cwd: testDshHome }, events, snapshotEvents: () => events,
      append(type, data) { events.push({ type, data }); } } };
    seedCurrentEvidence(ctx, agent, events);
    const result = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: "enter", messages: [userMessage("实现当前已确定的改进，解决已记录职责缺口。")] }),
    );
    assert.match(messageText(result.messages.at(-1)), /Antigravity result/);
    const routed = findLastEvent(events, event => event.type === "odai/route-result").data;
    assert.equal(routed.status, "completed");
    assert.equal(routed.deniedActionsCount, 2);
    assert.equal(routed.reasoningEffortVerification, "requested-only");
    assert.deepEqual(routed.actualRoute, { backend: "local-cli", cli: "antigravity", model: route.model });
    const tool = ctx.captured.tools.find(tool => tool.name === "odai_routing_config");
    const shown = await tool.execute({ action: "show" }, { agent });
    assert.equal(shown.latestRoute.deniedActionsCount, 2);
    assert.deepEqual(shown.latestRoute.actualRoute, routed.actualRoute);
  } finally {
    if (previousCommand === undefined) delete process.env.ODAI_AGY_COMMAND;
    else process.env.ODAI_AGY_COMMAND = previousCommand;
  }
});

test("local CLI researcher validates quotations and reviewer receives task-bound captured evidence", { skip: process.platform === "win32" }, async () => {
  const command = resolve(testDshHome, "fake-evidence-claude.mjs");
  const source = resolve(testDshHome, "cli-research-source.txt");
  writeFileSync(source, "verified source line\n");
  const previous = process.env.ODAI_CLAUDE_COMMAND;
  process.env.ODAI_CLAUDE_COMMAND = command;
  try {
    for (const mode of ["researcher", "forged", "reviewer"]) {
      const role = mode === "forged" ? "researcher" : mode;
      const output = role === "researcher" ? researchPacketText({ facts: [{ claim: "source fact", excerpt: mode === "forged" ? "invented" : "verified source line", source: { path: "cli-research-source.txt", line: 1 }, authority: "source" }] }) : "reviewer captured receipt verified";
      writeFileSync(command, `#!${process.execPath}
let prompt = "";
for await (const chunk of process.stdin) prompt += chunk;
if (${JSON.stringify(role)} === "reviewer") {
 const line = prompt.split("\\n").find(line => line.startsWith('{"schemaVersion":1,"digest":'));
 if (!line) process.exit(7);
 const evidence = JSON.parse(line);
 if (!evidence.pages.some(page => page.action === "read" && page.text.includes("CAPTURED_EXECUTION"))) process.exit(8);
 if (evidence.pages.some(page => page.digest !== evidence.digest)) process.exit(9);
}
console.log(JSON.stringify({type:"result",subtype:"success",is_error:false,result:${JSON.stringify(output)},modelUsage:{"claude-opus-5":{outputTokens:30}}}));
`);
      chmodSync(command, 0o700);
      const ctx = fakeContext();
      apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `evidence-cli-${mode}/routing.json`), roles: { [role]: { backend: "local-cli", cli: "claude", model: "opus" } } } });
      const message = userMessage("调查当前来源并独立审查当前任务的执行证据。");
      const events = [{ type: "user/message", data: { message } }, ...nativeToolEvents("cli-evidence", "node --test", "CAPTURED_EXECUTION"), responsibilityGapEvent(role)];
      const agent = { session: { header: { cwd: testDshHome }, events, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
      seedCurrentEvidence(ctx, agent, events);
      const result = await ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: 1, signal: new AbortController().signal }, async () => ({ kind: "enter", messages: [message] }));
      const receipt = findLastEvent(events, event => event.type === (role === "researcher" ? "odai/research-result" : "odai/route-result"))?.data;
      assert.ok(receipt, JSON.stringify(events));
      assert.equal(receipt.status, mode === "forged" ? "fallback" : "completed", JSON.stringify(receipt));
      if (mode === "forged") assert.equal(receipt.stopReason, "packet-invalid");
      else assert.equal(receipt.routeReceiptStatus, "applied");
      if (role === "reviewer") assert.match(messageText(result.messages.at(-1)), /reviewer captured receipt verified/);
    }
  } finally {
    if (previous === undefined) delete process.env.ODAI_CLAUDE_COMMAND;
    else process.env.ODAI_CLAUDE_COMMAND = previous;
  }
});

test("writer API dispatch is a bounded child for lexical requests and responsibility gaps", async () => {
  const route = { provider: "writer-provider", model: "writer-model", reasoningEffort: "high", maxTokens: 2300 };
  for (const entry of ["lexical", "gap", "unmapped", "tool-text"]) {
    const starts = [];
    const ctx = fakeContext({ subagents: {
      async start(provider, request) {
        starts.push({ provider, request });
        return {
          localAgent: { session: childSession(route) },
          result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "候选：原文与替换文本；取舍依据。" }] }),
          async dispose() {},
        };
      },
    } });
    apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `writer-api-${entry}/routing.json`),
      roles: entry === "unmapped" ? {} : { writer: route } } });
    const events = entry === "gap" ? [responsibilityGapEvent("writer")] : [];
    const agent = { session: { header: { cwd: testDshHome }, events, snapshotEvents: () => events,
      append(type, data) { events.push({ type, data }); } } };
    seedCurrentEvidence(ctx, agent, events);
    const message = userMessage(entry === "gap" ? "完成当前已确定的创意缺口" : "帮我润色这段对白");
    if (entry === "tool-text") message.source = { kind: "tool" };
    const result = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: "enter", messages: [message] }),
    );
    if (["unmapped", "tool-text"].includes(entry)) {
      assert.equal(starts.length, 0, entry);
      assert.equal(events.some(event => event.type === "odai/route-config-missing"), false, entry);
      continue;
    }
    assert.equal(starts.length, 1, entry);
    const { request } = starts[0];
    assert.match(request.label, /^odai-writer:/);
    assert.equal(request.maxDepth, 1);
    assert.deepEqual(request.agentOptions, { provider: route.provider, model: route.model, maxTokens: route.maxTokens });
    const prompt = blockText(request.prompt[0]);
    const bundle = loadSkillBundle(skillPath);
    assert.ok(prompt.includes(bundle.roleContracts.writer));
    assert.match(prompt, /DSH writer execution boundary/);
    assert.match(prompt, /bounded task and evidence packet/);
    assert.match(messageText(result.messages.at(-1)), /候选：原文与替换文本/);
    const receipt = findLastEvent(events, event => event.type === "odai/route-result").data;
    assert.equal(receipt.role, "writer");
    assert.equal(receipt.routeReceiptStatus, "applied");
    assert.deepEqual(receipt.actualRoute, route);
    assert.equal(events.some(event => ["odai/route-upgrade", "odai/responsibility-scope-started"].includes(event.type)), false);
    const controllerRoute = { provider: "base", model: "controller", maxTokens: 8000 };
    assert.deepEqual(await ctx.captured.handlers.get("agent/request")(
      { agent, turn: 1, step: 1 }, async () => controllerRoute,
    ), controllerRoute);
  }
});

test("named responsibilities share ordered gaps, handbacks and one completion steering prompt", async () => {
  const routes = { creative: { provider: "anthropic", model: "claude" }, writer: { provider: "google", model: "gemini" } };
  const starts = [];
  const ctx = fakeContext({ subagents: { async start(_provider, request) {
    const role = request.label.startsWith("odai-creative:") ? "creative" : "writer";
    starts.push({ role, prompt: blockText(request.prompt[0]) });
    return { localAgent: { session: childSession(routes[role]) }, result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: `${role} handback unique direction` }] }), async dispose() {} };
  } } });
  apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, "named-order/routing.json"), roles: routes } });
  const message = userMessage("让 Claude 定方向，Gemini 写文案，写完让 Claude 审", "named-order");
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "user/message", seq: 2, data: message }];
  const steering = [];
  const agent = { steer: message => steering.push(message), session: { header: { cwd: testDshHome }, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
  const signal = new AbortController().signal;
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  const stopping = ctx.captured.handlers.get("agent/turn-stopping");
  await preStep({ agent, turn: 1, step: 1, signal }, async () => ({ kind: "enter", messages: [message] }));
  assert.deepEqual(starts.map(item => item.role), ["creative"]);
  assert.ok(ctx.captured.guards.some(guard => guard({ agent, name: "write" })?.startsWith("ODAI_NAMED_START_PENDING")), JSON.stringify(events.filter(event => event.type.startsWith("odai/"))));
  await preStep({ agent, turn: 1, step: 2, signal }, async () => ({ kind: "enter", messages: [] }));
  assert.deepEqual(starts.map(item => item.role), ["creative", "writer"]);
  assert.match(starts[1].prompt, /creative handback unique direction/);
  assert.equal(steering.length, 0);
  stopping({ agent, turn: 1, signal });
  stopping({ agent, turn: 1, signal });
  assert.equal(events.some(event => event.data.reason === "NAMED_REQUEST_INCOMPLETE_AFTER_PROMPT"), false);
  assert.equal(steering.length, 1, JSON.stringify(events.filter(event => event.type.includes("gap") || event.type.includes("decided"))));
  await preStep({ agent, turn: 1, step: 3, signal }, async () => ({ kind: "enter", messages: [] }));
  assert.deepEqual(starts.map(item => item.role), ["creative", "writer", "creative"]);
  stopping({ agent, turn: 1, signal });
  stopping({ agent, turn: 1, signal });
  assert.equal(steering.length, 1);
  assert.equal(events.filter(event => event.type === "odai/responsibility-gap" && event.data.userNamed).length, 3);
});

for (const scenario of ["failure", "unverified", "supersede", "continue", "cancel", "off", "child", "early", "mismatch", "missing", "aborted", "unexecuted"]) test(`named request lifecycle: ${scenario}`, async () => {
  const route = { provider: "google", model: "gemini" };
  const starts = [];
  const steering = [];
  const ctx = fakeContext({ subagents: { async start(_provider, request) {
    starts.push(request);
    return { ...(scenario === "unverified" ? {} : { localAgent: { session: childSession(route) } }), result: Promise.resolve({ stopReason: scenario === "failure" ? "error" : "completed", output: [{ type: "text", text: "named handback" }] }), async dispose() {} };
  } } });
  apply(ctx, { skillPath, routing: { mode: scenario === "off" ? "off" : "auto", configPath: resolve(testDshHome, `named-${scenario}/routing.json`), roles: scenario === "missing" ? {} : { writer: route } } });
  const message = userMessage(scenario === "mismatch" ? "让 Claude 写这段文案" : scenario === "missing" ? "请 writer 写文案" : "写完让 Gemini 写文案", `named-${scenario}`);
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "user/message", seq: 2, data: message }];
  const agent = { steer: message => steering.push(message), session: { header: { cwd: testDshHome, ...(scenario === "child" ? { origin: "subagent", delegationDepth: 1 } : {}) }, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
  const abort = new AbortController();
  const step = (number, messages = []) => ctx.captured.handlers.get("agent/pre-step")({ agent, turn: 1, step: number, signal: abort.signal }, async () => ({ kind: "enter", messages }));
  const stop = () => ctx.captured.handlers.get("agent/turn-stopping")({ agent, turn: 1, signal: abort.signal });
  const first = await step(1, [message]);
  assert.equal(starts.length, 0);
  if (["off", "child"].includes(scenario)) {
    assert.equal(events.some(event => event.type === "odai/named-input-checked"), false);
    return;
  }
  if (["mismatch", "missing"].includes(scenario)) {
    assert.equal(events.filter(event => event.type === "odai/named-request-unfulfilled").length, 1);
    assert.match(first.messages.map(messageText).join("\n"), /最终答复/);
    stop(); assert.equal(steering.length, 0); return;
  }
  if (["supersede", "continue", "cancel"].includes(scenario)) {
    const followup = userMessage(scenario === "continue" ? "继续" : scenario === "cancel" ? "不用让 Gemini 写文案" : "修复另一个问题", `followup-${scenario}`);
    events.push({ type: "user/message", seq: 100, data: followup });
    await step(2, [followup]);
    stop();
    assert.equal(steering.length, scenario === "continue" ? 1 : 0);
    if (scenario !== "continue") assert.ok(events.some(event => event.type === "odai/responsibility-gap-consumed" && ["SUPERSEDED_BY_DIRECT_USER_TASK", "CANCELED_BY_USER"].includes(event.data.reason)));
    return;
  }
  if (scenario === "early") {
    events.push({ type: "step/start", seq: 3, data: { turn: 1, step: 1 } });
    const tool = ctx.captured.tools.find(tool => tool.name === "odai_responsibility_gap");
    await tool.execute({ responsibility: "writer", gap: "Write this bounded copy", evidenceRefs: ["current-task"], expectedChange: "Return copy" }, { agent, name: "odai_responsibility_gap" });
    await step(2);
    assert.equal(starts.length, 1);
    stop();
    assert.equal(steering.length, 0);
    assert.ok(events.some(event => event.type === "odai/responsibility-gap-consumed" && event.data.reason === "SATISFIED_BY_VERIFIED_ROUTE"));
    return;
  }
  if (scenario === "aborted") { abort.abort(); stop(); assert.equal(steering.length, 0); return; }
  stop();
  assert.equal(steering.length, 1);
  if (scenario !== "unexecuted") await step(2);
  else agent.phase = { turn: 1, step: 2 };
  stop(); stop();
  if (scenario === "unexecuted") assert.ok(events.some(event => event.data.reason === "NAMED_REQUEST_INCOMPLETE_AFTER_PROMPT"));
  assert.equal(steering.length, 1);
  assert.equal(starts.length, scenario === "unexecuted" ? 0 : 1);
  if (["failure", "unverified"].includes(scenario)) assert.ok(events.some(event => event.type === "odai/route-result" && event.data.status !== "completed"));
});

for (const outcome of ["commit", "reject"]) test(`named start waits for native admission: ${outcome}`, async () => {
  const route = { provider: "google", model: "gemini" };
  const starts = [];
  const steering = [];
  const ctx = fakeContext({ subagents: { async start(_provider, request) {
    starts.push(request);
    return { localAgent: { session: childSession(route) }, result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: "draft" }] }), async dispose() {} };
  } } });
  apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `named-admit-${outcome}/routing.json`), roles: { writer: route } } });
  const message = userMessage("文案让 Gemini 写", `named-admit-${outcome}`);
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "agent/inbox/spliced", seq: 2, data: { removedCount: 1, inserted: [], target: "next-turn", start: 0 } }];
  const agent = { ctx: { on() {} }, phase: { turn: 1, step: 1 }, steer: message => steering.push(message), session: { id: `named-admit-${outcome}`, header: { id: `named-admit-${outcome}`, cwd: testDshHome }, snapshotEvents: () => events, append(type, data) { events.push({ type, seq: events.length + 1, data }); } } };
  const signal = new AbortController().signal;
  ctx.captured.handlers.get("agent/inbox/claimed")({ agent, turn: 1, message });
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  await preStep({ agent, turn: 1, step: 1, signal }, async () => ({ kind: outcome === "reject" ? "reject" : "enter", messages: [message] }));
  assert.equal(starts.length, 0);
  assert.equal(events.some(event => event.type === "odai/responsibility-gap"), false);
  if (outcome === "reject") return;
  agent.session.append("step/start", { turn: 1, step: 1 });
  agent.session.append("user/message", message);
  const admitted = events.at(-1);
  ctx.captured.handlers.get("session/event")(agent.session, admitted);
  assert.ok(readStoredSessionEvidence(evidenceRoots.get(ctx), agent.session.id).some(event => event.type === "odai/responsibility-gap" && event.data.userNamed));
  assert.ok(ctx.captured.guards.some(guard => guard({ agent, name: "write" })?.startsWith("ODAI_NAMED_START_PENDING")));
  ctx.captured.handlers.get("agent/turn-stopping")({ agent, turn: 1, signal });
  assert.equal(steering.length, 1);
  await preStep({ agent, turn: 1, step: 2, signal }, async () => ({ kind: "enter", messages: [] }));
  assert.equal(starts.length, 1);
});

for (const [role, text] of Object.entries({ researcher: "请 researcher 调研重试事实", planner: "请 planner 规划任务", reviewer: "请 reviewer 验收改动", frontend: "请 frontend 做界面", creative: "请 creative 定方向", writer: "请 writer 写文案" })) test(`named configured slot uses existing child dispatch: ${role}`, async () => {
  const route = { provider: "slot-provider", model: "slot-model" };
  const starts = [];
  const ctx = fakeContext({ subagents: { async start(_provider, request) {
    starts.push(request);
    return { localAgent: { session: childSession(route) }, result: Promise.resolve({ stopReason: "completed", output: [{ type: "text", text: role === "researcher" ? researchPacketText() : `${role} contribution` }] }), async dispose() {} };
  } } });
  apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, `named-slot-${role}/routing.json`), roles: { [role]: route }, dispatch: { [role]: "child" } } });
  const message = userMessage(text, `named-slot-${role}`);
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "user/message", seq: 2, data: message }];
  const steering = [];
  const agent = { steer: message => steering.push(message), session: { header: { cwd: researchProjectRoot }, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
  const signal = new AbortController().signal;
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  await preStep({ agent, turn: 1, step: 1, signal }, async () => ({ kind: "enter", messages: [message] }));
  if (role === "reviewer") {
    assert.equal(starts.length, 0);
    ctx.captured.handlers.get("agent/turn-stopping")({ agent, turn: 1, signal });
    assert.equal(steering.length, 1);
    await preStep({ agent, turn: 1, step: 2, signal }, async () => ({ kind: "enter", messages: [] }));
  }
  assert.equal(starts.length, 1);
  assert.ok(starts[0].label.startsWith(`odai-${role}:`));
  assert.ok(events.some(event => event.type === (role === "researcher" ? "odai/research-result" : "odai/route-result") && event.data.status === "completed"));
  ctx.captured.handlers.get("agent/turn-stopping")({ agent, turn: 1, signal });
  assert.equal(steering.length, role === "reviewer" ? 1 : 0);
});

test("manual writer API labels apply the mapped contract and read-only child boundary", async () => {
  const ctx = fakeContext();
  const route = { provider: "writer-provider", model: "writer-model", reasoningEffort: "high" };
  apply(ctx, { skillPath, routing: { configPath: resolve(testDshHome, "manual-writer/routing.json"), roles: { writer: route } } });
  const inherited = { provider: "base", model: "controller" };
  for (const label of ["odai-writer: bounded copy task", "writer copy task", "odai-writer-other: task"]) {
    const events = [{ type: "subagent/descriptor", data: { label } }];
    const child = { session: { header: { origin: "subagent" }, snapshotEvents: () => events,
      append(type, data) { events.push({ type, data }); } } };
    const mapped = label.startsWith("odai-writer:");
    const request = await ctx.captured.handlers.get("agent/request")({ agent: child, turn: 1, step: 1 }, async () => inherited);
    assert.deepEqual(request, mapped ? route : inherited);
    if (!mapped) continue;
    const assembly = { tools: [{ name: "read" }, { name: "bash" }, { name: "write" }, { name: "subagent" }], sections: [...ctx.captured.sections] };
    const composed = await ctx.captured.handlers.get("system-prompt/assemble")(assembly, { agent: child }, async () => assembly);
    const contract = composed.sections.find(section => section.name === "odai:child-responsibility-contract").text;
    assert.ok(contract.includes(loadSkillBundle(skillPath).roleContracts.writer));
    assert.match(contract, /DSH writer execution boundary/);
    assert.deepEqual(composed.tools.map(tool => tool.name), ["read"]);
  }
});

for (const outcome of ["pass", "changes-requested", "invalid", "failure", "readonly", "off", "child", "merge", "inherited"]) test(`lead mode lifecycle: ${outcome}`, async () => {
  const route = { provider: "slot-provider", model: "slot-model" };
  const starts = [];
  const ctx = fakeContext({ subagents: { async start(_provider, request) {
    starts.push(request);
    return { localAgent: { session: childSession(route) }, result: Promise.resolve({ stopReason: outcome === "failure" ? "error" : "completed", output: [{ type: "text", text: outcome === "invalid" ? "No verdict" : `Review notes\nVERDICT: ${outcome === "changes-requested" ? outcome : "pass"}` }] }), async dispose() {} };
  } } });
  apply(ctx, { skillPath, routing: { mode: outcome === "off" ? "off" : "auto", configPath: resolve(testDshHome, `lead-${outcome}/routing.json`), roles: outcome === "inherited" ? {} : { planner: route, reviewer: route }, dispatch: outcome === "inherited" ? {} : { planner: "child", reviewer: "child" } } });
  const message = userMessage("开启主导模式" + (outcome === "merge" ? "，先让 planner 规划，做完让 reviewer 验收" : ""), `lead-${outcome}`);
  const events = [{ type: "turn/start", seq: 1, data: { turn: 1 } }, { type: "user/message", seq: 2, data: message }];
  const steering = [];
  const agent = { options: route, phase: { turn: 1, step: 1 }, steer: message => steering.push(message), inject() {}, session: { header: { cwd: researchProjectRoot, ...(outcome === "child" ? { origin: "subagent" } : {}) }, snapshotEvents: () => events, append(type, data) { events.push({ type, data }); } } };
  const signal = new AbortController().signal;
  const preStep = ctx.captured.handlers.get("agent/pre-step");
  const stop = ctx.captured.handlers.get("agent/turn-stopping");
  const step = async n => { agent.phase.step = n; await preStep({ agent, turn: 1, step: n, signal }, async () => ({ kind: "enter", messages: n === 1 ? [message] : [] })); };
  await step(1);
  if (["off", "child"].includes(outcome)) { assert.equal(events.some(event => event.type === "odai/lead-mode"), false); return; }
  assert.equal(events.find(event => event.type === "odai/lead-mode").data.enabled, true);
  assert.equal(ctx.captured.guards.some(guard => guard({ agent, name: "read" })), false);
  if (outcome === "readonly") { stop({ agent, turn: 1, signal }); assert.equal(starts.length, 0); return; }
  if (outcome !== "merge") {
    assert.equal(starts.length, 0);
    assert.ok(ctx.captured.guards.some(guard => guard({ agent, name: "write", callId: "lead-write" })?.startsWith("ODAI_NAMED_START_PENDING")));
    await step(2);
  }
  assert.equal(starts.length, 1);
  ctx.captured.handlers.get("tools/result")({ agent, name: "write", callId: "lead-write" }, { output: [{ type: "text", text: "written" }] });
  stop({ agent, turn: 1, signal });
  await step(3);
  assert.equal(starts.length, 2);
  assert.match(blockText(starts[1].prompt[0]), /VERDICT: pass/);
  for (let n = 4; n < 12; n++) { stop({ agent, turn: 1, signal }); await step(n); }
  stop({ agent, turn: 1, signal });
  assert.equal(starts.length, outcome === "changes-requested" ? 4 : 2);
  const reviews = events.filter(event => event.type === "odai/lead-review");
  assert.equal(reviews.length, outcome === "changes-requested" ? 3 : 1);
  assert.equal(events.filter(event => event.type === "odai/responsibility-gap" && event.data.responsibility === "planner").length, 1);
});

test("project continuity crosses the DSH controller boundary only in auto mode", async t => {
  const { manage, observe } = await import("../build/continuity-store.mjs");
  const { homedir } = await import("node:os");
  const previous = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.HOME = process.env.USERPROFILE = testDshHome;
  assert.equal(homedir(), testDshHome);
  const cwd = resolve(testDshHome, "shared-project");
  mkdirSync(cwd);
  manage(cwd, "enable");
  observe({ cwd, host: "editor", session: "seed", event: "prompt", text: "以后先给结论" });
  for (const [mode, origin] of [["off", "user"], ["auto", "subagent"], ["auto", "user"]]) {
    const id = mode + origin;
    const ctx = fakeContext();
    apply(ctx, { skillPath, routing: { mode: "off", configPath: resolve(cwd, "routing.json") },
      memory: { mode, storePath: resolve(cwd, "memory.json") } });
    const message = userMessage("继续", id);
    const events = [
      { type: "turn/start", seq: 1, data: { turn: 1 } },
      { type: "step/start", seq: 2, data: { turn: 1, step: 1 } },
      { type: "user/message", seq: 3, data: message },
    ];
    const agent = { phase: { turn: 1, step: 1 }, session: {
      id, header: { id, cwd, origin }, snapshotEvents: () => events,
      append(type, data) { events.push({ type, seq: events.length + 1, data }); },
    } };
    const decision = await ctx.captured.handlers.get("agent/pre-step")(
      { agent, turn: 1, step: 1, signal: new AbortController().signal },
      async () => ({ kind: "enter", messages: [message] }),
    );
    const active = mode === "auto" && origin === "user";
    assert.equal(JSON.stringify(decision.messages).includes("先给结论"), active, id);
    ctx.captured.handlers.get("tools/result")({
      agent, callId: id, name: "todo_write", arguments: { todos: [{ content: "检查接口", status: "pending" }] },
    }, { isError: false, value: {} });
    assert.equal(manage(cwd, "inspect").tasks.length, Number(active), id);
    if (active) {
      const other = { cwd, host:"editor", session:"second" };
      observe({ ...other, event:"prompt", text:"继续" });
      observe({ ...other, event:"plan", steps:[{ title:"检查接口更新", status:"pending" }] });
      const notices = [];
      agent.steer = message => notices.push(message);
      ctx.captured.handlers.get("tools/result")({
        agent, callId: id + "-late", name:"todo_write", arguments:{ todos:[] },
      }, { isError:false, value:{} });
      assert.match(JSON.stringify(notices), /Stale/u);
      assert.match(manage(cwd,"inspect").tasks[0].steps, /检查接口更新/u);
    }
  }
  assert.match(observe({ cwd, host: "editor", session: "new", event: "prompt", text: "继续" }), /检查接口/u);
});

test("native named input previews shared history before routing, without committing a claimed turn", async t => {
  const { manage, observe } = await import("../build/continuity-store.mjs");
  const { homedir } = await import("node:os");
  const home = process.env.HOME;
  const profile = process.env.USERPROFILE;
  t.after(() => {
    if (home === undefined) delete process.env.HOME; else process.env.HOME = home;
    if (profile === undefined) delete process.env.USERPROFILE; else process.env.USERPROFILE = profile;
  });
  process.env.HOME = process.env.USERPROFILE = testDshHome;
  assert.equal(homedir(),testDshHome);
  const cwd = resolve(testDshHome,"named-continuity");
  mkdirSync(cwd);
  manage(cwd,"enable");
  const seed = {host:"editor",session:"seed",cwd};
  observe({...seed,event:"prompt",text:"以后先给结论"});
  observe({...seed,event:"plan",steps:[{title:"复核 src/index.ts",status:"pending"}]});
  const ctx = fakeContext();
  apply(ctx,{skillPath,routing:{mode:"auto",configPath:resolve(cwd,"route.json")},memory:{mode:"auto",storePath:resolve(cwd,"memory.json")}});
  const id = "named-continuity";
  const message = userMessage("继续，做完让 reviewer 验收",id);
  const events = [
    {type:"turn/start",seq:1,data:{turn:1}},
    {type:"agent/inbox/spliced",seq:2,data:{removedCount:1,inserted:[],target:"next-turn",start:0}},
  ];
  const agent = {phase:{turn:1},ctx:{on(){}},session:{id,header:{id,cwd},snapshotEvents:()=>events,
    append(type,data){events.push({type,data,seq:events.length+1});}}};
  const signal = new AbortController().signal;
  ctx.captured.handlers.get("agent/inbox/claimed")({agent,turn:1,message});
  await ctx.captured.handlers.get("system-prompt/assemble")({}, {agent,signal},async()=>({sections:ctx.captured.sections}));
  const decision = await ctx.captured.handlers.get("agent/pre-step")({agent,turn:1,step:1,signal},
    async()=>({kind:"enter",messages:[message]}));
  assert.equal(ctx.captured.toolConditions.get("odai_memory")({agent}),true);
  const data = JSON.stringify(decision.messages);
  assert.match(data,/先给结论/u);
  assert.match(data,/src\/index.ts/u);
  observe({cwd,session:id,host:"dsh",event:"plan",steps:[]});
  assert.equal(manage(cwd,"inspect").tasks.length,1);
});
