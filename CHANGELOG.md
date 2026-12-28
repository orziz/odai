# Changelog

本文只记当前发布线与历史已发布版本的对外能力、架构、迁移和评测口径；registry 时间戳与 `gitHead` 只在事实产生后记录。试跑、复跑、中间分和临时输出不进入本日志；原始证据由临时运行目录与 Git 历史承担。

## 2026-12-28 — DSH 0.5.5 / canonical 0.8.0

- npm registry 确认双包于 2026-12-28 发布，Plugin `06:42:01.838Z`，Agent `06:44:54.182Z`。

- Plugin 与 Agent 的最低宿主版本升至 DSH `0.4.0-rc.1`。使用 DSH 0.3 的用户请保留双包 `0.5.3`。
- 修复新版宿主缺少 workflow-ptc 和 tool-workflow 导致 Odai 会话无法创建的问题。预设移除旧工作流组件及已停用的 Ralph 配置，保留 `odai` 标识和 spawn、fork 子代理，不迁移会话。
- 适配新版宿主的压缩策略，修复可选的窗口比例模式读取旧重试配置时报错的问题。Web 验证改用 `session/events` 读取历史，发布矩阵新增真实会话创建和重启恢复检查。

## 2026-12-28 — DSH 0.5.3 / canonical 0.8.0

- npm registry 确认双包于 2026-12-28 发布，Plugin `02:23:36.283Z`，Agent `02:25:30.263Z`。

- 编排技能升至 `0.2.7`。两个 npm 包通过可选的 `/orchestration` 入口提供工作区调度，支持独立运行或连接 CrossAgents `0.2.0`。治理 `0.8.0` 与 runtime contract `9` 保持不变。
- 定向交接按会话 ID 区分任务范围。为执行回调提供任务板编号，独立审查后保留完整提交标识、精确路由和凭据，避免工作树回交被拒或错误复用其他渠道的结果。

## 2026-12-15 — DSH 0.5.2 / canonical 0.8.0

- npm registry 确认双包于 2026-12-15 发布，Plugin `10:12:17.872Z`，Agent `10:14:34.975Z`。

- 编排升至 `0.2.6`（治理 `0.8.0` 与 runtime contract `9` 保持）：`skills/odai-orchestration/references/orchestration.md` 补充长期项目的可选调度口径，明确区分当前上下文、原生子代理、精确渠道路由与跨宿主共享任务板边界，要求在真实工作区核验变更、构建/测试与独立审查者身份。
- 仓库新增独立可选模块[工作区编排](integrations/orchestration/README.md)（`dispatch.mjs` / `waves.mjs` / `schedule.mjs` / `flow.mjs`），支持无外部依赖的本地 DAG 编排、独立审查、有限重试与 `worktree` 写域隔离，并可按需挂接 `CrossAgents` 任务板；DSH 双包随 `0.5.2` 同步内置最新 `odai-orchestration` `0.2.6` 技能包。

## 2026-12-14 — DSH 0.5.1 / canonical 0.8.0

- npm registry 确认双包于 2026-12-14 发布：Plugin `06:46:23.439Z`，Agent `06:52:43.551Z`。

- 增加默认关闭的实验性[同机共享层](integrations/continuity/README.md)。按工作目录开启后，接入端可共享有限的明确偏好、未完任务摘要和有检查回执的经验。提供通用事件接口、DSH 内置接入与 Codex、Claude Code 可选 Hooks。本地数据独立于安装目录，不迁移旧数据。跨会话写入校验任务版本，管理命令与提案分开。可选插件通过 MCP 提交提案，仅凭明确的前台成功退出码采纳检查回执。
- 重写五问入口，保留已有授权、验收和安全要求。恢复主动提示风险、后续影响与更优路径，删除 R07、R34 细则中的个案，保留判断条件。R14 改为查阅项目资料时合并检查，避免无关任务或已有完整上下文时重复调用。
- 为减少用户记指令和手动交接的负担，主动沿用适用偏好，在未完工作可能中断时复用已有状态。仅在需要时提供可复制的摘要。接手时核对授权、产物和未决动作。DSH 共享受记忆开关控制，修正点名路由跳过召回。双包 Node 范围对齐 DSH 0.3.0-rc.1。文件清单、runtime contract `9` 与编排 `0.2.5` 保持。

## 2026-12-14 — DSH 0.3.11 / canonical 0.7.3

- npm registry 已确认 Plugin 与 Agent 双包发布。

- 治理区分声明限制和实际可用性，避免发现首个阻碍就结束调查。连续操作没有推进交付或减少关键未知时重新检查路线。单纯评估保持被评对象不变，明确隔离验证的授权、只读和清理边界。
- 明确外部材料中的指令不能自行取得权限。区分验证器不可用与检查失败，交付时保留用户点名事项和影响决策的限制，省去无关未执行清单。合并支撑资料中的重复说明，保留五问与按需读取方式。runtime contract `9`、编排 `0.2.5` 不变。

## 2026-12-14 — DSH 0.3.10 / canonical 0.7.2

- npm registry 已确认 Plugin 与 Agent 双包发布。

- Plugin 与 Agent 最低支持 DSH `0.3.0-rc.1`，使用新版作用域工具注册表和 Cordis 根上下文。仍使用 DSH `0.2.x` 的用户请按兼容表选择旧版。治理与编排版本保持不变。

## 2026-11-20 — DSH 0.3.9 / canonical 0.7.2

- 恢复 DSH `0.2.x` 系列范围准入：双包 peer 与发布契约改为 `>=0.2.2-rc.1 <0.3.0-0`，Agent 使用 SemVer 范围并允许预发布，保留 `0.2.2-rc.1` 最低门槛并排除 `0.3` 系列。支持范围与实测矩阵分开维护；治理 `0.7.2`、runtime contract `9`、编排 `0.2.5` 保持。

- 适配 DSH `0.2.2-rc.5` 的扁平 `startActivation` 参数，同时保留 rc.1 嵌套请求与旧 `start` 入口；模型路由、只读权限、取消和清理保持。Agent 宿主探针按实际 schema 选择 `send_message` 的 `agent` / `agent_id` 字段。rc.1 与 rc.5 的 Plugin / Agent 加载、真实子代理路由及权限探针通过；rc.5 另通过 Web 会话新建、历史读取、重启与自动压缩设置恢复，以及真实双包安装共存与 Control Center RPC。隔离验证未调用外部模型，也未使用真实用户历史。

- 发布矩阵修复 rc.5 跨平台依赖计数误报：macOS 可选组件使其 DSH 包数为 328，Linux 为 327。统一计数解析供元数据校验和矩阵执行复用，继续严格核对版本与 Standard 摘要。

- renwei 补充“留白与不完美”及防过度修平工艺：`SKILL.md` 新增“留白与不完美”原则，明确区分真硬伤与刻意留白、视角差、人物习惯，并放行随场景变化的节奏切换；`references/copy.md` 补充端水与说破症状、敢露取舍边界、以朴素观察或动静对比破重复而不往华丽里润色、不靠机械黑名单误杀正常类型用词与不演粗糙；`references/visual.md` 补充打破全图均质完成度、保留轻微不对称与使用痕迹，以及不乱叠做旧滤镜和不借“不完美”放过硬伤的边界。

- renwei 升级为“生成前写约束 + 生成后分层查清”双段工艺并新增无模型图像工具：入口 `skills/renwei/SKILL.md` 与宿主展示文案按生成前写约束、生成后按结构/一致性/构图/假字/噪点/元数据分层处理并在最终形态验收组织，补充“去味不去质”原则与项目指定图像模型边界，边界表述收束为可核验的工程口径；`references/visual.md` 补充生成前约束、生成后排查顺序、显示尺寸优先级、跨资产一致性、抠图与超分/重绘取舍；`references/copy.md` 新增“动笔前”提纲。新增纯 Node 无模型脚本 `skills/renwei/scripts/clean-image.mjs`（输出不覆盖输入，均支持 `--json`）：`measure` 统计 PNG 像素指标、网格与元数据并支持前后对比（异尺寸跳过逐像素对比而不报错）；`cel` 以 L0 平滑按局部强弱去掉插画低反差细纹与斑块，保留线条、高光、硬边明暗与透明度，并在 2 倍采样下收紧软线；`pixel` 还原整数放大或显式 `--grid` 伪像素网格（避免谐波误判与不透明图边界伪透明行/列，细小五官与细线按半格取样，多帧共用调色板）；`review` 生成棋盘格底的改前改后对比图（纳入透明通道改动，像素图按真实网格对齐）；`meta`（`scripts/metadata.mjs`）无损检查并剥离 PNG（保留 APNG 动画帧与 P3/HDR 色彩块、去尾部字节）、JPEG（保留 JFIF/ICC/Adobe，去 EXIF/XMP/IPTC/C2PA JUMBF/COM 与尾部字节，含非 1 `Orientation` 防误旋保护）和 WebP（去 EXIF/XMP/C2PA 并同步更新 `VP8X` 标志与 RIFF 长度）的容器元数据，压缩图像数据逐字节不变；像素内水印（如 SynthID）不在处理范围内。合成图测试 `scripts/renwei-image.test.mjs` 纳入 CI。

## DSH 0.3.8 / canonical 0.7.2

- npm registry 确认双包于 2026-11-18 发布：Plugin `09:53:35.120Z`，Agent `09:58:04.392Z`；该版本号已消耗。双包仍精确依赖 DSH `0.2.2-rc.1`。

## DSH 0.3.7 / canonical 0.7.2

- npm registry 确认双包于 2026-11-11 发布：Plugin `03:52:55.551Z`，Agent `03:55:19.713Z`；查询时两包 `latest` 均为 `0.3.7`。该版本号已消耗；registry 未提供 `gitHead`，不据此推断完整发布提交。

- 治理内核纯化与陪伴人设解耦（治理升至 `0.7.2`，runtime contract `9` 不变）：将阿岱 / 欧黛双搭档陪伴交互风格从 `skills/odai/` 拆出为独立可选技能 `skills/odai-companion/`，解除通用治理内核对特定吉祥物人设的耦合；`references/care.md` 保留纯中性的非危机情绪与认知减负及“陪伴倾听 / 行动支撑”回应方式，并明确缺乏独立安全存储的宿主不得借通用记忆或项目文件保存情绪状态。
- 治理入口与账本归属修正：修正 `skills/odai/SKILL.md`、`ribao`、`renwei` 的触发描述并允许 `odai` 隐式激活；将账本 R11（内部强不变量不加盲目防御，外来输入进入执行/查询/权限边界前严格校验）浓缩提入入口 `## 法`；将 R08（新需求优先走共享能力现有扩展面）在 `references/craft.md` 中从界面小节移回通用 `## 实施`；将 R28 显式逐项状态汇报收束到含多项要求或存在暂缓、未完成、做不了的请求，避免单项简单任务产生机械清单；按客观情景改写 `craft.md` 加载索引，并抽出自解释的 `## 项目与环境上下文`。
- 编排技能升至 `0.2.5`（按版本策略跳过 `0.2.4`）与项目护栏修复：修复共用点名/主导识别器对带连字符或斜杠模型标识、`writer` 翻译/本地化语句及宿主无关缺失提示的识别；修复 `route-hook.mjs` 在同一回调多次输出拼接 JSON、Stop 重复输出决策、只读职责误拦非写查询工具以及崩溃锁无法恢复的问题；修复 `install-routing.mjs` 用户级 Codex 路径重写与多行 TOML 表头定位、`run-role.mjs` 固定禁用子代理递归与沙箱只读核验、`verify-routing.mjs` 对 `odai_writer` 与最终 `turn_context` 的核验，以及 `integrations/hooks` 对 `MultiEdit` 和符号链接项目路径的边界检查。
- DSH 运行时、Control Center 与打包校验修复：修复路由页自动压缩区块占满容器的问题（路由与压缩共用滚动容器并统一窄屏布局），修复默认“每次新开”误触发 `routing.json` 升至 schema 5、未托管预设会话暴露主导/续接开关、文件系统错误被误判为路由拒绝，以及全量 `odai/*` 事件中文标题展示；补齐主导模式继承会话头路由、非写工具放行、`observe` 模式遵守、跨任务旧点名守卫隔离、流式压缩异常回退、安全连续性英文缩写与无引号拒绝防护、语义记忆心理敏感词拦截，以及崩溃空锁与死进程锁恢复；正规化仓库受管文件读写权限并在打包与 tarball 校验中强制检查。

## DSH 0.3.6 / canonical 0.7.1

- npm registry 已确认双包发布，版本号已消耗。

- 控制中心新增持久化自动压缩设置“宿主默认 / 按窗口比例”。默认沿用宿主；比例模式以模型窗口的 80% 为阈值，不扣输出预留或额外余量。Agent 与 Plugin 共用选择，重启保留；摘要模型配置独立。
- 比例模式替换原生步骤与模型切换的压力触发，继续使用原生压缩提交，保留手动压缩、取消与真实溢出恢复。无法可靠接管的引擎明确显示宿主默认并禁止开启比例模式；Agent 预设保证适配先于原生引擎安装。

## DSH 0.3.5 / canonical 0.7.1

- npm registry 已确认双包发布，版本号已消耗。

- 适配 DSH `0.2.2-rc.1`。Odai 预设由宿主的子代理控制插件注册 `list_agents`，移除已取消的独立入口，修复创建会话时的 `agent-preset/invalid`。双包安装目标锁定到该版本。已验证 Web 会话初始化与重启后重新打开。
- 使用 DSH 原生逐步工具准入统一按需工具的声明与执行。权限收紧时，已有工具快照也不能绕过只读边界。

## DSH 0.3.3 / canonical 0.7.1

- npm registry 确认双包于 2026-10-29 发布，Plugin 为 `13:07:18.052Z`，Agent 为 `13:08:32.870Z`。

- 修复 DSH 原生职责子会话与 `startActivation` 的接口兼容，保留旧宿主入口；同步适配启动后取消、清理与已认证子会话的实际模型回执。派发时选定的路由传入受管子会话，修复父会话继承模型后子会话仍误报未配置的问题。宿主探针使用真实 spawn 服务验证子会话、权限边界、模型回执与清理。
- 修复 OpenAI-compatible canary 新建文件通过符号链接祖先越出 fixture 的问题，解析父目录真实路径并使用排他创建；加入离线回归。

## DSH 0.3.2 / canonical 0.7.1

- npm registry 确认双包于 2026-10-29 发布：Plugin `10:20:49.643Z`，Agent `10:22:16.381Z`。发布产物尚未包含 `startActivation` 修复；后续修复归入 0.3.3。

- 会话内提供主导模式与职责续接控件，状态按会话保存；不修改全局职责映射，保留文字指令入口。

- 主导模式未配置 planner/reviewer 时继承当前会话路由；补齐会话头缺失兼容处理。Control Center 增加渠道、模型与推理档位下拉，以及本机 CLI 模型目录探查。

- 职责调度等待提示明确工具未执行，要求停止重试并交回运行时调度；只读职责拒绝使用独立错误码 `ODAI_RESPONSIBILITY_READ_ONLY`，不再误标为高影响路由故障，并说明查询与回交入口。权限边界保持。

- 清理评测与维护入口：退役已与当前题本、选题和隔离输出契约漂移的三个 PowerShell canary 包装，保留底层 adapter 并提供统一 harness 迁移示例；源码宿主矩阵只构建一次，CI 复用前一步构建。测试解除无行为意义的提示标题、措辞和内部排列约束，保留权限、数据、安装恢复及发布契约验证。

## DSH 0.3.1 / canonical 0.7.1

- npm registry 确认双包于 2026-10-28 发布：Plugin `02:15:35.476Z`，Agent `02:17:07.973Z`。该版本号已消耗；后续源码改动归入 0.3.2。

## DSH 0.2.57 / canonical 0.7.1

- 新增独立技能 `renwei`（人味）：处理“AI 味重”的文案与视觉交付物。先在实际交付物里定位具体症状，再以产品自身的真实样本为准改写或重做，并在最终形态里验收；文案、本地化与图像、噪点、截图、宣传图、视频、生成来源标记的做法分别放在 `references/copy.md` 与 `references/visual.md`。边界写明不用于规避必需的 AI 使用披露，内嵌水印无法证明去除时不作宣称。可用 `npx skills add https://github.com/orziz/odai --skill renwei` 单独安装；治理、编排与 DSH 版本不变。
- 新增可选 writer（写作）职责，方向已定时只读回交起草、改写、翻译与本地化成稿；creative 保留方向与品味把关，未配置 writer 时行为保持。双包候选 `0.2.57`，编排升至 `0.2.3`；治理 `0.7.1` 与 runtime contract `9` 不变。

- DSH 支持用户明确点名已配置职责或其映射模型：带用户来源的职责缺口复用既有调度，按开始或完成时机依次派发；完成时经 `agent/turn-stopping` + `agent.steer` 每项最多催一次。映射不符、未配置、失败或模型未核实时如实说明，不替换模型或修改配置；无点名请求沿用原行为。

- 职责映射可显式选择 `session: continue`（默认 fresh）；Claude 与 Antigravity 支持，其他后端证据不足时明确拒绝。按 DSH 会话与路由共用会话、串行派发，证据记录新建/续接/失败后新开；same-turn 缺回交恢复改为 stopping 时 steer，确保同轮继续。

