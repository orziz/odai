import { decideRoute, extractLatestUserText } from "./router.mjs";
import { applyWorkPolicy } from "./work-policy.mjs";
import type { ToolRestriction } from "./runtime-types.mjs";
import { DSH_CHILD_EXECUTION_PROMPT, DSH_NATIVE_DELEGATION_GUIDANCE, dshRoleContract } from "./role-overlays.mjs";
import { ROUTING_CONFIG_PROMPT, effectiveRoutingSnapshot } from "./routing-config.mjs";
import {
  DEFAULT_OUTPUT_POLICY,
  classifySessionOutputCeilingDirective,
  effectiveOutputPolicy,
  renderOutputPolicyPrompt,
} from "./output-config.mjs";
import type { OutputPolicy } from "./output-config.mjs";
import { selectSharedOutputPolicyForTurn } from "./output-policy-state.mjs";
import {
  previewSessionOutputControl,
  prepareSessionOutputControl,
  renderSessionOutputControlPrompt,
} from "./output-session.mjs";
import { COMPACTION_CONFIG_PROMPT } from "./compaction-config.mjs";
import type { ResponsibilityGapProposal } from "./responsibility-gap.mjs";
import { classifyContextActivation } from "./context-activation.mjs";
import type { ContextActivation } from "./context-activation.mjs";
import { activateRequestedCapabilities, requestedContextCapabilities } from "./context-capability.mjs";
import { latestDanglingResponsibilityScope } from "./responsibility-scope.mjs";
import {
  HUMAN_SAFETY_CONTINUITY_PROMPT,
  renderHumanSafetyContinuitySection,
} from "./human-safety-continuity.mjs";
import { readHumanSafetyContinuityStore } from "./human-safety-continuity-store.mjs";
import { SKILL_SOURCE_CONFIG_PROMPT, effectiveSkillSource } from "./skill-source-config.mjs";
import { ODAI_RUNTIME_CONTRACT, loadSkillBundle } from "./skill-bundle.mjs";
import { resolveSkillSelection } from "./skill-selector.mjs";
import { currentAgentTurn, selectSharedSkillForTurn } from "./skill-selection-state.mjs";
import { MEMORY_PROMPT, currentDirectInput } from "./semantic-memory.mjs";
import { effectiveMemorySettings } from "./semantic-memory-store.mjs";
import { resolveSkillPath } from "./runtime-config.mjs";
import {
  canonicalPrompt,
  currentAgentStep,
  isSubagentSession,
  routedRoleOf,
  isManagedRoleChild,
  managedRoleBundle,
  reconcileAdaptiveToolSchemas,
  renderEffectiveRoutingContext,
  responsibilityRoutingAvailable,
} from "./runtime-support.mjs";
import type {
  RoutingSnapshotState,
  SkillSelection,
} from "./runtime-support.mjs";
import type {
  DshAgent,
  DshEvent,
  DshRuntimeContext,
  PromptAssembly,
  RuntimeConfig,
  RuntimeEventData,
  RuntimeLogger,
  SkillRegistry,
} from "./runtime-types.mjs";

interface PromptContext {
  agent?: DshAgent;
  scope?: unknown;
  signal?: AbortSignal;
}

interface PendingExecutionSurface {
  assembly: PromptAssembly;
  context: PromptContext;
  key: string;
  needsReassembly: boolean;
  keyFor(): string;
  prepare(): void;
}
interface SurfaceOwner { active: boolean }
// Agent and Plugin may load separate module copies. Refresh every captured layer
// together; an inner reassembly must not strand the outer layer's old sections.
const sharedSurfaces = globalThis as typeof globalThis & {
  __odaiPendingExecutionSurfaces?: WeakMap<DshAgent, Map<SurfaceOwner, PendingExecutionSurface>>;
};
const executionSurfaces = sharedSurfaces.__odaiPendingExecutionSurfaces ??= new WeakMap();

