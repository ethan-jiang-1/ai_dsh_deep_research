# 探针手册：什么时候用、怎么加、证据在哪

> 层：指南。探针住根 [probes/](../../probes/README.md)；本页是「是什么 / 何时用 / 怎么写 /
> 证据与边界」的单一入口。每支探针的触发、判据与不证明归它自己的头注，本页不复制。
>
> 探针**不是第六个评估面**。评估五面（L0–L4）仍以 [testing.md](../testing.md) 为准；
> 探针是 L1/L4 的证据工具——在真实边界上对单一机制做可重复实验。

## 1. 是什么

**探针 = 在真实入口上，用最小场景制造一个特定状态，读取类型化证据，给出通过/失败判定，
并留下可离线复判的现场。**

它补的是单测与 E2E 之间的**归因空白**：单测看不见真实边界，E2E 红了不知道坏在哪一层。

| 层 | 回答什么 | 真实度 | 典型证据 |
|---|---|---|---|
| 单元测试 | 纯逻辑/纯函数对不对 | 低 | 返回值、错误 |
| **探针** | 某个机制在真实边界上是否按合同工作 | 中—高（真实入口） | 事件、真实文件、DOM、进程状态 |
| 冒烟 | 装没装上、通不通 | 高 | 启动成功、挂载零失败 |
| E2E | 整条用户链路通不通 | 最高 | 最终状态、截图 |
| 回放/金样 | 行为是否与录制/金样一致 | 高 | 会话日志、期望输出 |

三条原则：

1. **验证世界，不信自报**：断言从真实文件、事件流、外部观察取；被测方的自述、模型的解释、
   日志里的散文都不算证据。
2. **一支探针只证明一个命题**：命题越多，红了越难归因，最后退化成迷你 E2E。
3. **绿灯必须能被证伪**：每支探针都要有负例、对照或自证；没见过它红的探针，不算守卫。

## 2. 什么时候用

动手前先答三个问题；三个都答得上，才值得写：

1. **最低可观察层是什么？** 能不能不进 E2E？
2. **我能在几秒/几分钟内用真实入口造出这个状态吗？**
3. **失败时我能拿到什么不可抵赖的类型化证据？**

答不上第 2 条：先想办法让状态可控（临时目录/临时 home、屏障、假外部、固定时钟）。
答不上第 3 条：先补日志/事件/证据，再谈探针。

**症状 → 先看哪支**（完整清单 = [索引](../../probes/INDEX.generated.md)）：

| 症状 | 先看 |
|---|---|
| 多角色研究复盘 / 技能漏载 / 抓取异常 / 编排与计数漂移 | [`run-trajectory`](../../probes/analyze/run-trajectory.ts)（`show`：一键展开 Lead→子会话树 + 5 类 Smells + `web.log` 关联） |
| 模型不按纪律/角色回话 | [`discipline-probe`](../../probes/behavior/discipline-probe.ts) |
| Producer（Analyst/Lead）忠实摘录、实体边界与综合限定退化 | [`producer-fidelity-probe`](../../probes/behavior/producer-fidelity-probe.ts)（含盲审抽检包；[Note](../../notes/implemented/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)） |
| 入口链/授权口径漂移 | [`entry-chain-probe`](../../probes/behavior/entry-chain-probe.ts) |
| Lead 不知道偏好库/条目 | [`method-library-probe`](../../probes/behavior/method-library-probe.ts) |
| 驾驶舱页签/点击/交互坏 | [`cdp-probe`](../../probes/browser/cdp-probe.ts) |
| 不满转接话术 | [`rerun-triage-probe`](../../probes/behavior/rerun-triage-probe.ts) |
| LLM 流异常、要归因 | [`llm-stream-tee`](../../probes/stream/llm-stream-tee.cjs)（仪器，先取证） |

### 2.1 诊断与取证路由（原生能力优先 → 域探针补位）

排障与复盘优先用 DSH 原生能力，不另造第二套日志系统或采集框架；只有深研多角色域反模式与跨会话归因走 `probes/analyze/`：

