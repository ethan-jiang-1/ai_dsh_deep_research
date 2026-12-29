# Agent Note: 驾驶舱状态与终稿公开 Seam 收口及脆源码正则测试退役

Status: implemented
Archived: 2026-12-30

## Problem

历史提交验尸显示驾驶舱状态与终稿链路是全仓头号返工热点（`useStatusFeed.ts` 33/47 fix、`final-target.ts` 17/24 fix、`ResearchFinalTab.tsx` 13/24 fix），且 `useStatusFeed`、`ResearchHeaderPill`、`runs-catalog`、`brief-status` 在回执目标悬空与 v3 `readiness.json` 哈希校验上存在多向漂移；与此同时 `tests/cockpit/` 残留多处 `readFileSync` 源码正则测试，绑定内部文本实现而非真实交互行为。关联已结卡：[2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement](../../../_backlog/_archived/settled_issues/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md)。

## Decision

1. **回执目标在盘性单源 Seam（`final-target.ts#receiptTargetPresenceOf`）**：`useStatusFeed`、`ResearchHeaderPill` 与 `runs-catalog` 共用闭集 `'present' | 'missing' | 'unknown' | 'untargeted'`，统一覆盖根 `final.md` 与不可读 `final/` 目录（fail-closed，回执悬空或目录不可读一律不显示已交付）。
2. **v3 readiness 哈希绑定单源 Seam（`review-readiness.ts#resolveReadinessWithFinalBinding`）**：`useStatusFeed`、`runs-catalog` 与 `brief-status` 共用同一绑定解析器；v3 PASS 但 `final.md` 哈希失配、不可读或 `declaration === null` 统一降级 `'conflict'`（闭合 `BUG-1264` 多消费者漂移），非 PASS 跳过读取 `final.md`。
3. **异步终态与重开阶段优先序收口**：切会话首帧清零旧 `trust`、稳定 `revealStatusTab` 引用避免重启 journal follow、未交付工作稿不标 `face.delivered`、缺失终稿重试不误报已交付；`isProjectionReopened` 在进入 `hitl_pending` 时保留重开语义，`RunsView` 的 `data-hub-run-phase` 严格按 `hitl_pending > reopened(running) > projection.phase > run.status`；`finalBundleReducer` 在 `load-failed` 时保留 `availableVersions` 并收口版本匹配 HTML 视图选择与侧栏 HTML TOC 抑制。
4. **Replace, Don't Layer**：将相关 `readFileSync` 源码正则断言替换为 JSDOM/React 行为测试，保留全部 `// 负例留证` 块与 `tests/fixtures/guard-ledger/ledger.json` 对账，按 [docs/contracts/review-standards.md](../../../docs/contracts/review-standards.md) RS2 守住公开行为测试面。

## Alternatives considered

### Why not 在各消费组件分别补 `final/` 读取与哈希判断？

在 `useStatusFeed`、`ResearchHeaderPill`、`runs-catalog` 与 `brief-status` 内各自修补会继续放大三向漂移（违背 RS1），且后续再加消费面极易重演漏检。

### Why not 保留源码正则测试并叠加新行为测试？

保留正则测试会继续把重构锁死在内部写法与私有变量名上，违背 Replace, Don't Layer 与 [docs/testing.md](../../../docs/testing.md) §2.7 的抗脆标尺。

### Why not 本批一并拆散 `src/client/apply.ts` 或修改 `test-surface.test.ts:129-144`？

`apply.ts` 为平铺 `scoped.effect` 装配根，拆分只会制造浅透传；`tests/checks/test-infra/test-surface.test.ts:129-144` 直连守卫属于跨仓测试基础设施规则，已延后登记 [_backlog/triggers.md](../../../_backlog/triggers.md) 单独复议。

## Consequences

- **所得**：驾驶舱与档案页签对交付悬空、哈希篡改与重开阶段给出一致的 fail-closed 投影，重构内部实现不再被脆弱源码正则绊倒。
- **代价与限制**：跨树共享 `src/lib/` 导出新增需先重建 `dsh-deep-research-pack` 才能刷新 `lib/types/` 供 `typecheck:noemit` 消费。

## Verification

- 定向与全量回归覆盖 `tests/run/gates/{final-target,review-readiness}.spec.ts` 与 `tests/cockpit/` 下 JSDOM/React 行为测试（含切会话、不可读 `final/`、v3 哈希失配、`BUG-1054` 重开 `hitl_pending` 优先序、HTML TOC 抑制）及四工程 `pnpm test`。
- 静态与契约检查经 `pnpm verify`（含 `guard-red-record`、`pack-lint`、`client-tokens`、`client-vocab`、`cockpit-doc-registry`）、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup` 验证，并由真 Chromium `client-load.entry.ts` 在真实构建产物上核验装配与几何不变量（详情见 [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)）。
