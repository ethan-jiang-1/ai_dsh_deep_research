---
status: 已结
opened: 2026-12-28
---

# 推敲：[2/3] 驾驶舱状态与终稿公开 Seam 收口及脆源码正则测试退役

> 立卡：2026-12-28 ｜ 状态：已结（2026-12-28 owner 拍板交付并同变更归档） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [cockpit-seam-fixes-and-brittle-test-retirement Note](../../../notes/implemented/bug-fix/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md)（业务验收 owner：用户）

**问题与期望结果：** 历史提交验尸显示驾驶舱状态与终稿链路是全仓头号返工热点（`useStatusFeed.ts` 33/47 fix、`final-target.ts` 17/24 fix、`ResearchFinalTab.tsx` 13/24 fix），且 `useStatusFeed`、`ResearchHeaderPill`、`runs-catalog`、`brief-status` 在交付回执悬空与 v3 `readiness.json` 哈希校验上存在多向漂移；同时 `tests/cockpit/` 残留一批 `readFileSync` 源码正则测试，锁死内部写法而不验真实行为。期望结果：收口两个共享纯 Seam（`receiptTargetPresenceOf`、`resolveReadinessWithFinalBinding`），根治状态/终稿/重开态高频竞态与漂移缺陷，并用 JSDOM/React 行为测试替换脆弱源码正则断言。
**当前情况：** 2026-12-28 用户授权 repo owner 自主裁定并完成闭环：Batch 2 全部范围已批准落地，`test-surface.test.ts:129-144` 本卡不动并登记至 [_backlog/triggers.md](../../triggers.md)；提交后执行真 Chromium `client-load.entry.ts` 复验。
**未决问题：** 无。
**下一步：** 已归档并同步决策 Note。

## 已知与未决

- **调研来源：** [what-and-eval-not-how 题名页](../research/what-and-eval-not-how/README.md) · [第二轮源码深挖与执行计划](../research/what-and-eval-not-how/2026-12-28-deep-audit-and-execution-plan.md)。
- **历史 ADR 与否决边界核对：**
  - 受影响活合同与文档：[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md) · [docs/testing.md](../../../docs/testing.md)。
  - 相关活跃 Note：[test-diet-and-final-tab-state-machine](../../../notes/implemented/testing/2026-12-26-test-diet-and-final-tab-state-machine.md) · [cold-projection-backfill-and-sidebar-stability](../../../notes/implemented/bug-fix/2026-12-28-cold-projection-backfill-and-sidebar-stability.md) · [v7-final-ux-architecture-closure](../../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)。
  - 既有否决件核对：[ui-skin](../../../notes/rejected/feature/2026-09-24-ui-skin.md)（不引入皮肤系统，不动视觉 Token 与文案字典语义）。
- **排除项（Out of Scope）：**
  - 不拆散 `packages/deep-research-pack/src/client/apply.ts` 装配根；
  - 不强改 `tests/cockpit/lib/` 下合法纯函数/蜕变/parity 单测；
  - 本卡不修改 `tests/checks/test-infra/test-surface.test.ts:129-144` 直连守卫条款；
  - 不改变现有视觉设计或中英文文案字典语义。

## 方案与取舍

### Behavioral What（Current → Desired）

1. **共享交付目标存在性 Seam（[final-target.ts](../../../packages/deep-research-pack/src/lib/run/final-target.ts) `#receiptTargetPresenceOf`）：**
   - 统一 `useStatusFeed`、`ResearchHeaderPill`、`runs-catalog` 对 `delivered.json` 目标文件的存在性判定，闭集返回 `'present' | 'missing' | 'unknown' | 'untargeted'`，覆盖根 `final.md` 与不可读 `final/` 目录（fail-closed，杜绝回执悬空仍显示已交付）。
2. **共享 v3 readiness 哈希绑定 Seam（[review-readiness.ts](../../../packages/deep-research-pack/src/lib/review/review-readiness.ts) `#resolveReadinessWithFinalBinding`）：**
   - 统一 `useStatusFeed`、`runs-catalog`、`brief-status` 对 v3 `review/readiness.json` 的 `final.md` SHA-256 校验；PASS 但哈希不符、`final.md` 不可读或 `declaration === null` 一律 fail-closed 降级为 `'conflict'`（消除 `BUG-1264` 类多消费者漂移）；非 PASS 跳过读取 `final.md`。
