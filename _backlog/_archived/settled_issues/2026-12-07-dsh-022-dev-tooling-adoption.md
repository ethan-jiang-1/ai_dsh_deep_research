---
status: 已结
opened: 2026-12-07
---

# 推敲：落地 DSH 0.2.2 原生开发、观测与测试「五件套」

> 立卡：2026-12-07 ｜ 状态：已结（2026-12-07，3 批全量交付并归档） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-07-dsh-022-dev-tooling-adoption.md](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)（业务验收 owner = Repo Owner）

**问题与期望结果：** 本仓 `vendor/dsh` 升级至 `dsh-v0.2.2-rc.5` 后，回溯全仓 690 张历史逃逸缺陷（含 9 张 P0 + 223 张 P1）发现，单测与真宿主整壳/在飞运行态脱节、浏览器冒烟漏拦 `console.warn`、Host 夹具停留在 V1 线协议、子进程未清洗代理变量、L4 崩溃恢复长期靠人肉走查。用户已拍板按 3 批落地最顺手、零 Vitest 侵入的 DSH 0.2.2 原生「五件套」，直接落进 `tools/`、`probes/`、`checks/`、`tests/`。
**当前情况：** 三轮调研已完成并定性，见 [dsh-022-dev-tooling-audit](../research/dsh-022-dev-tooling-audit/README.md)（特别是 [690 张历史缺陷回溯与五件套蓝图](../research/dsh-022-dev-tooling-audit/2026-12-07-historical-bug-retrospective-shortlist.md)）。
**未决问题：** 无（方案、落点与 3 批节奏已由用户显式拍板「全部按 3 批立卡开干」）。
**下一步：** 已全量交付并随研究题同变更归档，无后续待办。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md`（L0–L4 五面、质量架构 v2、UI 防线 v3、E2E 雷达宪章、DSH 原生武器库 W1–W5）：不迁 Vitest、不引入 OTel、不涨慢冒烟总数（`smoke-cost-budget`）、不增纯文档 L0 门禁、不碰 `vendor/dsh`；
  - `notes/rejected/`（含 `gate-registry` / `floor-gates` / `channel-restart-selfheal`）：本批不新建门禁注册表、不自动热重启运行中通道、不引入新重包；
  - 既有活跃 `notes/implemented/testing/`（`2026-11-29-e2e-as-radar-dsh-native-assets.md`、`2026-12-05-quality-architecture-v2.md`、`2026-12-05-ui-ux-invariant-defense-v3.md`）：本卡在其既有路线图上补齐 0.2.2 真实原语与缺口。

## 方案与取舍

采用三批渐进式垂直切片（全部零 Vitest 绑定、零新增慢冒烟脚本、零新第三方依赖）：

- **第 1 批（件 ① + 件 ②）**：
  - 件 ①：`tools/channel/run-driver.mjs` + `boot-run-body.sh` 增加 opt-in `--inspector` 开关挂载 `@deepseek-ai/dsh-experimental-inspector-profile`（`inspector` + `session-inspector` + `client-ui-stats`）；`probes/analyze/live-incident.mjs`（与 `live-incident-core.mjs`）采集并脱敏摘要 `$DSH_HOME/logs/startup-*.log`；`probes/analyze/run-trajectory.mjs` 增加 `--markdown` 复用 `@deepseek-ai/dsh-session-log-export` 纯函数 `formatSessionMarkdown` 输出可读复盘稿。
  - 件 ②：`checks/lib/harness/playwright.mjs` 封装 `attachConsoleTripwire`（拦 `web boot: warning` / `connection lost` / `gap repair` / `discontinuous`）+ `pinBrowserClock`（`Proxy(NativeDate)`）并接入 5 支浏览器冒烟；`checks/lib/shared/env.mjs` 清洗 8 个大小写 `*_PROXY` 变量；`checks/smoke/client-load-audit.support.mjs` + `client-load.entry.mjs` 接入 `vendor/dsh/packages/client/web/src/window-drag/regions.ts` 的 `isDraggableAt` 拖拽区几何抽检与 `page.routeWebSocket('**/api/remote.mux')` 断连保草稿校验。
- **第 2 批（件 ③ + 件 ④）**：
  - 件 ③：`tests/pack/dsh-host-bench-helpers.ts` 线协议校验升级至 `session-format-catalog`（V4 正本）；新增 `tests/pack/contract/host-tool-pipeline.spec.mjs` 复用 0.2.2 全新零 Vitest 包 `@deepseek-ai/dsh-tool-testkit` + 真实 `AgentLoop` 覆盖 `guards/` + `method-library-tool` + `expectPrefixExtension` KV-Cache 前缀稳定性与异常隔离；`checks/smoke/l4-lite.e2e.mjs` 增加 `cacheReadTokens > 0` 断言。
  - 件 ④：新增 `tests/run/harness/crash-recovery-replay.spec.mjs` 复用真实 `JsonlSessionPersistence` 程序化崩溃现场播种（`tool/call` 断尾、`subagent/catalog` 冷子会话、HITL1 重启）与 `@deepseek-ai/dsh-llm-replay`（`patches` / `hang+readyFile` / `{{fromRequest:<regex>}}` / `childFiles` / `assertConsumed()`）；新增 `llm/stream` prepend 冻结屏障验证在飞流控制面。
- **第 3 批（件 ⑤ + 收口）**：
  - 件 ⑤：新增 `tests/cockpit/client/assembled-client-boot.spec.mjs`（无 Vitest 精简版 `assembled-boot`，直接加载真实 `lib/client.js` 打包物 + `RemoteMock` 验加载/全员激活/HMR 热重载）；`tests/cockpit/client/host-capability-matrix.spec.mjs` 扩充遍历上游真实 `SHIPPED_LOCALE_IDS`（8 语种）；`tests/checks/repo/semantic-guardrails.test.mjs` 并入「函数插件入口禁多余运行时值导出」与「插件入口禁顶层 `await`」。
  - 收口：更新 `docs/testing.md`、`docs/guides/probe-playbook.md`、`checks/README.md`、刷新生成物（`pnpm docs:gen` / `tests/INDEX.generated.md` / `asset-ledger`），全量跑 `pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify`。

## 切片台账

| 批次 | 内容 | 状态 | 证据 / 锚点 |
|---|---|---|---|
| Batch 0 | 立卡 + 研究题定性入链 | 已落 | `ff0ac599` |
| Batch 1 | 件 ①（`--inspector` / `startup-*.log` / `formatSessionMarkdown`）+ 件 ②（四重绊线 / `pinBrowserClock` / `isDraggableAt` / WS 断连 / 8 代理变量清洗） | 已落 | `79494da0`（29 门 + 137/137 绿） |
| Batch 2 | 件 ③（`dsh-tool-testkit` / V4 `session-format-catalog` / KV-Cache 守卫 + 顺手捕获修复 `health.ts` V4 `message.isError` 漏读）+ 件 ④（崩溃播种 / `dsh-llm-replay` 外科回放 / `llm/stream` 屏障） | 已落 | `ff65acae`（49 门 + 740/740 绿） |
| Batch 3 | 件 ⑤（构建产物级 jsdom 整壳装配 / 8 语种全集 / 2 条入口 AST 规则）+ 文档、Note 与账本收口归档 | 已落 | 全量 `build` + `typecheck` + `lint` + `test` + `test:vendor` + `verify` 全绿 |

## 判据形状

- 权威事实：`vendor/dsh` 真实源码契约（`session-format-catalog` V4、`window-drag/regions.ts` `isDraggableAt`、`shipped-locales.ts` `SHIPPED_LOCALE_IDS`、`dsh-tool-testkit`、`dsh-llm-replay`）+ 浏览器实时 `console`/`WebSocket` 事件 + `$DSH_HOME/logs/startup-*.log` 盘面文件。
- 读取方：`pnpm test`（`tests/`）、`checks/smoke/*.entry.mjs` / `*.e2e.mjs`、`probes/analyze/*`、`tools/channel/run-driver.mjs`。
- 坏输入：缺 → 显式 `absent`/`fail-closed`；非法 V4 事件 / 多余入口导出 / 顶层 `await` / 拖拽区吞控件 / `web boot: warning` / `gap repair` / 未消费回放脚本 → **红**。
- 旧形态：`dsh-host-bench-helpers.ts` 中的 V1 `session-format-v0-to-v1` 在 Batch 2 直接替换删除，不留双轨。
- 反证：每条新增测试/守卫在合入前执行真实回归注入看红→还原看绿，并在对应测试文件头或实施记录留证。

## 验收标准

1. **Batch 1**：
   - `node tools/channel/run-driver.mjs up --inspector`（与 `DSH_DEV_INSPECTOR=1`）生成含 `@deepseek-ai/dsh-experimental-inspector`、`@deepseek-ai/dsh-experimental-session-inspector`、`@deepseek-ai/dsh-experimental-client-ui-stats` 的 dev overlay（默认关、不污染用户 profile）；有单元回归覆盖；
   - `probes/analyze/live-incident.mjs` 与 `live-incident-core.mjs` 可识别并脱敏渲染 `$DSH_HOME/logs/startup-*.log`，有正反例单测；
   - `probes/analyze/run-trajectory.mjs --markdown` 复用原生 `formatSessionMarkdown` 输出可读复盘稿，有单测；
   - `checks/lib/harness/playwright.mjs` 提供 `attachConsoleTripwire`（4 类 warn 绊线 + reload 豁免）与 `pinBrowserClock` 并接入全部 5 支浏览器冒烟，有纯单测；
   - `checks/lib/shared/env.mjs` `scrubbedEnv` 清洗 8 个 `*_PROXY` 变量，有正反例单测；
   - `client-load-audit.support.mjs` + `client-load.entry.mjs` 接入 `isDraggableAt` 拖拽区几何校验与 `routeWebSocket('**/api/remote.mux')` 断连保草稿校验。