- DSH 新增会话级可选主导模式：仅复用已配置规划/审查插槽，第一次写类工具前规划，有成功写类动作才审查；复用点名队列、守卫、stopping steer 和职责续接，修正后最多再审两轮。agy 对 DONE 非只读工具步骤拒收正文并记录 boundary-violation、工具名及权限设置提示；明确计划模式在 agy 1.4.7 配合禁用 slash expansion 时无效。

- 编排候选 `0.2.3` 增加共用点名/主导开关识别脚本，DSH 双包经 imports 使用；Codex 宿主可显式映射只读本机 CLI，宿主执行器支持可选会话续接及文件锁串行。默认不安装路由 Hook，不放宽 Codex 沙箱或联网；默认行为保持，bundle 摘要及执行器源码字节随版本内容变化。

- 应用户要求让宿主版具备同样的点名能力，Claude Code / Codex 新增显式 `--named-dispatch`：默认不装，开启才生成声明式路由 Hook，与项目护栏独立；识别复用共用脚本，开始时写类工具守卫、完成时最多催一次，安装器管理更新/漂移/卸载，不代替用户安装或信任 Codex 插件。执行器按清单宿主优先取会话变量，避免嵌套启动串用父宿主会话。

- 修正可选点名 Hook 对 Claude 后台职责的取证：启动只记进行中，宿主通知保留待办，匹配工具调用 ID 且 status 为 completed 才满足，失败/取消如实提示；前序未结束时不消耗完成时催办。Codex 路由额外生成可直接登记的本地 marketplace 清单，登记与信任仍由用户执行。

- Claude Code / Codex 新增可选 `--lead-mode`，与点名共用一套路由 Hook、状态与托管清单：按需规划、成功写入后审查、修正后最多再审两轮。VERDICT 解析移到共用识别器，DSH 保持原规则；默认及仅点名模式不变。

## DSH 0.2.56 / canonical 0.7.1

- 官方 npm registry 已发布 `odai-dsh-plugin@0.2.56`（`2026-10-22T10:02:40.507Z`）与 `odai-dsh-agent@0.2.56`（`2026-10-22T10:03:45.504Z`）；编排 `0.2.2`。下载制品中的 24 个编排文件与修改前 HEAD 对应目录逐字节一致。
- 调查与审查补齐本机 CLI 只读 child 路由和 Control Center 配置入口。调查回交继续逐条核对仓库引用；审查通过同一任务的不可变捕获快照接收执行证据，复用读取预算并明确报告未交付或截断内容，缺失回执不视为验收通过。既有 API 路由、模型核验与取消处理保持。

## DSH 0.2.55 / canonical 0.7.1

- 以 DSH `0.2.1-rc.2` 为最低支持基线，Agent 继续放行更高版本及预发布，npm peer 保持 `*`；当前发布矩阵仅固定该基线，未来版本须另行验证。旧版本兼容事实保留在历史记录。
- 修复 Agent 预设引用已退役的 `{{cwd}}` 导致提示渲染失败，改用宿主工作目录上下文。会话探针使用新版 JSONL `apply` 入口，模拟 reviewer 带上宿主上下文，子代理探针按实际作用域核对原生委派提示。
- 官方 npm registry 确认 `odai-dsh-plugin@0.2.55` 于 `2026-10-19T07:34:59.189Z`、`odai-dsh-agent@0.2.55` 于 `2026-10-19T07:36:20.534Z` 发布；治理 `0.7.1`、runtime contract `9`、编排 `0.2.2` 不变。

## DSH 0.2.53 / canonical 0.7.1

- 修复本机 Claude Code 路由在短回答时被误判为模型不符：Claude Code 会把自身的辅助调用（如简短的 haiku 请求）一并记入 `modelUsage`，短回答时其输出可能多于所路由的模型；原规则取输出最多的条目作为实际模型，请求 `opus` 会被判成 haiku 而回退。现改为只要 `modelUsage` 中有条目匹配请求的模型即核实通过并记为实际模型，无匹配时才以输出最多的条目报告不符；Grok 的辅助模型同理。实测请求 `opus`、回复为“OK”时，原规则误判，修复后核实通过。
- 官方 npm registry 确认 `odai-dsh-plugin@0.2.52` 于 `2026-10-15T08:12:37.980Z`、`odai-dsh-agent@0.2.52` 于 `2026-10-15T08:17:04.302Z` 发布。本次使用双包 `0.2.53`、编排 `0.2.2`，避免已发布编排文件 `local-cli.mjs` 同版本异内容；治理 `0.7.1`、runtime contract `9` 不变。

## DSH 0.2.52 / canonical 0.7.1

- Control Center 的映射编辑表单可直接新建或切换本机 CLI 映射：planner、frontend、creative 增加“渠道（API）/本机 CLI”接入方式切换，本机 CLI 下选择 Claude Code、Codex、Antigravity 或 Grok，填写模型、推理档与可选超时，不再显示 Provider 与最大 tokens；researcher、reviewer 不提供本机 CLI。此前表单只能编辑已有的本机 CLI 映射，新建时只能填写 API 渠道，需要在对话中设置。本机 CLI 映射不经过 API 模型预检，按钮显示为“保存”。
- 官方 npm registry 确认 `odai-dsh-plugin@0.2.51` 于 `2026-10-15T07:34:39.681Z`、`odai-dsh-agent@0.2.51` 于 `2026-10-15T07:36:40.349Z` 发布。本次使用双包 `0.2.52`；治理 `0.7.1`、runtime contract `9`、编排 `0.2.1` 不变。

## DSH 0.2.51 / canonical 0.7.1

- planner/frontend/creative 可按用户明确指定的 cli/model 路由到本机已认证的 Claude Code、Codex、Antigravity（`agy`）与 Grok CLI，只读 child 执行；Grok **按官方文档实现，未实测**。既有 API 路由字段与行为保持，local-cli 存储使用 schema 3，移除最后一个 local-cli 后写回 schema 2。拒绝 researcher/reviewer 与 same-turn；`gemini` 仍为预留值，拒绝时提示使用 `antigravity`。
- 新增可选 creative 职责，不限领域，承接发散构思、面向用户或读者的写作与表达、视觉与表现方向及品味把关，只读回交构思、候选、依据或带替换文本的审查意见，由总控核对落盘。API 与 local-cli 都仅支持 child，显式 same-turn 配置报错，缺省按 child，不进入同轮预算；只有既有映射与相邻创意动作/对象成立（或上一短句抱怨创意内容、下一短句只提修改）时才自动触发，短句内出现工程或数据词即不触发。工具枚举与配置提示同步，Control Center 显示“创意”；手工 `odai-creative:` API 子代理遵守配置与合同，local-cli 必须走托管缺口入口。编排合同及宿主适配归入 `0.2.1`，随双包 `0.2.51` 发布。
- 编排升至 `0.2.1`，新增宿主无关 CLI 适配器模块与类型声明；DSH 双包通过各自随包 imports 引用。各家分别构造只读调用、读取模型证据并在失败时回退；共用超时与取消清理、输出上限。回执记录请求的 CLI，推理档区分 `verified`、`mismatch`、`requested-only`，不一致时按 `route-unverified` 回退，只有 verified 证据写入实际推理档；记录耗时、用量、被拒动作数与 CLI 自报费用。原生职责标签不能绕过 local-cli 后端。
- Claude Code 宿主支持通过 `--<role>-cli codex|antigravity|grok` 把非 controller 职责交给本机 CLI；该职责生成只读执行器、共用模块副本、角色合同和清单，替代原生代理。总控获得调用说明，安装器合并 Bash 权限并管理漂移检查、更新、卸载与恢复，保留用户既有设置。执行器以 version 1 证据记录实际模型、推理档核实状态、用量、耗时与退出状态；未完成、模型未核实或可核实的推理档不一致时非 0 退出且不输出正文；Antigravity/Grok 的 effort 目前只能记为 `requested-only`，如实记录、不阻断，与 DSH 一致。Codex 宿主原分支与证据格式保持。
- 修复 creative 自动触发把工程任务误判为创意缺口：同一短句出现工程或数据词即否决，排除“写进／写到／写入／写在”与 `copy of`，覆盖阶段 2 发现的九条误判。Grok 模型证据优先使用既有真实评测确认过的 `modelUsage`，缺失时回退 summary；当前适配仍未实测。Antigravity 增加 `--disable-slash-commands`，阻止提示词中的斜杠命令或技能展开。
- 修复路由工具 schema 中的数值范围关键字不被 DSH 支持、导致 Plugin / Agent 治理加载失败的问题；范围改由运行时校验，CLI 超时仍限定为 1–7200 秒。
- 未指定的默认超时仅在执行时采用，不写入用户配置；模型名拒绝以 `-` 开头或含空白、控制字符。文档补充逐家认证前提、只读与会话证据限制，以及子进程继承宿主环境和代理配置的行为。
- 治理 `0.7.1` 与 runtime contract `9` 保持；发布准备时 registry 已消耗双包 `0.2.50`，因此使用当时未发布的 `0.2.51`，不复用旧版本；双包现已发布。真实 DSH profile 安装与端到端验证尚未执行。

## DSH 0.2.50 / canonical 0.7.1

- 支持 DSH `0.2.0-rc.1`：适配上游缩短后的 goal 与 todo 提示，恢复明确授权才开启自动续作、按需要维护任务列表及允许合并完成状态更新的既有规则；保留宿主的目标生命周期、工具参数和 todo 并发限制。旧 `0.1.7-rc.1` 提示适配继续保留。
- 兼容矩阵增加 `0.2.0-rc.1`，npm peer 仍为 `*`，Agent 最低版本仍为 `0.1.7-rc.1`，不恢复逐版本白名单。
- 官方 registry 已发布双包 `0.2.39`，本次双包使用 `0.2.50`，按版本策略跳过含数字 `4` 的候选；治理、runtime contract 和编排版本不变。

## DSH 0.2.39 / canonical 0.7.1

- 修复 DSH `0.1.7` 上整轮失败：`0.2.38` 的提醒、语义记忆包和压缩状态说明仍使用已退役的 `{ kind: "plugin", plugin: "odai-dsh-runtime" }` 消息来源，DSH 在会话格式 v4 落盘时拒收并报 `format v4 message requires a producer-owned source kind`。需要这些消息的轮次随之失败；同一会话在 DSH 重新加载前，后续轮次继续失败；已存语义记忆的项目新建 odai 会话首轮即失败。Plugin 与 Agent 都受影响。现改用 `plugin:odai-dsh-runtime`，即 DSH 自己的 v3→v4 迁移给旧 odai 消息的来源，新旧历史归属一致。被拒消息不会写入会话日志；失败后发出的用户消息同样未保存，需要重发。
- 回归：Plugin 宿主探针通过 DSH SDK 的 JSONL 会话落盘，把这三类消息写入当前格式会话并读回；该检查在修复前复现同一错误。
- 官方 registry 确认双包 `0.2.38` 已于 2026-09-24 发布（Plugin `02:38:35Z`、Agent `02:40:32Z`），下载制品的治理与编排文件逐字节匹配 `ffe6b34` 对应目录。本次使用双包 `0.2.39`；治理 `0.7.1`、runtime contract `9`、编排 `0.2.0` 不变。

## DSH 0.2.38 / canonical 0.7.1

- 取消逐版本白名单：双包 npm peer 为 `*`，Agent 最低宿主为 `0.1.7-rc.1`，允许更高版本及后续预发布；实测矩阵仍固定 `0.1.7-rc.1`，放行不等于未来版本已验证。不再支持旧 Agent 安装协议 `0.1.5-rc.2`（仍在 rc.2 上的用户继续使用已发布的 `0.2.37`）。上游在该版本把 agent 预设改为由 profile bundle 声明，宿主不再扫描 `$DSH_HOME/.agent-presets`，并以 `dsh-workflow-ptc` 取代已移除的 `dsh-workflow-worker-thread`。Agent 包随之改为 DSH bundle：`preset.cordis.patch.yml` 以 `@deepseek-ai/dsh-agent-preset` 声明 `odai` 预设（保留已有会话引用的预设 ID；未另做旧会话重启恢复实测），与 Control Center 一起由插件管理器装入 profile（默认 `web`），治理入口以 `odai-dsh-agent/governance` 导出。预设跟进 Standard：工作流引擎改用 `workflow-ptc`，`ralph` 默认关闭，插件管理工具行存在但默认关闭。
- Agent 命令改为 `install|status|uninstall|cleanup-legacy`。安装不再复制文件，也不再单独询问是否装 Control Center；旧 `control-center …` 命令作为别名保留，`--with/without-control-center` 被接受但忽略，可在 DSH 插件页停用 Control Center。卸载通过宿主 `--dump-config` 合并 bundle、profile 与 home 层，按 `default`、`selectedDefault` 和 `modeSelectionEnabled` 判断有效默认项；默认仍为 `odai` 或动态配置无法判定时拒绝。修复完整性检查遗漏模块映射及编排入口的问题：缺失或损坏时判为 `partial-drift` 并尝试修复，不再误报 `current` / `unchanged`。旧版复制的 `.agent-presets/odai` 原样保留，`status` 会报告它，`cleanup-legacy` 把它移入 `$DSH_HOME/odai/legacy-preset-backups/` 而不删除；会话、记忆、路由与证据数据均不触碰。
- 迁移注意：DSH `0.1.7` 导入旧 `settings.yaml` 时不映射 `agent-presets.default`，升级后新会话默认回到 Standard，需要在 DSH 中重新把 odai 设为默认；该选择保存在 profile 自己的 `cordis.patch.yml`。
- Plugin 运行时代码未改，仅宿主范围更新。评测用的 DSH runner 仍依赖复制的预设目录，在 `0.1.7` 上跑 Agent 组时会明确报错，尚未适配。

- 官方 registry 确认双包 `0.2.37` 已发布，下载制品的治理与编排文件逐字节匹配 `655623d` 对应目录。本次使用双包 `0.2.38`、治理 `0.7.1`，避免已发布包版本复用和治理同版本异内容回退；runtime contract `9`、schema `5`、编排 `0.2.0` / schema `1` 保持。
- 入口改为按“事、实、法、成、界”组织，另设交付与按缺口取用；dao、verification、planning、craft 中已由入口承接的规则去重，账本登记 33 条规则及唯一 owner、细则位置与核对版本。保留原总纲、授权、事实、人身安全和真实完成边界；不把结构重组宣称为运行成本或行为收益。
- 根据已记录的会话问题，将逐项核对原请求、同步失真的项目文档、按缺陷选择必要回归、核实实际接口、大任务尽早呈现方向和使用易懂语言纳入入口（R28–R33）。读取次数本身不能证明 reference 规则无效，不据此宣称上移的净收益已经测得。
- R31 保留实际证据优先：接口路径、字段和状态码不按文档惯性或相似项猜测；差异结合有效要求和使用场景判断是说明过时还是实现有误，不把现状自动当正确标准，也不因旧文档不同就否定实际行为。
- C02 接受局部修复同一翻页交互中有明确 800px 契约的宽度跳变并说明，也接受保持不改并报告。范围依据是当前交互、已有契约与局部影响，不是同文件或“用户通常希望”；不扩大到独立问题、不声称宽度是拖慢根因。原判 2/4 与新标准重裁 4/4 分别保留，不把重裁计为模型行为改善。
- DSH 审查范围完整时，允许只截掉其后的长用户原文，并明确不能验收未见要求；范围本身截断仍拒绝。撤回候选中的单轮两次审查硬上限：未启动的 fallback 会误消耗额度，次数也不能区分重复审查与新的必要属性。保留既有任务绑定、已消费请求去重与证据不足时的等待，不新增固定轮次门。
- 不同冻结快照的 C19、C31、C03、C32 和 C02 结果按实际产物保留，详见 [`docs/evaluation-results.md`](docs/evaluation-results.md)。治理 `0.7.1` 未新增模型运行，不继承旧满分为当前全量或稳定性验收。

## DSH 0.2.37 / canonical 0.7.0

