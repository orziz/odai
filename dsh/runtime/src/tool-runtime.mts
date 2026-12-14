import { needsProposal } from "./continuity-store.mjs";
import { canOfferSharing, continuityResult } from "./continuity.mjs";
import { leadState, leadTaskId, leadGap, isLeadWriteTool } from "./lead-mode.mjs";
import { classifyPendingReviewerText } from "./router.mjs";
import { extractLatestUserText } from "./router.mjs";
import { createRepeatedFailureMonitor } from "./repeated-failure.mjs";
import { DEFAULT_CHILD_ALLOWED_TOOLS, DEFAULT_PROTECTED_CONTROLLER_ALLOWED_TOOLS, activeRouteProtection, createChildToolGuard, createRouteProtectionGuard, isSubagent, summarizeToolResult } from "./governance.mjs";
import { createRoutingConfigTool, effectiveRoutingSnapshot } from "./routing-config.mjs";
import { createOutputConfigTool } from "./output-config.mjs";
import type { OutputPolicy } from "./output-config.mjs";
import { createCanonicalReferenceTool } from "./canonical-reference.mjs";
import { createCompactionConfigTool } from "./compaction-config.mjs";
import { activeOdaiToolNames } from "./context-activation.mjs";
import type { ContextActivation } from "./context-activation.mjs";
import { createContextCapabilityTool } from "./context-capability.mjs";
import { createHumanCareTool } from "./human-care.mjs";
import { createHumanSafetyTool } from "./human-safety.mjs";
import { createHumanSafetyContinuityTool } from "./human-safety-continuity.mjs";
import { bindResponsibilityGapToTask, createResponsibilityGapTool } from "./responsibility-gap.mjs";
import type { RequirementSourceCandidate, ResponsibilityGapProposal } from "./responsibility-gap.mjs";
import { createResponsibilityReturnTool } from "./responsibility-return.mjs";
import type { ResponsibilityReturnResult } from "./responsibility-return.mjs";
import type { ResponsibilityScopeOwner } from "./responsibility-scope.mjs";
import { createSkillSourceConfigTool } from "./skill-source-config.mjs";
import { createSemanticMemoryTool, currentDirectInput, latestDirectUserMessage } from "./semantic-memory.mjs";
import { readSkillBundleFile } from "./skill-bundle.mjs";
import type { SkillBundle } from "./skill-bundle.mjs";
import { currentAgentTurn, sharedSkillSelection } from "./skill-selection-state.mjs";
import { currentAgentStep, isSubagentSession, isManagedRoleChild, routedRoleOf, latestRouteReceipt, pluginMessage, managedReviewEvidenceReader } from "./runtime-support.mjs";
import { createReviewEvidenceTool } from "./review-evidence.mjs";
import type { SkillSelection } from "./runtime-support.mjs";
import type { DshAgent, DshEvent, DshMessage, DshRuntimeContext, ModelRoute, RuntimeConfig, RuntimeEventData, RuntimeLogger, ToolExecution, ToolResult, UnknownRecord } from "./runtime-types.mjs";
import { isUnknownRecord, sessionEvents } from "./runtime-types.mjs";

interface RouteProtection extends UnknownRecord { scopeId?: string }
interface ExposureOptions { turn?: number; step?: number; responsibilityReturn?: boolean }
type ExecutionRestriction = import("./runtime-types.mjs").ToolRestriction;
interface PromptInstaller { toolExposureFor(agent: DshAgent, signal?: AbortSignal): ExposureOptions & { activation: ContextActivation }; install(deps: { pendingResponsibilityGap: ToolRuntimeDependencies["pendingResponsibilityGap"]; executionRestrictionFor: (agent: DshAgent) => ExecutionRestriction; syncToolExposure: (agent: DshAgent, activation: ContextActivation, options: { turn?: number; step: number; responsibilityReturn: boolean }) => readonly string[] }): void }
interface ToolRuntimeDependencies {
  appendEvent(agent: DshAgent, type: string, data: object): void;
  bundled: SkillBundle;
  config: RuntimeConfig;
  ctx: DshRuntimeContext;
  evidence: { events(agent: DshAgent): DshEvent[] };
  explicitSkillPath: boolean;
  hasSessionEvent(agent: DshAgent, type: string, predicate: (data: RuntimeEventData) => boolean): boolean;
  humanSafetyContinuityStorePath: string;
  logger: RuntimeLogger;
  memorySettingsFor(agent: DshAgent): { mode: string };
  pendingResponsibilityGap(agent: DshAgent, turn: number | undefined, step: number, settle?: boolean): ResponsibilityGapProposal | undefined;
  promptRuntime: PromptInstaller;
  responsibilityRoutingFor(agent: DshAgent, turn?: number): boolean;
  responsibilityScopes: Pick<ResponsibilityScopeOwner, "get" | "has" | "stop">;
  routeProtections: WeakMap<DshAgent, RouteProtection>;
  selectOutputForAgent(): { policy: OutputPolicy };
}