interface OutputSelection {
  policy: OutputPolicy;
  source: string;
  status?: string;
  reasonCode?: string;
  sessionCeiling?: "uncapped" | "recovery";
}

interface MemorySettings {
  mode: "auto" | "off";
  source: string;
}

interface PromptDependencies {
  appendEvent(agent: DshAgent, type: string, data: object): void;
  config: RuntimeConfig;
  ctx: DshRuntimeContext;
  evidence: { events(agent: DshAgent): DshEvent[] };
  hasSessionEvent(
    agent: DshAgent,
    type: string,
    predicate: (data: RuntimeEventData) => boolean,
  ): boolean;
  humanSafetyContinuityStorePath: string;
  logger: RuntimeLogger;
}

function isSkillRegistry(value: unknown): value is SkillRegistry {
  return value !== null && typeof value === "object" && "get" in value && typeof value.get === "function";
}

interface PromptInstallDependencies {
  executionRestrictionFor(agent: DshAgent): ToolRestriction;
  pendingResponsibilityGap(agent: DshAgent, turn: number | undefined, step: number, settle?: boolean): ResponsibilityGapProposal | undefined;
  syncToolExposure(
    agent: DshAgent,
    activation: ContextActivation,
    options: { turn?: number; step: number; responsibilityReturn: boolean },
  ): readonly string[];
}