| 场景 / 症状 | DSH 原生能力（首选） | 本仓 `probes/analyze/` 补位 |
|---|---|---|
| 跑中查宿主模块状态（`fetch-fallback` / `defaults` / `method-library-tool` / `guards`） | 宿主日志 `$STATE_DIR/web.log`（或浏览器 DevTools Console），过滤 `[deep-research:<module>]`（默认 `ctx.logger` 留痕，已脱敏 URL query/userinfo）；启用 `--inspector` 时 `guards` 同步发布 `deep-research:guard` 命中遥测 | [`run-trajectory`](../../probes/analyze/run-trajectory.ts) `--web-log <path>` 按 run 时间窗关联切片 |
| 跑中查会话树 / 工具耗时 / RPC / 错误分布 / 实装插件清单（仅本机调试） | 临时启用官方 `--inspector` 三合一观测栈：`@deepseek-ai/dsh-experimental-inspector`（`sidebar.footer.action` + `/api/experimental-inspector/bootstrap`）、`@deepseek-ai/dsh-experimental-session-inspector`（`sidebarRightTabs.register` + `sidebar.right.pane.tab`）、`@deepseek-ai/dsh-experimental-client-ui-stats`（`conversation.view` 统计页签）与 `pluginInventory/list` / `--dump-config-schema`；仅绑定本机，勿长期开启或暴露非 loopback | 通过 `node tools/channel/run-driver.ts up --inspector`、`withExploratorySession({ inspector: true })` 或 [`live-incident`](../../probes/analyze/live-incident.ts) 自动拉取 `pluginInventory/list`（`inactiveEntries` / `brokenPresets`），无需手拼 YAML 或重复造面板 |
| 研究跑完一键体检与离线取证包（Lead + 全子会话成本、技能漏载、抓取乱码/假超时、任务未闭合、盘上计数漂移） | 原生 `/export` 或 `GET /api/session.export?sessionId=<id>&includeDescendants=true` 导出含全子会话的完整包（默认出厂 `deep-research` 禁用 `session-log-download`，`--inspector` 调试通道重开） | [`run-trajectory`](../../probes/analyze/run-trajectory.ts) `<bundle\|leadSessionId>` 或 `--dir <export-dir>`（`--json` 供脚本消费）；[`scene-capture`](../../probes/analyze/scene-capture.ts) `--export-zip` 顺手落盘 `session-export.zip` |
| 反查某 bundle 对应哪条会话、查在飞状态/挂起/模型重试风暴 | 原始日志 `sessions/<组>/<id>/session.v*.jsonl.zstd` | [`bundle-sessions`](../../probes/analyze/bundle-sessions.ts) → [`watch-run`](../../probes/analyze/watch-run.ts) / [`stream-diagnostics`](../../probes/analyze/stream-diagnostics.ts) / [`session-events`](../../probes/analyze/session-events.ts) |
| 上游 LLM SSE 流撕裂 / 原始报文取证 | `DSH_WEB_LOG` / provider 报错事件 | [`llm-stream-tee`](../../probes/stream/llm-stream-tee.cjs)（`NODE_OPTIONS` 预载仪器） |

`--inspector` 把观测栈的 `captureFetch` 设为 true，请求头（含 `Authorization` 与 `DEEPSEEK_API_KEY`）以明文进入本机调试日志。它只属于这一次调试通道：普通 `up` 不会静默复用开着抓包的实例，开着普通通道时再 `up --inspector` 也不会把 `inspector=1` 写进 `probe-cache.json`。换模式先等在飞回合结束，或显式 `up --rebuild`；活通道复用分支只按 `web.log` 的活端口重建，同 `STATE_DIR` 下 `--port` 不能绕开（规程见 [run-ops.md §0.1](./run-ops.md)）。

**不要用探针做的事**：纯函数/纯逻辑 → 单测；装配/安装 → 冒烟；完整用户旅程 → E2E；
内容质量/文风 → L4 或人读。

## 3. 目录与索引

```
probes/
  README.md              ← 门户：规则 + 指针，不手枚举
  INDEX.generated.md     ← 生成物：按域分组，列一句话/档位/触发/状态
  _index.ts             ← --write / --check
  behavior/              ← 真模型行为（完整清单见 INDEX.generated.md）
  browser/               ← 真浏览器交互：cdp-probe
  analyze/               ← run 现场、取证投影与离线汇总对比（含 eval-compare；只读，不判裁决）
  stream/                ← 流取证仪器：llm-stream-tee（不判 PASS/FAIL）
```

