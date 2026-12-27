---
status: 调研中
opened: 2026-12-27
---

# story-e2e-round2：Story Charter 驱动的端到端探索第二轮（界面状态机 / print / HITL2 守卫）

> 状态：调研中
> 问题：以 RE-61 的 User Story Charter 为单位，对刚提交的界面调整（`ResearchFinalTab` 判别联合状态机、print CSS、HITL2 多 bundle fail-closed、readiness v3 内容哈希绑定、Lead 窄工具）做真浏览器/真入口探索，能否抓到单测与门禁没覆盖的 P0/P1 缺陷？同时评估 E2E 工具链（启动/模拟/留痕/日志/截屏/场景还原）是否值得再投资。
> 消费者：用户 2026-12-27 直派「看看刚才提交的界面调整 → 拟订多样端到端测试 → 敲打插件 → 至少 20 个 P0/P1 bug，立即报 `_backlog/bugs`」；`_backlog/bugs/README.md`（本轮新卡）
> 产出的卡：[BUG-1238](../../_archived/fixed_bugs/BUG-1238-final-deleted-version-dead-end.md) · [BUG-1239](../../_archived/fixed_bugs/BUG-1239-present-guard-readiness-v2-no-epoch-exemption.md) · [BUG-1240](../../_archived/fixed_bugs/BUG-1240-ask-guard-cwd-drt-basename-false-block.md) · [BUG-1241](../../_archived/fixed_bugs/BUG-1241-ask-guard-symlink-bundle-skipped.md) · [BUG-1242](../../_archived/fixed_bugs/BUG-1242-extract-slug-ancestor-drt-segment.md) · [BUG-1243](../../_archived/fixed_bugs/BUG-1243-ask-guard-fork-inherited-write-binding.md) · [BUG-1244](../../_archived/fixed_bugs/BUG-1244-ask-guard-empty-review-counts-as-reviewed.md) · [BUG-1245](../../_archived/fixed_bugs/BUG-1245-ask-guard-quick-factual-ambiguous-unreachable.md) · [BUG-1246](../../_archived/fixed_bugs/BUG-1246-readiness-target-any-cwd-review-readiness.md) · [BUG-1247](../../_archived/fixed_bugs/BUG-1247-ask-guard-rejected-write-becomes-binding.md) · [BUG-1248](../../_archived/fixed_bugs/BUG-1248-freeze-delivery-gate-c-weaker-than-reader-gate.md) · [BUG-1249](../../_archived/fixed_bugs/BUG-1249-freeze-delivery-mangles-non-utf8-final.md) · [BUG-1250](../../_archived/fixed_bugs/BUG-1250-record-verdicts-cross-round-child-reuse.md) · [BUG-1251](../../_archived/fixed_bugs/BUG-1251-record-verdicts-duplicate-claim-double-counts.md) · [BUG-1252](../../_archived/fixed_bugs/BUG-1252-record-verdicts-empty-batch-accepted.md) · [BUG-1253](../../_archived/fixed_bugs/BUG-1253-record-verdicts-miss-rechecked-urls-rule.md) · [BUG-1254](../../_archived/fixed_bugs/BUG-1254-review-submit-readiness-no-terminal-verdict.md) · [BUG-1255](../../_archived/fixed_bugs/BUG-1255-freeze-canonical-pointer-not-first-paragraph.md) · [BUG-1256](../../_archived/fixed_bugs/BUG-1256-freeze-delivery-three-writes-not-atomic.md) · [BUG-1257](../../_archived/fixed_bugs/BUG-1257-record-verdicts-missing-lead-boundslugs-check.md) · [BUG-1258](../../_archived/fixed_bugs/BUG-1258-print-nonfinal-pages-blank.md) · [BUG-1259](../../_archived/fixed_bugs/BUG-1259-final-print-tabbody-dead-selector.md) · [BUG-1260](../../_archived/fixed_bugs/BUG-1260-final-inspect-token-not-bumped-on-version-switch.md) · [BUG-1261](../../_archived/fixed_bugs/BUG-1261-exploratory-page-type-missing-screenshot.md) · [BUG-1262](../../_archived/fixed_bugs/BUG-1262-pnpm-dsh-silent-noop-import-meta-main.md) · [BUG-1263](../../_archived/fixed_bugs/BUG-1263-mcp-readiness-binding-checks-frozen-final-not-draft.md) · [BUG-1264](../../_archived/fixed_bugs/BUG-1264-client-readiness-does-not-verify-v3-binding.md) · [BUG-1265](../../_archived/fixed_bugs/BUG-1265-dsh-dev-home-relative-base-mismatch.md) · [BUG-1266](../../_archived/fixed_bugs/BUG-1266-unified-zstd-decoder-32mb-cap-breaks-large-sessions.md)
> 结论：实跑 7 个真浏览器探针 + 4 个判据核脚本 → 29 张新卡（1 P0 / 19 P1 / 9 P2）；最高价值 = BUG-1262（`pnpm dsh` 静默空跑）、BUG-1238（终稿删除选中版本死胡同）、1240–1244（HITL2 守卫多 bundle 边界）、1248–1253（Lead 窄工具与 audit 判据不一致）。
> 归档：—

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-27-story-charters.md](2026-12-27-story-charters.md) | 本轮冻结的 Story Charter：前置 / 跨步 / 双 oracle / 对抗变体 / 预算与停止 | 2026-12-27 |
| [2026-12-27-tooling-investment.md](2026-12-27-tooling-investment.md) | E2E 工具链（启动 / 模拟 / 留痕 / 日志 / 截屏 / 场景还原）缺口评估与投资建议 | 2026-12-27 |
| [2026-12-27-execution.md](2026-12-27-execution.md) | 实跑记录、发现、分诊、下沉重化与未跑边界 | 2026-12-27 |
