---
topic: 三轮 Wave A–D 根本改观路线与极简决策点（D1–D2）
intent: 汇总已 promote 为 4 张 _backlog/issues/ 卡的 Wave A–D 执行蓝图，剥离所有无需人审的工程事实，只留 2 道真正的产品/合同取舍（D1–D2）供用户拍板启动 /goal
---

# 三轮 Wave A–D 根本改观路线与极简决策点（D1–D2）

> **Owner 定案口径**：经过两轮源码级深挖，所有 P0 损坏、死锁、泄题、伪指标与架构切割方案均已取证完毕并 **promote 为 4 张 `/goal` 就绪卡**。纯工程纠偏不再甩给人类「橡皮图章」，仅把 **2 项真正涉及产品/合同取舍的决定（D1、D2）** 留在文末交人拍板。

---

## §1 已 promote 的四波垂直卡（Wave A → B → C → D）

1. **[Wave A · P0 止血、0 冲突回退 `20375df4` 与反 Goodhart 守卫](../../_archived/settled_issues/2026-12-29-round3-waveA-p0-repairs-revert-goodhart-and-guards.md)**
   - 核心：`git revert --no-commit 20375df4`（零冲突恢复 619 文件 + 697 `负例留证` + 3,568 JSDoc + 删 `public-api.ts`）；还原 8 lens、`lens-fanout.js`、单行压缩模板（修 `delivered.json` 模板自相矛盾）、`synthesis`/`question-patterns`；打通 8 工具 v1+v2 全链路死锁（`claims_submit`、`review/v<old>/` 归档、`findings_commit_index`、`protocol_commit` 三失败、`writeBundleSlugsOf`、v2 守卫）；修复 `mcp/bootstrap.ts` 漏拷 4 项与 `doctor.ts`；落 `content-integrity`、诚实 `measure-seam-ratio`、8 工具生命周期测试与 **RS7 · 反 Goodhart**（`AGENTS.md` `+0 B`）；按 D2 清零 8 处文档失实。
2. **[Wave B · 单源解析器、4 轨并行深化与边界/类型逃逸封口](../../_archived/settled_issues/2026-12-29-round3-waveB-single-source-deep-seams-and-boundaries.md)**
   - 核心：4 条零重叠并行轨——B1 消灭 7 组跨面影子分叉 + 差分一致性 Oracle + 破 `shared↔gates` 环；B2 `Design-It-Twice` 拆 3 巨石 + 删 450 L 死 `exploratory-*` 与 `zstd-read.ts` + 合 13 微文件 + 工具去重；B3 Layer-0 `run-session-store`（并 5 条订阅环、删 `ResearchHeaderPill` 110 L 重复）+ `prototype/LOGIC` → `method-library-reducer`（清 26 ref 缠结与 2 抑制）；B4 `module-entrypoint-graph` 扩域入 `verify` + 拦并清零 **15 文件 / 163 处 `stubAs<T>`**。
3. **[Wave C · 真 Replace-Don't-Layer 测试减负与真边界补位](../../_archived/settled_issues/2026-12-29-round3-waveC-real-replace-dont-layer-test-and-tooling-diet.md)**
   - 核心：按 [逐文件切割表](2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md) 清零 26 份脆 `readFileSync(pack/src)` 正则测试（+ M1/M2 与 6 份全树守卫升级）；零流失整合 4 大叠层簇（Final Tab `-55%`、Method Library、`guards-effect` `-26%`、`research-sidebar` `-31%`）；补齐真边界 Oracle（`SessionProjectionCache`、`@media print`、点击前断言、`pnpm dsh` bin、`>32MB` zstd）；瘦身 `client-load*` ~150–240 L 重复 DOM 文本断言。
4. **[Wave D · 诚实 Eval v3、探针 `10 → 5` 与运行态智能体加固](../../issues/2026-12-29-round3-waveD-honest-eval-v3-and-runtime-agent-hardening.md)**
   - 核心：删 `seamScope` 泄题 + 终态反泄题 + `mustLoadSkills`；修 22/24 `producer-fidelity` 打分器缺陷（含 9 否定假红与 OR-vs-AND）并加 `--compare-schema-only` 与异源 Judge；重写 **24/24** `critic-calibration` 为真实脏网页原文；探针 **`10 → 5`（`-39%`）**；硬封禁伪造 `delivered.json`/ops/verdicts/protocol/frozen-final/claims 裸写，按 D1 清理 `plan/leads/findings/run/journal` 过程红线，落 `readable.md` 数字超集守卫、PASS 后生成 HTML、URL 去重、R2 前 `grep` 修订自检；跑 `n >= 3` 真模型多轮验收（无凭据硬 `exit 2`）。

详细技术依据见：[8 工具全生命周期规格](2026-12-29-8tool-lifecycle-and-cross-surface-parity-spec.md) 与 [客户端/测试/真实 run/Eval 施工图纸](2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md)。

---

## §2 严守红线（零妥协）

`vendor/dsh/` 绝对只读 · 原生 Agent Teams 主编排 · 禁建 `.claude/` / `CLAUDE.md` · 不擅改 `checks/root-layout.json` · 不引入 Promptfoo / DeepEval 等重型平行框架 · 不把真模型评测塞进 required CI · 不设盲目覆盖率百分比硬红线 · **`AGENTS.md` 净增 `+0 B`** · 禁用裸代理数字当 `/goal` 退出门。

---

## §3 仅剩 2 项真正需要人类拍板的产品/合同取舍（D1–D2）

1. **D1 · 冻结后改稿语义与过程性工件降级（影响 Wave A/D 运行态合同）**
   - **`A`（推荐）**：① 冻结（`final/vN.md`）后任何改稿（含 `改说法`）一律升版本 `v(N+1)`，保住 `final/vN.md` 与 `readiness.json` SHA-256 严格不可变；② 将 `plan.md`、`leads.md`、综合后 `findings.md`、`run.md` `phase/next` 与 `journal.md` 正式降级为非阻断工作草稿/人类日志（踢出 Critic 必审红线，根治真实 run 里 `44%` 的 R2 记账打回）。
   - `B`：保留「冻结后原地 `改说法` 不升版本」并维持 `plan.md`/`leads.md` 为 Critic 必审合同（将长期与 SHA-256 不可变性冲突并持续消耗 R2→R3 轮次）。
2. **D2 · `78b9c722` 删 `export-jsdoc` 后的 R4 合同处置（影响 Wave A 文档对账）**
   - **`A`（推荐）**：正式退役 811 行 AST JSDoc 门禁，将 `code-discipline.md` R4 收口对齐为「`pack.e2e` 的 `exports.*.types` NodeNext 编译强检 + `review-standards.md` 判断级要求」，同 diff 清零全部 8 处活文档/台账失实并补回被误删的 `module-entrypoint-graph` 文档行。
   - `B`：恢复一个精简版 `<150 L` AST JSDoc 门禁专门卡 `package.json#exports`。

> **启动 `/goal`**：回复 `D1/D2 按推荐，开干`（或逐项覆写），即可按 **Wave A → B → C → D** 启动 `/goal`（每切片 `<=25` 文件、亚 2 秒内环、必经 Fresh-Context `Spec + Standards + RS7 Anti-Goodhart` 三查）。