export function createPromptRuntime(deps: PromptDependencies) {
  const {
    appendEvent,
    config,
    ctx,
    evidence,
    hasSessionEvent,
    humanSafetyContinuityStorePath,
    logger,
  } = deps;
  const skillPath = resolveSkillPath(config.skillPath);
  const explicitSkillPath = config.skillPath !== undefined
    || (typeof process.env.ODAI_SKILL_PATH === "string" && process.env.ODAI_SKILL_PATH.trim() !== "");
  const bundled = loadSkillBundle(skillPath, {
    source: explicitSkillPath ? "path" : "bundled",
    provider: explicitSkillPath ? "odai-explicit-path" : "odai-dsh-runtime",
  });
  if (bundled.manifest.runtimeContract !== ODAI_RUNTIME_CONTRACT) {
    throw new Error(`Odai canonical runtimeContract ${bundled.manifest.runtimeContract} is incompatible with this runtime`);
  }
  const baseSelection: Readonly<SkillSelection> = Object.freeze({
    mode: explicitSkillPath ? "path" : "bundled",
    status: "selected",
    reasonCode: explicitSkillPath ? "explicit-path" : "bundled-configured",
    bundle: bundled,
    rejections: Object.freeze([]),
  });

  ctx.systemPrompt.section({
    name: "odai:canonical-governance",
    order: -20,
    text: canonicalPrompt(baseSelection),
  });
  ctx.systemPrompt.section({ name: "odai:orchestration", order: -19.75, text: "" });
  ctx.systemPrompt.section({
    name: "odai:routing-configuration",
    order: -19,
    text: ROUTING_CONFIG_PROMPT,
  });
  ctx.systemPrompt.section({
    name: "odai:human-safety-continuity",
    order: -18.875,
    text: HUMAN_SAFETY_CONTINUITY_PROMPT,
  });
  ctx.systemPrompt.section({
    name: "odai:skill-source-configuration",
    order: -18,
    text: SKILL_SOURCE_CONFIG_PROMPT,
  });
  ctx.systemPrompt.section({
    name: "odai:controller-output-policy",
    order: -17,
    text: "",
  });
  ctx.systemPrompt.section({
    name: "odai:compaction-model-configuration",
    order: -16,
    text: COMPACTION_CONFIG_PROMPT,
  });
  ctx.systemPrompt.section({
    name: "odai:semantic-memory",
    order: -15,
    text: MEMORY_PROMPT,
  });

  const optionalSkillRegistry = (): SkillRegistry | undefined => {
    try {
      if (ctx.skills && typeof ctx.skills.get === "function") return ctx.skills;
    } catch {}
    try {
      const service = typeof ctx.get === "function" ? ctx.get("skills") : undefined;
      return isSkillRegistry(service) ? service : undefined;
    } catch {
      return undefined;
    }
  };
  const selectForAgent = async (agent: DshAgent, context: PromptContext): Promise<SkillSelection> => {
    if (explicitSkillPath) return baseSelection;
    let mode;
    try {
      mode = effectiveSkillSource(config.governance.skillConfigPath, config.governance.skillSource);
    } catch (error) {
      return Object.freeze({
        ...baseSelection,
        mode: "bundled",
        status: "fallback",
        reasonCode: "source-config-invalid",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    return await resolveSkillSelection({
      mode,
      bundled,
      cwd: agent.session?.header?.cwd,
      scope: context.scope,
      signal: context.signal,
      skills: optionalSkillRegistry(),
    });
  };
  const selectOutputForAgent = (_agent?: DshAgent, _turn?: number): OutputSelection => {
    let selection: OutputSelection;
    try {
      selection = effectiveOutputPolicy(config.output.configPath);
    } catch (error) {
      logger.warn(`Odai output configuration is invalid; using the default policy: ${error instanceof Error ? error.message : String(error)}`);
      selection = Object.freeze({
        policy: DEFAULT_OUTPUT_POLICY,
        source: "default",
        status: "fallback",
        reasonCode: "output-config-invalid",
      });
    }
    return selection;
  };
  const memorySettingsSnapshots = new WeakMap<DshAgent, { turn?: number; settings: MemorySettings }>();
  const memorySettingsFor = (agent: DshAgent, turn = currentAgentTurn(agent)): MemorySettings => {
    const cached = memorySettingsSnapshots.get(agent);
    if (cached && cached.turn === turn) return cached.settings;
    let settings;
    try {
      settings = effectiveMemorySettings(config.memory.storePath, { mode: config.memory.mode }) as MemorySettings;
    } catch (error) {
      logger.warn(`Odai semantic memory is unavailable; capture and retrieval are disabled for this turn: ${error instanceof Error ? error.message : String(error)}`);
      settings = Object.freeze({ mode: "off", source: "invalid-store" });
    }
    memorySettingsSnapshots.set(agent, { turn, settings });
    return settings;
  };
  const contextActivationFor = (agent: DshAgent, text: string, turn = currentAgentTurn(agent)): ContextActivation => activateRequestedCapabilities(
    classifyContextActivation(text),
    requestedContextCapabilities(evidence.events(agent), turn),
  ) as ContextActivation;
  const routingSnapshots = new WeakMap<DshAgent, { turn?: number; state: RoutingSnapshotState }>();
  const routingSnapshotFor = (agent: DshAgent, turn = currentAgentTurn(agent)): RoutingSnapshotState => {
    const cached = routingSnapshots.get(agent);
    if (cached && cached.turn === turn) return cached.state;
    let state;
    try {
      state = Object.freeze({
        snapshot: effectiveRoutingSnapshot(config.routing.configPath, config.routing.roles, config.routing.dispatch),
      });
    } catch (error) {
      state = Object.freeze({
        error: "persisted Odai routing configuration failed validation",
        detail: error instanceof Error ? error.message : String(error),
      });
    }
    routingSnapshots.set(agent, { turn, state });
    return state;
  };
  const surfaceOwner: SurfaceOwner = { active: true };
  ctx.effect?.(() => () => { surfaceOwner.active = false; }, "odai: execution surface owner");
  const surfacesFor = (agent: DshAgent): Map<SurfaceOwner, PendingExecutionSurface> => {
    let surfaces = executionSurfaces.get(agent);
    if (!surfaces) executionSurfaces.set(agent, surfaces = new Map());
    for (const owner of surfaces.keys()) if (!owner.active) surfaces.delete(owner);
    return surfaces;
  };
  let installedDependencies: PromptInstallDependencies | undefined;
  const refreshExecutionSurface = async (agent: DshAgent): Promise<void> => {
    const surfaces = surfacesFor(agent);
    const pending = surfaces.get(surfaceOwner);
    if (!pending || !installedDependencies) return;
    const captured = [...surfaces.values()];
    if (!captured.some((surface) => surface.needsReassembly || surface.key !== surface.keyFor())) return;
    for (const surface of captured) {
      surface.prepare();
      surface.key = surface.keyFor();
      surface.needsReassembly = false;
    }
    // The host snapshots presentation before agent/pre-step. Reassemble only across an
    // effective permission transition, after replacing all our restrictions.
    // Preserve array identities through the host's shallow assembly copies.
    const refreshed = typeof ctx.systemPrompt.assemble === "function"
      ? await ctx.systemPrompt.assemble(pending.context)
      : reconcileAdaptiveToolSchemas(pending.assembly,
        syncNamesFor(agent, pending.context), schemasFor(agent), installedDependencies.executionRestrictionFor(agent));
    for (const surface of captured) {
      if (Array.isArray(surface.assembly.tools) && Array.isArray(refreshed.tools)) {
        surface.assembly.tools.splice(0, surface.assembly.tools.length, ...refreshed.tools);
      }
      surface.assembly.sections.splice(0, surface.assembly.sections.length, ...refreshed.sections);
    }
  };
  const schemasFor = (agent: DshAgent) => ctx.tools.getAll(agent)
    .map(({ name, description, parameters }) => ({ name, description, parameters }));
  const syncNamesFor = (agent: DshAgent, context: PromptContext): readonly string[] => {
    const { activation, ...options } = toolExposureFor(agent, context.signal);
    return installedDependencies?.syncToolExposure(agent, activation, options) ?? [];
  };
  const toolExposureFor = (agent: DshAgent, signal?: AbortSignal) => {
    const turn = currentAgentTurn(agent);
    const step = (currentAgentStep(agent) ?? 0) + 1;
    const input = currentDirectInput(agent, { turn, signal, minimum: "claimed" });
    const text = input?.message ? extractLatestUserText([input.message]) : "";
    const classified = contextActivationFor(agent, text, turn);
    const activation = classifySessionOutputCeilingDirective(text) && classified.outputConfig
      ? Object.freeze({ ...classified, outputConfig: false })
      : classified;
    const events = evidence.events(agent);
    const pendingGap = installedDependencies?.pendingResponsibilityGap(agent, turn, step, false);
    const route = decideRoute({ text, proposal: pendingGap });
    const pendingRole = pendingGap?.responsibility ?? (route.action === "upgrade" ? route.targetRole : undefined);
    const danglingRole = latestDanglingResponsibilityScope(events)?.role;
    const responsibilityReturn = !isSubagentSession(agent)
      && [pendingRole, danglingRole].some((role) => ["researcher", "planner", "reviewer"].includes(role ?? ""));
    return { activation, turn, step, responsibilityReturn };
  };
  const install = (dependencies: PromptInstallDependencies): void => {
  installedDependencies = dependencies;
  const { syncToolExposure, executionRestrictionFor } = dependencies;
  ctx.on("system-prompt/assemble", async (
    assembly: PromptAssembly,
    context: PromptContext,
    next: () => Promise<PromptAssembly>,
  ) => {
    const agent = context.agent;
    if (!agent) {
      const downstream = await next();
      const inactive = new Set([
        "odai:orchestration",
        "odai:routing-configuration",
        "odai:human-safety-continuity",
        "odai:skill-source-configuration",
        "odai:controller-output-policy",
        "odai:compaction-model-configuration",
        "odai:semantic-memory",
      ]);
      return {
        ...downstream,
        sections: downstream.sections.map((section) => inactive.has(section.name) ? { ...section, text: "" } : section),
      };
    }
    const turn = currentAgentTurn(agent);
    const childSession = isSubagentSession(agent);
    const directInput = currentDirectInput(agent, { turn, signal: context.signal, minimum: "claimed" });
    const directMessage = directInput?.message;
    const directText = directMessage ? extractLatestUserText([directMessage]) : "";
    const { activation, step: proposedStep, responsibilityReturn } = toolExposureFor(agent, context.signal);
    if (directInput?.phase === "committed") prepareSessionOutputControl({
      events: evidence.events(agent),
      text: directText,
      turn,
      step: proposedStep,
      userMessageId: typeof directMessage?.id === "string" ? directMessage.id : undefined,
      append(type, data) { appendEvent(agent, type, data); },
    });
    const activeToolNames = syncToolExposure(agent, activation, {
      turn,
      step: proposedStep,
      responsibilityReturn,
    });
    const executionRestriction = executionRestrictionFor(agent);
    const executableSchemas = Array.isArray(assembly.tools) ? schemasFor(agent) : [];
    const visibleAssembly = reconcileAdaptiveToolSchemas(assembly, activeToolNames, executableSchemas, executionRestriction);
    if (visibleAssembly !== assembly) {
      assembly.tools = visibleAssembly.tools;
      assembly.sections = visibleAssembly.sections;
    }

    const downstream = await next();
    const finalExecutableSchemas = Array.isArray(downstream.tools) ? schemasFor(agent) : [];
    const reconciledDownstream = reconcileAdaptiveToolSchemas(downstream, activeToolNames, finalExecutableSchemas, executionRestriction);
    const selected: SkillSelection = await selectSharedSkillForTurn(agent, () => selectForAgent(agent, context));
    const boundBundle = childSession ? managedRoleBundle(agent) : undefined;
    const selection: SkillSelection = boundBundle
      ? { mode: selected.mode, rejections: [], bundle: boundBundle, status: "selected", reasonCode: "managed-parent-snapshot" }
      : selected;
    const outputSelection: OutputSelection = childSession
      ? Object.freeze({ policy: DEFAULT_OUTPUT_POLICY, source: "default" })
      : previewSessionOutputControl(
        await selectSharedOutputPolicyForTurn(agent, turn, () => selectOutputForAgent(agent, turn)),
        { events: evidence.events(agent), text: directText, turn, step: proposedStep,
          userMessageId: typeof directMessage?.id === "string" ? directMessage.id : undefined },
      );
    const selectionEvidence = {
      ...(turn === undefined ? {} : { turn }),
      requestedMode: selection.mode,
      status: selection.status,
      reasonCode: selection.reasonCode,
      effectiveSource: selection.bundle.source,
      skillVersion: selection.bundle.manifest.skillVersion,
      runtimeContract: selection.bundle.manifest.runtimeContract,
      digest: selection.bundle.digest,
      rejections: selection.rejections.map(({ source, reasonCode }) => ({ source, reasonCode })),
    };
    if (!hasSessionEvent(agent, "odai/skill-selected", (data) => data?.turn === turn && data?.digest === selection.bundle.digest)) {
      appendEvent(agent, "odai/skill-selected", selectionEvidence);
    }
    if (selection.status === "fallback") {
      logger.warn(`Odai skill source ${selection.mode} fell back to bundled governance (${selection.reasonCode})`);
    }
    const outputPrompt = childSession ? "" : [
      renderOutputPolicyPrompt(outputSelection.policy),
      renderSessionOutputControlPrompt(outputSelection),
    ].filter(Boolean).join("\n\n");
    const routingPrompt = !activation.routingConfig
      ? ""
      : childSession
        ? ROUTING_CONFIG_PROMPT
        : `${ROUTING_CONFIG_PROMPT}\n\n${renderEffectiveRoutingContext(routingSnapshotFor(agent, turn))}`;
    let continuityRecordPrompt;
    if (!childSession && (activation.care || activation.safety || activation.continuity)) {
      try {
        continuityRecordPrompt = renderHumanSafetyContinuitySection(
          readHumanSafetyContinuityStore(humanSafetyContinuityStorePath),
        );
      } catch (error) {
        logger.warn(`Odai human-safety continuity is unavailable for this turn: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    const continuityPrompt = [activation.continuity ? HUMAN_SAFETY_CONTINUITY_PROMPT : undefined, continuityRecordPrompt]
      .filter(Boolean)
      .join("\n\n");
    if (outputPrompt && !hasSessionEvent(agent, "odai/output-policy-selected", (data) => data?.turn === turn)) {
      appendEvent(agent, "odai/output-policy-selected", {
        ...(turn === undefined ? {} : { turn }),
        source: outputSelection.source,
        policy: outputSelection.policy,
        ...(outputSelection.sessionCeiling ? { sessionCeiling: outputSelection.sessionCeiling } : {}),
      });
    }
    const childRole = childSession ? routedRoleOf(agent) : undefined;
    const childRoleSections = childRole && !isManagedRoleChild(agent) ? [{
      name: "odai:child-responsibility-contract", order: -13,
      text: dshRoleContract(childRole, selection.bundle.roleContracts[childRole]),
    }] : [];
    const result = {
      ...reconciledDownstream,
      sections: reconciledDownstream.sections.filter(
        (section) => !["odai:child-execution-boundary", "odai:child-responsibility-contract", "odai:native-delegation"].includes(section.name),
      ).map((section) => {
        if (section.name === "odai:canonical-governance") return { ...section, text: canonicalPrompt(selection, childSession, Boolean(boundBundle)) };
        if (section.name === "odai:orchestration") return { ...section, text: !childSession && config.routing.mode !== "off" ? "For responsibility selection and handoff, use odai_reference with reference orchestration." : "" };
        if (section.name === "odai:routing-configuration") return { ...section, text: routingPrompt };
        if (section.name === "odai:human-safety-continuity") return { ...section, text: continuityPrompt };
        if (section.name === "odai:skill-source-configuration") return { ...section, text: activation.skillSource ? SKILL_SOURCE_CONFIG_PROMPT : "" };
        if (section.name === "odai:controller-output-policy") return { ...section, text: outputPrompt };
        if (section.name === "odai:compaction-model-configuration") return { ...section, text: activation.compactionConfig ? COMPACTION_CONFIG_PROMPT : "" };
        if (section.name === "odai:semantic-memory") return { ...section, text: activation.memory ? MEMORY_PROMPT : "" };
        return section;
      }).concat(childSession ? [{
        name: "odai:child-execution-boundary", order: -14,
        text: [!childRole ? selection.bundle.delegationContract : "", DSH_CHILD_EXECUTION_PROMPT].filter(Boolean).join("\n\n"),
      }] : [{ name: "odai:native-delegation", order: -14, text: responsibilityRoutingAvailable(config.routing.mode, routingSnapshotFor(agent, turn)) ? DSH_NATIVE_DELEGATION_GUIDANCE : "" }]).concat(childRoleSections),
    };
    const workPolicy = applyWorkPolicy(result);
    result.sections = workPolicy.sections;
    result.tools = workPolicy.tools;
    const key = JSON.stringify(executionRestriction);
    const surfaces = surfacesFor(agent);
    const previous = surfaces.get(surfaceOwner);
    surfaces.set(surfaceOwner, {
      assembly: result, context, key,
      needsReassembly: Boolean(previous && previous.key !== key),
      keyFor: () => JSON.stringify(executionRestrictionFor(agent)),
      prepare: () => { syncNamesFor(agent, context); },
    });
    return result;
  });

  };
  return {
    baseSelection,
    bundled,
    contextActivationFor,
    toolExposureFor,
    explicitSkillPath,
    install,
    refreshExecutionSurface,
    memorySettingsFor,
    routingSnapshotFor,
    selectForAgent,
    selectOutputForAgent,
    skillPath,
  };
}
