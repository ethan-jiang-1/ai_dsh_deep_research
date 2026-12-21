---
topic: 2026-12-21 classics 第二轮探索第一轮 charter 计划
intent: 把 classics-dynamic / classics-craft 两份手册的可用方法落成 10 条可证伪 charter，在 2026-12-20 批修复后的全绿 HEAD 上找下一批 P0/P1，并冻结本轮预算与停止条件
---

# 第一轮 charter 计划（classics-round2）

## 0. 起点（冻结）

- 代码版本：`ccdcf20a test(quality): land classics-batch prevention assets`（工作树干净）。
- 基线：`pnpm test` 401 files / 3125 tests 全绿（33.3s）；`verify` 未改仓，不重跑全量。
- 已知上一轮：BUG-856–888（33 张，11 P0 + 22 P1）已全部修复归档；复盘见
  `_backlog/_archived/research/classics-batch-retro/`。本轮不重报已修形态。
- 本轮目标：≥20 张 P0/P1（真缺陷、可复现、根因已证或高度确证），**只报不修**。
- 预算：keyless 单轮，半天内；不跑真模型、不改 `vendor/dsh`、不改生产代码与测试。
  PoC 脚本/输出落 `runtime/classics-round2/`（gitignored），证据摘录写进 bug 卡。

## 1. 两份手册的消化结论（只留对本仓可操作的部分）

### RE-31 动态验证五重武器

| 武器 | 本仓可操作落点 |
|---|---|
| 变异测试 | 拿「门禁/守卫/解析器」当被测对象：改一个条件、删一个分支、放宽一个 `===` 看现有测试是否红；无红 = 守卫不存在或空壳。上轮 33 个 bug 全部没被现有 gate 抓到 → 守卫的**反向**比正向更值钱。 |
| 差分 & 蜕变 | ① **ParseGap**：同一输入喂「守门解析器」与「真实执行器/读取器」；② live 投影 vs 冷恢复；③ guard vs vendor `fs-local`/`session-format` 原语；④ 同事实的两份 reader（`review-readiness` / `verdict-audit` / `run-state`）。 |
| PBT | 对纯函数做 roundtrip / idempotence / 单调 / 状态机序列：`parseReadinessDeclaration`、`plan-index`、`evidence-matrix`、`markdown-mask`、`text-fold`、`schema-scan` 等。已有 fast-check 5 个模块，继续找「换一个生成维度」就能撞坏的不变量。 |
| Fuzzing | 对 Markdown/JSON/路径/URL 解析入口喂对抗语料：代码围栏内伪标题、重复键、BOM、CRLF、全角冒号、Unicode 控制符、超长行、Windows 分隔符、`..`、symlink。 |
| 特征测试 | 审批/投影快照不得有损：`brief-status`、`status-state`、`useStatusFeed`、`run-version` 投影是否丢字段；不要只信「渲染成功」。 |
| 分诊工厂 | 每条候选必须带**一条命令可复跑的最小 PoC**；纯读码猜测不入卡。先去重、再证真、再分诊。 |
| Agent 层反博弈 | 验证器本身会被自述欺骗：`protocol.gates`、`readiness.json`、`delivered.json`、`claims.json` 里的自报字段不是事实；`counts` 与 `readiness` 的一致性只是第一步。 |

### RE-51 测试即数据 / 约束 DSL / 投影

| 主题 | 本仓可操作落点 |
|---|---|
| Tests-as-Data | 先建共享「合法形状、恶意语义」攻击语料表（`prevention-negative-corpus.spec.ts` 已是第一版）→ 补**没覆盖的字段与相邻语义**。 |
| 载体阶梯 | 不造 DSL；直接扩展 `tests/fixtures/*` 的 JSON/表。 |
| 双投影 / 侧信道 | UI 投影与底稿事实对账：sidebar / inbox / status / brief 同一事实的多份投影是否同判（上轮 885–887 已命中三处，继续找）。 |
| 审批 / 快照 | 别只看 `PASS` 字样：`conditional`、`counts`、`source`、`round`、`at` 的语义是否被真正消费。 |
| 三域保护 / Runner 元验证 | 裁判代码自身有没有被被测对象自述牵着走；`readinessOfSources` 的「声明优先」与 `review.md` 的散文只是副本——副本可被伪造，声明可信吗？ |
| 反认知投降 | 测试数量已 3125；不要追数量，追**能红的变体**。 |

## 2. 本轮 charter（先冻结，再执行）

每条：`ID｜要杀死的命题｜最低层｜oracle 与变异｜预算｜停止条件｜证据落点`。

