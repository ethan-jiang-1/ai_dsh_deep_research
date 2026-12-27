# Agent Note: E2E 只作发现雷达，回归优先 DSH 生产原语下沉（D60）

Status: implemented
Archived: 2026-12-27

## Problem

回归资产里此前有 4 支 `dev-only` 慢速浏览器 E2E：单跑约 4–5 分钟且不在 CI 路径，容易落回「平时不跑」的死角，也无法对 Cordis 内部 `scoped` 重载与 HMR 回收做确定性注入。若继续按老路新增脚本，缺陷会以更高的维护税与过时选择器噪音留在仓里。本决定确立 E2E 只作发现雷达、不依赖真实 CSS 几何/打包 externals/干净室安装的缺陷必须下沉为进程内资产，并用薄浏览器装配层只保留真几何与真连线。

## Decision

确立并机械化五条测试资产演进宪章（[验证宪法 §2.4](../../../docs/testing.md#e2e-radar-charter)）：

1. **发现 ≠ 停留（E2E 是雷达，不是回归终点）**：用真实 DSH Web + Chromium 端到端探索未知交叉盲区，但凡不依赖真实 CSS 几何、打包 externals 连线或干净室安装的缺陷，**必须下沉**成毫秒/秒级进程内回归资产，零新增慢速 E2E 回归。
2. **DSH 生产原语进程内装配层**：插件挂载、槽位注册、双语切换、右栏页签、事件投影、HMR 卸载与 Cordis 服务重载，直接挂 `vendor/dsh` 生产原语（`Context` / `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` / `SessionProjectionRegistry`）在 `pnpm test:spec` 内直测：
   - [browser-plugin.spec.mjs](../../../tests/cockpit/client/browser-plugin.spec.ts)（`src/client/index.ts` + `styles.ts`，从 `CLIENT_SMOKE_ONLY` 毕业）；
   - [host-projection-plugin.spec.mjs](../../../tests/pack/contract/host-projection-plugin.spec.ts)（`src/index.ts` + `SessionProjectionRegistry`）；
   - [cockpit-truth-matrix.spec.mjs](../../../tests/cockpit/client/cockpit-truth-matrix.spec.ts)（DSH `LocaleRuntime` + 真实 React 页签 + `makeMaliciousRunSource`，完整承接 S1–S29 + 交付态坏回执交叉矩阵）。
3. **下沉即退役与归档卡重定向兼容**：退役 4 支 `dev-only` 慢速真浏览器脚本（`cockpit-truth` / `cockpit-artifact-truth` / `cockpit-truth-residuals` / `cockpit-truth-substance`，净删 1,389 行，原 4–5 分钟 `dev-only` 下沉为 458ms 纯执行 / 1.39s 进程总耗时并进入每次 commit / push CI）；在 [test-path-redirects.json](../../../checks/test-path-redirects.json) 登记重定向、重指 `guard-ledger`，并扩展 [backlog-liveness.mjs](../../../checks/lib/repo/backlog-liveness.ts) 通过重定向账本解析归档 bug 卡的 `guard.path`（不篡改 26 张历史冻结卡）。
4. **薄浏览器装配层与 `pageerror` / 反弱化机械门**：仅保留真 Chromium CSS 几何（`cockpit-locale.entry.mjs` S30）与真打包连线（`client-load.entry.mjs` 等）；[test-lanes.test.mjs](../../../tests/checks/shared/test-lanes.test.ts) 新增两条全仓防线——封禁 `.skip`/`.only`/`.todo` 测试逃避，且强制每个启 Chromium 的 `checks/smoke/*.entry.mjs` 接入 `.on('pageerror', ...)`。

## Alternatives considered

- **把探索发现直接固化成新的 Playwright 浏览器 E2E**：运行需数十秒至数分钟、主机负载敏感、易落回「平时不跑的 `dev-only` 死角」，且无法对 Cordis 内部 `scoped` 重载与 HMR 回收做确定性注入。
- **直接 import `vendor/dsh/packages/test-support/client-runtime` 全量包装器**：该包装器在 pack `tsconfig.client.json` 下会牵出 `@deepseek-ai/dsh-web-app` 等仓根未声明的外部依赖并触发 `EMPTY_CHAT_SNAPSHOT` 类型漂移；直接引用 `vendor/dsh` 生产原语（与上游 `ui-plan` / `client-ui-agent-team` 的 `browser-plugin.client.spec.ts` 同构）既零新增依赖、零 `layering` 违规，又锚定真实生产行为。
- **快慢双留（保留原 4 支 `cockpit-truth*.entry.mjs` 作「心理保险」）**：4 支脚本单跑需 ~4–5 分钟且不在 CI 路径，继续留存只会积累维护税与过时选择器噪音；下沉即退役是防止慢资产膨胀的硬纪律。
- **为通过 `backlog-liveness` 逐张修改 26 张已归档历史 bug 卡**：违反历史归档卡只读精神；让 `backlog-liveness` 复用仓内既有唯一搬家账本 [test-path-redirects.json](../../../checks/test-path-redirects.json) 一次治本（无重定向或终点缺失仍严格判红）。

## Verification

- **先红后绿实抓 2 处真实产品缺陷**：
  1. `packages/deep-research-pack/src/client/index.ts:414,431,432`：`ctx.inject` 内误传外层 `ctx` 而非 `scoped` 给 `registerResearchCommands/Triggers/Shortcuts`，导致依赖服务重载时 8 项注册泄漏并翻倍（`browser-plugin.spec.mjs` 用例 ③ 先红 `4 !== 0`，改传 `scoped` 后 6/6 绿）。
  2. `packages/deep-research-pack/src/client/research-status/ResearchStatusTab.tsx:307`：会话 journal 含 `deliverables/presented` 且盘上 `delivered.json` 损坏/不可读/悬空时，`evidenceBar` 同行并排显示「交付回执不合法」与「已交付」徽标（`cockpit-truth-matrix.spec.mjs` 交付态坏回执矩阵 3 态全红，收紧为 `delivery !== null && receiptIssue === null` 后全绿）。
- **速度实测对比**：
  - 退役前基线：单支 `cockpit-truth.entry.mjs`（5 场景）实测 `62.60 s`（4 支合计 ~4–5 分钟，`dev-only`）。
  - 下沉后实测：`cockpit-truth-matrix.spec.mjs`（32 场景）纯执行 `458 ms` / 总耗时 `1.39 s`；`browser-plugin.spec.mjs` 纯执行 `68.6 ms` / 总耗时 `1.37 s`；`host-projection-plugin.spec.mjs` 纯执行 `5.2 ms` / 总耗时 `0.15 s`。
- **全量门禁与真浏览器复验**：
  - `pnpm verify`：61/61 PASS（含 `doc-budgets`、`backlog-liveness`、`guard-red-record`、`dist-freshness`、`vendor-clean`）；
  - `pnpm test:spec`：1,810/1,810 PASS；`pnpm test:checks`：282/282 PASS；`pnpm test:vendor`：4/4 PASS；
  - `pnpm typecheck`：0 errors；`pnpm lint`：0 warnings / 0 errors；
  - `node --import tsx/esm checks/smoke/cockpit-locale.entry.ts`：4/4 PASS（24.68 s，含真 Chromium `pageerror` 零异常实证）。

## 残余边界

- 真模型档（`l4-lite.e2e`、`client-hitl.entry` 等）与完整 `client-load.entry` / L2 干净室安装未在本轮重跑；真实 CSS 宽度截断仍由 `cockpit-locale.entry.mjs`（S30）把守，真实打包与 SSE 装配仍由 `client-load.entry.mjs` 把守。

## Related

> 2026-11-29 ｜ 决定载体：[验证宪法 §2.4](../../../docs/testing.md#e2e-radar-charter) · [tests/AGENTS](../../../tests/AGENTS.md) · [checks/AGENTS](../../../checks/AGENTS.md) · [exploratory-verification](../../../.agents/skills/exploratory-verification/SKILL.md)
> 关联既有制度：[三环四账五关（D54）](./2026-11-13-test-strategy-operating-model.md) · [oracle 独立化（D55）](./2026-11-14-verification-oracle-hardening.md) · [L0 客户端行为底座](./2026-11-23-l0-client-and-property-testing.md)（本决定在其之上增量确立 E2E 下沉与 DSH 生产原语直测宪章，不取代既有制度）

## Consequences

- **代价：退役与重定向账本要同 diff 收口。** 净删 1,389 行的 4 支 `cockpit-truth*` 脚本不是删文件了事，还须在 `checks/test-path-redirects.json` 登记重定向、重指 `guard-ledger`，并扩展 `backlog-liveness.mjs` 通过账本解析归档 bug 卡的 `guard.path`——不篡改 26 张历史冻结卡。
- **换到：回归从分钟级降到毫秒级并进入每次 commit / push CI。** `cockpit-truth-matrix.spec.mjs` 32 场景纯执行 458ms（总 1.39s），`browser-plugin.spec.mjs` 68.6ms，`host-projection-plugin.spec.mjs` 5.2ms，替代了约 4–5 分钟的 `dev-only` 档。
- **换到：下沉先红后绿抓到两处真实产品缺陷。** `ctx.inject` 内误传外层 `ctx` 导致依赖服务重载时 8 项注册泄漏并翻倍，以及坏回执时「交付回执不合法」与「已交付」并排显示，都被进程内资产先红后绿钉住。
- **残余风险：浏览器面仍有不动点之外的边界。** 真模型档（`l4-lite.e2e`、`client-hitl.entry` 等）与完整 `client-load.entry` / L2 干净室安装本轮未重跑；真实 CSS 宽度截断仍由 `cockpit-locale.entry.mjs`（S30）把守，真实打包与 SSE 装配仍由 `client-load.entry.mjs` 把守。