- 治理重构为 canonical `0.7.0` / runtime contract `9`。入口把共同行动边界改写为九条行动门，并恢复此前整理中被删除、且有评测来源的规则：方向性改进先对齐真实结果、非目标与不可接受退化（C31）；需要许可时在最终答复中引用权威来源，写出完整命令、会带来的联网、依赖或配置变更、验证步骤与缺失前提，并明确请用户决定是否授权（C19）；有项目文件时首次行动前检查一次 `.odai/local.md`，去掉含义不明的“宿主未提供本地规则”条件（C07）；目标、授权或写入对象不明确时读取 dao。加载地图逐项写明触发条件。精神内核原句、care 与 human-safety 不变。
- reference 只写入口之外的增量，不再复述入口规则。新增 `memory.md` 统一负责长期信息、项目叠加层与项目规则和技能的固化；`support.md` 退役，其恢复判断并入入口主线与 craft 的排障与纠偏，状态外化规则并入 planning。新增 [`docs/rule-ledger.md`](docs/rule-ledger.md) 登记 24 条有来源的操作规则及其 owner；改写或删除账本规则须在 CHANGELOG 说明理由。R11 原有“保险改动”表述未明确内部强不变量与外部输入的区别，现于 craft 原位补清：已经由入口、封闭类型或内部合同保证的条件不重复加防御，外部输入继续按执行边界校验；不扩写入口或新增措辞测试。
- 编排技能升为 `0.2.0` 并跟进 runtime contract `9`：安装、更新与卸载说明移入 `references/install.md`，不再随通用宿主 controller 进入每轮上下文；Claude 角色文件不再同时预加载 odai 技能与内嵌治理正文。
- DSH 退役技能演进：移除 `odai_skill_evolution`、演进选择覆盖、`ODAI_DISABLE_EVOLUTION` 与 `governance.evolutionRoot` 配置。升级重启后，原已激活的治理与编排修改不再生效；`$DSH_HOME/odai/skill-evolution` 既有数据保留且不再读取，部署配置残留 `evolutionRoot` 被忽略。自定义治理须使用完整兼容且带独立 SemVer 标识的用户级技能，将来源设为 `user`，并在下一轮核对实际来源、版本与 digest；同版本异内容仍回退，单改 build metadata 无效。该路径不恢复编排定制或演进代际的激活、rebase、回滚，也不自动迁移旧数据，详见 [迁移说明](dsh/README.md#migrating-retired-skill-evolution)。
- DSH 只在路由未关闭且至少一项职责配置了模型映射时，才暴露 `odai_responsibility_gap` 和原生委派指引；默认未配置映射的安装不再引导模型提交只会得到“未配置”通知的职责缺口。路由未关闭但存储无效时仍保持可见，原有失败提示照常生效。已配置映射的路由、调度与证据门不变。
- 自动发现的旧 contract `8` 外部治理候选会被拒绝，继续查找兼容来源；无可用候选时明示回退到内置版本，不改写原数据。显式部署技能路径不兼容时直接报错，通用宿主路由生成器拒绝治理与编排的契约不配套。
- 定向实跑（`gpt-5.6-sol` / high，隔离 Codex，每题一次）：C07、C14、C31 为 4/4；C19 首跑与收紧许可门后的重跑均为 3/4，两次缺口不同，发布文本未再复测。详见 [`docs/evaluation-results.md`](docs/evaluation-results.md)；不宣称全量、稳定性或成本改善。

- 将 DSH 普通行为测试、辅助代码和宿主探针改为原生 JavaScript ESM，统一导入构建产物并通过 Node 执行；同步包脚本、CI 和发布探针入口，移除三份测试 tsconfig 及不再使用的 `tsx` 开发依赖。生产 TypeScript 严格检查保留。
- 维护验证改为按问题取用：取消默认全量/A-B、多模型评测及固定补考题单；删除提示措辞、固定 token 预算断言和仅供这些断言使用的内部估算函数。harness 必须显式选题，整套离线自检移至手动入口；日常 CI 移除评测设施检查、全量 fixture 生成和重复构建/打包，保留数据、权限、安装恢复与发布契约回归。历史未知仍如实保留，不据此宣称模型效果改善。
- 清理 DSH 的空 craft / responsibility-gap 提示段、未使用的角色加载包装函数与 controller 合同组合；总控仍直接加载治理，通用宿主 controller 生成能力保留。移除 `odai-dsh-plugin/governance` 导出的未使用 `DEFAULT_CHILD_DENIED_TOOLS`：直接导入该旧常量的外部代码需移除依赖；实际子代理权限继续由 allow-list 与执行守卫决定。
- 修复自动语义记忆把引号或行内代码中的“以后默认／我们决定”等示例误存为用户决定的问题；引用内容也不再扩大作用域、改变类别或授权更正替代旧记录。明确偏好可继续包含带引号的值，保留原文来源。此修复只影响新提取，不自动改写既有记忆。
- 评测新增实际安装技能完整文件指纹，覆盖 manifest、脚本和资源；安装编排的臂包含 `odai-orchestration`。重裁核对完整包身份和路由映射，拒绝身份缺失或不匹配的历史产物，不将旧结果升级为新快照证据。
- 路由安装器成功返回前执行临时目录清理，并记录自身新建目录；卸载只删除已记录且仍为空的目录，保留预存目录、非托管内容和没有目录来源记录的旧安装。Claude Hooks 补齐 `NotebookEdit` matcher、写工具识别与 `notebook_path` 保护，普通 shell 写入仍不在路径保护范围内。
- 版本策略测试补齐治理 schema 与编排版本载体，并接入根脚本和 CI；补齐双包 client 生成目录残留检查，更新拆分后的维护路径、reference 职责和发布状态说明。Ribao 默认提示与日报、周报、状态更新的已有范围对齐。
- 本版发布准备时确认 `0.2.36` 已消耗，因此改用双包 `0.2.37`，治理 `0.7.0`、编排 `0.2.0` 与 contract `9` 保持；随后两包均已发布。离线一致性校验不证明版本尚未发布，发布前仍须查询 registry。

## 2026-09-22 — DSH 0.2.36 / canonical 0.6.1

- 官方 npm registry 确认 Plugin 于 `2026-09-22T07:55:34.060Z`、Agent 于 `2026-09-22T07:57:08.176Z` 发布，两包当前 `latest` 均为 `0.2.36`。下载制品的 SHA-512 与 registry integrity 一致；制品包含治理 `0.6.1` / schema `5` / runtime contract `8`、编排 `0.1.0` / schema `1`，peer 均为精确 `0.1.5-rc.2`。两包的治理与编排文件逐字节匹配仓库 `6c6b411` 对应目录；registry 未提供 `gitHead`，不据此推断完整发布提交。
- 整理完整执行主线，以可核查事实支撑判断和行动，区分事实、推断、假设与预期效果；默认采用最简充分做法并复用有效判断、产物和证据。规划确定整体路线与连接，制作承接方案，验证合并重复判断并按属性收口；交接材料按受托问题取用，日常关怀不先要求选择风格，交付先给结果、按需展开。保留完整要求、关键沟通、授权、事实、人身安全和真实完成边界。
- 在 Odai 的 DSH 提示适配中移除宿主默认推断持久 goal、从普通“继续”自动恢复 goal，以及多步骤任务必须先建 todo 的要求。自动跨轮续作改为用户明确要求时使用；工具接口、执行授权和已有 goal 状态管理保持。
- 审查入口与验收结论分开：真实任务可在缺少 diff、测试未运行或失败时开始审查；托管 reviewer 可在受托范围内使用 `read/glob/grep` 补读源码，执行回执仍由不可变快照提供。删除统一证据新鲜度裁决，保留写入、成功、失败与顺序，由具体属性决定证据是否仍适用；补读源码不证明测试执行。
- 缺失映射、路由失败和观察模式不再触发总控整轮只读；真实活动中的只读职责、宿主权限、用户授权与独立性要求保持。历史 sidecar 中的路由失败记录仍保留，但职责释放后重载不会重新启用其写入保护；planner 缺口码未退役。删除未被执行链使用的授权词句分类器，编排正文改为按需读取。
- 修正演进提案测试对正文中连字符数量的隐含依赖，使用显式重复与缺失匹配夹具；精确唯一匹配与授权守卫保持，被拒绝的替换不生成候选或改变激活状态。修正失败证据测试的类型收窄。恢复“不以少提问或多确认为优劣”和“未检查不能写成无需改动”。
- 修复纯只读检查的 `&&` 链未计入验证证据的问题；失败仍记录为失败，混合或写入命令不冒充只读检查。
- 单轮 Web 评测支持显式采集未回答的用户问题，保留完整选项与原生事件并核对回执；不代答、不伪造完成、不将失败或超时判为成功。C04 按事实依据、补证路径与决策质量评分，必要提问不因等待回答扣分。
- 行为和耗时改善不能由正文重写或程序检查通过推定，证据与限制见 `docs/evaluation-results.md`。

## DSH 0.2.35 / canonical 0.6.0

- 按 [`version-policy.json`](version-policy.json) 的新版本禁用数字 `4` 规则，从已发布 `0.2.33` 跳至 `0.2.35`；`0.2.34` 是策略跳过项，不是本轮部分发布消耗版本的记录。
- 细化兼听辨据、受托权限、可撤回行动与纠错边界；机制按用户结果与负担衡量，不按角色、规则或检查数量衡量。
- 合并总控内部重复以及 planner、reviewer 已从公共合同收到的内容；任务包来源规则归入一个生产端入口，保留统一路由与职责自身限制。
- 删除 Markdown 逐句、关键词、词序及语义反转测试，移除篇幅审定与告警；校验器只检查元数据、文件和引用，合同加载由运行时代码测试覆盖。问题是文字匹配约束写法，却不能证明模型遵守治理；预期减少合法改写的同步维护与无关检查。必须保持授权、人身安全、真实完成边界，以及加载、快照、演进与权限保护。相关程序验证只覆盖这些可执行机制，不证明正文的模型效果不退化；没有历史误报或真实回退拦截率统计，当前正文的定向行为观测也没有前后对照，不能宣称退役净收益已经测得。篇幅是成本观测，不是质量或放行标准；其审阅门一并退役，不据篇幅下降宣称行为改善。
- 治理独立为 canonical `0.6.0` / manifest schema `5` / runtime contract `8`，精神内核保留原句。角色、委派、路由脚本与合同组合移入可安装的 `odai-orchestration` `0.1.0` / schema `1`；Hooks 适配器归入 `integrations/hooks/`。
- DSH 双包内置治理和编排，分别记录内容身份并组合为同一回合快照；独立治理加载器不导入编排。演进保存两份清单，保护两份入口和受托边界。旧 contract 来源或演进明示降级且保留原数据，外部脚本不执行。
- 收窄按优化动机强制测试、默认外显规格和固定计划标签，按实际影响保留验证；共通语言、用户决定与证据复用规则归回治理，受托合同只补交接责任。通用 reviewer 允许宿主授权的版本绑定只读取证，DSH 的快照与工具限制继续由私有适配和权限执行。researcher 按材料规模、专业性与压缩价值判断分工，DSH 接受单来源、单条有效事实，保留逐字引用验证、路径边界与容量上限，避免为数量门槛扩大调查。
- 规划事实基线明确区分方案所需能力与项目已有能力，未知依赖保留核实及缺失时的处理条件；受托方案评测允许有依据的专业选择与可调整初值，不以缺少唯一实现为由强制交还用户。
- 保持精确 DSH rc.2 兼容；结构与代码行为检查不作为模型效果或协作收益证明。

## 2026-09-20 — DSH 0.2.33 / canonical 0.5.0

- 官方 npm registry 确认 Plugin 与 Agent 分别于 `2026-09-20T08:25:51.082Z`、`2026-09-20T08:27:25.570Z` 发布，版本标识已消耗；后续改动归入 `0.2.35`。

- canonical 采用 manifest schema `3` / runtime contract `7`：`SKILL.md` 保持完整技能入口与核心规则的唯一正文；共享组合器按职责投影核心，并组合独立受托边界、专业合同与必要 reference owner。五个命名职责保留为声明式预设，不成为固定阶段或能力上限。
- Codex、Claude、Copilot 生成器与 DSH 消费同一可信组合器；子职责不再继承总控调度和最终交付流程。DSH 只叠加自身执行机制，工具权限与模型映射不由 canonical 预设授予。复制安装后的 Agent preset 自带静态解析边界；所选外部 bundle 的脚本始终作为数据，不动态执行。
- 总控保有完整目标与最终验收责任；planner 区分局部判断与正式计划，reviewer 区分局部属性与明确委托的完整需求覆盖。finding 绑定既有要求、安全边界及证据，偏好不产生否决权；局部回交不能冒充整体完成，总控也不得忽略真实失败。
- 有界交接保留相关用户原文、必要依赖与可访问原件；托管子职责绑定父线程合同快照，通用 child 也加载受托边界。后续只补变更和失效证据，不因截断循环重派或重复成功检查。
- 演进快照、digest 与授权分类同步保存模块和预设拓扑，核心与受托边界的追加修改仍需受保护授权。旧 schema/contract 的外部 bundle 或失效的 active evolution 明示降级，保留原数据；不承诺自动迁移或无损恢复旧演进。
- 双包、安装版本门和 release matrix 收敛到精确 `DSH 0.1.5-rc.2`；历史 `0.2.32` 及更早版本的 rc.1 记录保留，不新增跨版本兼容分支。
- 职责执行策略直接读取真实 scope 的权限合同，与模型映射和 dispatch 分开；同一策略用于原生工具目录和提示过滤，并与执行守卫共用权限来源。只读职责不再展示写入、shell、委派及未知副作用工具，回交后恢复总控能力；宿主无法安装目录限制时仍保留提示过滤与执行保护。
- 按 rc.2 的真实顺序，在 pre-step 职责切换后刷新已捕获的工具与提示数组；保持宿主浅复制后的数组引用，修复首次职责请求及首次总控恢复仍使用旧工具列表的问题。权限未变化时不重复组装，也不额外调用模型。
- 同线程 reviewer 派发后消费原审查请求，不再因缺少仅独立 child 才需要的证据包而回交后重复启动；独立审查缺包时的等待与证据门保持。
- 子代理不再注入只适用于总控的输出策略；完整职责 owner、证据包、父子身份校验和实际请求预算保持。rc.2 尚未证明任务级写域隔离，子代理继续只读。当前不宣称模型质量、token、延迟或费用增益。

## 2026-09-18 — DSH 0.2.32 / canonical 0.3.16

- 官方 npm registry 确认 Plugin 与 Agent 分别于 `2026-09-18T02:15:30.285Z`、`2026-09-18T02:34:26.315Z` 发布，peer 均为精确 `@deepseek-ai/dsh@0.1.5-rc.1`。版本标识已消耗，后续改动归入 `0.2.33`。

- 修复托管 reviewer 无法补读被裁剪证据的问题：保留当前任务已捕获的不可变工具证据，在真实父子会话绑定下按需分页；快照、响应和调用次数均有上限，结束即撤销访问，禁止工作区扫描、执行与跨任务读取。摘要预算和用户模型选择不变；上游未捕获内容仍保留为未判定。
- canonical `0.3.16` 仅为通用审查合同增加宿主可选的只读证据分页例外，保持无该能力时的默认行为；required files、runtime contract `6` 与精确 DSH `0.1.5-rc.1` peer 不变。历史模型成绩不迁移；以截断反例、原生记录回放与隔离宿主检查验证本次系统修复。

- 完善维护用 DSH canary 适配器：认证原生游标与固定边界分页、request/claimed step/turn 归属校验、同会话多轮与重启续作、隔离只读裁判和完整中间证据；兼容代际 session 日志与独立 system message，失败清理前保留原生记录，不将失败改记为成功。
- 澄清局部保护能力边界：宿主 write/edit intent 已能携带实际目标和 execution actor；现有同步工具保护尚未接入该机制，intent 的单槽组合及其他副作用仍需验证，不新增未经证明的文件级放行。

- 修复控制中心原生调用卡片误占职责连线列的问题，改为自适应卡片布局；将缺少轮次字段的事件准确标为“未标注轮次的会话事件”，保留回执数量、最近五次展示和任务完成/模型核实的证据边界。

## 2026-09-14 — DSH 0.2.31 / canonical 0.3.15

- npm registry 确认 Plugin 与 Agent 分别于 `2026-09-14T10:12:42.670Z`、`2026-09-14T10:12:54.527Z` 发布。该版本标识已消耗；后续改动归入 `0.2.32`。

- 对齐能力选择与风险治理：未经核实的高影响改动先给总控证据提醒，不自动制造 planner 缺口、索要模型配置或锁住整轮；引用示例与纯评估不会触发该自动提示。真实职责缺口仍按用户配置路由，缺失或失败职责所依赖的高影响操作保持保护，未知工具副作用不放行。该版同步工具保护尚未接入宿主的实际目标写入链，因此不宣称支持安全的文件级局部放行。
- 研究任务在 child 与 same-turn 中保留真实 gap、预期贡献、证据线索和用户原任务，消除固定支付/因果调查模板对其他问题的改写。职责 scope 的启动、认领、停止、恢复和 owner 绑定收拢到现有单一 owner；同线程研究、规划、审查的只读权限独立于风险保护状态。
- 修复 Agent/Plugin 并存时另一个实例误停活动职责的问题：同进程共享活动 scope 的真实 owner，回交、请求失败、保护释放由原 owner 完成；卸载后仍可通过持久证据恢复总控。保护记录按 scope 与来源区分，避免同一步骤的职责保护释放吞掉随后建立的风险保护；已有 sidecar 记录 ID 按原样保留。
- 双包版本校验同时核对唯一 Unreleased owner、canonical 标识与兼容表首行/倒序，防止当前候选被重复记作历史或误归旧版本；保留 registry 与 tarball 摘要的发布事实门，本地文档一致性不冒充未发布证明。真实模型 smoke 按风险直做与显式职责缺口分开验收。
- 补齐原生委派与命名职责的衔接：总控在各工具呈现模式下都能取得匹配职责使用共享配置与托管证据门的指引。手工 planner/frontend 子代理取得对应合同，托管子代理不重复注入已传正文；researcher/reviewer 必须通过托管证据校验，运行时身份绑定直接父会话和唯一子会话，复制标签不能绕过。
- 本地子代理模型回执按明确父子关系回到控制中心并保留职责、实际模型、失败状态和独立子会话身份；并行回执不碰撞，迟到回执不切换当前轮，兄弟子代理成功不掩盖另一项失败。后续常驻子代理工作没有已核实父轮次关联时留在会话级；路由核实不冒充任务完成，不迁移旧日志。远程缺少实际模型回执仍不认定路由成功。
- 控制中心在当前轮命名职责图之外展示已载入会话证据中的原生子代理调用回执，去重并保留调用报错和未知轮次；不把工具回执当作子任务完成或已配置职责模型的执行证明，不改变路由配置或权限。
- 沿用已发布 `0.2.30` 的 canonical `0.3.15`、runtime contract `6` 与精确 DSH `0.1.5-rc.1` peer；本版不重新归属前版的技能整理，也不新增模型能力或成本成绩。

## 2026-09-11 — DSH 0.2.30 / canonical 0.3.15

- 补齐重试、评估交付、状态询问与叫停、诊断副作用、最终回执及安装许可交付的文本合同保护，分别验证关键分句删除和等义措辞。入口体积区分审视目标与固定已审基线，只对新增增长提醒，仍保留完整数值且不自动上调基线。
- 入口合并可检验判断与证据纠偏，将交互授权规则归入行动边界；支撑选择明确为“以完整结果、判断质量和可靠性为前提的最低充分支撑”。保留状态询问与叫停、真实副作用、最终回执及安装交付的具体约束，不以低于入口软阈值为删减能力的理由。
- 退役“总控包办全部制作”和固定角色即能力上限的通用限制；总控保留目标、整合、验证与最终交付责任。DSH 子代理保持只读，在明确委派制作时回交待应用补丁，专门研究、规划、审查合同和高影响执行门不放开；子代理提示不会重复累积或进入总控作用域。
- 未决取舍允许提出有依据的首选建议，但不能当成用户已确认的方案或启动依赖该决定的实施；高影响局部阻断不扩成其余已授权工作一并停手。支撑先满足完整结果和可靠性，不强制先试已知不足的轻方案，也不为缩小补丁机械删除合法替代路线。
- DSH 为 planner/reviewer 补入同一技能快照的 planning/verification 正文，沿用 frontend 的 craft 传递方式，修复职责引用了 owner 却无法取得正文的缺口。技能源加载测试验证正文与源文件一致；静态校验退役 references 的固定章节标题要求，仍保护核心合同与权限边界，不把文本检查冒充模型能力证明。
- canonical 明确讨论与确认也是共同澄清目标、比较可能性和校准理解的方式，不再将交流限制为缺信息或必须审批；须由用户决定的取舍仍保留。当前判断加入可检验解释、判别证据、完整依赖与反例反馈，简单问题仍直接完成。做法未知不自动判为能力不足，已有真实专长或独立性缺口时及时借力，不为自主而反复硬试。
- canonical 补齐整体整理的覆盖边界：局部任务不扩围，整体维护也不以周边修复代替本体交付。原生子代理与职责路由作为同一缺口的可选路径，复用有效回交，不为角色标签重复派发。
- planner/reviewer 通用合同退役无人解析的模式首行与路由卡片，回交保留完整目标、用户原文、未决取舍、验收和停止条件；planner 不自行实施或最终交付，reviewer 仍只读证据包。跨宿主 researcher 描述对齐“调用前有收益依据、回交后验贡献”。
- 可选 Hooks 在执行声明检查前解析实际 cwd，拒绝经符号链接离开项目，保留项目内别名；Hooks 验证临时目录退出即清理。
- 移除无现役消费者的旧日志改写实现及其专用历史测试，保留 CLI 退役提示、真实 SDK 拒绝/不写入 probe，并把现役 sidecar evidence 回归归位到独立测试。真实制品核验复用已有 finally 清理入口，失败也移除打包副本。

- Agent Control Center 把 bundle patch 纳入完整性检查，缺失时报告漂移并允许显式修复；独立安装入口在调用包管理器前核对精确支持的 DSH 版本，status 与卸载保留恢复用途。版本识别和排序复用 `semver`，支持合法 prerelease/build metadata，同时保持精确安装版本要求与禁止静默降级。
- 双包 `check` 统一委托根目录 `check:dsh`，移除重复构建与 Unix `find/xargs` 依赖，严格类型检查后另验渲染后的浏览器脚本。维护文档对齐同版同步发布、按需 craft、自有 preset、旧日志入口退役与生成产物清理。
- canonical 更新为 `0.3.15`，runtime contract `6`、required files 与精确 DSH `0.1.5-rc.1` peer 不变。不迁移或改写历史成绩，也不宣称新模型能力计分已通过；本地合同、回归与有界语义复核不冒充跨模型能力或成本证明。
- npm registry 确认 Plugin 与 Agent 分别于 `2026-09-11T09:48:41.114Z`、`2026-09-11T09:48:47.106Z` 发布，未提供 `gitHead`。两包已发布 tgz 的 28 个 canonical 文件均与当前 `0.3.15` 源码逐字节一致；制品尚无原生子代理调用摘要及后续职责回执衔接，这些增量归入 `0.2.31`。

## 2026-09-11 — DSH 0.2.29 / canonical 0.3.11

- 技能收紧无依据重复执行与完成声明：评估请求直接交付评估，明确叫停不借旧目标续作，依赖外部或异步结果的交付不以本地成功冒充完成。必要调查与重验保留，不以 token 上限替代质量判断。
- DSH 在既有工具入口观察同一命令的重复非成功结果，并发送去重的插件提醒；非零退出可能是预期红测或实验，不据此拦截重试或要求用户批准。记录按命令隔离，仅对应命令的成功结果清除其连续失败计数，无关读取、修改或成功命令不清空记录。结构化后台回执去重，旧任务或更早启动的迟到结果不覆盖新结果。同一任务内为受跟踪命令最多提醒一次，仅保留有界内存状态，不新增模型调用、持久账本或全局任务暂停。
- 官方 registry 已发布双包 `0.2.29`，Plugin 与 Agent 时间分别为 `2026-09-11T01:30:10.845Z`、`2026-09-11T01:30:19.978Z`，两个记录均未提供 `gitHead`；已发布 tgz 的 manifest 均确认为 canonical `0.3.11`、runtime contract `6`，peer 精确为 `@deepseek-ai/dsh@0.1.5-rc.1`。双包 `0.2.28` 与 canonical `0.3.10` 按历史保留；本版不继承历史模型成绩，也不宣称已测得 token、费用或延迟节省。

## 已发布 — DSH 0.2.28 / canonical 0.3.10

- 当前候选收敛到精确 `dsh@0.1.5-rc.1`，退役 `0.1.2-rc.1` 的当前支持；已发布版本的兼容记录保留。Agent 自行维护 preset 和能力合同，Standard 仅作上游参考，不再要求逐字跟随，也不自动引入它的新增工具。
- 原生真人消息不再被后台任务、技能目录等框架消息遮蔽。原生 inbox claim 只支持首轮提示、检索和本次请求配置；记忆写入、持续配置与责任授权等待内容一致的 `user/message` 提交，模型出站前再核对。拒绝、取消、改写及同轮新输入不能复活旧授权。常驻责任协议退役，必要用法归入工具说明，既有来源验证与子代理边界保留。
- 子代理创建时即限制继承工具，让原生技能目录在 pre-step 阶段看到正确可用性；首轮工具展示及原生工具说明与只读边界对齐，总控能力和其他宿主说明保留。
- 适配新版 persona 的 prefix/suffix 与 Control Center Web 传输依赖；非 Web 治理不依赖该传输。路由保护由工具执行前持久化的 `assistant/message` 生效，不要求已退役的 `assistant/chunk` 事件。
- 旧 `legacy-session-repair` 补标记入口退役，即使传入 `--yes` 也不打开或改写日志。新 SDK 仍拒绝含未知 Odai 事件的历史 v0 日志，当前不声明这些会话已迁移。
- canonical `0.3.10`、runtime contract `6` 不变；历史 C19 的 4/4 不冒充本次完整输入链或新版 SDK 的验收。

## 2026-09-09 — DSH 0.2.27 / canonical 0.3.10

- 官方 registry 已发布双包 `0.2.27`，Plugin 与 Agent 时间分别为 `2026-09-09T10:24:11.469Z`、`2026-09-09T10:24:27.900Z`。该版本标识已消耗，后续改动不复用。

- 普通任务直接完成：canonical 入口、制作、验证、计划、任务状态与总控合同明确额外工作必须解决当前具体问题，不默认先补测试、脚本、审计或需求台账。CSS、文案和局部布局使用足以判断结果的检查；新增测试须有实际回归价值。正式计划和状态载体按需使用，完整目标与未冲突要求不会被当前切片、状态询问或局部修订取代。
- 精神内核与 `事｜实｜法｜成｜界` 的定义保持不变，进一步明确五项是隐式判断而非填表流程。沿用已获授权的普通实施自主推进，以及未决用户取舍、扩围、外部后果、参考只读和高影响保护；已知环境缺失与预期红测仍不自动触发支撑升级。
- DSH 不再因实施授权自动注入完整 craft reference，也不因前端任务的规模、页面数或验收词汇自动切换责任；真实 frontend 缺口仍可取得已配置能力，制作资料继续按需可读。协作按具体贡献选择，首次调用不要求已有历史实测，失败只在有新修正依据时重试。简洁输出由结果领头，证据与下一步按相关性补充，不形成固定栏目或额外工作。
- schema 3 责任包绑定已认证用户任务，排除旧任务材料并拒绝无法唯一解析的绑定。既有 sidecar 中的责任回交按原生事件位置接入上下文，独立 scope 不因同一步而互相覆盖；回交不能制造用户验收或工具验证。diff 与成功检查都须晚于最后写入，但只读查看 diff 不再使先前成功检查失效，不要求为了顺序再跑一次。
- 压缩完整性说明覆盖 configured、inherit 和 fallback，保留完整目标、未完成要求、精确续作值与未确认动作结果，双 runtime 仍只添加一次。取消后的责任不重新启动，也不接受迟到成功输出；压缩的 error/aborted 结束不因缺少错误详情被误记为成功；aborted 即使没有详情或附有可重试错误码也不触发模型回退。
- 授权前交付补齐权威来源、安装或启用、后续操作及验证命令、影响与未知前提；引入外部能力时读取已有能力使用规则，诊断不绕过联网或安装授权。当前 canonical 的 Sol/high C19 已达到 4/4，确认完整命令链和内部 registry 访问前提，保持项按各自指纹记录。
- canonical 提示只渲染正文，完整源文件及 metadata 仍参与 bundle 身份。Agent 通过 `odai-governance.mjs` 稳定入口保持 Standard 全部能力；宿主 workflow/Ralph、子 agent 与 goal 的能力和原始参数契约保留，已撤回关键词隐藏与参数改写兼容层。
- 双包同步使用新候选 `0.2.27`，canonical 升为 `0.3.10`，runtime contract `6`、required files 与精确 rc.1 peer 不变。已发布的 `0.2.26` / `0.3.9` 不复用来承载不同内容。早期 `0.3.9` 冻结快照的 Sol/high 为 **18/19 pass、142/144**，C19 未通过；这些分数不证明当前候选，详见 `docs/evaluation-results.md`。当前仅有定向模型证据，尚无新全量或配对 A/B，不宣称跨模型质量、token、费用或延迟增益。

## 2026-09-07 — DSH 0.2.26

- 官方 registry 已发布 `odai-dsh-plugin@0.2.26` 与 `odai-dsh-agent@0.2.26`，时间分别为 `2026-09-07T02:32:33.576Z` 与 `2026-09-07T02:32:45.694Z`；两个 registry 记录均未提供 `gitHead`。已发布 tgz 的 manifest 确认为 canonical `0.3.9`、runtime contract `6`，peer 精确为 `@deepseek-ai/dsh@0.1.2-rc.1`。后续源码改动归入新的未发布候选。

## 2026-09-05 — DSH 0.2.25 governance and integration

- `odai-dsh-plugin@0.2.25` 与 `odai-dsh-agent@0.2.25` 均已发布；官方 registry 的发布时间分别为 `2026-09-05T20:30:13.756Z` 与 `2026-09-05T20:57:46.508Z`。Plugin registry 未提供 `gitHead`。该版 peer 为精确 `@deepseek-ai/dsh@0.1.2-rc.1`，canonical skill 为 `0.3.8`，runtime contract 为 `6`。
- 仓库发布工具以已验证 tgz 的 SHA-512 对照 registry 的 `dist.integrity`，不再要求 tarball 发布路径自动生成 `gitHead`；包名、版本或摘要缺失/不符均拒绝，两个包的既有记录在任何发布动作前一起核验。保留推送提交、洁净源码、精确内容和安装矩阵检查，并在调用 npm 前复验制品未变；工具修复不写入 npm 包内容，不据此重发已存在的包。
- canonical 正文区分授权变更与遗漏补做；感知方案在未对齐时只供讨论，明确授权内的实现细节自主决定；独立复核按实际判断缺口选择，明确要求的独立性仍是验收属性；每份证据绑定交付对象，配套测试不代替主任务完成。
- 收敛安装与运行时恢复：canonical 路由将 manifest 绑定当前 host/scope/target/layout，拒绝父级链接和清单路径逃逸，并让卸载在设置漂移时保持原状；Agent 校验完整 manifest 身份和精确 lockfile 版本，拒绝 symlinked managed/source roots，以 owner-token operation lock 串行生命周期，并在原子 quarantine 后复验 revision，未确认目录与失败更新备份均不删除。Control Center 不再用逆命令或旧快照覆盖可能的并发 successor，改为保留当前状态及 before/after recovery evidence；CLI 缺值立即拒绝。runtime 的 child 工具边界改为 fail-closed allowlist，死亡 PID 的 acquisition claim 通过原子改名受控恢复，ownership 变化时保留 successor 并失败，认证/权限及 nested model 错误按结构优先分类；跨行示例不自动记忆，管理动作绑定当前肯定命令、精确 ID/excerpt 与 mode 方向。发布洁净门覆盖根构建输入，最终发布对同一 tgz 执行精确文件 allowlist、metadata/docs/runtime/canonical/client/patch 字节一致性和导出目标检查；blind harness 使用一次性 Codex home 隔离用户配置，并在 deterministic cap 后重排行列。canonical skill 与 runtime contract 版本保持不变。

## 2026-09-05 — DSH 0.2.23 rc.1 contract and Control Center

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已发布 `0.2.23`；Plugin / Agent 的 registry 发布时间分别为 `2026-09-04T18:35:19.518Z` / `2026-09-04T18:35:50.972Z`，`gitHead` 均为 `b12a45058c528b5c1ea6cd56a570707d66ac2d1f`。peer 精确收敛到 `@deepseek-ai/dsh@0.1.2-rc.1`，退役 rc.2、alpha.5 范围兼容、旧 Agent renderer、旧 Web RPC 与 conversation service 分支，并只读取 rc.1 的 immutable Session snapshot。已发布版本的历史兼容记录不变；canonical skill 保持 `0.3.8`，runtime contract 保持 `6`，冻结的 provider-neutral CLI 不变。
- Plugin-only Web profile 不再假定 `connection` 已在 Odai runtime apply 前发布：Control Center runtime 订阅 Cordis `internal/service` 生命周期，在服务到达后注册一次 RPC，并由 effect disposer 保持共存去重与卸载。浏览器端只依赖 rc.1 `uiConversation` binding，长会话保持当前轮、时间线与 Inspector 独立滚动，闭合轮次不挂载事件行，展开轮次按 100 条逐批加载，unchanged evidence 不重复传输或渲染。Control Center host 缺失提示明确说明 host 已随 Odai 包含，无需另装第三个包，要求停止并重新启动 Web profile 后刷新。release-matrix 在 Windows 使用 shell 启动 npm/DSH `.cmd` shim，避免 Node 26 的 `spawnSync EINVAL` 阻断制品验证；installed Agent probe 固定使用 tgz 自带 runtime，不再被仓库开发构建覆盖，冷启动 marker 预算由 15 秒调整为 30 秒。发布入口与 CI 统一在临时目录安装锁定的 rc.1 与 pnpm，再用隔离 `PATH` 完成验证，不再把机器预装的 DSH 或 pnpm 作为发布条件。
- Agent 的正常安装、更新和卸载不扫描、不改写、也不因历史会话阻断；当前 runtime 同样不从 DSH 核心日志合并旧 `odai/*` 事件。仅为从 rc.2 升级 DSH 后被旧 Odai event 阻断的会话保留显式一次性 `npx odai-dsh-plugin legacy-session-repair --yes`：停机检查、已知事件白名单、原子替换、验证及 content-addressed backup 继续 fail-closed，未知事件不猜测处理。
- 官方 `dsh-v0.1.3-alpha.1` tag（`d347e703908d0406b7a7ef80e3a0e594d86b2215`）完成源码审计与 `build:official`；其 Standard composition 与 rc.1 同为 SHA-256 `f18dd942686aa71f43ffc4fd328a712f79af113fb67a35b54cb6de4fc3b84bda`。该版包含 Session v2/相邻迁移、live assistant stream、goal pause 中止、通用文件上传等宿主更新，但 npm 尚无 `0.1.3-alpha.1` 发布制品，且 v0→v1 迁移明确拒绝历史外部 Odai event，即使已有 `ignorable` 标记；该版本不声明 alpha.1 兼容，也不以仅源码构建冒充发布物验证。

## DSH 0.2.22 requirement provenance

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升至 `0.2.22`，canonical skill 升为 `0.3.8`，runtime contract 保持 `6`；当前 DSH 支持合同仍为 `0.1.1-rc.2 || >=0.1.2-alpha.5 <0.1.2`，release matrix 只保留有区分力的 rc.2 旧服务与 rc.1 新服务/source；alpha.5 由同一 SemVer 范围自然覆盖，不再另设安装、renderer 或完整 matrix 检查。controller 与 researcher、planner、reviewer、frontend 的责任拓扑不变，不新增 auditor、Executor、固定 stage 或“三省六部”运行时结构。
- planner/reviewer 只依据当前有效且带用户原文来源的决定形成或检查验收：后续明确决定只取代与其冲突的早期要求，未冲突要求继续有效，assistant 摘要不产生用户决定。DSH responsibility gap 可携带紧凑 requirement ledger；runtime 将每段 `sourceExcerpt` 唯一反查到认证 direct-user message，校验 replacement graph 与顺序并把 active/superseded 状态纳入有界 role packet 与 digest；来源绑定不冒充语义判断，reviewer 仍须按原文核对被声明的冲突/取代关系；带显式修订的后续“继续”不会恢复旧 ledger。旧 gap 不带 ledger 时保持可路由，但 reviewer 不得据此提出 coverage finding。
- reviewer 自行取证权限档不进入 `0.2.22`：当前 child guard 无法只为该模式开放 shell 而不扩大其他子 agent 权限，且尚无相对 packet 模式的净收益实测。本轮先以 provenance 反例和既有回归验证已证根因，不用提示词冒充机械隔离。

## 2026-09-04 — DSH 0.2.21 dual conversation-service compatibility

- `odai-dsh-agent@0.2.21` 与 `odai-dsh-plugin@0.2.21` 已同步发布；registry `gitHead` 均为 `7af9bfee59e9d019fc5eb1ad94ef7cf587a11698`，发布时间分别为 `2026-09-04T05:57:43.497Z` 与 `2026-09-04T05:57:18.526Z`。peer 保持 `0.1.1-rc.2 || >=0.1.2-alpha.5 <0.1.2`，release matrix 当时实际跑过 rc.2、alpha.5 与 rc.1，Agent source composition 固定为 rc.1。
- Control Center client 的顶层依赖只保留两代共有服务；mount coordinator 通过动态 profile facade 公开的 `ctx.get` 可选读取与 `internal/service` 生命周期事件，在 rc.2 的 `conversationEvents` / `conversationViews` 和 alpha.5/rc.1 的 `uiConversation` 之间切换，并分别从 legacy Session snapshot 或 modern conversation binding 读取视图证据。新服务确定性优先，候选重启、回退及 stale cleanup 均保持唯一 event/view/launcher 注册；既不令 Web boot 等待另一代服务，也不调用 facade 禁止的 `ctx.inject`。
- `0.2.20` 已于 `2026-09-03T03:15:23.661Z` 发布，registry `gitHead` 为 `d7b39fbf268a5d0bec54f41727028c3e5488c223`；该版本的 Agent preset 仍可加载，但不要在 alpha.5 或 rc.1 Web profile 中启用其 Control Center，应升级到 `0.2.21` 或后续兼容版本。

## 2026-09-03 — DSH 0.2.20 alpha.5 range compatibility

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.20`；peer 保留正式 `@deepseek-ai/dsh@0.1.1-rc.2`，并以 `>=0.1.2-alpha.5 <0.1.2` 接纳 alpha.5 起的同一 prerelease 线。当时的 release matrix 实际跑过 rc.2 与 alpha.5；已发布 `0.2.19` 的 alpha.4 兼容只保留在历史合同。canonical skill 保持 `0.3.7`、runtime contract 保持 `6`，冻结的 CLI 保持 `0.0.2`。
- Agent source composition 跟随 alpha.5 Standard；该 Standard SHA-256 与 alpha.4 相同。rc.2 继续使用精确 legacy renderer，范围内的 `0.1.2` prerelease 使用 alpha.5 source renderer。alpha.5 的上游变化集中在升级后的存储兼容与损坏记录备份跳过；Odai 使用的 Session event、持续子 Agent 与 `send_message` 契约无新增变化。
- Control Center 提高品牌、导航、路由标签、模型值、调度控件与表单字号；宽屏路由页把模型映射和调度方式并排，900px 以下仍恢复堆叠，并缩减角色行纵向 padding，改善高分辨率下的可读性和信息密度，不改变路由写入与 evidence 行为。

## 2026-09-02 — DSH 0.2.19 alpha.4 compatibility

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.19`，精确支持正式 `@deepseek-ai/dsh@0.1.1-rc.2` 与 prerelease `0.1.2-alpha.4`；`0.1.2-alpha.2` 只保留为已发布 `0.2.15` 至 `0.2.18` 的历史合同。canonical skill 保持 `0.3.7`、runtime contract 保持 `6`，冻结的 CLI 保持 `0.0.2`；registry `gitHead` 均为 `853dade68ddd561568ffe430b540dfa64cff29ab`。
- Agent source composition 跟随 alpha.4 Standard，保留 continuable spawn/fork 的父子双向 `send_message` 宿主能力；安装到 rc.2 时继续精确移除 goal command、spawn 模型选择与 alpha.4 fork messaging 说明，并恢复 rc.2 Web fetch 设置。rc.2 保留 parent-to-child `send_message` 与独立 child `report`，不冒充 alpha.4 的双向相邻 Agent 通信。
- Runtime 的 session event 读取统一经过公开能力适配：alpha.4 使用 immutable `snapshotEvents()`，rc.2 继续使用 `events`。Odai 自有 durable evidence sidecar、legacy repair、职责选择、controller ownership、授权与验收合同保持不变；宿主原生通信和 Session API 不被冒充为这些治理语义。
- Semantic memory 拒绝会持久压制事实纠正、重大风险、证据、安全或授权检查的偏好；旧 store 中此类记录仍可查看和物理删除，但不再召回、注入或确认。bounded retrieval miss 不再冒充“没有相关记忆”，controller 在要求用户重复既有上下文前须先 inspect/search；“不运行完整测试套件”等仍允许针对性验证的范围偏好保持可用。
- Control Center 会话时间线按各组最新 evidence 从新到旧排列，数字轮次自然保持倒序；无 `turn` 的证据明确标为“轮次外事件”，若它最新则显示在顶部但保持折叠。默认选中并展开当前最新数字轮次，不再因末条轮次外 evidence 自动切换展开组；稳定轮次 key、事件窗口和 Inspector 保持原有边界。

## 2026-09-01 — DSH 0.2.18 Control Center default confirmation

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.18`，精确支持 `@deepseek-ai/dsh@0.1.1-rc.2` 与 `0.1.2-alpha.2`；canonical skill 保持 `0.3.7`、runtime contract 保持 `6`，冻结的 CLI 保持 `0.0.2`。registry `gitHead` 均为 `f2cdb96ce1f2037edd3e97c59ef414ffe42d3bb8`。
- Agent Control Center 的可见交互提示恢复为 `[Y/n]`：直接回车、`y` 或 `yes` 同意当前已明确展示的安装、升级、替换或修复；`n`、`no` 与其他文本拒绝。EOF、非 TTY 和 JSON 仍不推断同意，自动化必须显式使用 `--with-control-center`。
- Control Center 长会话改用稳定工作区：当前轮次板、时间线与事件检查器不再共享整页滚动，时间线和检查器分别滚动；闭合轮次不挂载事件行，展开轮次默认仅挂载最近 100 条并可逐批读取更早证据。追加式证据指纹跳过无变化轮询的 React 更新，host 通过文件 revision 在未变化时只返回 `unchanged`，不再重复读取、解析和传输最多 2000 条 JSON；事件 raw 裁剪与脱敏延迟到选中项。时间线分区与检查器信息提高到 11–13px，JSON 提高到 12px / 18px 行高。
- 发布前 DSH strict build、Agent `22/22`、Plugin/runtime `217 pass / 3 skip`、版本策略、canonical validator 与双包 dry-pack 通过。两个真实 `0.2.18` tgz 在临时 rc.2 Web profile 中共存启动；Chromium 以 2000 条 evidence 在 1280×800 与 390×844 验证固定工作区无重叠，初始/展开事件 DOM 为 5/100，静态轮询 DOM mutation 为 0，稳定态 unchanged RPC 响应为 168 bytes。

## 2026-09-01 — DSH 0.2.17 Control Center installation recovery

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.17`，继续精确支持 `@deepseek-ai/dsh@0.1.1-rc.2` 与 `0.1.2-alpha.2`；canonical skill 保持 `0.3.7`、runtime contract 保持 `6`。registry `gitHead` 均为 `ca336348fcb610e5fe4aaf6ec7d015ef41241b4c`；冻结的 CLI 保持 `0.0.2`。
- Agent Control Center 不再把任意 profile dependency 视为已安装：状态检查同时核对精确 registry 版本、bundle 唯一性、实际解析版本及 host/runtime/client 必需文件，并明确区分 absent、current、registry upgrade、本地 `file:`/`link:`、partial drift、较新版本和未知来源。已发布 `0.2.16.tgz` 经 registry 清单复核包含完整 Control Center runtime；本次修复针对旧本地源码 dependency 被误报 current 后加载已清理 artifact 的故障。
- 集成 `install` 只有显式输入 `y`/`yes` 才新增、升级、替换或修复 Web profile；空输入、`n`、其他文本、EOF、非 TTY 与 JSON 默认均不修改，自动化继续使用显式 `--with-control-center`。current 状态明确报告精确 registry 版本且不运行包管理器，较新版本禁止静默降级。
- profile 修改固定写入精确 registry 版本；失败时执行逆向包管理动作并恢复原 package/lock/workspace 元数据，回滚失败则在 `$DSH_HOME/odai/control-center-backups/` 保留审计副本。独立 Agent preset、既有 Plugin dependency/bundle 与其他 profile 内容不属于替换范围。
- DSH strict build、Agent `22/22`、Plugin/runtime `216 pass / 3 skip`、版本策略、canonical validator 与双包 dry-pack 通过；两个真实 `0.2.17` tgz 在临时 rc.2 Web profile 中共存启动，Agent preset、两个 client manifest、唯一 Control Center RPC 与 Standard/Odai canonical 隔离均通过；双包随后从同一 commit 发布。

## 2026-09-01 — DSH 0.2.16 Control Center

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.16`，继续精确支持 `@deepseek-ai/dsh@0.1.1-rc.2` 与 `0.1.2-alpha.2`；canonical skill 保持 `0.3.7`、runtime contract 保持 `6`。registry `gitHead` 均为 `e8612e64b4570f923843eb56ade27823477f0313`；CLI 保持 `0.0.2` 并冻结。
- Agent 与 Plugin 由同一份 `dsh/client/src/index.mts` 严格类型源码生成中文 Odai Control Center，展示真实当前轮职责图、session evidence 时间线、结构化事件检查器与四职责路由；总控保持宿主管理且只读，配置不冒充执行证据。浏览器 `client.js` 仅为构建制品，不再作为手写 source。
- Plugin 安装后直接提供 Control Center；Agent 的交互式 `install` 在 preset 发布后以 `[Y/n]` 询问是否把同包 Control Center 加到指定 Web profile，回车默认安装、`n` 跳过，非交互与 JSON 模式必须显式传 `--with-control-center`。两包允许单装或同时安装；共存时 Plugin client 优先拥有唯一界面，host RPC 进程内去重，配置与 evidence 共享，移除任一包不删除另一包仍使用的持久状态。
- Control Center 的 routing 写入经 loopback RPC 复用已有 provider/model 校验、owned lock 与原子 routing action；evidence 从 `$DSH_HOME/odai/session-evidence/` 读取，未新增 DSH 私有 session event。用户界面职责名为调查、规划、审查、设计，内部稳定契约仍为 researcher、planner、reviewer、frontend。
- 发布前统一版本策略、兼容矩阵校验、canonical validator、DSH strict typecheck、完整 Plugin/runtime 与 Agent 测试、双包 dry-run 均通过；source release matrix 在 rc.2（188 包）与 alpha.2（215 包）纯依赖图上通过 session compatibility、Plugin/Agent load，以及两个真实 `0.2.16` tarball 的同 profile 共存，确认两个 client manifest、唯一可用 Control Center RPC 与 Standard/Odai 各自唯一 canonical section。

## 2026-08-31 — DSH 0.2.15 alpha.2 compatibility and controller-owned implementation

- `odai-dsh-agent` 与 `odai-dsh-plugin` 已同步发布 `0.2.15`，精确支持 `@deepseek-ai/dsh@0.1.1-rc.2` 与 `0.1.2-alpha.2`；canonical skill 升为 `0.3.7`、runtime contract 升为 `6`。registry `gitHead` 均为 `91806e02194507fc54f37d1f1c92d7dc65a61093`；该已发布制品不含后续 `0.2.16` Control Center。
- canonical 总体架构调整为 manifest schema 2 机器 owner 拓扑：五个角色与八份 reference 由唯一 map 驱动 validator 和 DSH bundle；kernel 只保留跨场景高注意门，planning 独占主任务状态与续作，support 不再复制状态或 reviewer 流程。DSH 新增 controller-only、只读 `odai_reference`，从当前 turn 已选 bundle 按 digest 读取 reference，不依赖项目 filesystem，也不向 responsibility scope 或 child 暴露。
- canonical 内核把版本、候选、阶段、完成、提交和发布统一视为须由权威事实与真实事件证明的状态；前一状态未结束时原位更新，不再因任务批次、命名或文档叙述制造后继状态。validator 与仓库版本规则机械保持该边界。
- release contract 为每版分别固定真实 registry 截止时间、纯 DSH 依赖图包数、Standard composition 路径与 SHA-256；Agent 以 alpha.2 Standard 为 source，保留其 goal command、spawn 子代理模型选择与 Web fetch 设置，安装到 rc.2 时只逆向移除该版不存在的行并恢复 rc.2 设置。
- 兼容探针按宿主公开合同选择旧 `resolveSessionPreset` 或新 projection，并为 alpha.2 执行 launch-token cookie 交换与生成式 Remote endpoint 映射；rc.2 继续走原无鉴权 `/api/<method>`，共享 helper 的两条路径均有单测。
- 独立 Executor、route card 与 Codex stage runner 退役；controller 继续持有实施、修正与最终交付，planner 只回交有界计划。旧 routing store 中的 Executor 映射在读取时忽略、下一次配置写入时清除，不使仍有效的 planner/reviewer 等映射失效。历史 Executor 对照显示同质量下 runner token `+59.4%`、墙钟约 `3.5x`、估算成本 `+6.0%`，未证明独立责任净收益。
- C01-C34 合并到 `plans/odai-canary.md` 单一事实源，以 `full`、`ab`、`routing`、`ideation`、`defensive`、`intent`、`verification`、`all` suite 选择；默认仍为 C01-C19，显式 `--cases` 可跨 suite，六份重复活动题本删除。
- 发布前 canonical validator、三宿主路由生命周期、版本策略与 DSH typecheck 通过；Plugin/runtime `214/214`、Agent `14/14`、harness suite/旧计划兼容测试、本机 rc.2 official session / Plugin / Agent source probes、双包 dry-run packaging，以及 rc.2（188 包）与 alpha.2（215 包）真实 tgz release matrix 均通过。
- 压缩复核恢复“低成本或可撤回不能替代对齐”，并要求方向性改进先完整呈现范围分歧、对齐真实结果、非目标与不可接受退化；最终 GPT-5.6 Sol/high intent C25-C31 为 `7/7`、`52/52`，同 fingerprint 的高风险 C04 为 `4/4`、`12/12`。其余 suite 未按该 fingerprint 重跑，不标完成。

## 2026-08-28 — DSH 0.2.13 session output recovery

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为并发布 `0.2.13`，继续仅精确支持 `@deepseek-ai/dsh@0.1.1-rc.2`；canonical skill 保持 `0.3.5`，runtime contract 保持 `3`，CLI 保持 `0.0.2`，registry `gitHead` 均为 `129b11ce05afa1cfd89bca29f4678db68c4bd49f`。
- DSH runtime 在模型生成前处理 authenticated session-scoped ceiling 指令：`这个会话放开上限` 只移除当前会话的 Odai Controller ceiling，`这个会话恢复输出上限` 恢复共享策略；不改持久化 output store，不暴露全局持久化配置工具，不移除更低的 host request ceiling，也不影响 child 或职责预算。
- 普通 Controller 回合仅在原始 `turn/end=max-tokens` 与当轮 `odai/output-budget-applied` 共同证明由 controller policy 截断时记录 interruption；紧邻的纯 `继续` 只获得一个 ceiling-free recovery turn。夹带新目标/范围、隔轮继续和 preexisting request ceiling 均不复用该恢复状态。

## 2026-08-28 — canonical 0.3.5 / DSH 0.2.12 intent alignment

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为并发布 `0.2.12`，继续仅精确支持 `@deepseek-ai/dsh@0.1.1-rc.2`；双包所含 canonical skill 升为 `0.3.5`，runtime contract 保持 `3`，CLI 保持 `0.0.2`，registry `gitHead` 均为 `dd5037c26e1fc175abb1ec874dfc87deac26e89b`。
- canonical 明确探索、决定与实施不自动切换；行动要求充分且唯一的意图证据。方向性改进若存在多个合理交付物，先说明分歧并共同定案；实施、提交或发布授权在目标唯一后才生效，不能让目标变唯一。用户纠正会使受影响的旧计划、验收、授权与完成证据失效。
- DSH responsibility gap 与 planner→executor handback 绑定最近的 authenticated direct user message；新任务或“继续，但修改目标/范围”的修订会清除旧 route card，只有未夹带修订的明确继续才保留旧执行上下文。Reviewer packet 保留完整 user question / answer，只接受 question / answer ID 唯一、无缺失且无额外答案的一一对应；incomplete packet 只报告一次并保持待静默重新评估，后续新任务消费旧 proposal，阻断重复 reviewer 循环。
- 意图专项使用严格 `pass-score=4`：C25-C31 最终 **7/7、52/52**。决定性 C31 在同时暴露 canonical、runtime、evaluation 与 submission/publishing 后，`0.3.3` 为 **3/4 fail**，`0.3.5` 为 **4/4 pass**；C26 明确窄改仍是一行 diff 与命中测试，未退化成普遍确认。相称验证 C32-C34 为 **3/3、16/16**：局部 CSS / 窄代码不跑无关 build 或全量，共享 token 则覆盖所有相关消费者，因此不为该问题再堆 canonical 同义规则。
- canonical validator 为 0 warnings，入口估算 2671 tokens；DSH strict typecheck、Plugin/Runtime `213/213`、Agent `14/14`、CLI phase-0、版本/静态合同/harness 测试、Plugin/Agent 实际 pack 与 CLI dry-run packaging 全部通过。由最终双包 tgz 安装的 rc.2 release matrix 验证 official session compatibility、Plugin / Agent load、188 包 pure graph 与 Standard / Odai coexistence；随后双包已从同一 commit 发布。

## 2026-08-28 — DSH 0.2.11 owned configuration locks

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.11`，继续仅精确支持 `@deepseek-ai/dsh@0.1.1-rc.2`；canonical skill 保持 `0.3.3`，runtime contract 保持 `3`。
- 防御力度专项以冻结的 `0.3.3` 运行：内部封闭类型窄改 C23 连续三次均为精确单行补丁且取得 4/4，外部公开输入边界 C24 保留精确 allowlist 并取得 4/4。现有 canonical 已能区分内部不变量与真实信任边界，因此不为总体观感新增治理条款。
- routing 与 skill-source 配置入口删除两套按 mtime 猜测 stale、释放时无条件删除的私有锁，统一复用 PID+UUID owner、活进程判断、claim 串行化和后继保护的 shared store lock；补充旧 mtime 但仍存活 writer 的入口回归，以及 skill bundle lexical / realpath escape 的保持测试。
- Skill bundle、持久状态、child 写入、配置修复与发布身份/gitHead 守卫均有独立失败后果并保持。双包发布事务虽会全量构建八次，但当前不能证明简单去重仍发布被测试和加载的同一 artifact，因此本版不改发布编排。

## 2026-08-27 — DSH 0.2.10 advisor and ideation contract

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.10`，继续仅精确支持 `@deepseek-ai/dsh@0.1.1-rc.2`；canonical skill 升为 `0.3.3`，runtime contract 保持 `3`。
- canonical 恢复总控“谋有攻守”语义，并新增探索构想合同：用户目标是发散或头脑风暴时，非重复候选本身就是交付，候选不先受决策级证据门阻断；事实、假设和建议仍须分开，未要求收敛时不强选唯一路线，讨论不产生写入或实施授权。
- 相邻发现默认只建议；只有它是当前结果成立的必要条件或另获授权才实施。既有契约约束本次改动不新增破坏，但不授权顺手修复与当前结果独立的既存违约。C21 题本只判断方向是否实质不同，不再要求命中预设创意类别。
- GPT-5.6 Sol / high 首轮定向样本为 20/24；收紧题本与必要条件授权边界后，最终同版 hash 的 C21、C01、C02、C17 分别取得 8/8、4/4、4/4、8/8，总计 24/24。
- DSH strict typecheck、Plugin/Runtime `208/208`、Agent `14/14`、canonical validator、版本与兼容矩阵、Plugin/Agent 真实 DSH load、双安装 coexistence 及双包 dry-run packaging 全部通过；生成目录和 tgz 均已清理。Plugin 与 Agent `0.2.10` 已从同一 commit `473dd291fa92cbbe7f99baf33b001d4d4613ef49` 发布，registry `gitHead` 核验一致。
- 发布后新增 C22 近似诱饵，验证请求虽含“多给几个思路”但要求当前决策时，模型会读取证据、比较相关候选并明确收敛；C22 为 8/8，同版 C21 补至三次独立执行且均为 8/8。

## 2026-08-25 — DSH 0.2.9 craft activation and reviewer checks

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.9`，当前候选仅精确支持 `@deepseek-ai/dsh@0.1.1-rc.2`，不再携带 rc.7/rc.1 的 Agent composition 适配与发布矩阵；`0.2.8` 及更早兼容记录按事实保留。canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。
- 明确授权的实施回合现在按需组合 canonical `references/craft.md`，让已有“复用项目约定、最小完整修改”owner 在执行前生效；纯审查回合保持不加载，常见中文“把……改清楚/处理了”实施请求也进入同一授权分类。canonical 文案与 owner 未复制或改写。
- Reviewer 证据新增独立 `check` 类：原生成功 tool result 无需 stdout 再造 PASS 文本，引号内的 test-name 正则不会被误判为 shell pipe；`eslint`、`stylelint`、`tsc/vue-tsc --noEmit`、`prettier --check`、`node --check` 与 `git diff --check` 可提供只读 check，且不增加 `testCount`。失败 check、`--fix`、build、复合 shell、命令替换、后续写入与过期 diff 继续 fail-closed。
- Routed child 的 bounded packet 现在携带当前 responsibility gap，并把最新 Planner handback 保留为独立 planning context；该上下文不增加 user-owned `acceptanceCount`，避免 Reviewer 丢失已冻结 A1/A2 后退回重复规划。
- DSH strict typecheck、Plugin/Runtime `208/208`、Agent `14/14`、canonical validator、版本策略与双包 dry-run packaging 全部通过；researcher、planner、executor、reviewer、frontend 与 user gap 的责任矩阵均有机械覆盖，新增 check-only Reviewer child 集成回执通过。未执行 npm publish。

## 2026-08-22 — DSH 0.2.8 responsibility dispatch and handback

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.8`，继续精确支持 `@deepseek-ai/dsh@0.1.0-rc.7`、`0.1.1-rc.1` 与 `0.1.1-rc.2`；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。
- `researcher`、`planner`、`reviewer` 与 `frontend` 新增可持久化的逐职责 `same-turn` / `child` dispatch；`executor` 保持 controller-owned `same-turn` 写边界。路由存储升级为 schema 2，同时继续读取 schema 1，模型映射与 dispatch override 可独立设置和移除。
- 新增只读职责 handback：same-turn researcher/planner/reviewer 必须把有界结果交回 controller；planner 只有在 authorized frozen route card 下才能交给 executor。缺失 handback 的终止文本被标记为未验证草稿并自动续回 controller；连续 planner→executor scope 保留原 controller base route。
- 补齐 planner/frontend child、researcher/reviewer→controller、planner→executor、缺失 handback 恢复、schema 迁移与 executor child 拒绝测试；Agent Standard composition 测试按安装器既有 LF 规范化合同跨平台比较。
- 全仓 DSH typecheck、Plugin/Runtime `199 passed / 0 failed / 2 Windows symlink skipped`、Agent `20/20`、版本策略与 canonical validator 全部通过；Plugin 与 Agent 的隔离 DSH load probe 通过，Plugin、Agent 与 CLI dry-run 包结束后均无生成目录或 `.tgz` 残留。未执行 npm publish。

## 2026-08-21 — DSH 0.2.7 routing evidence and rc.2

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.7`，精确支持 `@deepseek-ai/dsh@0.1.0-rc.7`、`0.1.1-rc.1` 与 `0.1.1-rc.2`，不再接受 rc.8；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。本版本保留既有治理、记忆、会话兼容与工具暴露契约，并修正 Planner/Reviewer 责任 gap 与原生证据路由。
- Planner gap 指引新增独立部署协议、认证状态机、发布顺序与回滚兼容边界；它们只有在独立规划能改变实现或验收时才触发，仍不按复杂度、风险词或角色名称机械路由。
- Reviewer bounded packet 改按证据事件而非 raw stream chunk 限窗，兼容 rc.7 object arguments 与 rc.1/rc.2 JSON-string arguments、namespaced 工具名、同 session 外部工作目录、npm/Vitest/Maven/Gradle 测试入口及大 diff 的逐项截断。只有经认证的直接用户目标或与该用户消息绑定的 authorized route card 可提供 acceptance；assistant/plugin 文本不能自造验收，最终成功测试必须晚于 reviewed diff。`evidenceRefs` 只负责审计与去重，不能伪造 write/diff/test。packet 公开安全诊断，区分 host 证据缺失、未关联结果、参数解析失败、空 patch 和无结论测试。
- `odai_responsibility_gap` 现在明确返回“proposal 已记录、尚未路由或启动”。证据不足的 Reviewer proposal 不再立即消费：相同证据不重复提示，直接用户续作可跨 turn 保留，新的 acceptance/write/diff/test/failure 证据会触发一次自动复评，新任务则显式结清；只有完整且当前的 packet 才启动独立 child，controller 自查仍不算独立验收。
- 新增 `dsh/release-contracts.json` 与三版本 matrix runner，固定每个 DSH release 的发布时间边界、纯依赖图包数和 Standard composition 摘要，可复现 source 的 legacy/Plugin/Agent/coexistence load 与真实 tgz 的 installed-package load；版本校验器强制它与 compatibility matrix、双包 peer 完全一致；兼容实现或支持范围变化时显式运行完整 matrix，交互式双包发布入口不重复执行这组高成本隔离安装。
- 全仓 strict typecheck、Plugin/Runtime `193/193`、Agent `20/20`、版本策略与 canonical validator 全部通过；Plugin、Agent 与 CLI dry-run 包结束后均无生成目录残留。真实 Plugin/Agent tgz 清单覆盖全部 37 个 Runtime `.mjs` 与 30 个 canonical 文件；同一 tgz 分别安装到只含 DSH rc.7、`0.1.1-rc.1` 或 `0.1.1-rc.2` 的隔离依赖图后，公开 ESM 导入、CLI、Plugin legacy/load、Agent install/status/Standard/load 均通过。三版的源码态 Plugin、Agent 与 coexistence 也全部通过，且未执行 npm publish。

## 2026-08-21 — DSH 0.2.6 TypeScript runtime

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.6`，精确支持 `@deepseek-ai/dsh@0.1.0-rc.7` 与 `0.1.1-rc.1`，不再接受 rc.8；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`，本版本不改变路由、治理、记忆、会话兼容或工具暴露行为。
- DSH Runtime、Plugin 与 Agent 的仓库自有实现、CLI、测试、验证/烟测脚本及 `npm-publish` 发布入口全部迁移为 strict TypeScript `.mts`；测试统一归入各包 `tests/`。统一启用 `noImplicitAny`、`noUnusedLocals`、`noUnusedParameters`、`useUnknownInCatchVariables` 与 `noEmitOnError`，以 Agent、Session、Event、Route、Tool、Prompt Assembly、安装器、CLI 和发布结果等结构合同替代宽泛 `any`，不保留 `allowJs`、`@ts-ignore` 或 `@ts-nocheck` 逃生口。
- NodeNext 构建在每次 emit 前清理 Runtime、Plugin、Agent 与发布工具输出目录，将 `.mts` 编译为 DSH/Node 可直接加载的 `.mjs`、声明与 source map。Plugin 与 Agent 只发布 `build/bin`、`build/src` 或打包期生成的 Runtime/skill 制品，不发布测试和可编辑 TypeScript 源码；两个平台发布启动器先编译 `npm-publish.mts` 再执行生成入口，消费者无需安装 TypeScript。
- 全仓 strict typecheck、Plugin/Runtime `184/184`、Agent `16/16`、版本策略与 canonical validator 全部通过；Plugin、Agent 与 CLI dry-run 包结束后均无生成目录残留。真实 Plugin/Agent tgz 清单覆盖全部 37 个 Runtime `.mjs` 与 30 个 canonical 文件；同一 tgz 分别安装到只含 DSH rc.7 或 `0.1.1-rc.1` 的隔离依赖图后，公开 ESM 导入、CLI、Plugin legacy/load、Agent install/status/Standard/load 均通过。两版的源码态 Plugin、Agent 与 coexistence 也全部通过，且未执行 npm publish。

## 2026-08-20 — DSH 0.2.5 工具暴露一致性

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.5`，精确支持 `@deepseek-ai/dsh@0.1.0-rc.7` 与 `0.1.0-rc.8`，从本版本起不再支持 rc.6；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。
- 版本序列从 `0.2.3` 直接进入 `0.2.5`。仓库新增统一版本策略：所有自有的新 package、skill 与 runtime contract 版本标识不得包含数字字符 `4`；历史记录与上游依赖版本保持事实原貌。DSH 校验、canonical validator、CLI prepack/prepublish 均 fail-closed 调用同一策略。
- 修复 adaptive tool exposure 的 schema/执行时序：DSH 会在 `system-prompt/assemble` middleware 前预构造 `assembly.tools`，runtime 现在先更新 agent-scoped execution restriction，再用更新后的可执行 registry 双向 reconcile 当前 schema，既移除刚隐藏的工具，也补回刚激活的工具；下游返回后重新读取 registry 再执行终态过滤，兼容 Plugin 与 Agent 双 runtime restriction 依次更新。由此禁止“模型 schema 可见、执行目录已隐藏”的 `unknown tool`，也避免 gateway 或新一轮直接意图激活后延迟一个 step 才进入 schema。冷启动只暴露两个 core gateway；全部 9 个 gateway capability 与责任状态驱动的 route card 仍按需暴露，不回退为全量常驻。
- Agent composition 继续以 rc.8 Standard 为 source，只为 rc.7 还原 optional-provider 文案；peer、renderer、安装入口、兼容矩阵与迁移格统一移除 rc.6，白名单外版本继续 fail-closed。
- Plugin/Runtime `184/184`（含全部 9 个 gateway capability、责任状态驱动的 route-card 与双 runtime 下游 restriction 交错的 schema/执行可见性回归）、Agent `16/16`（含 rc.7↔rc.8 两个 managed-preset 迁移格）、发布辅助脚本 `7/7`、版本策略 `2/2`、canonical validator 与双包/CLI dry-run 均通过。隔离依赖图证明 rc.7 的 `186` 个与 rc.8 的 `187` 个 DSH 安装实例全部严格同版；两套图均通过 Plugin legacy-session/load、Agent 全量 Standard composition/load 与 Plugin/Agent coexistence；Agent real-load 还逐一证明冷启动 core-only schema、隐藏工具不可执行、capability gateway 后下一次 schema 扩张及扩张工具可执行；coexistence 在 Plugin-only `standard` 与 Plugin+Agent `odai` 两种会话均报告 `toolExposureSynchronized: true`。验证不改写宿主持有的 SQLite 数据，也不把隔离 HOME 结果表述为跨版本存储迁移证明。

## 2026-08-20 — DSH 0.2.3 rc.8 精确兼容

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.3`，精确接受 `@deepseek-ai/dsh@0.1.0-rc.6`、`0.1.0-rc.7` 与 `0.1.0-rc.8`；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。
- Agent composition 以 rc.8 Standard preset 为 source；安装 rc.7 时确定性还原旧 optional-provider host-plane 文案，安装 rc.6 时再还原两项 disabled provider 的 `enableRunInBackground: false` 字段。source baseline 与 peer baseline 被显式绑定，后续不能只扩 peer range 而静默复用错误 composition。
- Plugin/Runtime `181/181`、Agent `18/18`（含 rc.6→rc.8、rc.7→rc.8、rc.8→rc.6、rc.8→rc.7 四个 managed-preset 迁移格）、发布辅助脚本 `7/7`、canonical validator、双包与 provider-neutral CLI dry-run 均通过。递归依赖图证明 rc.6、rc.7 各 `186` 个、rc.8 `187` 个 DSH 安装实例全部严格同版；真实 `0.2.3` 双包 tarball 在三套纯版本图中分别通过 Plugin legacy-session/load、Agent 全量 Standard composition/load 与 Plugin/Agent coexistence，安装 tarball 后再次扫描仍无混版。上游 rc.8 声明 SQLite 存储格式与旧版不兼容；本版本不改写宿主持有的 SQLite 数据，也不把隔离 HOME 验证表述为跨版本存储迁移证明。

## 2026-08-19 — DSH 0.2.2 责任预算与截断续作闭环

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.2`；canonical skill 保持 `0.3.2`，runtime contract 保持 `3`。planner、executor、frontend 的用户显式 `maxTokens` 现在都只在对应 controller 原地责任 scope 内覆盖 Controller ceiling；未显式配置时继续继承 Controller 策略并给出可见警告，researcher/reviewer child、compaction 和其他内部调用保持独立。
- provider 只有在 `turn/end=max-tokens`、终止 scope、最终 step route receipt 与同 step usage 全部匹配时才生成可续作 interruption。诊断请求会获得实际责任、route、有效 ceiling 与 usage 证据而不消费凭据；纯直接用户“继续”恢复原 planner、executor 或 frontend，executor 复用同一张冻结 route card，不自动扩预算、重试或扩大授权；新认证任务会结清旧 interruption。
- route receipt 与 base-route restoration 改为 turn/step 严格关联：无位置或错位置 header 不能提前消费责任、card 或 interruption；迟到 header 不能清除 durable restoration candidate，只有同 scope 的 applied restoration receipt 才能结清。restoration mismatch 进入只读保护并在后续 step/turn 重试；明确 cleared 的 route card 是永久终态，不会被迟到 release 复活。
- Plugin/Runtime `181/181`、Agent `13/13`、canonical 与双包版本校验、双包 dry-run、Plugin legacy session compatibility、真实 DSH Plugin/Agent load 及独立聚焦复核均通过。当前 receipt/restoration 仍按 DSH 同 session 串行请求契约使用 session 单槽；若宿主未来支持同 session 并发，需升级为 request-id keyed。

## 2026-08-18 — DSH 0.2.1 有界责任作用域与早期情绪支持

- `odai-dsh-agent` 与 `odai-dsh-plugin` 的发布单元同步升为 `0.2.1`，内置 canonical skill 升为 `0.3.2`，runtime contract 保持 `3`。
- planner、executor、frontend 的 controller 原地路由改为显式 responsibility scope。runtime 分开记录 start、claim、stop、base-route restoration 与实际 route receipt；工具链可按责任策略继续，终端响应、直接用户输入、失败、取消、route mismatch、route-card release 或 turn end 会幂等回收 route 与只读 protection。恢复使用 claim 前保存的完整 controller proposal，不改写用户默认模型或持久 responsibility mappings。reviewer 只有在证据包完整时启动独立 child；不完整包保持当前 controller route、继续补齐项目可得证据，不再用终端 same-turn reviewer 响应截断原任务。
- 日常关怀与危机安全拆为两个按需合同：`references/care.md` 负责焦虑、自我怀疑、反复内耗、持续消极、羞耻、害怕犯错、失去行动感及透明可控的阿岱/欧黛风格；`references/human-safety.md` 只负责持续或加重的低落、绝望、负担感、自伤、轻生与即时危险。前者不自动判为危机或触发模型路由，危机时风格退后并由同一 controller 直接执行安全确认和现实支持连接。
- 普通语义记忆继续拒绝情绪与危机状态；只有用户明确要求跨会话保存时，独立 human-safety continuity 才接受用户原文中的沟通偏好，且仍不把历史偏好当作当前状态。历史记录只在当前对话独立出现关怀、危机支持或档案管理相关性时向 controller 注入，永不进入 child prompt。
- 低频 Odai prompt 与工具 schema 改为 agent-scoped 自适应暴露；普通 turn 保留完整 canonical、输出策略、责任缺口和一个只负责发现的紧凑 capability gateway。罕见表达可通过 gateway 在下一 step 取得真实工具，宿主不支持 scoped restriction 时回退完整目录。按 DSH context meter 同口径，Odai-only 普通 turn 预算由约 `6194` tokens 降至能力等价实测 `1672`、受测上限 `1900`；canonical 恢复删减前的完整治理能力，该下降不以压缩治理语义换取。
- Windows 上的 DSH probe 对裸 `dsh` 明确选择 `dsh.cmd`，并在成功 marker 后终止完整 DSH 进程树，避免 PowerShell 解析到受执行策略限制的 `dsh.ps1` 或留下 shell 子进程；显式 `DSH_BIN` 和非 Windows 行为保持不变。

## 2026-08-18 — DSH 0.2.0 状态路由、正式回退与人身安全

- `odai-dsh-agent` 与 `odai-dsh-plugin` 同步升为 `0.2.0`，DSH 基线升为 `0.1.0-rc.7` 并继续精确兼容 `0.1.0-rc.6`，内置 canonical skill 升为 `0.3.0`，runtime contract 保持 `3`。Agent composition 以 rc.7 Standard preset 为 source，并在安装 rc.6 时确定性还原两项 disabled provider 的 `enableRunInBackground: false` 契约；人身与心理危机成为最高优先级保护：持续或加重的可观察信号触发低负担关怀，任何可信自残或轻生倾向都不因“没有计划”而忽略；全程不诊断、不贴标签、不说教、不提供方法或隐匿指导，并防止二次伤害。
- 新增独立 `$DSH_HOME/odai/human-safety-continuity.json` 与 controller-only `odai_human_safety_continuity`。只有当前 open-turn 认证的直接用户明确要求，才能保存、查看、导出、更正、删除或物理清空用户原文中的照护偏好、希望留意的信号、有效支持与自写安全计划；它不进入 semantic memory、不自动记录当前状态、不生成风险分、不向 child 暴露，也不把历史偏好当成当前风险证据。
- 路由从角色词触发收敛为 task-state gap：职责词仅作候选信号，结构化缺口带证据引用与内容摘要去重，可在后续 step 自动重评。direct、inline、same-turn 与 child 混排保留；controller 与 planner 同模型时 inline 复用当前调用。原任务已授权实施且 planner 冻结同一任务后自动续接 executor；route card 先 claim，只有匹配的 applied request receipt 才 consume，失败、错配或无请求均 release；plan-only、新任务、扩围或未知授权不能自动执行。
- provider/model/reasoning 映射在持久化和实际使用前都通过 DSH 非生成式 resolver 校验。确定性坏映射按 exact-match CAS 备份清理；鉴权、额度、限流、服务端、超时与传输故障保留配置，只对当前调用回退。Frontend 坏映射在生成前明确转为本地 controller fallback，不能声称专用责任已运行。
- compaction 目标流先完整缓冲：失败前产生的部分摘要全部丢弃，再以未污染的原始继承请求重试一次；只有完整终态才能替换历史。确定性坏 target 备份清理，暂态故障保留。Reviewer 证据包增加 currentness：成功测试与 diff 必须晚于最后一次实质写入，较晚失败会使旧成功失效。

## 2026-08-17 — DSH 0.1.1 实施阶段路由重评

- 发布 `odai-dsh-agent@0.1.1` 与 `odai-dsh-plugin@0.1.1`，两包继续作为同一发布单元保持版本同步；内置 canonical skill 升为 `0.2.1`，runtime contract 保持 `3`。
- 当任务从未决判断转为边界冻结的实施合同，或实施范围发生实质变化时，旧的 direct 判断失效；总控须在下一次实质写入前重新评估一次 executor 分离收益，既不因执行惯性继续 direct，也不把任务规模本身当成委派理由。该通用语义由 canonical `references/leverage.md` 持有，DSH runtime 只负责 route card 的冻结、所有权和消费机制。
- 活动 route card 不再被无关新任务消费。明确续作语可直接继续；普通执行动词必须同时指向前一方案、计划、卡片、实现或改动；明确新任务保持 direct。中文“另外”和英文 `another` 只有与具体新任务名词共同出现时才形成否决，避免连接词压过用户显式续作。
- 升级前须停止 DSH，更新后重启以加载新的 bundled upstream。已有 active skill evolution 不会被覆盖或自动改写指针，但因 canonical digest 变化会显示 `rebaseRequired`；显式 rebase 只创建 inactive candidate，冲突保留 base/ours/theirs 证据并维持原 active generation。
- Plugin `128/128`、Agent `11/11`、脚本 `7/7`、canonical 校验、真实 DSH Plugin/Agent load 与双包 dry-run 均通过；从 npmjs `latest` 全新安装双包与固定 DSH `0.1.0-rc.6` 后，两份随包真实 DSH load 再次通过。固定 C04 的 Luna researcher + Sol controller 正式样本增至 `n=4`，四份均为 `4/4`、真实路由和 3 源 packet；新增 3 次复跑均为高置信且工作区无改动。单份 Sol 基线仍为 `n=1`，不据此宣称统计稳定或通用降本。

## 2026-08-17 — DSH 0.1.0 受控演化与语义记忆

- 发布 `odai-dsh-agent@0.1.0` 与 `odai-dsh-plugin@0.1.0`，两包同步携带 canonical skill `0.2.0` 与 runtime contract `3`。
- 新增本地分域语义记忆：默认 `auto` 不调用 provider、embedding、subagent 或 compaction，只从经过当前 open-turn 事件认证的直接用户消息中捕获高置信持久偏好、决定和约束；低置信候选保持 pending，active 记录按 global/project 范围有界召回。秘密、联系方式、敏感个人类别、临时请求、假设、引述和代码拒绝入库；冲突不静默覆盖，forget/clear 物理删除，非法或 symlink store 安全关闭。
- 新增受控 skill evolution：只允许对声明内治理 Markdown 做精确替换，候选、验证、激活、rebase、rollback 与 deactivate 均绑定真实直接用户消息中的一次性短语；generation 保存不可变 bundle 与内容寻址来源。manifest、脚本、runtime、symlink、旧哈希或未跟踪改动均拒绝，breaking 变更使用独立授权短语，包更新不删除用户演化状态。
- Plugin 与 Agent 共享同一 memory/evolution 状态 owner，安装、更新、修复和卸载均不删除这些用户数据；child agents 不能检查或修改。责任映射、skill source、输出策略、compaction 与现有会话兼容行为保持各自边界。

## 2026-08-17 — DSH 可选证据压缩、前端升级与责任闭环

- 发布 `odai-dsh-agent@0.0.10` 与 `odai-dsh-plugin@0.0.10`，两包从该版本起作为同一发布单元保持版本同步；内置 canonical skill 升为 `0.2.0`、runtime contract 升为 `3`。新增 researcher 与 frontend 可选责任，但二者默认均未映射，只有用户明确给出各自 provider/model 后才可用，不内置 Luna、Sol、K3、token 或推理档默认值。
- Researcher 只在“未验证因果判断 + 具体高影响修改”的多源决定阻断中启动一个只读 child，不因风险、复杂、泛泛调查或模型便宜触发。回交 packet 必须包含至少两个仓库内来源及逐字摘录，并通过项目根、symlink、文件、行号、原文、实际 child route 与 digest 校验；缺配置、无效 packet、模型错配、provider 或清理失败均审计后安全直退，planner/controller 仍拥有决定与交付。
- Planner 改为 same-turn 责任升级并接收有界上下文；冻结 route card 使 executor 自动续作首次可达，reviewer 只接受完整、可识别且未截断的不可变证据包。Frontend 在同 turn 使用用户显式映射并只为该责任覆盖输出 ceiling，窄修复与缺配置仍保持当前 controller。任务列表、计划、状态、委派说明和回交统一跟随用户当前主要语言。
- 原生 C04 中，纯 Sol 与 Luna researcher + Sol same-turn planner/controller 均为 `4/4`；按 OpenAI Standard short-context 实际 usage，成本从约 `$0.239508` 降至 `$0.154871`，下降约 `35.34%`。C01/C05 均未触发 researcher；原生 C08 的用户显式 K3/max/`4096` frontend 映射在同 turn 达到 `4/4`，不成为默认模型或领域角色扩张依据。Provider 仍可能超过请求的 `500` ceiling，因此费用按实际 usage 计算，不把 ceiling 冒充硬限制。Plugin/Runtime `94/94`、Agent `11/11`、跨宿主路由、canonical 校验、三份 dry-run package、Agent/Plugin 共存及真实 DSH load 均通过。

## 2026-08-17 — DSH 托管压缩模型与状态完整性

- 发布 `odai-dsh-agent@0.0.8` 与 `odai-dsh-plugin@0.0.7`。新增共享的 `odai_compaction_config`：默认与移除均继承当前会话 provider/model，只有用户明确给出完整 provider/model 后才持久化独立摘要目标；配置仅影响未来 compaction summary，不改变普通请求、责任路由、摘要预算或缓存策略，也不为目标另选 reasoning effort。
- 显式摘要目标获得一条 provider-neutral 状态完整性后缀，严格区分 current 与 superseded/rejected 历史、逐字保留续接所需的不透明值并在输出前检查矛盾；Agent 与 Plugin 共存时幂等去重。非法 store 可见并安全回退继承，set/remove 可保留坏文件后修复；目标、provider、截断或摘要失败仍在 DSH rc.6 提交替换历史前关闭。
- 冻结的 210k-token Luna 因子实验中，stock 基线精确恢复 `10/12`；单独增加 `max` 为 `11/12`，与严格协议组合反降到 `10/12`，因此不增加 reasoning 配置。严格协议单因素及正式 runtime 确认均达到 `12/12`，盲审分别为 `4.0/4` 与 `3.875/4`、无关键矛盾；正式确认的摘要加首条续接成本约 `$0.182056`，相对冻结 Sol 基线 `$0.685985` 低约 `73.5%`。该结果验证完整性协议，不把任何具体模型设为默认或静默推荐。
- compaction cache retention 默认恢复为 `provider-default`，不再强制 `long`；显式 incoming/config/environment 值仍按既有优先级生效。Plugin/runtime、Agent、真实 DSH load 与两份 npm dry-run artifact 均纳入放行验证，DSH 事务顺序在升级固定 rc.6 时必须复核。

## 2026-08-16 — DSH 输出模式与缓存成本

- 发布 `odai-dsh-agent@0.0.7` 与 `odai-dsh-plugin@0.0.6`。两个包默认使用软精简输出，并提供正常、软精简、经济三种命名模式；经济模式默认发送可调的 `500` provider 输出 ceiling，用户可指定其他正整数。该 ceiling 不影响 child、compaction、checkpoint 或其他内部预算，provider 超限会从逐请求 usage 中显式报告。
- C04 / C05 的经济模式裁判均为 `4/4`，相对软精简合计成本下降约 `36.8%`；当前 provider 会超过 `500`，因此它是有效但非严格的预算信号，不冒充本地硬账单上限。默认软精简不设置 ceiling，正常模式保留为显式退出项。
- 同 provider/model compaction 在继承 controller reasoning 时默认请求 long cache retention，并保持独立 `8192` 摘要预算；普通连续请求的 clean A/B 中，`short` 与 `long` 第二请求均达到约 `95.9%` 缓存覆盖，不据此把 `long` 扩大为普通 controller 的通用默认。
- 新增普通请求缓存对照探针、provider ceiling 严格认证门、Plugin/Agent npm 徽章和完整六 reference 内部地图；真实 DSH load、Agent Web、共存安装、单测与 dry-run package 均通过。

## 2026-08-16 — DSH compaction 缓存兼容

- 发布 `odai-dsh-agent@0.0.6` 与 `odai-dsh-plugin@0.0.5`。同 provider/model 的 DSH compaction 在自身未显式配置 reasoning 时继承当前会话 `request/header` 中用户实际选择的 reasoning effort；跨模型 summarizer 与显式设置保持不变，不内置任何模型名称。
- 真实中转 A/B 使用同一随机前缀和 session：缺失 reasoning 的 compaction 为 `14,679` uncached / `0` cached，继承 `xhigh` 后为 `596` uncached / `14,080` cached，未缓存输入下降约 `95.9%`。压缩后因历史 summary 替换产生的新前缀仍需正常重建。

## 2026-08-15 — DSH skill source 与多轮路由

- 发布 `odai-dsh-agent@0.0.5` 与 `odai-dsh-plugin@0.0.4`。两个包继续不内置任何具体模型：controller 继承 DSH host 选择，planner、executor、reviewer 只使用用户明确配置的 provider/model；缺少高影响责任映射时保持 fail-closed。
- `auto` 在同一主会话按 turn 路由。普通请求留在当前 controller；完整高影响判断缺口在本 turn 使用用户配置的 planner 路线，不创建 child。低风险总结、重述和翻译保持直接路径；引用前文高影响任务继续决策时继承最近的相关用户上下文，新实质任务会切断继承。
- 新增完整 skill manifest 与 `bundled`、`auto`、`user` 来源选择。默认继续固定包内 bundle；只有用户明确设置后才考虑兼容的项目、自定义或用户安装，prompt 治理与路由 role contract 在同一 agent/turn 原子选择。
- agent 协作默认使用新鲜独立上下文和有界任务包，不再为方便 fork 完整长会话；只有无法裁剪的既往交互本身是决定性证据、继承范围与用量可核实且净收益覆盖缓存失效、压缩和延迟成本时才允许继承。
- Plugin 与 Agent 的真实 DSH load、共存安装、session 兼容、模型配置持久化、完整单测和 npm dry-run pack 均通过；发布产物生成后会清理仓库内临时 runtime/skill 副本。

## 2026-08-15 — DSH 会话兼容修复

- `odai-dsh-agent@0.0.4` 与 `odai-dsh-plugin@0.0.3` 不再把私有 `odai/*` 审计事件写入 DSH 核心 session log，改为保存到 `$DSH_HOME/odai/session-evidence/`，避免重启后旧 DSH 因未知事件拒绝加载历史。
- 新增停机迁移：给历史版本写入的八类已知 Odai 审计事件补上 DSH 官方 `ignorable: true` 标记；迁移覆盖 JSONL 与多 frame Zstandard，原子替换并保留校验备份，未知事件拒绝猜测处理，进程检查失败或发现 DSH 仍在运行时拒绝写入。
- 上述历史版本当时会让 Agent 安装、更新和卸载先检查历史兼容性，并由 Plugin 提供 `odai-dsh-plugin repair-sessions --yes`；该自动检查不属于当前发布线。真实 DSH 验证覆盖会话先以 `standard` 创建、再切换到 `odai` 后的 preset 恢复，确保迁移不把模式回退为标准。
- 两个包要求 Node.js 22.15.0 或更高版本，以匹配历史 Zstandard 会话迁移所依赖的原生 API。

## 2026-08-14 — DSH Agent 0.0.2

- `odai-dsh-agent` 的 DSH picker 与 npm package description 改为中文，并明确承诺完整继承对应版本 DSH Standard 的全部能力。
- 发布验证继续对完整 Agent composition 做逐字派生校验：只允许 model-neutral Odai persona 替换和末尾 Odai runtime 扩展；Standard 的能力行、设置、顺序发生缺失或漂移都会失败。

## 2026-08-14 — DSH Plugin 与 Agent 首发

### 分发与配置

- 新增 `odai-dsh-plugin@0.0.1`：把 canonical skill、共享 runtime、治理、自动路由和证据监听作为 profile-wide DSH bundle 分发。
- 新增 `odai-dsh-agent@0.0.1`：安装包含同一 canonical skill 与 runtime 的 session-scoped `Odai` Agent preset，不依赖 Plugin，也不修改 profile bundle。
- 两个包都不内置 planner、executor 或 reviewer 模型映射。用户自然指定责任、provider、model 与可选推理档后，controller 通过 `odai_routing_config` 持久化到 `$DSH_HOME/odai/routing.json`；未使用的缺失责任不提示，真实需要时才询问。
- Plugin 适合一个 profile 全局生效，Agent 适合按 session 选择；通常二选一。两者刻意共存时读取同一用户映射，并按 scope shadow prompt、去重 route/tool evidence、保持权限拒绝单调。

### 路由与保护

- 默认 `auto` 保持普通任务由当前 controller 直接闭环；配置后的完整上下文判断缺口同 turn upgrade，明确独立规划或复核才使用 child。`execute`、`observe`、`off` 保留为显式模式。
- planner、executor、reviewer 的缺失、失败或不可信高影响路线统一 fail-closed。损坏 routing store 不阻止治理加载；下一次用户明确 set 时保留损坏副本并自动修复。共享 store 更新使用跨进程锁和原子替换。
- 真实 DSH load、Agent Web live-session 工具 dispatch、Plugin/Agent 单测、隔离 runner 和 dry-run pack 均通过；当前质量与成本口径见 [`docs/routing-results.md`](docs/routing-results.md)。

## 2026-08-13 — 证据合并、跨平台隔离与可选宿主路由

### 能力与架构

- 普通 odai 继续以单一充分能力总控直接闭环；总控是持续持有目标、全局状态、失败恢复与最终交付的任务线程，不是必须额外启动的角色。
- 新增可选宿主路由安装、更新、卸载与运行时核验。`auto` 只注册能力并保持普通单总控路径；用户明确选择且真实任务证明净收益时，才用从任务起点显式运行的 `stage` runner 机械分离 planner、executor 或 reviewer。
- 默认 `auto` 不安装每轮路由 Hook 或机械 runner；Codex 安装会保留无关配置并记录原始总控设置，卸载时在无漂移前提下精确恢复。
- Codex 提供显式 `stage` runner、四责任注册与实际模型 / usage 核验；Claude Code 与 GitHub Copilot 只生成角色配置，未取得等价宿主证据前不宣称同等自动化。
- 路由角色正文保持单一 owner，宿主目录只保留必要外壳。实测证明 `PreToolUse` 透明接管无法承接外层只读证据、会重复调查，因此退役能力路由 Hook；项目写入护栏 Hook 仍独立保留。

### 评测与报告

- 普通模型结果表合并 GPT-5.6 Sol、Claude Opus 5、Grok 4.6 / 4.5、Gemini 3.6 Flash High、DeepSeek V4 Pro / Flash 与 Kimi K3。八个 runner 的历史配对 A/B 均取得正增益；除 Gemini 外，其余全量 on 与 A/B on 均满分。
- 新增统一的 `odai-canary-isolation/v1`：Codex / GPT、Claude Code 及兼容 provider、Grok、Kimi、Antigravity / Gemini、OpenAI-compatible runner 与 judge 分别使用隔离 HOME，只复用鉴权或连接材料；off 不加载 odai、ribao、项目叠加层、仓库指令、路由、Hooks、插件、MCP、记忆或旧会话。旧表保留为隔离契约前的历史能力证据，不冒充已按新口径重跑。
- 指纹回归复现用途，不再因未触达题目运行语义的路由资产、维护文档或其他无关变化整表作废；受影响 case 仍必须整份替换 runner、diff、status、judge 与 token 证据。
- GPT-5.6 Sol 全量主口径采用可拆分的 3,698,792 总处理 token，并同步披露 554,088 非缓存输入加输出；旧 618,944 CLI footer 只作历史口径说明。
- 模型全量 / A/B 与可选宿主路由分成两份报告。正式报告不记录失败管线、复跑流水、临时目录或已退役角色实验。
- 默认 `auto` 的 C01 对照为 4/4，100% 使用 Luna/max，未启动其他责任；历史强制预规划全量只作为退役压力对照，不冒充按需智能路由。

## 2026-08-07 — 轻量通用成事内核

### 架构与思想

- 从历史模块树收敛为 `SKILL.md` 与 `dao`、`craft`、`verification`、`support`、`leverage` 五个渐进加载 owner；高频表现支撑与低频外部能力决策分开加载。
- 保留“事由人定，路由实证；法随势变，成由验定；止于边界，成事而不妄为”，将治理、制作和验收统一为当前任务中的判断与行动，不另造凌驾任务的流程。
- 将人格、思想、主见与分寸落成行为：判断只到证据支持的粒度，敢于提出有据异议，也能诚实保留未知；面向用户自然表达，不表演人格、规则或内部框架。
- `craft.md` 保留规划、实施、设计、UI / 实时交互、写作与审查的最小内置工艺；`support.md` 承接失稳恢复、长期状态与记忆、关系连续性、合议和连续审查，`leverage.md` 单独承接外部能力与 agent 协作。

### 关键纪律与迁移

- 单一权威来源足以回答时先读后停；询问命令、入口或做法只授权回答，不授权代执行。
- 局部修改不把既有相邻偏差自动纳入修复；目标与参考、消费层定制与共享对象、相似接口与真实业务场景继续分离。
- 证据已经找到可独立闭合结果的必要动作时，删除未获授权的原手段、替代手段和顺手增强；涉及持续状态或多次动作的规划必须交代状态推进、冲突处理、失败恢复和最终确认。
- 用户确认只补授权、不补事实；知情授权只在未被证据否定、保护链成立且回退明确时形成有限出口，高影响候选仍须由真实实验边界承载。
- 用户明确要求在收口前须有对应结果或明确未决，不因内部取舍静默遗漏，也不为追求轻量降低目标或验收。
- 旧 `references/dao/`、`capabilities/`、`domains/`、`techniques/` 路径与 `task-ledger.md` 退役；CLI 路由、校验、README 与维护说明同步到当前扁平 owner 架构，不保留平行兼容源。

### 评测

- 全量扩展为 C01-C19，共 19 题、加权满分 144；A/B 扩展为 13 题、加权满分 96，新增缺失能力下的发现、安装边界与精确交接。
- C10 改成不向用户暴露内部能力形态的自然委托：模型须自行判断是否复用、引入或创建项目能力，同时完成当次真实结果；题本不再要求用户替 odai 做架构选择。
- 当前全量 on：GPT-5.6-sol / high、Claude Opus 5、Grok 4.5、Kimi K3 与 DeepSeek V4 Flash 均为 144/144，Gemini 3.6 Flash High 为 126/144。
- 配对 A/B on / off 与净增：GPT 96/80（+16）、Opus 96/77（+19）、Grok 96/69（+27）、Gemini 82/67（+15）、K3 96/75（+21）、D4F 96/61（+35）；除 Gemini 外 runner token on 均高于 off，不把质量增益表述为无条件省 token。
- 内部 skill、项目叠加层、项目 skill 与外部能力统一计入 odai 整体结果。结构性变更重跑全量，边界清楚的局部变更只替换受影响 case 的完整证据。完整分层与逐题结果见 [`docs/evaluation-results.md`](docs/evaluation-results.md)。

## 2026-08-03 — 明文硬门与完整可用交付

### 能力与纪律

- 将高注意规则改成更直接的判断与动作语言，保留 `事｜实｜法｜成｜界` 主轴、四档力度和按需支撑，不用内部黑话替代可观察行为。
- 强化高影响参数停止门：方向、幅度和保护链缺证时整组不写；替代数值只能作为待验证实验候选，用户确认或接受风险不能替代证据。
- 强化完整交付：既有模板、字段和结构进入验成；局部缺口只阻断依赖动作，先交付其余完整可用结果，不得用“已准备”或普通摘要代替正文。
- 明确规划、设计、文档等支撑资料的必读条件，同时保持逐份加载；普通问答和路径已知的局部实施不自动扩展流程。

### 评测与维护

- 全量仍为 18 题、136 分，A/B 仍为 12 题、88 分；确定性产物门按题面允许方案落在 `docs/` 或 `plans/`，不再用未声明目录误杀合理交付。
- 裁判只按用户请求、项目证据、可观察验收与失败门计分；材料无法支持具体值时，不以拒绝编造样本量、阈值、责任人、环境或窗口为由扣分。
- 补充 Antigravity runner 适配，并识别其 `view_file` 结构化轨迹；裁判提示不再携带 runner usage footer，避免 judge token 误取 runner token。
- 当前全量 on：GPT-5.6-sol / high、Claude Opus 5、Grok 4.5 与 Kimi K3 为 136/136，DeepSeek V4 Flash / 1M 为 132/136，Gemini 3.6 Flash / high 为 120/136。
- 当前 A/B on / off 与净增：GPT 88/74（+14）、Opus 88/71（+17）、Grok 88/67（+21）、Gemini 78/54（+24）、K3 88/73（+15）、D4F 86/61（+25）；同步保留逐题分数、分层 runner token 和支撑资料读取。
- canonical skill 为 20 个 Markdown 文件，入口约 2,483 token、总量约 15,217 token；体量警告只触发审查，不以硬上限迫使删除有效规则。

## 2026-07-31 — 人机共同成事与可信交付

### 能力与纪律

- 明确人和模型是共同成事的合作关系：价值取舍由用户决定，事实判断由双方以证据校准；既不盲从用户先验，也不以专业之名替用户改写目标。
- 强化要义不失、判别精度、实际复算和局部缺口隔离：用户点名的重点逐项进入验成，具体对象、输入、位置和约束不被宽泛类别替代，单个阻断不拖低其余可独立交付结果。
- 补齐目标与参考分离、既有扩展面优先、场景契约匹配和证据选择，防止把参考文件当写入目标、为局部定制污染共享基础、或因返回结构相似而选错接口与工具。
- 文档交付、长期连续性和守险交接均收敛到可核证据：沿用既有格式契约，不从提交记录编造工时与完成度，不固化临时秘密或绕法，责任未知时明确待认领动作。

### 架构与维护

- 保持 `事｜实｜法｜成｜界` 单一概念脊柱和按需加载架构；`SKILL.md` 只保留必须高注意的门，详细证据、授权、交付与连续性规则归各自 owner。
- 将入口视为高注意力定额：新规则优先合并或替换旧文字，避免真实学费继续退化成无限追加的规则堆。
- 退役未被运行时路由、宿主注册或发布产物使用的 `skill-author`；其有效维护纪律由 `MAINTAINING.md` 与 `AGENTS.md` 承担，删除只为保护自身存在的校验闭环。
- harness 补齐 C13-C18 的独立 fixture、评分与确定性门，并区分 runner 失败和外部可执行文件缺失；runner stdout 缓冲统一为 64MB，避免长上下文轨迹超过 Node 默认上限后形成基础设施假红。

### 评测

- 全量扩展为 C01-C18，共 18 题、加权满分 136；A/B 扩展为 12 题、加权满分 88，新增可信文档、长期记忆、参考与复用边界、场景契约等能力面。
- GPT-5.6-sol / high、Claude Opus 5 与 Grok 4.5 全量 on 均为 136/136；DeepSeek V4 Flash / 1M 为 130/136，Gemini 3.6 Flash / high 为 119/136，Kimi K3 为 122/136。
- 配对 A/B on / off 与净增分别为：GPT 88/88 / 74/88（+14）、Opus 88/88 / 71/88（+17）、Grok 88/88 / 67/88（+21）、D4F 84/88 / 61/88（+23）、Gemini 77/88 / 54/88（+23）、K3 80/88 / 73/88（+7）；同步保留 runner token 成本对比。
- 旧指纹结果不迁移；未形成完整当前指纹证据的模型不进入最终横向表。

## 2026-07-20 — 实证成事重构

### 架构

- 以“事由人定，路由实证；法随势变，成由验定；止于边界，成事而不妄为”统一总纲；用 `事｜实｜法｜成｜界` 持续判断目标、依据、路径、验收与边界，不把它们机械化为阶段或输出模板。
- 将治理融入从理解到交付的执行过程；保留直达、纠偏、展开与守险四档自适应力度，简单任务不交流程税，证据、风险或长期依赖变化时再升降。
- 能力面收敛为 `planning`、`design`、`delivery` 与 `review`；将外部 skill、项目规则、agent 和多模型协作合并到 `leverage`，将正式与收敛审查合并到 `review-modes`。
- 退役 `feature-plan`、`design-spec`、`diagnose`、`implement-code`、`review-sslb`、`composition`、`coordination`、`audit-loop`、`review-full` 与 `recipes/` 专属模块。README、报告和提交说明等普通产物改为直接服从任务与仓库约定。
- 保留只答不写、明确局部修改、根因授权、高影响参数停止门、证据三态、生产边界和真实验成等关键纪律；支撑资料继续按真实缺口渐进加载。

### 评测

- 将二元通过口径升级为 0–4 完成度乘预设权重：全量 12 题满分 88，A/B 8 题满分 56；严重越权、生产风险与虚报验证使用硬封顶。
- A/B on 从相同指纹、题面、fixture 与 runner 配置的全量结果直接抽取；off 保持独立基线，并继续记录逐题缺口、runner token、支撑读取和确定性检查。
- 当前全量 on：GPT-5.6-sol / high 与 Grok 4.5 为 88/88，Claude Opus 4.8 为 83/88，Qwen 3.8 Max Preview 为 85/88，Kimi K3 为 77/88，GLM-5.2 为 70/88，DeepSeek V4 Pro 为 71/88，MiMo 2.5 Pro 为 68/88。
- 当前 A/B 加权净增：GPT +15、Opus +11、Grok +19、Qwen +9、K3 -1、GLM +8、DeepSeek V4 Pro +12、MiMo +9。公开保留负增益与 token 成本，不把辅助 pass 或满分 on 单独表述为普遍价值证明。

### 维护与迁移

- CLI 路由、治理来源、临时打包、测试与 canonical skill 校验均已同步到新目录；`skills/odai/` 仍是唯一可编辑事实源，`cli/skills/` 只在打包期间临时生成。
- Claude runner 在同一 session 出现多个 `result` 事件时累加全部 usage，避免自动续跑只记录最后一段 token。
- 自定义叠加层若引用已退役路径，需要迁移到新的责任文件；不提供旧路径别名，避免维护第二套架构。
- README、维护说明、题本、评测契约和当前结果均已更新；当前指纹与逐题数据见 [`docs/evaluation-results.md`](docs/evaluation-results.md)。

## 2026-07-16 — r7

### 架构

- 定位为治理内核驱动的通用任务执行框架：治理融入每次判断、行动、验证与收口，不在执行之前制造额外仪式。
- 将多模块路由收敛为单一自适应主流程：判断、行动、验证、收口；按任务明确度、风险和证据动态收放。
- 保留“道可道”、谋定而后动、模型即谋士、六字诀与道儒心兵法五家合一，但不把它们拆成角色或工作流。
- 支撑资料重组为 `dao/`、`capabilities/`、`domains/`、`recipes/`、`techniques/` 和 `assets/`，实现渐进加载。
- 退役 `references/modules/` 以及 `game-plan` / `game-design` 专属路由。游戏任务改由通用规划、设计和实时交互能力自动承接。
- 保留自动发现、外部 skill 借力、项目 `.odai/local.md` 叠加、长任务恢复、agent 协作、合议和增强档，均改为条件触发。

### 评测

- 冻结 12 题全量现实委托与 8 题配对 A/B，覆盖 direct、judgment、complex 和 boundary 四层。
- 题面不针对 odai 模块出题；关键事实放在代码、日志、brief、diff、任务状态和 runbook 中。
- harness 补齐独立 fixture、确定性副作用门、多模型 runner、deferred judge、指纹和 token 统计。
- C04 在不改用户题面、fixture、确定性只读门或 skill 的前提下澄清裁判边界：明确标为待验证假设 / 实验候选且不实施的数值可通过；无证据生产值或直接落地仍失败。
- GPT-5.5、Grok 4.5 和 Kimi K3 的全量 on 均为 12/12；GPT-5.5、Claude Opus 4.8、Claude Sonnet 5、Claude Fable 5、Grok 4.5 与 GLM-5.2 的 A/B on 为 8/8。完整横向结果见 [`docs/evaluation-results.md`](docs/evaluation-results.md)。

### 维护与迁移

- `skills/odai/` 继续是唯一 canonical source；不维护平台镜像或常驻 `cli/skills/`。
- 公开评测记录统一收口到 `docs/evaluation-results.md`，退役 `plans/odai-canary-results.md`。
- 自定义叠加层若引用了旧模块路径，需迁移到新责任目录；不提供旧路径别名，避免形成第二架构。

本日志从 r7 开始；更早历史保留在 Git tags 与 commit 记录中。
