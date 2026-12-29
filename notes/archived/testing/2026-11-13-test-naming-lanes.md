# Agent Note: 测试命名四车道：spec / e2e / entry / checks

Status: implemented
Archived: 2026-12-30

## Problem

测试资产旧名只说了 `smoke` 或 `probe`，没说前置是 keyless、浏览器还是真模型：`preset-smoke.mjs` / `client-load-config.mjs` / `entry-chain-probe.mjs` 都属这一类，其中 `client-load-config` 看起来像 smoke，实际只是支援件。文件名与命令之间没有一一对应，错后缀会被某个大 glob 静默吸进默认回归；要跑哪条车道只能靠文档映射表查。用户明确要「只看文件名」，若只保留旧名并补一张映射表，下一轮仍要查表，空间穷尽也无法机械判定。

## Decision

测试资产按**证据形态 + 入口真实性**分四条命名车道，文件名本身就是车道：

| 后缀 / 位置 | 证据形态 | 命令 | DSH 对应 |
|---|---|---|---|
| `tests/{run,cockpit,pack,contracts}/**/*.spec.mjs` | 进程内 keyless | `pnpm test:spec` | `*.spec.ts` |
| `scripts/smoke/*.e2e.mjs` | 起真实进程（含 keyless process/built） | `pnpm test:e2e` | `*.e2e.ts` |
| `scripts/smoke/*.entry.mjs` | 真浏览器 / 真 profile / 真 tarball | `pnpm test:entry` | web/built 入口面 |
| `tests/checks/*.test.mjs` | 门禁自身（平铺） | `pnpm test:checks` | `.github/**/*.test.mjs` |

配套：`tests/vendor/*.vendor.spec.mjs` 是 vendor 源契约（`pnpm test:vendor`）；`scripts/smoke/*.support.mjs`
是支援件，不进任何车道；`pnpm test` = `test:spec` + `test:checks`（快环），慢车道显式跑。
`checks/test/run-lane.ts` 读 `checks/smoke/registry.json` 的 `lane`/`tier` 选跑；默认只跑 `tier: ci`，
`--all` 带 dev-only，0/1/2 汇总。

## 为什么

- **只看文件名就知道是什么资产。** 旧名 `preset-smoke.mjs` / `client-load-config.mjs` / `entry-chain-probe.mjs`
  只说了「smoke/probe」，没说前置是 keyless、浏览器还是真模型；`client-load-config` 甚至像 smoke 但只是支援件。
  新名把 target + 证据形态 + 入口真实性一次说完。
- **命令与文件名一一对应。** `test:spec` 只跑 `.spec.mjs`，`test:e2e`/`test:entry` 只跑对应 lane，
  `test:checks` 只跑门禁自身；错后缀不会被某个大 glob 静默吸进默认回归。
- **对齐 DSH 的约定而不搬它的运行器。** 保留 `node:test`/`.mjs`（D26），但采用 `spec/e2e` 的语义后缀；
  `entry` 是本仓对「真浏览器/profile/tarball」入口面的明确命名。
- **空间穷尽机械可判。** `test-lanes` 钉 spec 四域 + checks 平铺 + 无旧 `.test`/`.e2e`/`.entry`；
  `smoke-registry` 钉 smoke 后缀 ↔ registry `lane`；`smoke-oracle` 钉账本字段。

## Alternatives considered

- **保留 `*.test.mjs` + `*-smoke`，只加文档映射**：用户明确要「只看文件名」；映射表仍要查。
- **全仓迁 vitest / `*.spec.ts`**：D26 已定 node:test；TS 面只有一个 pack；迁移零收益，且会改变所有命令。
- **只改新文件、旧名 grandfather**：留下双词表，下一轮仍要猜；这次一次迁完。
- **把 `entry` 并进 `e2e`**：真浏览器/profile/tarball 的失败面与纯进程不同，命令和前置也不同；
  合并会让 `test:e2e` 隐式依赖浏览器/安装面。
- **一个 `pnpm test` 跑全部**：慢车道（浏览器/安装/模型）会拖垮 pre-commit；默认只聚合 spec+checks。

