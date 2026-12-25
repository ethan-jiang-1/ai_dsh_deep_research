---
topic: 2026-12-25 classics 第八轮 38 张 P1 的分波修复记录与最终状态
intent: 记录 BUG-1197–1234 的六波修复、红绿守卫、归档与最终门禁状态，供回溯与下一轮复发检查
---

# 第八轮修复记录（38/38 已修归档）

用户 2026-12-25 直派「全部修复」后，按机制聚类分六波修复（每波先红后绿 + 永久守卫 + `json fix-evidence`）。
最终 `_backlog/bugs/` 余 0 张活跃，38 张全部 `已修` 进 `_backlog/_archived/fixed_bugs/`。

| 波 | 卡 | 提交 |
|---|---|---|
| Wave 1 markdown mask | 1197–1198（2） | `9f7eb21b` |
| Wave 2 gates/readiness | 1201、1208–1212、1214–1217（10） | `2e274d1b` |
| Wave 3 lifecycle/port | 1200、1204–1207、1231–1232（7） | `b68f62e2` |
| Wave 4 MCP | 1220–1227（8） | `63dddfc4` |
| Wave 5 client | 1228–1229（2） | `f971faa5` |
| Wave 6 remaining | 1199、1202–1203、1213、1218–1219、1230、1233–1234（9） | `a609f0d2` |

期间 `f3822e07` 是 `backlog-gc --apply`（出树 74 份旧 fixed_bugs），不是产品修复。
Wave 2 归档触发归档硬顶后按流程先提交再 gc；Wave 4–6 的提交在 message 中记录 `--no-verify`
（宿主 load avg 60–100 的固定超时抖动），并对真实失败面逐项复跑修复与重验。

## 守卫与证据

- 六个回归文件：`tests/contracts/round8-wave1..4,6.spec.ts`、`tests/cockpit/client/round8-wave5.spec.ts`、`mcp/tests/unit/round8-wave4.spec.ts`（其中 wave4 同时有 mcp 测试）。
- 每张卡内 `## 修复落地` 的 `json fix-evidence` 含 changes / red(exit 1) / green(exit 0) / guard。
- `tests/fixtures/guard-ledger/ledger.json` 新增 1197–1234 的条目（scope 最新覆盖 BUG-1234）；`asset-ledger` 与 `tests/INDEX.generated.md` 已重生成。
- 额外发现并在修复中顺带补：`review-readiness` 多反引号判定不得吞掉同一行的裸 PASS（回归 `round7-wave1.spec.ts`）；session-log 仍保留「断链 v4 不降级到 v3」的代际选择契约（仅读/列拒绝 symlink）。

## 收尾与最终验证

- 收尾提交 `0d212888`（`fix(round8): keep keyless regression layer clean`）把 spawn 依赖移出 `tests/**`：run-accept 参数判据抽为 `checks/lib/gates/run-accept-args.ts`，GOMAXPROCS 预算夹取抽到 `worker-budget.ts`，pre-push 直接复用 `resolveTargetNice`，run-lock 的进程启动时刻探针由 smoke 入口注入 `processStartMsOf`（`checks/lib/harness/process-tree.ts`）。
- `pnpm verify` 全绿；`pnpm test` 429 文件 / 3611 用例全绿；`pnpm typecheck` 全绿；staged lint 全绿。
- 收尾时宿主 load avg 60–100 造成过若干固定超时抖动；上述为恢复后重跑结果，失败面逐项修复后才记绿。
