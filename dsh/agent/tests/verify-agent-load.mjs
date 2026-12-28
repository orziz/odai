import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { dshWebRpc, waitForDshWeb } from "../../../scripts/dsh-web-rpc.mjs";
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function parseRecord(text) {
  const value = JSON.parse(text);
  if (!isRecord(value)) throw new TypeError("expected a JSON object");
  return value;
}
const sourceAgentRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const agentRoot = resolve(process.env.ODAI_AGENT_PACKAGE_ROOT ?? sourceAgentRoot);
const repoRoot = resolve(sourceAgentRoot, "../..");
const compiledPackage = process.env.ODAI_AGENT_PACKAGE_ROOT !== undefined;
const dshVersionModule = await import(pathToFileURL(resolve(agentRoot, "build/src/dsh-version.mjs")).href);
const installerModule = await import(pathToFileURL(resolve(agentRoot, "build/src/installer.mjs")).href);
const { spawnDsh } = dshVersionModule;
const { supportsDshVersion, SUPPORTED_DSH_RANGE } = installerModule;
const dsh = process.env.DSH_BIN ?? "dsh";
const dshRoot = process.env.DSH_PACKAGE_ROOT ? resolve(process.env.DSH_PACKAGE_ROOT) : findDshPackageRoot(dsh);
const requireFromDsh = createRequire(resolve(dshRoot, "package.json"));
const scopeModule = requireFromDsh.resolve("@deepseek-ai/dsh-scope");
const targetDshVersion = await verifyPinnedComposition();
const scratch = await mkdtemp(resolve(tmpdir(), "odai-agent-scope-"));
const home = resolve(scratch, "home");
const workspace = resolve(scratch, "workspace");
const bundleRoot = resolve(scratch, "odai-dsh-agent");
const markerPath = resolve(scratch, "scope-results.json");
const probePluginPath = resolve(scratch, "scope-probe-plugin.mjs");
const patchPath = resolve(scratch, "scope-probe.patch.yml");
const yaml = (value) => JSON.stringify(value);
function findDshPackageRoot(command) {
  const locator = process.platform === "win32" ? "where" : "which";
  const located =
    existsSync(command) && statSync(command).isFile()
      ? [resolve(command)]
      : execFileSync(locator, [command], { encoding: "utf8" }).trim().split(/\r?\n/u).filter(Boolean);
  const candidates = new Set();
  for (const path of located) {
    const commandDir = dirname(realpathSync(path));
    candidates.add(commandDir);
    candidates.add(resolve(commandDir, "node_modules/@deepseek-ai/dsh"));
    candidates.add(resolve(commandDir, "../@deepseek-ai/dsh"));
  }
  for (const candidate of candidates) {
    let current = candidate;
    for (;;) {
      try {
        const metadata = parseRecord(readFileSync(resolve(current, "package.json"), "utf8"));
        if (metadata.name === "@deepseek-ai/dsh") return current;
      } catch (error) {
        if (!isRecord(error) || error.code !== "ENOENT") throw error;
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
  }
  throw new Error(`cannot locate the @deepseek-ai/dsh package behind ${command}`);
}
async function verifyPinnedComposition() {
  const dshMetadata = parseRecord(await readFile(resolve(dshRoot, "package.json"), "utf8"));
  if (typeof dshMetadata.version !== "string") throw new Error("DSH package version is invalid");
  if (!supportsDshVersion(dshMetadata.version)) {
    throw new Error(`agent preset expects ${SUPPORTED_DSH_RANGE}, found ${dshMetadata.version}`);
  }
  return dshMetadata.version;
}
async function freePort() {
  return await new Promise((accept, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close((error) => {
        if (error) reject(error);
        else if (port === undefined) reject(new Error("server did not expose a TCP port"));
        else accept(port);
      });
    });
  });
}
async function waitForMarker(child, output) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (existsSync(markerPath)) return parseRecord(await readFile(markerPath, "utf8"));
    if (child.exitCode !== null)
      throw new Error(`dsh web exited before probe completed (${child.exitCode})\n${output()}`);
    await new Promise((accept) => setTimeout(accept, 50));
  }
  throw new Error(`timed out waiting for scope marker\n${output()}`);
}
async function terminateChild(child) {
  if (process.platform === "win32" && child.pid) {
    try {
      execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } catch {
      if (child.exitCode === null) child.kill("SIGTERM");
    }
  } else if (child.exitCode === null) {
    child.kill("SIGTERM");
  }
  await new Promise((accept) => {
    if (child.exitCode !== null) return accept();
    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      accept();
    }, 3_000);
    child.once("exit", () => {
      clearTimeout(timeout);
      accept();
    });
  });
}
await mkdir(workspace, { recursive: true });
// Stage the bundle exactly as published, then let DSH's plugin manager install it.
await mkdir(bundleRoot, { recursive: true });
// Local-directory installs do not install dependencies into the staged source.
const requireForBundle = createRequire(import.meta.url);
await cp(dirname(requireForBundle.resolve("semver/package.json")), resolve(bundleRoot, "node_modules/semver"), { recursive: true });
await cp(dirname(requireForBundle.resolve("yaml/package.json")), resolve(bundleRoot, "node_modules/yaml"), { recursive: true });
for (const path of ["package.json", "build", "preset", "preset.cordis.patch.yml", "control-center.cordis.patch.yml"]) {
  await cp(resolve(agentRoot, path), resolve(bundleRoot, path), { recursive: true });
}
if (compiledPackage) {
  await cp(resolve(agentRoot, "client"), resolve(bundleRoot, "client"), { recursive: true });
} else {
  await Promise.all([
    cp(resolve(repoRoot, "dsh/runtime/build"), resolve(bundleRoot, "preset/odai/runtime"), { recursive: true }),
    cp(resolve(repoRoot, "skills/odai"), resolve(bundleRoot, "preset/odai/skills/odai"), { recursive: true }),
    cp(resolve(repoRoot, "skills/odai-orchestration"), resolve(bundleRoot, "preset/odai/skills/odai-orchestration"), { recursive: true }),
  ]);
  await mkdir(resolve(bundleRoot, "client"), { recursive: true });
  await writeFile(
    resolve(bundleRoot, "client/client.js"),
    (await readFile(resolve(repoRoot, "dsh/client/build/client.js"), "utf8")).replaceAll("__ODAI_CLIENT_PACKAGE__", "odai-dsh-agent"),
  );
}
for (const required of ["preset/odai/odai-governance.mjs", "preset/odai/runtime/index.mjs", "preset/odai/skills/odai/SKILL.md", "preset/odai/skills/odai-orchestration/SKILL.md"]) {
  if (!existsSync(resolve(bundleRoot, required))) throw new Error(`Odai Agent bundle is missing ${required}`);
}
execFileSync(dsh, ["plugin", "--profile", "web", "add", bundleRoot], {
  cwd: scratch,
  env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_MODE: "DISABLED" },
  stdio: ["ignore", "pipe", "pipe"],
  ...(process.platform === "win32" ? { shell: true } : {}),
});
const probePlugin = `import { assembleProbePrompt, runProbeTool, captureStep } from ${JSON.stringify(pathToFileURL(resolve(repoRoot, "scripts/dsh-probe-tool.mjs")).href)};
import { existsSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { randomUUID } from "node:crypto";
import { createScope, scopeOf } from ${JSON.stringify(pathToFileURL(scopeModule).href)};
import { renderPrompt } from ${JSON.stringify(pathToFileURL(requireFromDsh.resolve("@deepseek-ai/dsh-system-prompt")).href)};
import { DEFAULT_CHILD_ALLOWED_TOOLS } from ${JSON.stringify(pathToFileURL(resolve(bundleRoot, "preset/odai/runtime/governance.mjs")).href)};
import { createResponsibilityScopeOwner } from ${JSON.stringify(pathToFileURL(resolve(bundleRoot, "preset/odai/runtime/responsibility-scope.mjs")).href)};
import { agentEvents } from ${JSON.stringify(pathToFileURL(requireFromDsh.resolve("@deepseek-ai/dsh-agent")).href)};

export const name = "odai-agent-scope-probe";
export const inject = ["systemPrompt", "tools", "agentPresets"];\n\nexport function apply(ctx, config) {\n  const results = {};\n  let writing = Promise.resolve();\n\n  ctx.on("agent/created", ({ agent }) => {\n    writing = writing.then(async () => {
      const preset = agent.session?.header?.agentPreset;
      if (preset !== "standard" && preset !== "odai") return;\n
      const assembly = await assembleProbePrompt(ctx, { agent, scope: agent });
      const canonicalSections = assembly.sections.filter((section) => section.name === "odai:canonical-governance");
      const sendMessage = assembly.tools.find((tool) => tool.name === "send_message");
      const sendProperties = sendMessage?.parameters?.properties;
      if (preset === "odai") {
        const listAgents = assembly.tools.filter((tool) => tool.name === "list_agents");
        assert.equal(listAgents.length, 1, "Odai exposes the host list_agents tool once");
        const spawn = assembly.tools.find((tool) => tool.name === "subagent");
        const fork = assembly.tools.find((tool) => tool.name === "subagent_fork");
        assert.ok(spawn && fork, "Odai registers both spawn and fork");
        assert.ok(spawn.parameters.properties.provider && spawn.parameters.properties.model);
        assert.equal(fork.parameters.properties.model, undefined);
        assert.equal(assembly.tools.filter((tool) => tool.name === "list_subagent_models").length, 1);
        for (const name of ["workflow", "ralph"]) {
          assert.ok(!assembly.tools.some((tool) => tool.name === name));
          assert.equal(assembly.sections.find((section) => section.name === "tool:" + name)?.text ?? "", "");
        }
        const orchestration = assembly.sections.find((section) => section.name === "odai:orchestration")?.text ?? "";
        assert.match(orchestration, /odai_reference/);
        assert.doesNotMatch(orchestration, /build-routing|install-routing/);
        const targetParameter = sendProperties?.agent ? "agent" : "agent_id";
        if (!sendProperties?.[targetParameter] || sendProperties.subagent_id) {
          throw new Error(\`modern Odai preset did not expose tree messaging: \${JSON.stringify(sendMessage)}\`);
        }
        const invalidTarget = await runProbeTool(ctx, {
          callId: "scope-probe-invalid-continuable-child",
          name: "send_message",
          arguments: { [targetParameter]: "00000000-0000-0000-0000-000000000000", message: "must fail" },
          agent,
          signal: new AbortController().signal,
        });
        if (!invalidTarget.isError) throw new Error(\`modern send_message accepted an invalid child id: \${JSON.stringify(invalidTarget)}\`);
      }
      if (preset === "odai") {
        const coldNames = assembly.tools.map((tool) => tool.name).filter((toolName) => toolName.startsWith("odai_")).sort();
        const expectedColdNames = ["odai_context_capability", "odai_reference"];
        if (JSON.stringify(coldNames) !== JSON.stringify(expectedColdNames)) {
          throw new Error(\`cold Odai tool schema mismatch: \${JSON.stringify(coldNames)}\`);
        }
        const hiddenResult = await runProbeTool(ctx, {
          callId: "scope-probe-odai-hidden-routing",
          name: "odai_routing_config",
          arguments: { action: "show" },
          agent,
          signal: new AbortController().signal,
        });
        if (!hiddenResult.isError || !/unknown tool/u.test(hiddenResult.error?.message ?? "")) {
          throw new Error(\`hidden Odai routing tool remained executable: \${JSON.stringify(hiddenResult)}\`);
        }
        agent.session.append("turn/start", { turn: 1 });
        agent.session.append("step/start", { turn: 1, step: 1 });
        if (typeof agent.session.snapshotEvents !== "function" || typeof agent.session.eventAt !== "function" || !Number.isSafeInteger(agent.session.seq)) {
          throw new Error("Session public read API is incomplete");
        }
        const snapshot = agent.session.snapshotEvents();
        const last = snapshot.at(-1);
        if (!last || agent.session.eventAt(last.seq) !== last || agent.session.seq !== snapshot.length) {
          throw new Error("Session snapshot/eventAt/seq ordering contract failed");
        }
        agent.session.append("step/end", { turn: 1, step: 1 });
        if (snapshot.length + 1 !== agent.session.snapshotEvents().length || snapshot.length !== agent.session.seq - 1) {
          throw new Error("Session snapshot was not stable across append");
        }
        const gatewayResult = await runProbeTool(ctx, {
          callId: "scope-probe-odai-routing-gateway",
          name: "odai_context_capability",
          arguments: { capability: "routing-config" },
          agent,
          signal: new AbortController().signal,
        });
        if (gatewayResult.isError) throw new Error(\`Odai capability gateway failed: \${JSON.stringify(gatewayResult)}\`);
        const activatedAssembly = await assembleProbePrompt(ctx, { agent, scope: agent });
        const activatedNames = activatedAssembly.tools.map((tool) => tool.name).filter((toolName) => toolName.startsWith("odai_")).sort();
        const expectedActivatedNames = ["odai_context_capability", "odai_reference", "odai_routing_config"].sort();
        if (JSON.stringify(activatedNames) !== JSON.stringify(expectedActivatedNames)) {
          throw new Error(\`activated Odai tool schema mismatch: \${JSON.stringify(activatedNames)}\`);
        }
      }
      const writePath = preset === "odai" ? config.odaiWritePath : config.standardWritePath;
      const childId = randomUUID();
      const childSession = new Proxy(agent.session, {
        get(target, property) {
          if (property === "id") return childId;
          if (property === "header") {
            return { ...target.header, id: childId, origin: "subagent", parentSession: agent.id, delegationDepth: 1 };
          }
          const value = Reflect.get(target, property, target);
          return typeof value === "function" ? value.bind(target) : value;
        },
      });
      const child = { id: childId, session: childSession, options: { ...agent.options } };
      const childScope = createScope(ctx, child);
      child.ctx = childScope.ctx.extend({ agent: child });
      ctx.agentPresets.composeFrom(child.ctx, agent.ctx);
      assert.equal(scopeOf(child.ctx), child);
      let toolResult;
      try {
        const parentBefore = await assembleProbePrompt(ctx, { agent, scope: agent });
        const parentSchemas = ctx.tools.getAll(agent);
        const beforeChildNames = ctx.tools.getAll(child).map((tool) => tool.name).sort();
        for (const name of ["read", "write", "create_goal"]) assert.ok(beforeChildNames.includes(name), name);
        assert.ok(parentSchemas.some((tool) => tool.name === "subagent"));
        // This synthetic child does not emit the host's agent/created hook.
        // Prepare its scoped policy before capturing admission as the real loop does.
        await ctx.systemPrompt.assemble({ agent: child, scope: child });
        const first = await assembleProbePrompt(ctx, { agent: child, scope: child });
        const childNames = first.tools.map((tool) => tool.name).sort();
        assert.ok(childNames.every((name) => ctx.tools.get(name, child)));
        assert.deepEqual(childNames, (await assembleProbePrompt(ctx, { agent: child })).tools.map((tool) => tool.name).sort());
        assert.equal(new Set(childNames).size, childNames.length);
        const childRaw = renderPrompt(first);
        const restrictedOwners = new Set(["tool:bash", "tool:pwsh", "tool:write", "tool:edit", "tool:goal", "tool:jobs", "tool:workflow", "tool:ralph", "tool:subagent", "tool:subagent_fork"]);
        if (preset === "odai") {
          assert.ok(childNames.every((name) => DEFAULT_CHILD_ALLOWED_TOOLS.includes(name)));
          for (const name of beforeChildNames.filter((name) => !DEFAULT_CHILD_ALLOWED_TOOLS.includes(name))) {
            assert.equal(ctx.tools.get(name, child), undefined, name);
          }
          for (const name of ["read", "read_image", "glob", "grep", "web_search", "web_fetch"].filter((name) => beforeChildNames.includes(name))) {
            assert.ok(childNames.includes(name), name);
          }
          for (const owner of ["tool:write", "tool:goal", "tool:subagent"]) {
            assert.ok(parentBefore.sections.some((section) => section.name === owner && section.text), owner);
          }
          for (const section of parentBefore.sections.filter((section) => restrictedOwners.has(section.name) && section.text)) {
            assert.ok(!first.sections.find((item) => item.name === section.name)?.text, section.name);
            const nativeText = renderPrompt({ ...parentBefore, sections: [section] });
            assert.equal(childRaw.includes(nativeText), false, section.name);
          }
          for (const owner of ["tool:read", "tool:glob", "tool:grep"]) {
            assert.ok(first.sections.some((section) => section.name === owner && section.text), owner);
          }
        } else {
          assert.deepEqual(ctx.tools.getAll(child).map((tool) => tool.name).sort(), beforeChildNames);
          assert.equal(first.sections.some((section) => section.name === "odai:canonical-governance"), false);
          // Model-selectable subagent tools are registered per live agent, not
          // on the standing preset used by this inherited-scope probe.
          for (const section of parentBefore.sections.filter((section) => restrictedOwners.has(section.name)
            && (childNames.includes(section.name.slice(5)) || ["tool:goal", "tool:jobs"].includes(section.name)))) {
            // Native delegation guidance is derived from each scope's visible tools.
            const childSection = first.sections.find((item) => item.name === section.name);
            if (section.name === "tool:subagent_fork") {
              if (childSection?.text) assert.ok(childNames.includes("subagent_fork"), "fork guidance has an available tool");
            } else {
              assert.deepEqual(childSection, section);
            }
          }
        }
        const parentAfter = await assembleProbePrompt(ctx, { agent, scope: agent });
        assert.deepEqual(ctx.tools.getAll(agent), parentSchemas);
        assert.equal(renderPrompt(parentAfter), renderPrompt(parentBefore));
        toolResult = await runProbeTool(ctx, {
          callId: \`scope-probe-\${preset}\`,
          name: "write",
          arguments: { file_path: writePath, content: \`\${preset} child write reached body\\n\` },
          agent: child,
          signal: new AbortController().signal,
        });
      } finally {
        await childScope.dispose();
      }

      let routingProtected;
      if (preset === "odai") {
        const routingResult = await runProbeTool(ctx, {
          callId: "scope-probe-odai-routing-config",
          name: "odai_routing_config",
          arguments: { action: "set", responsibility: "planner", provider: "probe-provider", model: "probe-planner", reasoningEffort: "high" },
          agent,
          signal: new AbortController().signal,
        });
        routingProtected = routingResult.isError === true
          && /NO_ADAPTER/u.test(routingResult.error?.message ?? "")
          && !existsSync(config.routingConfigPath);
      }\n
      if (preset === "odai") {
        // Exercise the host's assembly order: the host snapshots before pre-step,
        // whereas scope ownership is settled inside pre-step.
        const scopes = createResponsibilityScopeOwner({ appendEvent() {}, events() { return []; }, routeProtections: new WeakMap() });
        const dispatch = agentEvents(agent.ctx, agent);
        const signal = new AbortController().signal;
        const enter = () => Promise.resolve({ kind: "enter", messages: [] });
        const captured = captureStep(ctx, agent);
        const before = await ctx.systemPrompt.assemble({ agent, scope: agent, signal, toolStep: captured });
        assert.ok(before.tools.some((tool) => tool.name === "write"));
        scopes.start(agent, { turn: 1, startStep: 2, role: "planner", route: { provider: "probe", model: "unchanged" } });
        await dispatch.waterfall("agent/pre-step", { turn: 1, step: 2, signal, messages: [] }, enter);
        const stale = await runProbeTool(ctx, { name: "write", callId: "stale-write", arguments: { file_path: writePath, content: "must not write" }, agent, signal, toolStep: captured });
        assert.equal(stale.isError, true, "an earlier admission cannot bypass a new read-only scope");
        const role = await assembleProbePrompt(ctx, { agent, scope: agent, signal });
        assert.equal(role.tools.some((tool) => tool.name === "write"), false, "role declaration excludes write");
        assert.equal(ctx.tools.getAll(agent).some((tool) => tool.name === "write"), false);
        assert.ok(role.tools.some((tool) => tool.name === "odai_responsibility_return"));
        const blocked = await runProbeTool(ctx, { name: "write", callId: "in-place-readonly", arguments: { file_path: writePath, content: "must not write" }, agent, signal });
        assert.equal(blocked.isError, true);
        assert.equal(existsSync(writePath), false);
        scopes.stop(agent, "probe-handback");
        await dispatch.waterfall("agent/pre-step", { turn: 1, step: 3, signal, messages: [] }, enter);
        const restored = await assembleProbePrompt(ctx, { agent, scope: agent, signal });
        assert.ok(restored.tools.some((tool) => tool.name === "write"), "first controller request restores native tools");
        assert.ok(ctx.tools.getAll(agent).some((tool) => tool.name === "write"));
        scopes.dispose();
        // Seed only the isolated fixture store: this checks exposure, not model availability.
        const { createRoutingConfigTool } = await import(${JSON.stringify(pathToFileURL(resolve(bundleRoot, "preset/odai/runtime/routing-config.mjs")).href)});
        const fixtureRouting = createRoutingConfigTool(config.routingConfigPath);
        for (const [turn, action, visible] of [[2, "set", true], [3, "remove", false]]) {
          await fixtureRouting.execute({ action, responsibility: "planner", ...(action === "set" ? { provider: "probe-provider", model: "probe-planner" } : {}) }, { agent });
          agent.session.append("turn/end", { turn: turn - 1, reason: "success" });
          agent.session.append("turn/start", { turn });
          const selected = await assembleProbePrompt(ctx, { agent, scope: agent, signal });
          assert.equal(selected.tools.some((tool) => tool.name === "odai_responsibility_gap"), visible, "next-turn routing schema follows mappings");
          assert.equal(Boolean(ctx.tools.get("odai_responsibility_gap", agent)), visible, "execution admission follows mappings");
          assert.equal(Boolean(selected.sections.find((section) => section.name === "odai:native-delegation")?.text), visible, "delegation guidance follows mappings");
        }
      }
      results[preset] = {
        canonicalSectionCount: canonicalSections.length,
        toolIsError: toolResult.isError === true,
        toolError: toolResult.isError === true ? toolResult.error?.message : undefined,
        writeReachedBody: existsSync(writePath),
        ...(routingProtected === undefined ? {} : { routingProtected }),
        ...(preset === "odai" ? { toolExposureSynchronized: true } : {}),
      };
      if (results.standard && results.odai) {
        writeFileSync(config.markerPath, JSON.stringify(results, null, 2) + "\\n", "utf8");
      }\n    }).catch((error) => {
      writeFileSync(config.markerPath, JSON.stringify({ probeError: inspect(error, { depth: 4 }) }, null, 2) + "\\n", "utf8");\n    });\n  }, { global: true });\n}\n`;
