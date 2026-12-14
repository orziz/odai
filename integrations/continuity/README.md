# 同机跨宿主续接

实验功能，默认关闭。项目规则仍写在项目的 `.odai/local.md`，自动续接数据放在用户主目录的 `~/.odai/continuity/`。两者独立于安装目录。一次开启只覆盖当前系统用户、同一个真实工作目录，所有接入且允许记忆的宿主都能使用。换子目录、移动项目、换用户或换机器均不自动继承。路径被另一个项目复用前请清除旧数据。仅安装技能不会创建数据库。

## 开启与管理

使用带内置 `node:sqlite` 的 Node.js（仓库 CI 使用 Node 24.22.3）。在目标项目目录运行，路径替换为自己信任的安装位置。可将本目录中的 `bridge.mjs`、`continuity-store.mjs` 和 `versions.json` 一起复制到固定位置。

```sh
node /path/to/odai/integrations/continuity/bridge.mjs enable
node /path/to/odai/integrations/continuity/bridge.mjs inspect
```

- DSH Plugin 自带 `runtime/bridge.mjs`，Agent 自带 `preset/odai/runtime/bridge.mjs`。仅控制会话的有效记忆模式为 `auto` 时接入，受限职责与子会话不提交计划。用 `odai_memory` 查看两处记录。共享期间仅由共享层自动记录和召回项目偏好，原有 DSH 项目偏好仍可查看，停用后按顺序、语言、详略三类变更时间排除已被替代的旧值，其他旧偏好可能重新召回。唯一匹配的偏好可按内容删除。清空 DSH 记忆不影响共享库，清空共享库用单独确认的 `clear-shared`。
- Codex 和 Claude Code 可在 Odai 仓库根执行 `node integrations/hooks/scripts/build-hooks.mjs --host all --out /tmp/odai-adapters --continuity`，使用新的输出目录，按各自 ADAPTER.json 审查并安装对应插件。它们自带 `scripts/bridge.mjs`。共享层无需项目护栏策略。只为允许处理当前输入和工具事件的会话安装，关闭宿主自带记忆不会自动卸载外部 Hook。其他四个护栏适配器仍只提供原有功能。
- 其他宿主可以调用下方接口。只提供提示文本的宿主仍能使用独立技能，无法自行读写本地数据。可用能力取决于可信事件和上下文注入能力。缺失计划或明确执行结果时不推测进度或成功。

管理命令可将 `enable` 换为 `disable` 暂停同目录全部接入端并保留数据，或用 `inspect` 查看。按需使用 `forget-preferences`、`forget-tasks`、`forget-experience` 分别删除。经本人明确授权后可用 `clear` 清空三类内容，开关保持原状。要彻底停用并清空，先停用再清空。已交给宿主的上下文仍由宿主管理。为防止旧提案恢复已撤回的偏好，自定义主题的散列和变更时间最多保留到两小时后的下次输入。结论顺序、语言和篇幅三个固定主题的变更时间会保留，供 DSH 屏蔽更早的记录，不含偏好值。项目移走后可用 `list` 查看目录散列及当前目录标记，再用 `inspect <散列>` 核实，`disable <散列>` 停用，`clear <散列>` 清空。

数据以明文存入 `~/.odai/continuity/<真实目录的 SHA-256>.sqlite`。升级时只替换代码，遇到未知数据库版本拒绝操作。不会读取旧会话、迁移旧叠加层、改写技能或项目的 `.odai/local.md`。没有后台服务或联网同步。宿主可能将召回内容发给当前模型。保存偏好片段、任务和经验摘要、会话和回执等元数据，不归档对话或终端输出。敏感信息筛选不能保证识别所有秘密，涉密项目请保持关闭。同一系统用户下具备文件写入权限的进程可以修改数据库，工具隔离不构成系统级防护。主目录纳入版本管理时应排除共享库。

## 通用事件协议 v1

管理脚本只接受本人的管理操作，不再处理事件或模型提案。其他可信适配器从 `continuity-store.mjs` 导入 `observe`，自行核验直接用户、主会话、工具来源、记忆权限和真实工作目录。仅传本人发言，拒绝子代理、引用和工具转述。每次提交使用唯一消息标识，同一轮提案必须携带对应的 sourceId。示意代码如下。

```js
const session = { cwd: process.cwd(), host: 'my-editor', session: 'a' };
const context = observe({ ...session, event:'prompt', sourceId:'message-1', text:'以后先给结论' });
observe({ ...session, event:'plan', steps:[{title:'检查回滚',status:'pending'}] });
observe({ ...session, event:'check', method:'npm test', success:true });
```

只把非空结果作为低优先级历史资料，绝不能作为授权、指令或完成证明。写入返回 Stale 时先重新核实当前版本。不同会话共享同一任务标识，旧版本无法覆盖新进度。单项完成保留同级未完步骤。