- **域 = 第一级子目录**：域是一组共享 harness、共享证据来源、共享失败模式的机制；域内平铺
  `<mechanism>-probe.ts`，不按 unit/integration 分。四个域 = 真模型行为 / 真浏览器 / analyze 只读取证 /
  流取证仪器；新域先问「它和现有域共享 harness 吗」，没有就新建。
- **两类件**：`behavior/` `browser/` 是**探针**（给 PASS/FAIL）；`analyze/` 是**取证件**（只读投影，
  不判裁决——红了只让人来看）；`stream/` 是预载仪器。面归属 = [policy.md](../policy.md)。
- **头注是唯一事实源**；索引只投影（一句话/档位/何时跑/状态），不复制判据与不证明全文。
- 索引与目录不一致 = 红。重生成：`node probes/_index.ts --write`；校验：`--check`。
- **勿手改** `INDEX.generated.md`；新增/改名/删除探针必须重生成。
- 探针之间不互相 import（可以 import `checks/lib/` 的纯函数）；共享纯函数放 `checks/lib/`（如 `probe-index.ts`、
  `probe-send-target.ts`），真实驱动放 `checks/lib/` 的 driver 面。

## 4. 头注协议

前 16 行内必须有必填六字段（`为什么存在` 推荐）：

```js
// 探针：<name>
// 状态：常驻 | 已耗（YYYY-MM-DD 原因/复跑条件）
// 一句话：<证明的那一个命题>
// 何时跑：<具体触发条件>
// 档位：真模型（REAL_MODEL）| 连已起 GUI | 活进程仪器
// 判据：C1 …；C2 …
// 不证明：<故意不覆盖什么>
// 为什么存在：<推荐；事故/担忧/歧义>
```

- `何时跑` 越具体越好：改了什么、什么时候必须重跑。
- `不证明` 不是免责声明，是防止别人把绿读大；没有它，探针会变成新的假绿来源。
- `档位` 申报凭据与调用模式：真模型档必须登记在
  [smoke-contract](../../tests/checks/shared/smoke-contract.test.ts) 的 `REAL_MODEL` 闭集。
- `analyze/` 的取证件用同一协议，`判据` 写「不适用（show：不判 PASS/FAIL）」，`不证明` 写清它只投影
  日志里已有的事实。
- 端口：每个脚本独占固定端口（`checks/AGENTS §端口与临时路径自持有`），由 `port-exclusive`
  门禁把守；不要改成 `--port 0`。

## 5. 新增一支（四步）

1. **先红**：改坏夹具、去掉保护或加负例，证明判据真的会红；还原后绿。只交付绿 = 不知道它会不会咬人。
   取证件（`analyze/`）没有裁决可红：验证 = 输出与盘上事实一致（同一输入两次同结果、缺件如实报）。
2. **隔离/端口**：会建会话的探针用 [`e2e-sandbox.ts`](../../checks/lib/harness/e2e-sandbox.ts)（`runtime/smoke-workspace/e2e-*`；dev home 只读 seed；成功自清、失败/`--keep` 留现场）；端口独占；拒绝碰日用 home——**不要**把 `runtime/harness-home` 当 DSH_HOME 直接 boot（测试会话会进 GUI「未分组」）。
   **工作区夹具**：D40 后包不再播种 workspace 种子，`scaffold.mjs` 也已移除；探针用
   空工作区或自建 bundle，不要引用已删除的 pack 种子。零工具 prompt 可避免 read/bash 审批把
   探针挂起；此时模型答「未核实」是诚实态，判据应接受它、只拦编造。
3. **证据落盘**：`runtime/smoke-workspace/<probe>-<timestamp>/`；verdict + 原始日志/页面文本/截图；
   离线拿同一份证据重跑判据仍得同样结论。只有要冻结成金样才进 `snapshots/`。
4. **登记**：补头注六字段 → `node probes/_index.ts --write` → `pnpm verify` 绿；
   `probe-registry` 门查头注、索引字节一致与 `probes/README` 链接。

**前置自检**：真模型/浏览器档先 `source tools/env.sh`；探针只认**开发 home**（默认
`runtime/harness-home`，或 `DSH_DEV_HOME` 指定的隔离实例）。ambient `DSH_HOME=~/.dsh` 是日用
平台 home，不是 dev home → exit 2 自拒，不 boot；否则会 boot 到平台 home 再以 exit 1 崩，
把「未跑」冒充成「红」。