export function installToolRuntime(deps: ToolRuntimeDependencies): void {
  const { appendEvent, bundled, config, ctx, evidence, explicitSkillPath, hasSessionEvent, humanSafetyContinuityStorePath, logger, pendingResponsibilityGap, promptRuntime, responsibilityRoutingFor, responsibilityScopes, selectOutputForAgent } = deps;
  const { stop: stopResponsibilityScope } = responsibilityScopes;
  const onDenied = (execution: ToolExecution & { agent: DshAgent }, reason: string) => {
    appendEvent(execution.agent, "odai/governance-denied", {
      callId: String(execution.callId),
      tool: execution.name,
      reason,
    });
  };
  const childGuard = createChildToolGuard({
    additionalDeniedTools: config.governance.additionalDeniedTools,
    onDenied,
  });
  // Scope policy, model mapping and dispatch are separate inputs. Only the
  // authenticated scope owner can restrict an in-place responsibility; a pending
  // gap or a matching word in the user's request cannot change permissions.
  const isReadOnlyResponsibility = (agent: DshAgent | undefined): boolean => Boolean(agent
    && responsibilityScopes.get(agent)?.continuationPolicy === "read-only-tool-chain");
  const reviewerAllowedTools = Object.freeze(["odai_review_evidence", "read", "glob", "grep"]);
  const isManagedReviewer = (agent: DshAgent): boolean =>
    isManagedRoleChild(agent) && routedRoleOf(agent) === "reviewer";
  const protectionFor = (agent: DshAgent) => config.routing.mode === "off"
    ? undefined
    : activeRouteProtection(agent, evidence.events(agent));
  const executionRestrictionFor = (agent: DshAgent): ExecutionRestriction => {
    const allow = isSubagentSession(agent)
      ? isManagedReviewer(agent) ? reviewerAllowedTools : DEFAULT_CHILD_ALLOWED_TOOLS
      : isReadOnlyResponsibility(agent) || protectionFor(agent) ? DEFAULT_PROTECTED_CONTROLLER_ALLOWED_TOOLS : undefined;
    return allow ? { allow, deny: config.governance.additionalDeniedTools } : {};
  };
  const routeProtectionGuard = createRouteProtectionGuard({
    additionalDeniedTools: config.governance.additionalDeniedTools,
    onDenied,
    isReadOnlyResponsibility,
    protectionFor,
  });
  const activeToolsFor = (agent: DshAgent, activation: ContextActivation, options: ExposureOptions): readonly string[] => {
    const child = isSubagentSession(agent);
    const policy = executionRestrictionFor(agent);
    const message = !child && !responsibilityScopes.has(agent) && currentDirectInput(agent, { minimum: "claimed" })?.message;
    const shared = message && needsProposal(extractLatestUserText([message]))
      && deps.memorySettingsFor(agent).mode === "auto" && canOfferSharing(agent.session);
    return activeOdaiToolNames(shared ? { ...activation, memory: true } : activation, {
      child,
      responsibilityReturn: options.responsibilityReturn === true || isReadOnlyResponsibility(agent),
      reviewEvidence: child && Boolean(managedReviewEvidenceReader(agent)),
      responsibilityRouting: child || responsibilityRoutingFor(agent, options.turn),
    }).filter((name) => (!policy.allow || policy.allow.includes(name)) && !policy.deny?.includes(name));
  };
  const definitions = new Map<string, { name: string }>();
  const register = (tool: { name: string }): void => {
    definitions.set(tool.name, tool);
  };
  const requirementSourcesFor = (agent: DshAgent): readonly RequirementSourceCandidate[] => {
    const sources: RequirementSourceCandidate[] = [];
    for (const [order, event] of sessionEvents(agent.session).entries()) {
      if (event.type !== "user/message") continue;
      const message = isUnknownRecord(event.data.message) ? event.data.message : event.data;
      const source = isUnknownRecord(message.source) ? message.source : undefined;
      if (message.role !== "user" || source?.kind !== "user" || typeof message.id !== "string" || !message.id) continue;
      const text = extractLatestUserText([message as DshMessage]);
      if (!text) continue;
      sources.push(Object.freeze({ messageId: message.id, text, order }));
    }
    return Object.freeze(sources);
  };
  const gapForCurrentTask = (
    agent: DshAgent,
    proposal: Readonly<ResponsibilityGapProposal>,
  ): Readonly<ResponsibilityGapProposal> => {
    const message = latestDirectUserMessage(agent);
    if (message && typeof message.id === "string" && message.id) {
      return bindResponsibilityGapToTask(proposal, message.id, requirementSourcesFor(agent));
    }
    if (proposal.requirements) throw new Error("requirement provenance needs an authenticated direct-user task message");
    return proposal;
  };
  const bundleFor = (agent: DshAgent): SkillBundle => sharedSkillSelection<SkillSelection>(agent)?.bundle ?? bundled;
  register(createReviewEvidenceTool(managedReviewEvidenceReader));
  register(createContextCapabilityTool({
    isChild: isSubagent,
    onRequested(agent: DshAgent, capability: string) {
      const turn = currentAgentTurn(agent);
      const step = currentAgentStep(agent);
      appendEvent(agent, "odai/context-capability-requested", {
        ...(turn === undefined ? {} : { turn }),
        ...(step === undefined ? {} : { step }),
        capability,
      });
    },
  }));
  register(createCanonicalReferenceTool({
    bundleFor,
    isUnavailable(agent) {
      return isSubagent(agent) || responsibilityScopes.has(agent);
    },
  }));
  register(createRoutingConfigTool(config.routing.configPath, {
    configuredRoles: config.routing.roles,
    configuredDispatch: config.routing.dispatch,
    resolveCallConfig(route: ModelRoute, signal?: AbortSignal) {
      return ctx.llm.resolveCallConfig(route, signal);
    },
    latestRouteFor(agent: DshAgent) {
      return latestRouteReceipt(evidence.events(agent));
    },
    outputPolicyFor() {
      return selectOutputForAgent().policy;
    },
    onConfigured(agent, data) {
      appendEvent(agent, "odai/routing-configured", data);
    },
  }));
  register(createHumanCareTool({
    isChild: isSubagent,
    contractFor(agent: DshAgent) {
      const bundle = bundleFor(agent);
      return readSkillBundleFile(bundle, bundle.manifest.referenceFiles.care).toString("utf8");
    },
  }));
  register(createHumanSafetyTool({
    isChild: isSubagent,
    contractFor(agent: DshAgent) {
      const bundle = bundleFor(agent);
      return readSkillBundleFile(bundle, bundle.manifest.referenceFiles["human-safety"]).toString("utf8");
    },
  }));
  register(createResponsibilityGapTool({
    isChild: isSubagent,
    bindToTask: gapForCurrentTask,
    onProposed(agent: DshAgent, proposal: RuntimeEventData) {
      const turn = currentAgentTurn(agent);
      const step = currentAgentStep(agent);
      appendEvent(agent, "odai/responsibility-gap", {
        ...(turn === undefined ? {} : { turn }),
        ...(step === undefined ? {} : { step }),
        ...proposal,
      });
    },
  }));
  register(createResponsibilityReturnTool({
    activeScopeFor(agent) {
      return responsibilityScopes.get(agent);
    },
    onReturned(agent, result: ResponsibilityReturnResult) {
      const turn = currentAgentTurn(agent);
      const step = currentAgentStep(agent);
      const stopped = stopResponsibilityScope(agent, "responsibility-returned", {
        ...(step === undefined ? {} : { step }),
        scopeId: result.scopeId,
      });
      if (!stopped) throw new Error(`responsibility scope ${result.scopeId} is no longer active`);
      appendEvent(agent, "odai/responsibility-returned", {
        ...(turn === undefined ? {} : { turn }),
        ...(step === undefined ? {} : { step }),
        ...result,
      });
    },
  }));
  register(createSkillSourceConfigTool(
    config.governance.skillConfigPath,
    config.governance.skillSource,
    {
      explicitPath: explicitSkillPath,
      onConfigured(agent, data) {
        appendEvent(agent, "odai/skill-source-configured", data);
      },
    },
  ));
  register(createOutputConfigTool(config.output.configPath, {
    isChild: isSubagent,
    responsibilityRoutesFor() {
      try {
        return effectiveRoutingSnapshot(config.routing.configPath, config.routing.roles, config.routing.dispatch).roles;
      } catch {
        return undefined;
      }
    },
    onConfigured(agent, data) {
      appendEvent(agent, "odai/output-configured", data);
    },
  }));
  register(createCompactionConfigTool(config.compaction.configPath, {
    isChild: isSubagent,
    resolveCallConfig(route: ModelRoute, signal?: AbortSignal) {
      return ctx.llm.resolveCallConfig(route, signal);
    },
    onConfigured(agent, data) {
      appendEvent(agent, "odai/compaction-configured", data);
    },
  }));
  register(createSemanticMemoryTool(config.memory.storePath, {
    restricted: (agent) => responsibilityScopes.has(agent),
    configuredMode: config.memory.mode,
    onChanged(agent, data) {
      appendEvent(agent, "odai/memory-changed", data);
    },
  }));
  register(createHumanSafetyContinuityTool({
    storePath: humanSafetyContinuityStorePath,
    directUserTextFor(agent: DshAgent) {
      const message = latestDirectUserMessage(agent);
      return message ? extractLatestUserText([message]) : "";
    },
    onChanged(agent, data) {
      appendEvent(agent, "odai/human-safety-continuity-changed", data);
    },
  }));
  // ToolStep captures getAll after inbox claim. Dispatch checks the same
  // definition by identity again, so withdrawals take effect immediately.
  const visibleNames = (agent: DshAgent): readonly string[] => {
    if (!agent.session) return []; // A preset scope has no agent input.
    const { activation, ...options } = promptRuntime.toolExposureFor(agent);
    return activeToolsFor(agent, activation, options);
  };
  ctx.tools.include({
    get(name, agent) {
      const tool = definitions.get(name);
      return tool && (!agent || visibleNames(agent).includes(name)) ? tool : undefined;
    },
    getAll(agent) {
      const tools = [...definitions.values()];
      if (!agent) return tools;
      const names = visibleNames(agent);
      return tools.filter(tool => names.includes(tool.name));
    },
  });
  const repeatedFailure = createRepeatedFailureMonitor({
    taskFor(agent) {
      const id = latestDirectUserMessage(agent)?.id;
      return typeof id === "string" ? id : undefined;
    },
    onRepeated({ agent }, notice) {
      agent.inject?.(pluginMessage(notice, "Repeated command outcomes: review whether another retry is useful"));
    },
  });
  ctx.tools.guard?.((execution: ToolExecution) => {
    const agent = execution.agent;
    if (agent && !isSubagentSession(agent) && config.routing.mode !== "off" && !responsibilityScopes.get(agent)) {
      const events = evidence.events(agent);
      const consumed = new Set(events.filter(event => event.type === "odai/responsibility-gap-consumed").map(event => event.data.stateDigest));
      const message = latestDirectUserMessage(agent);
      const continuing = Boolean(message && classifyPendingReviewerText(extractLatestUserText([message])) === "continue");
      const taskId = message && leadTaskId(events, message.id, continuing);
      const state = leadState(events);
      if (taskId && state?.enabled && Array.isArray(state.roles) && state.roles.includes("planner") && isLeadWriteTool(execution.name)) {
        const existing = events.some(event => event.type === "odai/responsibility-gap" && event.data.taskMessageId === taskId && event.data.responsibility === "planner" && event.data.timing === "start");
        if (!existing) {
          appendEvent(agent, "odai/responsibility-gap", leadGap("planner", taskId, currentAgentTurn(agent), currentAgentStep(agent) ?? 0));
          const reason = "ODAI_NAMED_START_PENDING: 主导模式已登记规划请求，正在等待职责调度，不是渠道故障。此工具尚未执行；请停止重试工具并结束当前回复，让运行时调度规划。规划回交后由控制器继续原任务。";
          onDenied({ ...execution, agent }, reason);
          return reason;
        }
      }
      if (isLeadWriteTool(execution.name) && events.some(event => event.type === "odai/responsibility-gap"
        && event.data.userNamed === true
        && event.data.timing === "start"
        && !consumed.has(event.data.stateDigest)
        && (!message || event.data.taskMessageId === message.id || event.data.taskMessageId === taskId))) {
        const reason = "ODAI_NAMED_START_PENDING: 职责请求已登记，正在等待调度，不是渠道故障。此工具尚未执行；请停止重试工具并结束当前回复，让运行时调度职责。职责回交后由控制器继续原任务。";
        onDenied({ ...execution, agent }, reason);
        return reason;
      }
    }
    if (execution.agent && isManagedReviewer(execution.agent) && !reviewerAllowedTools.includes(execution.name)) {
      const reason = "ODAI_REVIEW_READ_ONLY: managed reviewers may only inspect delegated source with read, glob, grep, and immutable evidence with odai_review_evidence";
      onDenied({ ...execution, agent: execution.agent }, reason);
      return reason;
    }
    return childGuard(execution) ?? routeProtectionGuard(execution) ?? repeatedFailure.start(execution);
  });

  const toolExposureStates = new WeakMap<DshAgent, { readonly key: string; readonly dispose?: () => void }>();
  const syncToolExposure = (
    agent: DshAgent,
    activation: ContextActivation,
    options: ExposureOptions = {},
  ): readonly string[] => {
    const policy = executionRestrictionFor(agent);
    const activeNames = activeToolsFor(agent, activation, options);
    const deniedNames = policy.deny ?? [];
    // Include effective permissions: ending a scope must restore the controller
    // even when its contextual capabilities have not changed.
    const key = JSON.stringify([policy.allow ?? null, deniedNames, activeNames]);
    const previous = toolExposureStates.get(agent);
    if (previous?.key === key) return activeNames;
    previous?.dispose?.();
    const agentTools = agent.ctx?.tools;
    const restrict = agentTools?.restrict;
    if (typeof restrict !== "function") {
      toolExposureStates.set(agent, Object.freeze({ key }));
      return activeNames;
    }
    try {
      const restriction = deniedNames.length > 0 || policy.allow
        ? restrict.call(agentTools, { ...policy, deny: deniedNames })
        : undefined;
      const dispose = typeof restriction === "function" ? restriction : undefined;
      toolExposureStates.set(agent, Object.freeze({ key, dispose }));
      appendEvent(agent, "odai/tool-exposure-selected", {
        ...(options.turn === undefined ? {} : { turn: options.turn }),
        ...(options.step === undefined ? {} : { step: options.step }),
        mode: "adaptive",
        activeTools: activeNames,
      });
    } catch (error) {
      logger.warn(`Odai adaptive registry restriction is unavailable; prompt filtering and execution guards remain active: ${error instanceof Error ? error.message : String(error)}`);
      toolExposureStates.set(agent, Object.freeze({ key }));
    }
    return activeNames;
  };

  // Native pre-step producers (including the skill catalog) inspect the scoped
  // registry before prompt assembly. Restrict inherited child tools at creation.
  ctx.on("agent/created", ({ agent }: { agent: DshAgent }) => {
    if (!isSubagentSession(agent)) return;
    agent.ctx?.tools?.restrict?.(executionRestrictionFor(agent));
  });

  promptRuntime.install({ pendingResponsibilityGap, syncToolExposure, executionRestrictionFor });

  ctx.on("tools/result", (execution: ToolExecution, result: ToolResult) => {
    if (!execution.agent) return;
    const agent = execution.agent;
    if (!isSubagentSession(agent) && config.routing.mode !== "off" && !responsibilityScopes.get(agent) && leadState(evidence.events(agent))?.enabled && isLeadWriteTool(execution.name) && !result.isError) {
      const message = latestDirectUserMessage(agent);
      if (message) appendEvent(agent, "odai/lead-write", { callId: execution.callId, tool: execution.name, taskMessageId: leadTaskId(evidence.events(agent), message.id, classifyPendingReviewerText(extractLatestUserText([message])) === "continue") });
    }
    const summary = summarizeToolResult(execution, result);
    if (hasSessionEvent(execution.agent, "odai/tool-observed", (data) => data?.callId === summary.callId)) return;
    if (["bash", "pwsh", "todo_write"].includes(execution.name) && !isSubagentSession(agent)
        && !responsibilityScopes.has(agent) && deps.memorySettingsFor(agent).mode === "auto") {
      try {
        const notice = continuityResult(agent.session, execution, result);
        if (notice) {
          const notify = agent.steer ?? agent.inject;
          if (notify) notify.call(agent, pluginMessage(notice, "Odai local continuity"));
          else logger.warn(notice);
        }
      }
      catch { logger.warn("Odai local continuity unavailable for tool result"); }
    }
    repeatedFailure.observe(execution, result);
    appendEvent(execution.agent, "odai/tool-observed", summary);
  });


}