3. **高频状态/终稿竞态与重开态缺陷收口：**
   - `research-status/`：切会话首帧清零旧 `trust`、`revealStatusTab` 稳定引用避免重启 journal follow、未交付工作稿不标 `face.delivered`、缺失终稿重试反馈不误报已交付、`status-state.ts` 与不可读 `final/` fail-closed 对齐。
   - `research-hub/RunsView.tsx` 与 `research-projection.ts`：`isProjectionReopened` 在重开且进入 `hitl_pending` 时保持重开语义；`RunsView` 的 `data-hub-run-phase` 优先级设为 `hitl_pending > reopened(running) > projection.phase > run.status`。
   - `research-final/`：`finalBundleReducer` 在 `load-failed` 时保留 `availableVersions`、版本匹配 HTML 视图选择（`htmlViewNameForVersion`）、侧栏 HTML 预览态抑制 TOC 开关及清理多余透传 wrapper。
4. **脆源码正则测试退役（Replace, Don't Layer）：**
   - 将 `tests/cockpit/` 中相关源码 `readFileSync` 正则断言替换为 JSDOM/React 行为测试（`status-feed.spec.ts`、`status-feed-behavior.spec.ts`、`prefill.spec.ts`、`final-evidence.spec.ts`、`graph-feed-behavior.spec.ts`、`research-hub-panel.spec.ts`、`v61-final-html.spec.ts`、`final-bundle-state.spec.ts` 等），保留全部 `// 负例留证` 注释与 `tests/fixtures/guard-ledger/ledger.json` 对账，并同步重生成 `tests/INDEX.generated.md`。
- **被拒绝的替代方案：**
  - **在各消费组件分别补 `final/` 读取与哈希判断**：继续放大三向漂移（违背 RS1）。
  - **保留源码正则测试并叠加行为测试**：违反 Replace, Don't Layer，继续水泥浇死内部结构。

## 判据形状

- **权威事实：** 交付目标在盘性 = `delivered.json` 指向路径经 `RunView` 目录/读取反馈的真实状态；终局 readiness 绑定 = v3 `review/readiness.json` 中的 `finalSha256` 对 `final.md` 原始字节 SHA-256 的比对结果；运行卡片阶段 = `hitl_pending` 与重开信号及投影阶段构成的明确优先序。
- **读取方：** `useStatusFeed.ts`、`ResearchHeaderPill.tsx`、`ResearchStatusTab.tsx`、`runs-catalog.ts`、`brief-status.ts`、`RunsView.tsx`、`ResearchFinalTab.tsx`。
- **坏输入：** `delivered.json` 目标缺失 → `'missing'`；`final/` 不可读 → fail-closed 不标已交付；v3 PASS 但 `final.md` 缺失/不可读/哈希不符或声明为 `null` → `'conflict'`；`load-failed` → 保留既有 `availableVersions` 不清空成死胡同。
- **旧形态：** 移除 `useStatusFeed` / `ResearchHeaderPill` / `runs-catalog` 各自手写的回执目标检查与跳过哈希校验的旧 readiness 读取路径；退役对应源码正则断言。
- **反证：** `tests/run/gates/{final-target,review-readiness}.spec.ts`、`tests/cockpit/lib/events/{status-feed,research-projection}.spec.ts`、`tests/cockpit/client/research-status/{status-feed-behavior,status-state}.spec.ts`、`tests/cockpit/client/research-final/{prefill,final-bundle-state,final-studio-sub}.spec.ts`、`tests/cockpit/client/{final-evidence,research-hub-panel,v61-final-html}.spec.ts`、`tests/cockpit/client/research-graph/graph-feed-behavior.spec.ts`。

## 验收标准

1. 定向与全量四工程回归全绿：`pnpm test`（覆盖 `tests/cockpit/` 与 `tests/run/gates/{final-target,review-readiness}.spec.ts`）。
2. 静态与门禁全绿：`pnpm verify`（重点过 `guard-red-record`、`pack-lint`、`client-tokens`、`client-vocab`、`cockpit-doc-registry`）、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）。
3. 客户端代码改动面复验：按 [docs/testing.md](../../../docs/testing.md) 跑真 Chromium `client-load.entry`（如用户拍板同意豁免须显性记录未跑原因）。

## 关闭条件

用户批准范围与验证口径 → 翻 `待落地` → 补齐终轮全量 `pnpm test`、静态门禁与 Chromium 复验绿 → 同变更落 `notes/implemented/bug-fix/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md` 并归档本卡。

## 交付与审查记录

- **Owner 裁决（2026-12-28）**：批准 Batch 2 全部范围；`test-surface.test.ts:129-144` 延后至 [_backlog/triggers.md](../../triggers.md)；提交后必跑真 Chromium `client-load.entry.ts`。
- **载体与归档**：同变更写入 [cockpit-seam-fixes-and-brittle-test-retirement Note](../../../notes/implemented/bug-fix/2026-12-28-cockpit-seam-fixes-and-brittle-test-retirement.md) 并挂链至 `docs/contracts/client-ui.md`。
- **验证**：随 `0.4.28` dev 提交执行全量 `verify`、静态门禁、四工程 `pnpm test` 与提交后 `client-load.entry.ts` 真浏览器复验。