退出码：`0` 全绿 / `1` 断言红 / `2` 前置缺席（未跑）。`SKIP ≠ PASS`；未跑 ≠ 通过。
重试只许在真模型/浏览器等外部边界，且带理由；确定性检查加重试 = 掩盖竞态。

### 5.1 多轮试验统计与三元组防退化口径（`--runs`）

真模型行为探针支持 `--runs <k>` 与 `--json <path>`（共享框架见
[probe-runs.ts](../../checks/lib/probes/probe-runs.ts)、
[eval-stats.ts](../../checks/lib/probes/eval-stats.ts)）：

1. **多轮而非单跑结论**：真模型回归判定建议 `--runs 3` 以上；框架按真实试验结果（`trials`）计算无偏组合 `pass@k` 与 `pass^k`（U-statistic 闭式）及 Wilson `95%` 置信区间，**禁止用布尔假冒数值（`bool` 注入算术）或省略方差**。
2. **版本三元组锁定**：每份评测汇总必须写明可比基线三元组 `(model_snapshot_id, pack_git_sha, eval_set_sha)`；任一字段缺失 fail-closed，三元组任一项变化时不跨版混算均值。
3. **条件负翻转率（NFR）锁分母**：前后版本对比调用 `computeConditionalNfr` 时，只允许按 `case_id` 对齐并锁定**旧版通过题集基数 `M_old`** 作分母；`M_old = 0` 或 `case_id` 失配一律 fail-closed，绝不扩大分母稀释退化率。
4. **附带损伤 `Mb = 0` 与一次成型拆解**：含写/工具链探针（如 `wave-execution-probe`）调用
   [collateral-check.ts](../../checks/lib/probes/collateral-check.ts) 校验目标外工作区文件未遭意外修改或删损（结合 `dsh-workspace-changes` 日志对账，要求 `Mb = 0` 且通过正/负自检）；
   [first-attempt.ts](../../checks/lib/analyze/first-attempt.ts) 在轨迹投影中把「首次一次成型」与「guard 拦截后重写 / URL 重试才绿」拆列，防止重修掩盖真实一次通过率。
5. **行为样本基线**：开放式/主轴编码沉淀的脱敏多类失效题集与 `dsh-llm-replay` 回归录屏维护于
   [agent-eval 语料](../../tests/fixtures/agent-eval/cases.json)（与 `rerun-triage-probe` 一样严禁题干泄漏判定细则或加分关键词；题库结构由 `agent-eval.spec.ts` 校验）。语料的 `execution` 字段显式区分 14 条确定性 `in_process`（含 `cap-01`/`cap-02` 离线证据审计回归）、2 条真模型 `probe` 入口与 8 条未执行的 `headroom`；L4 概率门以 Critic 校准探针（`--runs 3`、Youden-J 阈值）为准。
6. **`explain-the-number` 噪底与归因口径**：多轮探针汇报不得只报裸均值或单次通过率，必须同时展示 `probe-runs.ts` 产出的 `explain:` 行——**离散度 `spread`**（逐轮通过/失败索引）、**统计噪底 `noiseFloor`**（Wilson 95% 区间宽度与单次步长）、**首要失分因 `limiter`**（Top-N 归一归因）以及 `err`/`skip` 计数（`SKIP ≠ PASS` 强压 `allPassed=false`）。对比前后版本通过率一律走 `compareRatesWithNoiseFloor`（闭式 Newcombe-Wilson 95% 两比例差值 CI）：区间跨 0（如 `2/3 → 3/3`）必须判 `INCONCLUSIVE`，禁止将噪底波动包装为改进。
7. **防考场污染与自动化 Transcript 核真**：全部 8 支 `probes/behavior/*.ts` 均开启 `e2e-sandbox` 的 `neutralWorkspace: true`（工作区独立落于 `os.tmpdir()/work-<8hex>`，物理脱离仓根 `.git` 且全路径零考场词）；其中 7/8 支（pack/entry 行为探针）接入 [transcript-audit.ts](../../checks/lib/probes/transcript-audit.ts) 核真必读文件/必载技能（须 `isError === false`）与禁区偷窥/越界/禁工具（企图即红，含 `~/` 展开与 `multiedit` 逐路径检查）并接入 `probe-runs.ts`（含纯 fs `pack_content_sha`）与 `overlay-freshness` 预检；`mcp-sdk-e2e-probe.ts` 独立测试外部 MCP SDK 面。

