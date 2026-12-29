---
name: adding-a-test-asset
description: Use when adding a spec, check, smoke, probe, snapshot scenario, or fixture to this repo and you must decide which layer it belongs in, when an existing E2E discovery should sink into a cheaper asset, when choosing evidence for a change (which face proves it), and when a new test needs a negative control before it counts — covering the decision procedure, the five-step evidence ladder, the per-plugin-type step matrix, and the pruning/review questions.
---

# 加测试资产：选层、取证、反证

本技能是 **guidance，不是 checklist**：按实际改动面选动作，完成判据在各步末。
它是本仓对 DSH 测试教义的**选择程序**载体——判据本身不在这里（这里是判断，不是合同）。

## 先读 owner（不要在本技能里找判据）

| 要回答什么 | 读哪里 |
|---|---|
| 五个评估面、失败类 C1–C12、三环四账五关 | [docs/testing.md](../../../docs/testing.md) |
| 命名即车道（后缀 = 档位）、放哪个目录 | [tests/AGENTS.md](../../../tests/AGENTS.md) · [checks/AGENTS.md](../../../checks/AGENTS.md) |
| DSH 原生武器库 W1–W5（零新依赖） | [testing.md §DSH 原生测试武器库](../../../docs/testing.md#dsh-native-test-weapons) |
| E2E 只作雷达、下沉即退役 | [testing.md §2.4](../../../docs/testing.md#e2e-radar-charter) |
| 具体门禁怎么写、案例怎么加 | [writing-a-gate](../writing-a-gate/SKILL.md) |
| 加角色 / 改轨道 / 改文案 / 换 pin | 同目录 `adding-a-research-role` · `changing-node-topology` · `changing-ui-copy` · `bumping-vendor-pin` |

## 一、五步决策（每次加资产都走）

1. **列失败类**：这次改动可能破坏什么？静默接受验证码不算（C1）、消费者遗忘（C2）、双份事实漂移（C3）、
   边界解析（C4）、状态竞态（C5）、路径安全（C6）、假绿（C7）、假红（C8）、夹具漂移（C9）、安装/发布/浏览器/模型（C10）。
2. **选最低可见层**：能在纯函数层看见的失败类，不许上进程/浏览器/模型。
   问一句"为什么不是更低一层"——答不上来就是分布错了。
3. **写能力期望**（不是从实现反推）：期望来自产品承诺、DSH 上游合同或独立计算。
   **可自动生成的目录不能自动决定实现应该提供什么**——否则实现误删能力时派生期望也跟着缩。
4. **证明它会红**：同 diff 注入目标回归 → 看到该断言红 → 还原 → 绿。抓不到 = 这条不算证据。
5. **验世界 + 记账**：断言重读文件 / 重跑命令 / 外部事件，不信"工具返回成功"；
   在 [docs/testing.md](../../../docs/testing.md) 对应面登记，未覆盖的显式写「显式未覆盖」。

**隔离纪律**：新增会 `session/create` 或写 run bundle 的 smoke/probe/录制器必须用
[e2e-sandbox.ts](../../../checks/lib/harness/e2e-sandbox.ts)（`runtime/smoke-workspace/e2e-*`；
成功自清、失败/`--keep` 留现场），否则 [e2e-sandbox-isolation 守卫](../../../tests/checks/test-infra/e2e-sandbox-isolation.test.ts) 会红；
测试会话/home 不进持久 dev home，测试 run bundle 不进 `research-workspace/`。

## 二、五台阶：按"改的是什么"选台阶

台阶**不是新的测试层**：1–3 落在 `pnpm test` 进程内，4 落在真 Loader / 真产物冒烟，5 落在快照车道。
一个 `*.spec.ts` / `*.spec.tsx` 可以同时覆盖前三阶。

| 台阶 | 抓什么失败 | 本仓载体 | 反例（做了但不算） |
|---|---|---|---|
| ① 导出形态 | `export default` 混入让 Loader 丢掉整个命名空间 | [export-shape.vendor.spec](../../../tests/vendor/export-shape.vendor.spec.ts) · [pack 静态守卫](../../../tests/pack/contract/export-shape.spec.ts) | 只测 `apply` 的行为 |
| ② 行为 / 谓词 | 逻辑、边界、错误路径、事件顺序 | `tests/<domain>/*.spec.ts`；挂**真**依赖服务，只 stand-in 最外层（模型 adapter / 网络 / 时钟） | mock 掉全部依赖，只证明"桥能过字节" |
| ③ 注册生命周期 | dispose 后贡献残留、服务 built-in 被误删 | [method-library-tool-hmr](../../../tests/pack/contract/method-library-tool-hmr.spec.ts) · [host-projection-plugin](../../../tests/pack/contract/host-projection-plugin.spec.ts) · [guards-concurrency-and-lifecycle](../../../tests/pack/guards/guards-concurrency-and-lifecycle.spec.ts) | 只测 register，不测 dispose |
| ④ 真实组合 | 真 Loader / 真 YAML / 真产物下不工作 | 进程内：[loader-composition.vendor.spec](../../../tests/vendor/loader-composition.vendor.spec.ts) · 组合树：[bundle-composition.vendor.spec](../../../tests/vendor/bundle-composition.vendor.spec.ts) · 发布产物：`checks/smoke/*.entry.ts` | 手搭 `ctx.plugin(...)` 当作组装证据 |
| ⑤ 组装转录 | 模型可见 schema / prompt / 工具结果漂移 | [snapshots/replay/](../../../snapshots/README.md) + `snapshot-replay.entry` | 用单测断言字符串常量；refresh 不看 diff |

## 三、按对象类型选必选台阶

| 对象 | 必选 | 增补 |
|---|---|---|
| 工具插件（tool） | ①②③④⑤ | schema 拒绝路径；e2e 验外部世界（文件/日志） |
| 服务 / registry 插件 | ①②③ | 贡献可撤销；多实现时加 cap 矩阵 |
| guard 插件 | ①②③④ | **"不触发"负例矩阵**（透传 / 恢复 / 保留），竞态两序各一例 |
| provider / adapter | ①②④ | mock server 故障注入 + with-key e2e 成对 |
| client UI 插件 | ①②③ | 组件 spec（jsdom）+ 真浏览器几何（仅 CSS 几何）+ i18n 静态门 |
| bundle / 组合层 | ①④ | 真 profile boot；`verify-cordis-config` 类静态门 |
| 纯判据 / 折算 | ② | 不变量 + 变异矩阵（缺 / 空 / 非法 / 互斥 / 旧形态） |

**本仓的硬边界**：`tests/` 是零网络/零子进程/零 fetch 闭包的 keyless 层，`layering` 守卫按**import 闭包**判。
导入被测对象会把 `fetch` / `node:net` 拉进来时，证据**搬去 owning 车道**而不是放宽守卫
（范本：`fetch-fallback` 的 HMR 面住在 [checks/smoke/fetch-fallback.e2e](../../../checks/smoke/fetch-fallback.e2e.ts)，
文件头写清为什么不能进 `tests/`）。

## 四、负控不是"应该会红"

- 机械可判 → 注入回归，看到红，还原，把**原始输出**写进文件头的「负例留证」块（随测试文件自带，不另设中央台账）。
- 守卫具体事故（标题带 `BUG-nnn`）→ 保持 `test('...BUG-nnn...')` 标题可追溯与负控注释（Wave 1 已退役 `guard-ledger` / `asset-ledger`）。
- 严格 TS 收口：新测试件**必须零类型诊断**（[tsconfig.tests.json](../../../tsconfig.tests.json) / [tsconfig.tests.client.json](../../../tsconfig.tests.client.json)）。
- **双编辑抗脆标尺**：一条合格行为测试须同时满足「改坏行为必红」与「等价内部重构不红」——测可观测输入/输出、DOM 语义与协议结果，禁止用 `readFileSync` 源码/CSS 正则锁死私有 state 名、内部变量或样式块字面文本。

## 五、分布自检与评审追问

写完之后问五句（DSH 分布自检）：

1. 绝大多数用例在便宜层吗？昂贵层占了一半就先问"这些失败类便宜层真的看不见吗"。
2. 每条 e2e / 浏览器 / 快照用例能用一句话说出"便宜层为什么看不见它"吗？说不出就降层。
3. 每个模型可见面（工具、prompt 注入、投影事件）都有金样或快照吗？
4. 新加的豁免 / 底座有没有理由、影响面与**移除条件**？无移除条件的豁免就是隐性空洞。
5. 手动档（真模型 / 浏览器 / dev-only）不在 required 里吗？每个 skip 都可见吗？

评审时追问（对方交付时要能答）：

- 账本里每条证据的负控记录在哪？"应该会红"不算。
- 最贵的那条证据为什么不能降一层？
- 有没有一条模型可见变更没有金样或快照？
- CI 里有没有"跳过即通过"的路径？

## 六、加资源 / 异步测试时

设计层面（拓扑、原子分配、全局态收容、超时预算、等待显式状态、释放到静默、反 flake-masking）
= [references/reliability.md](references/reliability.md)——**加持有端口/子进程/临时目录/全局态/异步 teardown 的测试前先读它**。