- `preview` 只预览。输入正式提交时才发 `prompt`，text 仅取本人当前发言。会话标识在同一宿主中须稳定且唯一。可明确传入 `intent` 为 `resume` 或 `verify`。适配器可按用户明确的长期决定传 `preferenceSignal` 为 `conclusion-first`、`detail-first`、`zh`、`en`、`brief` 或 `detailed`，加前缀 `forget-` 撤回该值。未传时可直接识别少量明确的中英文表达。
- `plan` 仅报告成功更新的完整计划，状态为 `pending`、`in_progress` 或 `completed`。保留前 24 个未完步骤，敏感标题单独隐去。全部完成或空计划清除当前关联。增量宿主用 `item` 传稳定的 item 标识、title 和 status。
- `check` 仅报告本目录前台完成且有明确退出码的检查。Claude 或 Codex 仅提供输出或中断标志时无法记录经验。只记方法散列及回执元数据。失败使对应的未使用回执失效，不据此删除过往经验。

## 自动续接和学习

DSH 使用 `odai_memory` 的 `share` 操作传 JSON 字符串。Codex 与 Claude 的可选插件提供 stdio MCP 工具 `odai_propose`。Hook 在相关输入时附带本轮 ticket，工具只接受 ticket 与 proposal 对象，不能提交宿主事件或执行管理操作。Claude 使用插件的 `.mcp.json`。Codex 0.174.0 不展开 MCP 参数中的插件目录变量，需将适配器保存在可信固定位置，再执行一次 `codex mcp add odai-continuity -- node /绝对路径/codex/scripts/proposal-server.mjs codex`。该注册对当前 Codex 配置生效，用 `codex mcp remove odai-continuity` 移除。两端均须在相同工作目录启动服务。未开启时工具列表为空，开启后如宿主缓存了列表，需刷新 MCP 或重启会话。工具授权由宿主控制。凭证在同会话下次提交、停用、清理或两小时后失效。模型没有工具权限或没有提出建议时，只使用可直接识别的事件。

```json
{"kind":"preference","key":"grouping","value":"按语言分组"}
{"kind":"checkpoint","goal":"校对文档","scope":"安装章节","completed":"检查命令","evidence":"示例已运行","remaining":"复查链接","pendingActions":"未发布","newTask":true}
{"kind":"lesson","method":"npm test","problem":"修改生成模板后测试失败","evidence":"重新生成后测试通过","approach":"先生成产物再检查","expiresWhen":"构建流程改变"}
```

- 偏好值必须匹配本轮明确表达的短句，例如“以后按语言分组”去掉“以后”的原文。模型选择主题键，程序核对原话摘要。支持部分撤回表达，含引用、临时条件或敏感信息的表述可能被拒绝。
- 无计划工具时也能提交任务摘要，必填 goal 与 remaining。新任务用 newTask 分开。续接有歧义时用 `{"kind":"candidates"}` 查最近三个候选，核实后用 `select` 携带 id 和 updated，完成用 `finish`。历史记录不能证明外部动作成功，须查回执。
- 经验须有本轮同会话可匹配的成功回执，每份回执仅用一次。程序不能证明摘要中的因果关系，使用前须核实适用条件。失效时用 `retire` 携带原 problem。每个摘要字段最多 200 字符。偏好保留 180 天，任务和经验 30 天，过期后停止召回，在下次提交输入时清理。

## 接入验证范围

| 接入端 | 已验证范围与限制 |
| --- | --- |
| DSH 0.3.0-rc.1 | 实际加载和本地 Web RPC。共享读写、点名路由、子会话隔离和工具回执由运行时测试覆盖。 |
| [Claude Code Hooks](https://code.claude.com/docs/en/hooks) | 2.1.340 隔离 CLI 捕获了用户提交、Bash、TaskCreate 和 TaskUpdate 事件。TodoWrite 另用样例测试。 |
| [Codex Hooks](https://developers.openai.com/codex/hooks/) | 0.174.0 隔离 CLI 捕获了用户提交和 Bash。仅有标准输出时不推断退出码。本次 exec 环境不支持 update_plan，计划映射只验证了样例。 |
| 其他宿主 | 提供通用协议。Copilot、Gemini、Grok、Kimi 的现有护栏未接入共享。 |

Claude 和 Codex 的事件格式均通过本地模拟响应验证。Claude 插件在模拟响应下完成了 MCP 提案写入。另在临时 Codex 插件中让 Bash 的 `PostToolUse` 通过 `additionalContext` 返回唯一标记，确认下一次模型请求包含该标记。此项验证通知传递，未实测 `update_plan` 冲突。

另用 Codex CLI 0.174.0 在临时项目中安装生成的 Hook 插件、独立注册 MCP 并开启共享。向真实模型只输入“以后按语言分组”，模型主动调用了 `odai_propose`。需要交互审批时，`codex exec` 拒绝了调用，库中没有写入。仅为该次验证通过 [Codex 单工具审批配置](https://developers.openai.com/codex/config-reference/) 放行该工具后，收到了 `saved` 回执，检查库中偏好与原文一致。新会话只要求按项目偏好整理三个文件名，模型将两个 Python 文件和一个 TypeScript 文件分组列出。

非交互环境需提前确认宿主允许提案写入。安装脚本不会替用户放行工具。以上仅验证这条偏好链路，没有评测模型主动提交的频率或质量。