## Verification

- `pnpm test:spec`：1335 pass / 0 fail（本机 2026-11-13）。
- `pnpm test:checks`：96 pass / 0 fail。
- `pnpm test:vendor`：4 pass / 0 fail。
- `pnpm test` = spec + checks；两条分跑均绿，聚合命令按序执行。
- `pnpm test:e2e --list`：6 个 CI e2e 条目；`pnpm test:entry --list`：3 个 CI entry 条目。
- 红证（实测）：`tests/root-lane.spec.mjs` → 域红；`tests/foo.test.mjs` → 旧后缀红；
  `scripts/smoke/bad-name.mjs` 未登记 → smoke registry 红；删除/还原 → 绿。
  其余（checks 嵌套、registry 错 lane、孤儿支援件）由契约代码覆盖，未逐一手工注入。
- 未跑：`test:e2e` / `test:entry` 的全量实跑（需要 dev home/浏览器/安装前置；命令与选择面已验）。

## 环境状态

本机 macOS / Node 22.23.1 / pnpm 11.7.0；正式 CI 的 `snapshot-replay` job 仍按 `entry` 资产单独跑
A/B（`--read-only --layers a,b`），不走 `test:entry` 的全量车道。

## Related

> checks 车道由「`tests/checks/*.test.mjs` 平铺」改为 `tests/checks/<owner>/` owner 镜像
> （2026-11-18，[checks owner 镜像](../../archived/testing/2026-11-18-tests-checks-owner-mirror.md)）；后缀/车道判据不变。
> 关联：[testing.md §2.3](../../../docs/testing.md) · [policy.md §1.2](../../../docs/policy.md)；测试策略制度化程序卡（`_backlog/_archived/settled_issues/2026-11-13-test-strategy-institutionalization.md`）（W0-10）；
> DSH `.spec.ts` / `.e2e.ts` 约定 = [test-strategy 语料](../../../docs/reference/external.md)；
> 测试栈 = D26（node:test，不迁 vitest）

## Consequences

- **代价 = 一次性全量改名，不留 grandfather**：`preset-smoke.mjs` / `client-load-config.mjs` /
  `entry-chain-probe.mjs` 这类旧名一律判红，本次把所有资产一次迁完（「只改新文件、旧名 grandfather」被否）；
  换来的是只有一份词表——`tests/foo.test.mjs` 旧后缀红、`tests/root-lane.spec.mjs` 域红，错后缀不再被
  某个大 glob 静默吸进默认回归。
- **代价 = 慢车道要显式跑、且由 registry 选**：`test:e2e` / `test:entry` 不进默认 `pnpm test`，
  `checks/test/run-lane.ts` 读 registry 的 `lane`/`tier`，默认只跑 `tier: ci`、`--all` 才带 dev-only；
  换来的是 pre-commit 只聚合 spec + checks（1335 + 96 全绿），浏览器/安装/模型档不拖垮每次提交。
- **代价 = `entry` 车道与发布 CI 各有一张选择面**：正式 CI 的 `snapshot-replay` job 仍按 `entry` 资产
  单独跑 A/B（`--read-only --layers a,b`），不走 `test:entry` 全量，读 CI 的人要同时看两处；换来的是
  后缀与命令的一一对应不变（`test-lanes` 钉 spec 四域 + checks 平铺 + 无旧 `.test`/`.e2e`/`.entry`）。
- **代价 = 空间穷尽靠三条契约维持**：`test-lanes` 钉后缀与域、`smoke-registry` 钉 smoke 后缀 ↔ registry
  `lane`、`smoke-oracle` 钉账本字段，新增资产不登记即红（`scripts/smoke/bad-name.mjs` → registry 红）；
  换来的是「只看文件名就知道前置」，不必再查文档映射表。
- **代价 = 支援件没有车道可归**：`*.support.mjs` 不进任何车道，只能靠后缀读出「这不是测试」；换来的是
  像 smoke 其实是支援件的那类件（`client-load-config`）不再被误读，也不会被慢车道吸走。
