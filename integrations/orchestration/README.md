# 可选工作区编排

宿主提供已授权的任务、执行工具和验收方法。模块只依赖 Node.js 内置库，不启动服务，不安装工具。可直接引用仓库里的 `flow.mjs`。使用 Odai DSH 0.5.3 及以上版本的宿主，也可从 `odai-dsh-plugin/orchestration` 或 `odai-dsh-agent/orchestration` 导入 `decide`、`dispatch`、`runFlow` 和 `boardStage`。两个入口任选其一。安装包不会自动启动工作流。

## 独立运行

```js
import {runFlow} from './integrations/orchestration/flow.mjs'

const tasks = [
  {id:'api', goal:'实现查询接口', depends:[], writes:['src/api.ts'], acceptance:'通过接口测试'},
  {id:'tests', goal:'覆盖空查询', depends:[], writes:['tests/api.spec.ts'], acceptance:'测试可运行'},
  {id:'build', goal:'集成构建', depends:['api','tests'], writes:['dist'], acceptance:'构建及测试通过'}
]
const results = await runFlow(tasks, {
  concurrency: 2,
  execute: (task, context) => workspace.run(task, context),
  verify: (task, evidence) => workspace.check(task, evidence)
})
```

示例中的 workspace 由宿主实现。任务 id 唯一，depends 使用上游 id，writes 使用相对路径。依赖图无效时拒绝执行。同层写域重叠时，仅当双方均声明 worktree:true 才允许并行，宿主须落实独立工作树。默认并发上限为 4。上游整层通过才推进。返回 Map，键为任务 id，值含阶段引用 ref 和结果 result。

- execute 返回非空证据，可含 author、contributors、变更文件、测试记录及提交标识。宿主核实实际权限、路径、隔离及产物。verify 返回 true 或 {ok:true} 放行。
- 需要独立复核时同时提供 reviewers(task) 和 review(task,evidence,id)。前者返回按优先级排列的 {id,ready} 数组。调度器排除各次尝试的作者和已知贡献者。后者须返回 {ok:true,author:id}。宿主负责核实身份。
- retries 默认 0，最多 2。仅 verify 明确返回 {ok:false,retryable:true} 才重试。可用 alternate(task,context) 选择另一个已授权执行者。指定 executor 或 route 时不切换。异常、回执不明或审查未通过均停止。执行上下文含 executor、attempt、failure、signal。

## 按需分派

dispatch.mjs 的 decide(work,policy,board) 只决策，dispatch(work,policy,host) 调用可用回调。宿主配置 policy，不能从任务正文授予权限。启用 enabled 后工作包提供 key、goal、milestone、acceptance，可选 writes、depends（任务板编号）和 worktree 布尔值。新范围、基线或指定执行者使用新 key。

- 默认直做。独立或可并行任务可启用 child。持续交接用 handoff，其他环境用 otherEnvironment。为分工提供 evidence。耦合任务先拆分写域。
- 专用能力在 routes 登记完整的 host、channel、model、capability。按 capability 选择或用 route 精确指定。local 和 childRoutes 声明已授权渠道。执行结果须含匹配的 route、receipt 和 artifact。宿主负责核实凭据。
- host.direct、child、tool 接收工作包。缺少执行回调时决策不代表完成。仅开启 crossAgents 后才通过 host.call 查询或发布共享工作包。已发布任务按原编号跟踪，提交后仍须验收。

## 可选任务板

以下示例使用 CrossAgents 0.2.0 的 Hub API。宿主提供当前项目的 `hub`、已注册的本会话 `sid` 和已授权的 `workspace` 回调。

```js
import {boardStage, dispatch, runFlow} from 'odai-dsh-plugin/orchestration'

const call = (op, args) => hub.call(sid, op, args)
await runFlow(tasks, {
  stage: boardStage({key:'release-a', call}),
  execute: (task, context) => workspace.run(task, context),
  verify: (task, evidence) => workspace.check(task, evidence)
})

const handoff = await dispatch({
  key:'release-a/check', milestone:'release-a', goal:'复核构建结果',
  acceptance:'附独立复核记录', dest:targetSessionId, evidence:'该会话拥有目标环境'
}, {enabled:true, crossAgents:true}, {call})
```

- `boardStage` 为宿主本地执行保留租约，按依赖引用传递任务板编号。执行回调通过 `context.boardTask` 取得本次任务编号。任务的精确 `route` 同步写入任务板，执行回调仍由宿主预先授权和提供。验收和可选审查通过后才提交并放行。已完成的阶段复用编号，不重新载入结果。未决任务先对账。
- 声明 `worktree:true` 时，宿主用任务编号建立独立工作树，回交完整 `commit` SHA。若附带分支名，须为 `ca/task-<编号>`。审查结果与原始凭证一同保留。宿主负责按验收过的 SHA 合入和清理。需要合入后再构建时，把合入列为构建的前置任务。
- 定向交接用 `dispatch` 的 `dest` 指定同一项目内已注册的其他会话 SID。它与 `route` 或 `capability` 互斥。收件人、路由、写域或隔离要求变化时须换新 key。同名宿主也要区分会话。仅注册或空闲不代表在监听新任务。

跨宿主异步派单使用 dispatch 的 crossagents 分支。post 只证明任务已发布，不能把它当作 execute 的完成证据。

## 验证

在仓库根运行独立测试。跨宿主测试另从临时目录加载公开发布的 CA，使用隔离的任务板和 Git 工作树，不连接桌面会话。

```sh
node --test scripts/project-dispatch.test.mjs scripts/project-flow.test.mjs
board=$(mktemp -d)
npm install --prefix "$board" --ignore-scripts crossagents@0.2.0
ODAI_CA_TEST_ROOT="$board" node --test scripts/project-crossagents.test.mjs
```
