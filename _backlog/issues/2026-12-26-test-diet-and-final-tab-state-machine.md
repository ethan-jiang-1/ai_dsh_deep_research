---
status: 待落地
opened: 2026-12-26
---

# 推敲：[7/7] 测试资产抗脆减负（先清脆正则与波次堆叠）、`ResearchFinalTab` 状态机收口与研发轻流程（C4.4 + C4.5）

> 立卡：2026-12-26 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/testing/2026-12-26-test-diet-and-final-tab-state-machine.md`（业务验收 owner：用户；交付时与 Note 同变更归档）

**问题与期望结果：** ① 仓内仍有 24 个行为测试文件含 `readFileSync` CSS/源码正则块（约 2,050 LOC，违背 `docs/testing.md §2.7`，且 `exploratory-round5-ui-contracts.spec.ts:178` 锁死 `ResearchFinalTab` 私有 state 名）与 19 个按历史波次/BUG 编号堆叠的文件（5,756 LOC / 175 条 `guard-ledger` 绑定）；② `ResearchFinalTab.tsx` 单组件堆叠 34 个 `useState`（其中 24 个耦合加载态靠手工 `resetContentFields`/`failLoad` 同步，易入非法组合态）；③ 研发指南与自审技能缺“5 放 3 删”派活短约、双编辑抗脆标尺（等价重构不红）与异源模型复查口径。期望严格按「先清脆正则与归并波次文件 → 再重构 `ResearchFinalTab` 状态机 → 补研发轻流程」三步落地，清零脆 CSS 正则与波次堆叠文件、净减 ≥ 2,200 LOC 且零丢失行为覆盖。
**当前情况：** 全仓 39 个 `readFileSync` 文件、19 个波次文件、46 个 `self-referential`（6,193 LOC 有价值纯函数测，不可盲删）与精确 LOC 数学核算已全部完成，见 [code-schema-and-test-diet.md §三–§四](../research/shape-data-and-evals-adoption/2026-12-26-code-schema-and-test-diet.md)（研究题：[shape-data-and-evals-adoption](../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 执行序 **7/7**（本轮收官卡）→ 严格遵循先清脆测试再重构 `ResearchFinalTab` 的顺序实施并过真浏览器验收。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md §2.6–§2.7`（禁止用 `readFileSync` CSS 正则闭环布局、禁止按 `BUG-*` 堆叠散装文件、冻结新增纯元数据 L0 门禁）；
  - `notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md`（保持 `guard-ledger` 现有 `BUG-nnn` 标题绑定契约，经 `test-path-redirects.json` 保活）；
  - **诚实目标纠偏**：数学核算证实单靠本卡无法将 `LOC(tests+checks)/LOC(pack src)` 从 3.29 压到 2.63（需砍 31.9k LOC，`checks/` 占 56.3k LOC），故不以虚假 `≤2.63` 为验收条件，专攻质量抗脆减负；总比值体量治理归后续独立 Wave 3 专题。
- **排除项：** 不盲删 12 个合法架构静态守卫与 46 个 `self-referential` 纯函数单测；不修改根 `AGENTS.md`；不新增任何 L0 门禁。

## 方案与取舍

1. **第一步（前置）：脆 CSS/源码正则清零 + 19 个波次/BUG 堆叠文件按行为域归并**：
   - 按 `code-schema-and-test-diet.md §3.2` 清单逐一处置 24 个含脆正则块文件（纯 CSS 几何/打印正则删后由 `client-load.entry.ts` 吸收并在 `guard-ledger` 记 `smoke-only`；交互源码正则改写为真实 RTL/Hook 行为测）；
   - 将 19 个 `research-bugs-*` / `exploratory-round5-ui-contracts` / `round7-*` / `round8-*` 文件（5,756 LOC）按行为域归并至既有域 spec，去重样板并**完整保留 `BUG-nnn` 标题锚点**；
   - 对 6–8 个可对接规范语料/真 `Context` 的 `self-referential` 用例升级 oracle，同步下调 `SELF_REFERENTIAL_BUDGET`（`46 → ≤ 40`）；
   - 严格执行 4 步台账对账：同步 `tests/fixtures/guard-ledger/ledger.json` → 追加 `checks/test-path-redirects.json` → 跑 `node tools/record/record-asset-ledger.ts` → 同步 `SELF_REFERENTIAL_BUDGET`。
