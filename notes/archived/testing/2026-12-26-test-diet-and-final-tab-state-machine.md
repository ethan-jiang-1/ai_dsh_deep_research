# Agent Note: 测试资产抗脆减负、`ResearchFinalTab` 判别联合状态机与研发轻流程（C4.4 + C4.5）

Status: implemented
Archived: 2026-12-30

> 现行合同落点：[docs/testing.md](../../../docs/testing.md)（§2.6–§2.7）· [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)（§5.1 / §7）· [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md)（§1.3）

## Problem

全仓测试与前端终稿页签存在三处长期累积的结构债务：
1. **脆正则与波次堆叠**：24 个行为测试文件内含对 `.css` / 组件源码私有状态的 `readFileSync` 正则块（违背 `docs/testing.md §2.7`「禁止用源码 CSS 正则闭环布局」，且锁死 `ResearchFinalTab` 私有 `useState` 命名，成为重构阻力）；19 个按历史探索波次/BUG 编号堆叠的文件（5,756 LOC / 175 条 `guard-ledger` 绑定）持续拉高维护与导航摩擦；
2. **`ResearchFinalTab.tsx` 耦合状态爆炸**：单组件 692 行堆叠 34 个 `useState`（其中 24 个耦合加载态靠手工 `resetContentFields` / `failLoad` 同步），切文档、切版本与慢读中止交错时容易落入非法组合态；
3. **研发轻流程缺位**：`dev-loop.md` 缺子代理派活最小上下文短约，`adding-a-test-asset` 与 `reviewing-a-delivery` 缺“等价重构不红 + 行为缺陷必红”的双编辑抗脆标尺及异源模型复核口径。

## Decision

严格按「先清脆测试与归并波次 → 再重构 `ResearchFinalTab` → 补研发轻流程」三步落地：

1. **脆正则清零与 19 个波次文件归并清零（`19 → 0`）**：
   - 删除所有行为 spec 中的脆 CSS `readFileSync` 正则块（22 条纯 CSS 几何/排版 `BUG-nnn` 迁由真 Chromium `checks/smoke/client-load.entry.ts` 吸收并在 `tests/fixtures/guard-ledger/ledger.json` 标记 `smoke-only`），将交互源码正则改写为真实 RTL/Hook 行为测试（含 `BUG-734/756/763`、`BUG-364/365/368`、`BUG-1053`、`BUG-1106`、`BUG-1181`）；
   - 将 3 个 MCP、10 个 Contracts、6 个 Cockpit 共 19 个波次/BUG 堆叠文件按行为域归并进对应域 spec，完整保留全部 `BUG-nnn` 标题锚点，并同步四本台账（`guard-ledger/ledger.json`、`checks/test-path-redirects.json`、`tests/INDEX.generated.md`、`tests/fixtures/asset-ledger/ledger.json`）；
   - 将 8 个 `self-referential` 单测升级为规范语料/真实解析器 oracle（`SELF_REFERENTIAL_BUDGET` 从 `46` 下调至 `38`）；保留 12 个合法整包 token/AST 静态守卫（如 `design-system-contracts.spec.ts`）及既有有价值纯函数单测，不盲删；
   - 将 `ResearchFinalTab` 与 `ResearchEvidenceTab` 重复的会话内证据地址校验收口为单一纯函数 `resolveSessionEvidenceAddress`（`src/lib/run/evidence-card.ts`）。
2. **`ResearchFinalTab` 判别联合状态机与 Loader Hook 收口**：
   - 新建零 React/零 IO 纯 reducer [final-bundle-state.ts](../../../packages/deep-research-pack/src/client/research-final/final-bundle-state.ts)（`FinalBundleState = loading | failed | ready`，5 个 action：`doc-reset` / `load-start` / `load-succeeded` / `load-failed` / `mark-stale`，内置单调 `loadEpoch` 防迟到覆写，并将 `inspectedRel` + `inspectedEntry` 合并为 `StudioInspectionState | null`）；
   - 抽出 [useFinalBundleLoader.ts](../../../packages/deep-research-pack/src/client/research-final/useFinalBundleLoader.ts) 承接加载、版本切换、可见性重载与 30s 轮询，[ResearchFinalTab.tsx](../../../packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx) 从 692 行 / 34 `useState` 精简为 ~495 行 / 7 个轻量纯 UI `useState`；
   - 新增状态机迁移矩阵测试 [final-lifecycle.spec.ts](../../../tests/cockpit/client/research-final/final-lifecycle.spec.ts)（Wave C2 合入原 `final-bundle-state.spec.ts`），配合 `fast-check` 属性测试与真浏览器 `client-load.entry.ts` 构成完整闭环。
3. **C4.5 研发轻流程增量（零新 L0 门禁、不碰根 `AGENTS.md`）**：
   - `docs/guides/dev-loop.md §1.3` 增补「子代理派活短约（5 放 3 删）」；
   - `.agents/skills/adding-a-test-asset/SKILL.md` §四与 `.agents/skills/reviewing-a-delivery/SKILL.md` 增补「双编辑抗脆标尺」与「异源/跨厂商复核（单厂商显性标局限）」。

## Alternatives considered

- **以 `LOC(tests+checks)/LOC(pack src) ≤ 2.63` 作为硬验收指标**：经全仓数学核算证伪——`checks/` 占 56.3k LOC，单靠删脆测无法砍掉 31.9k LOC（强行凑指标会误删有效纯函数单测与静态架构守卫）。改为诚实的质量抗脆目标（0 脆 CSS 正则 + 0 波次堆叠文件 + 净减 ≥ 2,200 LOC + `SELF_REFERENTIAL_BUDGET ≤ 40`），体量治理留待后续独立 Wave 3 专题。
- **先重构 `ResearchFinalTab` 再清理脆正则测试**：会被 `exploratory-round5-ui-contracts.spec.ts` 等锁死私有 state 命名的正则测试制造大批假红。坚持先清脆测试与波次文件、后重构状态机，以实证检验“双编辑标尺”。

## Consequences

- **净减负**：19 个波次文件全部清零（`19 → 0`），测试与校验代码净减超 2,500 LOC（远超 ≥ 2,200 LOC 门槛），`SELF_REFERENTIAL_BUDGET` 由 `46` 降至 `38`；`guard-ledger` 0 缺失、`test-path-redirects.json` 全量登记。
- **真浏览器与全档验收**：`ResearchFinalTab` 判别联合重构在全部既有终稿单测 + PBT + `dsh-deep-research-pack` 生产构建 + 真 Chromium `client-load.entry.ts` 下零退化通过；`pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`、`pnpm release:check` 全绿。
