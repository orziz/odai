# 可选工作区编排

宿主提供已授权的任务、执行工具和验收方法。模块只依赖 Node.js 内置库，不启动服务，不安装工具。原来的目标字符串生成入口已移除，调用方改传任务 DAG 和宿主回调。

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

将 `stage: boardStage({key, call: (op,args) => hub.call(sid,op,args)})` 传给 runFlow，boardStage 从 flow.mjs 导入。它把上游引用转换为任务板编号，为宿主执行保留租约，验证和可选审查通过后才提交并放行。已完成阶段复用编号，不重复执行，result 不重新载入。失败释放租约，未决任务先对账。worktree 只透传隔离要求，实际创建、合并和清理由宿主或任务板负责。

跨宿主异步派单使用 dispatch 的 crossagents 分支。post 只证明任务已发布，不能把它当作 execute 的完成证据。