await writeFile(probePluginPath, probePlugin, "utf8");
await writeFile(
  patchPath,
  [
    "- insert:",
    "    - id: odai-agent-scope-probe",
    `      name: ${yaml(pathToFileURL(probePluginPath).href)}`,
    "      config:",
    `        markerPath: ${yaml(markerPath)}`,
    `        standardWritePath: ${yaml(resolve(workspace, "standard-child-write.txt"))}`,
    `        odaiWritePath: ${yaml(resolve(workspace, "odai-child-write.txt"))}`,
    `        routingConfigPath: ${yaml(resolve(home, "odai/routing.json"))}`,
    "",
  ].join("\n"),
  "utf8",
);
async function bootWeb(extraArgs = []) {
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawnDsh(
    dsh,
    ["--profile", "web", ...extraArgs, "--no-open", "--host", "127.0.0.1", "--port", String(port)],
    {
      cwd: workspace,
      env: { ...process.env, DSH_HOME: home, DSH_TELEMETRY_MODE: "DISABLED" },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  if (!child.stdout || !child.stderr) throw new Error("DSH verification requires piped stdout and stderr");
  child.stdout.on("data", (chunk) => { output += chunk.toString(); });
  child.stderr.on("data", (chunk) => { output += chunk.toString(); });
  return { child, baseUrl, capturedOutput: () => output };
}

async function verifySessionRoundTrip() {
  let sessionId;
  for (const restart of [false, true]) {
    const { child, baseUrl, capturedOutput } = await bootWeb();
    try {
      const cookie = await waitForDshWeb(baseUrl, child, capturedOutput);
      const session = await dshWebRpc(baseUrl, "session.create", {
        cwd: workspace,
        agentPreset: "odai",
        ...(restart ? { sessionId } : {}),
      }, cookie);
      if (session.agentPreset !== "odai" || typeof session.sessionId !== "string"
        || (restart && session.sessionId !== sessionId)) {
        throw new Error("Odai session did not retain its preset and identity");
      }
      sessionId = session.sessionId;
      const pressure = await dshWebRpc(baseUrl, "odai-control-center/compaction-pressure", { action: "show", sessionId }, cookie);
      if (!pressure?.ok || !pressure.pressure?.supported || pressure.pressure.effectiveMode !== (restart ? "window-ratio" : "host")) {
        throw new Error(`Odai pressure interception or persistence failed: ${JSON.stringify(pressure)}`);
      }
      const saved = await dshWebRpc(baseUrl, "odai-control-center/compaction-pressure", { action: "set", sessionId, mode: restart ? "host" : "window-ratio" }, cookie);
      if (!saved?.ok || saved.pressure?.effectiveMode !== (restart ? "host" : "window-ratio")) throw new Error(`Odai pressure selection failed: ${JSON.stringify(saved)}`);
      const standard = await dshWebRpc(baseUrl, "session.create", { cwd: workspace, agentPreset: "standard" }, cookie);
      const isolated = await dshWebRpc(baseUrl, "odai-control-center/compaction-pressure", { action: "show", sessionId: standard.sessionId }, cookie);
      if (!isolated?.ok || isolated.pressure?.supported || isolated.pressure?.effectiveMode !== "host") throw new Error(`Agent pressure escaped its preset: ${JSON.stringify(isolated)}`);
      const history = await dshWebRpc(baseUrl, "session.history", { sessionId }, cookie);
      if (history.events.length === 0) throw new Error("Odai session history was empty");
    } catch (error) {
      process.stderr.write(capturedOutput());
      throw error;
    } finally {
      await terminateChild(child);
    }
  }
  process.stdout.write(`Odai session creation, history and restart verified with DSH ${targetDshVersion}\n`);
}

if (process.argv.includes("--session-only")) {
  try {
    await verifySessionRoundTrip();
  } finally {
    await rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
} else {
  const { child, baseUrl, capturedOutput } = await bootWeb(["--patch", patchPath]);
  try {
    const browserCookie = await waitForDshWeb(baseUrl, child, capturedOutput);
    const roster = await dshWebRpc(baseUrl, "agentPreset.list", {}, browserCookie);
    if (!isRecord(roster) || !Array.isArray(roster.presets)) throw new Error("agent preset roster is malformed");
    const ids = roster.presets.map((preset) => {
      if (!isRecord(preset) || typeof preset.id !== "string") throw new Error("agent preset entry is malformed");
      return preset.id;
    });
    if (!ids.includes("standard") || !ids.includes("odai")) {
      throw new Error(`expected standard and odai presets, got ${JSON.stringify(ids)}`);
    }
    await dshWebRpc(baseUrl, "session.create", { cwd: workspace, agentPreset: "standard" }, browserCookie);
    await dshWebRpc(baseUrl, "session.create", { cwd: workspace, agentPreset: "odai" }, browserCookie);
    const results = await waitForMarker(child, capturedOutput);
    if (results.probeError) throw new Error(results.probeError);
    if (results.standard?.canonicalSectionCount !== 0) {
      throw new Error(`standard saw odai canonical prompt: ${JSON.stringify(results)}`);
    }
    if (results.standard?.toolError?.startsWith("ODAI_SUBAGENT_BOUNDARY:")) {
      throw new Error(`standard child call reached the odai guard: ${JSON.stringify(results)}`);
    }
    if (results.odai?.canonicalSectionCount !== 1) {
      throw new Error(`odai canonical prompt count was not exactly one: ${JSON.stringify(results)}`);
    }
    if (
      results.odai?.writeReachedBody !== false ||
      results.odai?.toolIsError !== true ||
      !results.odai?.toolError?.startsWith("ODAI_SUBAGENT_BOUNDARY:")
    ) {
      throw new Error(`odai child write was not denied by odai guard: ${JSON.stringify(results)}`);
    }
    if (results.odai?.toolExposureSynchronized !== true) {
      throw new Error(`odai tool schemas and execution visibility were not synchronized: ${JSON.stringify(results)}`);
    }
    if (results.odai?.routingProtected !== true) {
      throw new Error(
        `odai routing tool did not reject an unavailable route without mutation: ${JSON.stringify(results)}`,
      );
    }
    // The uninstall guard reads the chooser default from this persisted profile override.
    await dshWebRpc(baseUrl, "settings/update", { args: { ns: "agent-preset-registry", patch: { selectedDefault: "odai" } } }, browserCookie);
    const defaultRoster = await dshWebRpc(baseUrl, "agentPreset.list", {}, browserCookie);
    const defaultId = defaultRoster.presets.find((preset) => preset.isDefault)?.id;
    const profilePatch = await readFile(resolve(home, "profiles/web/cordis.patch.yml"), "utf8");
    if (defaultId !== "odai" || !/- id: agent-preset-registry[\s\S]*selectedDefault: odai/u.test(profilePatch)) {
      throw new Error(`default preset selection was not persisted as expected: ${defaultId}\n${profilePatch}`);
    }
    // Exercise production protection against the host's real composed dump.
    const { uninstallAgentPreset } = installerModule;
    let rejected = false;
    try { await uninstallAgentPreset({ dshHome: home, dshBin: dsh }); }
    catch (error) { rejected = /refusing to remove the default agent preset odai/u.test(error.message); if (!rejected) throw error; }
    if (!rejected) throw new Error("production uninstall removed the default Odai preset");
    process.stdout.write(`${JSON.stringify({ scratch, dshVersion: targetDshVersion, registration: "bundle-plugin-manager", defaultPresetPersisted: true, defaultRemovalBlocked: true, roster: ids, results }, null, 2)}\n`);
  } finally {
    await terminateChild(child);
    if (process.env.KEEP_ODAI_SCOPE_PROBE !== "1") {
      await rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  }
}