2. **第二步：`ResearchFinalTab.tsx` 判别联合状态机与 Loader Hook 收口**：
   - 新建纯 reducer `src/client/research-final/final-bundle-state.ts`（`FinalBundleState = loading | failed | ready(data, reloading, reloadFailure, stale, loadEpoch)`，5 个 action：`doc-reset`/`load-start`/`load-succeeded`/`load-failed`/`mark-stale`）；
   - 抽出 `src/client/research-final/useFinalBundleLoader.ts` 承接加载/30s 轮询/可见性重载；`inspectedRel`+`inspectedEntry` 合并为 `StudioInspectionState | null`；其余纯 UI 态与 DOM ref 维持独立 `useState`。
3. **第三步：C4.5 研发轻流程增补（总增量 ~1.1 KiB，3 文件均不在 `doc-budgets.json`）**：
   - `docs/guides/dev-loop.md §1.3` 第 91 行后补「子代理派活短约（5 放 3 删）」；
   - `.agents/skills/reviewing-a-delivery/SKILL.md` 补「异源/跨厂商复核（单厂商显性标局限）」与「双编辑标尺第二翼（等价内部重构不红）」；
   - `.agents/skills/adding-a-test-asset/SKILL.md` §四补「双编辑抗脆标尺」。

## 判据形状

- 权威事实：`final-bundle-state.ts` 纯 reducer 状态迁移、`guard-ledger` + `asset-ledger` + `test-path-redirects.json` 对账结果与 `client-load.entry.ts` 真 Chromium 几何神谕。
- 读取方：`pnpm test`、`checks/smoke/client-load.entry.ts`、`checks/verify/verify.ts`。
- 坏输入：任何非法状态组合（如 `loading` 同时带残余 `ready` 正文）在 `FinalBundleState` 判别联合下编译期不可表示；任何丢失 `BUG-nnn` 标题或未登记重定向的路径被 `guard-ledger.test` / `backlog-liveness` 拦红。
- 旧形态：`ResearchFinalTab` 对外交互与终稿/简报/HTML 渲染行为 100% 等价无退化。
- 反证：`final-bundle-state.spec.ts` 状态迁移矩阵 + 既有 `final-loading-state-machine.spec.ts` fast-check 属性测试 + 真浏览器 `client-load.entry.ts`。

## 验收标准

1. 质量减负硬指标全达标：① 24 个目标文件中的脆 CSS `readFileSync` 正则块清零；② 19 个波次/BUG 堆叠文件归并清零（`19 → 0`），且 `guard-ledger.test.ts`、`asset-ledger.test.ts` 与 `md-links` 全绿；③ 测试与校验代码净减 **≥ 2,200 LOC**；④ `SELF_REFERENTIAL_BUDGET ≤ 40`。
2. `ResearchFinalTab` 等价重构零退化：新增 `final-bundle-state.spec.ts` reducer 测试与全部既有终稿测试（含 `final-loading-state-machine.spec.ts` PBT）全绿；`pnpm --filter dsh-deep-research-pack build` 后实跑 `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109` 真浏览器全绿。
3. C4.5 三处文档增补落地，`pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup` 全绿。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/testing/2026-12-26-test-diet-and-final-tab-state-machine.md` 并原地挂链至 `docs/testing.md` 与 `docs/contracts/client-ui.md`，归档本卡并更新研究题 `产出的卡`（当本卡成为该研究题最后一个活跃消费者并结案后，将 `shape-data-and-evals-adoption/` 整目录归档）。