2. **Batch 2**：
   - `tests/pack/dsh-host-bench-helpers.ts` 切换为 V4 `session-format-catalog` 校验并通过全部既有 Host 测试；
   - `tests/pack/contract/host-tool-pipeline.spec.mjs` 零 Vitest 复用 `dsh-tool-testkit` 与真实 `AgentLoop`，验证 `guards/` + `method-library-tool` + 异常隔离 + `expectPrefixExtension` KV-Cache 前缀稳定性（带负控）；`l4-lite.e2e.mjs` 增补 `cacheReadTokens > 0` 断言；
   - `tests/run/harness/crash-recovery-replay.spec.mjs` 零密钥复用 `JsonlSessionPersistence` + `dsh-llm-replay`（`patches`/`hang+readyFile`/`{{fromRequest}}`/`childFiles`/`assertConsumed()`）+ `llm/stream` prepend 屏障，验证崩溃恢复、冷子会话发现与在飞流中断控制。
3. **Batch 3**：
   - `tests/cockpit/client/assembled-client-boot.spec.mjs` 在 `node:test` 下直接加载构建产物 `lib/client.js` + `RemoteMock`，验证真实加载、激活、`web boot: warning` 零容忍与卸载清理；
   - `host-capability-matrix.spec.mjs` 覆盖上游 `SHIPPED_LOCALE_IDS` 全部 8 语种；
   - `semantic-guardrails.test.mjs` 并入「函数插件入口禁多余运行时值导出」与「插件入口禁顶层 `await`」并带虚拟程序变异负控；
   - 全量 `pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify` 全部绿灯，且新增测试全部满足 `checkJs` 零诊断、不违背 `smoke-cost-budget` 与 `layering`。

## 关闭条件

全部 3 批验收标准通过、关联文档/台账/生成物更新、写入 `notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md` 并在 `docs/testing.md` 挂链后，同变更归档本卡与研究题。