| ID | 假设（要杀死的命题） | 最低层 | oracle / 变异 | 停止条件 |
|---|---|---|---|---|
| **R2-C1** judge 负控 II | 「上一轮的 negative corpus 已把 protocol / readiness / verdict / evidence / receipt 的**自证**堵死」 | 纯函数 / `tests/run/gates` 入口 | 继续造**合法形状、恶意语义**的 bundle：`counts` 与 readiness、`conditional`、`round`/`at`、`critical_exemption`、`deviation.authority`、`verdicts` 轮次/覆盖率、`audit.md` 计数、`delivered.json` 回执 | 找到 ≥1 个新 fail-open 或 2 小时无新 → 记空假设 |
| **R2-C2** ParseGap II | 「路径 / URL / 文件名 / 字段名 的归一化已同源」 | 纯函数 + 临时 fs 沙箱 | 同输入喂 guard 与 executor / vendor `fs-local` 原语；Windows、大小写、Unicode（NFC/NFD/Cf）、symlink、`..`、drt_、前缀、尾点、userinfo、IPv6 | 找到 ≥1 个新分歧或 2 小时 |
| **R2-C3** 生命周期终态 II | 「所有 async 状态机的 error/abort/dispose/late frame 已归零」 | 纯函数 + fake timers | 对 `session-stream-store`、`watch-method-mutations`、`useStatusFeed`、`watchDelivery/Coach`、`startup` 逐次喂 normal / clean end / throw / abort / dispose / late frame | 找到 ≥1 个新泄漏或终态错判 |
| **R2-C4** 生产装配 wiring II | 「slot inject / Cordis / 真实事件编解码 已由真实装配覆盖」 | DSH 原语进程内 | 对 `client/apply.ts` 的每个 slot 注册调用真实 `inject()`；真实 `Context` 晚 provide；真实 `session-format` 编解码 | 找到 ≥1 个漏注 / 时序错 |
| **R2-C5** vendor seam parity II | 「0.3.0-rc.4 的 `agent-preset/selected`、`Workspace.id`、`TOOL_OUTCOME_UNKNOWN` 等接缝已全部对账」 | `tests/vendor` 纯函数 | 逐条接缝对拍 vendor 真函数 / 真类型；重点：**header `agentPreset` 可缺席，durable 选择在 selected 事件**——上一轮只修了 verdict-audit | 找到 ≥1 个只读 header 的消费者 |
| **R2-C6** 事件折叠 / 投影 II | 「hitl-fold / research-projection / run-anchor / activity-fold / team-members 只测了正常出口」 | 纯函数 | 喂异常事件序列：unknown outcome、非 user source、压缩事件、seq 回退、重复事件、selected 切换、fork/seeded | 找到 ≥1 个投影错判 |
| **R2-C7** client UI 状态 / 文案 | 「多份 UI 投影与底稿同源；i18n 与状态机无漂移」 | React 组件 + 纯状态 | `status-state` / `useStatusFeed` / `brief-status` / `inbox-model` / `sidebar-partition` / locales | 找到 ≥1 个漂移 |
| **R2-C8** guards / preset / content / 方法库 | 「写边界与 content 注入已全覆盖」 | 纯函数 + 临时 fs | guard 的 `present` 前置、`artifactOwner`、`workflow` allowlist、method-library 读写、preset/content 注入 | 找到 ≥1 个绕过 |
| **R2-C9** doctor / startup / settings / release | 「安装形状与启动面已对齐真实 DSH」 | 纯函数 + 临时 home | credentials 解析链、settings 读写、profile 读、install anchor、version 区间 | 找到 ≥1 个误判 |
| **R2-C10** 纯函数 PBT / 蜕变 | 「核心解析器的不变量已由 fast-check 锁死」 | 纯函数 | 对 `plan-index` / `plan-graph` / `evidence-matrix` / `brief-schema` / `markdown-mask` / `text-fold` / `run-version` 写 roundtrip / 单调 / 幂等临时属性 | 找到 ≥1 个反例 |

### 已预判的高价值方向（不占 charter 名额，先打）

1. `runTypeFromQuestionText`：代码围栏里的 `- 研究类型: quick_factual` 仍被认 → 整套 quick_factual 豁免（review / claims / reader）被打开；
   未填写的 question 模板默认值 `quick_factual | exploratory_map | claim_verification` 也直接判 quick_factual。
2. `isLeadLog` / `runStateOf` 只看 header `agentPreset`，不读 `agent-preset/selected`（与 BUG-876 同一失败类，`verdict-audit` 修了，witness / run-state 没修）。
3. Markdown 结构判据（`checkFinalSections` / `checkProjection` / `decisionsLines`）不做 code fence 掩码。
4. `checkEvidenceThreshold` 的 deviation 路径 token 边界；`checkStrategy` 的 worker 跳过分支。

## 3. 分诊与交付

- 每张候选：一条命令可复跑 PoC → 输出与预期对照 → 与归档卡查重 → 建 `_backlog/bugs/BUG-<N>-<slug>.md`（`status: 排查中`，`severity: P0|P1`，`source: contract|audit|toolchain`）。
- 本卡目标 ≥20 张 P0/P1。P0/P1 的 `## 分诊与授权` 写「授权：用户 2026-12-21 直派探索（只报不修）」。
- 收口：回填本页 `> 产出的卡：` 与结论；更新 `_backlog/research/README.md` 索引；跑 `pnpm verify` 确认新建卡不破门禁。
- 本轮**不改生产代码、不加测试**（用户：暂时别急着修）。
