---
status: 待落地
opened: 2026-12-30
---

# 推敲：Round 4 Wave G — 跨面差分 Oracle、CI 单次执行与 `~10.5k` LOC 元资产安全切割

> 立卡：2026-12-30 ｜ 状态：待落地 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：否
> 去向：implemented — `notes/implemented/testing/2026-12-30-round4-waveG-differential-oracles-ci-and-verification-diet.md`（业务验收 owner：用户；技术证据：本卡验收命令与 Fresh-Context 双轴审查）
> 来源：承接 [what-and-eval-not-how-round4](../research/what-and-eval-not-how-round4/README.md) 与 [Pass-2 四路红队核验与可执行蓝图](../research/what-and-eval-not-how-round4/2026-12-30-red-team-verification-and-deep-blueprint.md)（§1 暗雷 8/9 与 §4.1 精确切割表；拍板 `F3=A`）。

**问题与期望结果：** 仓内 `tests + checks + probes + tools` 含大量第二软件产品元测试（`tests/checks/` 90 文件 12,707L、`ci-workflow.ts` 536L 自造 bash 解析器历史 14 虫占 12 虫、7 份零调用 `probes/analyze/` 与 5 份零调用 `tools/`），同时缺乏跨面差分一致性测试（`Host Tool -> Guards -> Offline Gate -> MCP -> Client`）、四类 `fast-check` 属性测试与多写回滚故障注入，且 CI 存在双/三跑浪费。本波在零产品/安全/打包损失前提下执行安全切割并补齐真 Oracle。
**当前情况：** `HEAD eb66fdcd`；Pass-2 Track C 已完成 90 份 `tests/checks/`、14 份 `checks/lib/`、7 份 `probes/analyze/`、5 份 `tools/` 逐文件审计，并锁定 4 处非 ES 导入保留项（`json-ratchet-index.ts`、`profile-rebuild-decision.ts`、`replay-network-offline*.cjs`、`llm-stream-tee-core.ts`）与 `smoke-lane.ts`/`registry.json`。
**未决问题：** Wave F 收口后再入场规划详细切片。
**下一步：** Wave F 归档后由 Planner 基于最新 `HEAD` 制定 Wave G 精确执行切片。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/testing.md`、`docs/contracts/review-standards.md`（RS7 反 Goodhart）与暗雷 8/9；严禁误删 4 处非 ES 导入 `checks/lib/` 文件与 `smoke-lane.ts`/`registry.json`；不动 `checks/root-layout.json`；涉及反减法底线时按序与 Wave H 协同（无假红）。

## 方案与取舍

1. **补真 Oracle**：新增跨面差分一致性套件（`Host Tool -> Guards -> Offline Gate -> MCP -> Client`）、4 类 `fast-check` 属性测试与多写回滚故障注入夹具；升格 `cockpit-locale` / `cli-exit` / 打印 / 350px / CSS Modules 真实边界校验。
2. **CI 单次化与 `ci-workflow` 去造轮**：消除 CI 重复执行；用 `yaml@2` 重写 `ci-workflow` 解析（~100L 替代自造 bash 解析器）。
3. **Pass-2 §4.1 安全切割**：退役 33 份冗余 `tests/checks/`（合并瘦身 15 份，保留 42 份真不变量）、退役 14 份冗余 `checks/lib/`（避开 4 处非 ES 调用方）、7 份零调用 `probes/analyze/` + 3 份配套单测、5 份零调用 `tools/` 及冗余生成夹具（`ci-oracle/oracle.json` 等）。

## 判据形状

- **权威事实：** 跨面差分 Oracle 共享输入集、`fast-check` 种子与不变量、CI YAML 真解析器输出、`git` 删除清单。
- **读取方：** Vitest、CI workflow、`checks/verify/verify.ts`、`pre-commit` 与 `boot-run-body.sh`。
- **坏输入：** 任一跨面实现语义分叉 → 差分 Oracle 红；多写中途故障未回滚 → 故障注入红；误删 4 处非 ES 导入脚本 → 启动/hook 校验红。
- **旧形态：** 删除被替代的冗余元测试、自造 bash 解析器与零调用脚本（无 compat shim，不留空壳）。
- **反证：** 对差分 Oracle 与故障注入均提供注入缺陷必红的负控证据。

## 验收标准

- [ ] 跨面差分一致性套件、4 类 `fast-check` 属性测试与多写回滚故障注入落地且附负控。
- [ ] CI 双/三跑消除；`ci-workflow` 改用 `yaml@2` 真解析（移除自造 bash 解析器）。
- [ ] `cockpit-locale` / `cli-exit` / 打印 / 350px / CSS Modules 边界检查升格到位。
- [ ] Pass-2 §4.1 `tests/checks/`、`checks/lib/`、`probes/analyze/`、`tools/` 安全切割完成（显式保留 4 处非 ES 调用方与 `smoke-lane.ts`/`registry.json`），零误伤产品与安全不变量。
- [ ] Fresh-Context 双轴审查与全量验证（含 `pnpm verify`、`pnpm test`、`pnpm test:mcp`、`typecheck`、`lint`、`dup`、`release:check`、`mutation.e2e`、`pack.e2e`）全绿，每切片 `<= 25` 文件；Note 落地并同变更归档本卡。

## 关闭条件

全部验收标准满足、Note 落地并完成双轴审查与全量验证后，更新 `status: 已结`、`可关闭：是`、`去向` 换 live link，并用 `git mv` 归档至 `_backlog/_archived/settled_issues/`。