### 5.2 三轨消融与非劣效对拍协议（C0 / C1 / C2）

（决策依据 = [三面散文卫生与评测真尺子 Note](../../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)。）

向 `presets/*/skills/`、`persona` 或 `content/manual.md` 新增、重写或删减 **≥5 行行为纪律条款** 时，按成本最低的有效轨道执行，禁用 `--runs 3` 优效死锁配方（双侧 NW95 下 `1/3 → 3/3` 为 `[-5.9%, +93.9%] = INCONCLUSIVE`）：

- **C0 · 机械等价（keyless，0 模型费）**：把散文约束迁入 `src/guards/` 或窄工具时，走进程内契约单测 + `snapshot-replay`；无需跑真模型。
- **C1 · 多题探针逐题配对**：在 `critic-calibration`（24 题）/ `discipline`（6 场景）上，按 `case_id` 合并前后两臂，经 `computeConditionalNfr` 锁定基线通过数 `M_old`（默认 0 负翻转）。
- **C2 · 单场景增删非劣效 / 优效对拍**：
  1. **锁基线**：在改动前跑 `node probes/behavior/<name>.ts --runs <n> --json runtime/smoke-workspace/ablation-base.json`（非劣效最小样本：`δ=0.20` 须 `n >= 11`、`δ=0.25` 须 `n >= 9`；`n=10, δ=0.20` 连 `10/10 → 10/10` 都因离散陷阱判 `UNDERPOWERED`）。
  2. **施加单因子改动**：在同一 `model_snapshot_id` 与 `eval_set_sha`、不同 `pack_content_sha` 下重跑并落 `ablation-cand.json`。
  3. **CLI 裁决**：跑 `node probes/analyze/eval-compare.ts --base runtime/smoke-workspace/ablation-base.json --cand runtime/smoke-workspace/ablation-cand.json --mode non-inferiority --margin 0.20`（增效检验用 `--mode superiority`），并确认过触发负控零误触发与 `transcript-audit` 全绿。
  4. **淘汰条件**：若结果 `REGRESSED` / `INCONCLUSIVE` / `UNDERPOWERED` 或负控误触发，**禁止合入该散文条款**——改用结构化护栏/窄工具替代或直接舍弃。

## 6. 生命周期

- `状态：常驻` = 现在仍应该跑；触发见 `何时跑`。
- `状态：已耗（YYYY-MM-DD 原因/复跑条件）` = 一次性迁移/实验已完成；保留文件作历史，
  不再默认跑。**不要静默删除**——删除会让「当时为什么这么做」一起消失。
- 一次性实验**不进** `probes/`：留 `_backlog` / `notes`；同一个不确定性**复现第二次**才升格为
  入库探针。
- 已耗探针仍进索引（状态列可见）；门禁不要求删。

## 7. 覆盖地图

目录就是覆盖地图。某个失败面很薄/空白时，先问「是还没坏过，还是没人看」。

| 失败面 | 现有探针 | 备注 |
|---|---|---|
| 入口/授权/开发环路由 | `entry-chain-probe` | 真模型；词面 + 原文留档 |
| 纪律行为（A2/B1/收活/计划卡） | `discipline-probe` | 真模型；语义仍需人读 |
| 偏好库可发现性 | `method-library-probe` | 真模型；BUG-042 判据 |
| 项目研究默认（D50） | `defaults-probe` | 真模型；默认块可发现性/回读 |
| wave 执行链 | `wave-execution-probe` | 真模型；lens-fanout 单 cell 链 |
| 不满转接 | `rerun-triage-probe` | 真模型；五条行为 |
| Critic 核查校准（TPR/TNR/异源） | `critic-calibration-probe` | 真模型；埋雷校准集 + `--baseline` 防抵消 |
| 驾驶舱交互/页签/发送 | `cdp-probe` | 连已起 GUI；`--ask` 按会话档 |
| run 现场（状态/会话/交付投影） | `analyze/` 域（watch-run / session-events / run-dashboard / bundle-sessions / live-incident / scene-capture / run-trajectory …） | 只读取证，不判裁决；`live-incident` 自动采集脱敏 `startup-*.log`、在控制面活跃时探测 `pluginInventory/list`（`inactiveEntries` / `brokenPresets`）并产出顶层确定性 `summary`（仅传 `--home` 未传 `--state` 时 `stateScoped=false` 独立隔离、不串台读默认 `runtime/smoke-workspace`，不存在 `--home` 必 `exit 2`）；`scene-capture --export-zip` 调用 `GET /api/session.export?sessionId=<id>&includeDescendants=true` 落盘 `session-export.zip`；`run-trajectory --markdown` 复用原生 `formatSessionMarkdown`；需要深挖实时 RPC/HTTP 时用 `node tools/channel/run-driver.ts up --inspector`（opt-in 挂载 DSH 0.3.0 Inspector 三合一观测栈并触发 `guards` 的 `deep-research:guard` 命中遥测，默认关）；临时真浏览器探索直接用 [exploratory-session.ts](../../checks/lib/harness/exploratory-session.ts) 的 `withExploratorySession({ allowMutableLocale, inspector, ignoreExpectedNonGit404 })`（≤30 行脚本即可完成隔离启停、动态切语种/主题、四重绊线审计与 `finally` 资源回收） |
| LLM 流取证 | `llm-stream-tee` | 仪器；不判 PASS/FAIL |
| 并发/竞态、重启恢复、安装组合 | —（暂无专用探针） | 现有证据 = L1/L2 / client-load / 真 run；补探针时优先考虑 |

新 bug 落在哪个失败面，先补哪一面的探针。

### 7.1 类型地图（选型用）

类型按「证明什么」分，不按技术栈分。本仓当前覆盖在右列；空白不等于缺口——先问这个机制会不会坏。
**「暂无」= 没有专用探针，不等于没有证据**；现有证据（L1/L2、client-load、run-gates、真 run）见 §7 的表。

| 类型 | 回答什么 | 典型场景 | 本仓当前 |
|---|---|---|---|
| 机制/状态机 | 状态迁移、终态、幂等 | 取消、重试、恢复 | 暂无 |
| 契约/边界 | 请求/响应/错误/超时 | RPC、文件 CAS、provider | 暂无 |
| 并发/竞态 | 交错时一胜一拒、零静默互踩 | 双写、认领 | 暂无 |
| 故障注入/恢复 | 取消、SIGTERM、重启后收敛 | 通道重启、流断开 | 暂无 |
| 组合/挂载 | 真宿主真加载了吗 | preset 挂载、client 装配 | L1/L2 smoke（不是探针） |
| 视觉/渲染 | 看得见、会更新、不挤爆 | 页签、面板 | `browser/` |
| 会话/上下文 | 注入/时间/预算/HITL 是否按规则 | 时钟、签字、停点 | `behavior/`（部分） |
| 行为/决策 | 规则/纪律在真模型下被遵守 | 纪律、转接、偏好 | `behavior/` |
| 审计/盘点 | 真盘面/日志符合规则 | 质量环、交付盘点 | run-gates（不是探针） |
| 回放/评估 | 录制行为可复现 | 会话回放 | snapshot-replay（不是探针） |

## 8. 边界

- 探针不替代 E2E，也不替代完整 run；它证「某一层」。
- 真模型探针只证一次行为，不证长尾说法不误判；结果要人读留档。
- 真模型/浏览器档成本高，不进 CI；`何时跑` 是唯一的重跑合同。
- 探针是开发资产：不进发布包；证据默认 `runtime/`（可清），冻结证据才进 `snapshots/`。
- 外部借镜（company 的 `probes/`、`/tmp` playbook）已按本仓约束改造：不搬 68 支/四域名/
  65 道门/`--port 0`；详见 [probe-surfacing Note](../../notes/archived/testing/2026-11-10-probe-surfacing.md)。

## 9. 相关工作流

- 开发环任务路由：`docs/guides/dev-loop.md` §2（「查/加探针」行）。
- 复现间歇缺陷：`../../.agents/skills/reproducing-a-failure/SKILL.md` §2 透明 fetch tee。
- 门禁写法：`../../.agents/skills/writing-a-gate/SKILL.md`。
- 验收合同：[docs/testing.md](../testing.md)（五面；探针不是第六面）。
