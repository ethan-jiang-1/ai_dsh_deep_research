---
status: 推敲中
opened: 2026-12-07
---

# 推敲：DSH 0.2.2 探索测试与探针工具链顺滑度与能力补齐（Batch 2）

> 立卡：2026-12-07 ｜ 状态：推敲中 ｜ 类型：Task ｜ 结论倾向：现在做（Batch 1 实战验证有效，补齐 6 处高频摩擦可把单轮探索成本再降一截） ｜ 可关闭：否

**问题与期望结果：** Batch 1（`79494da0`）引入的 `routeWebSocket('**/api/remote.mux')`、`attachConsoleTripwire`、`pinBrowserClock`、`isDraggableAt`、8-proxy scrub 与 `live-incident.mjs` 启动诊断在第三轮 UI/UX 探索（`BUG-703`–`BUG-713`）中已经证明能真抓 P0/P1 缺陷，但实战中也暴露出 6 处明显的工程摩擦点。期望在 Batch 2 将这些摩擦点收口为统一、顺滑、开箱即用的探索测试原语，让后续每轮探索脚本代码量下降并消除环境假红。
**当前情况：** 第三轮 UI/UX 探索已依托 Batch 1 工具发现、修复并归档 11 个缺陷（`BUG-703`–`BUG-713`，含 `routeWebSocket` 直接捕获的 P0 `BUG-703`）；实战记录了 6 项具体摩擦与改进方向。
**未决问题：** 确认 Batch 2 优先落地范围（全部 6 项一次收口，还是先做 ①–③ 高频项再评估 ④ `--inspector` 侧栏可见性）。
**下一步：** 待人类维护者确认优先级后，按切片落地工具升级并补齐对应 `tests/checks/` 或 `tests/run/` 守卫。

## 已知与未决

- **历史 ADR 与否决边界核对：** 已核对 [docs/testing.md](../../docs/testing.md)（测试与探索分层，不重复造外部重型框架）、[docs/guides/probe-playbook.md](../../docs/guides/probe-playbook.md)（探针隔离与清理规范）、[notes/rejected/](../../notes/rejected/)（无冲突禁区）。不修改 `vendor/dsh/`。
- **已证实的 6 项实战摩擦：**
  1. **缺少开箱即用的探索浏览器会话壳（高收益）：** 编写一次性探索探针或复测脚本时，每个脚本都要重复拼接 ~80 行引导代码（`materializeSeedHome` → `bootWeb` → `authenticate` → `workspace/create` → `launchChromium` → `attachConsoleTripwire` → `pinBrowserClock` → `dismissPreviewNotice` → `dismissCredentialOnboarding` → `finally` 关浏览器/杀子进程/`reclaimPort`），并且 `setLocale` / `setTheme` / `dropMuxWs` 也需手工调 RPC。
  2. **`tools/record/research.overlay.yml` 强制锁定 `locale: zh` 阻断多语言探索：** 把该 overlay 传给 `bootWeb` 后，通过 `settings/update` 动态切换 8 种语言会被宿主拒绝（`settings/rejected: Configuration for "locale" is overridden by a home patch or command-line overlay`），探针不得不手工正则剥离 `- id: locale` 段。
  3. **`probes/analyze/live-incident.mjs --home <custom> --json` 路径串台与摘要缺口：** 仅传 `--home <scratch-home>` 时，`stateDir` 仍回退到默认 `runtime/smoke-workspace`，读到旧控制面的僵死 `run-driver.pid` 与历史 `dev-blackbox.jsonl`；同时 `--json` 缺少顶层汇总判定字段（如 `summary.healthy` / `summary.startupFailed`），脚本消费不便。
  4. **`--inspector` 叠加态在研究侧栏壳中的可见性未闭环：** 叠加 `experimental-inspector`、`session-inspector`、`client-ui-stats` 后，左侧栏 `ResearchSidebarShell` 仍仅渲染「方法与归档」，缺少探索期确认或呼出 Inspector / Stats 面板的明确路径与验证脚本。
  5. **`attachConsoleTripwire` 与非 git seed 工作区的预期 `api/changes.summary` 404 噪声耦合：** 非 git 目录启动后宿主会发 5 条 `GET api/changes.summary -> 404`，`client-load.entry.mjs` 单独手写了白名单过滤，而通用的 `attachConsoleTripwire` 缺少可选的预期宿主 404 过滤项（默认严格、显式 opt-in 过滤并保留计数），导致新探索脚本容易被噪声打断。
  6. **Node 24 + JSDOM DOM 节点断言失败耗时退化：** 在 `node:test` 中对 JSDOM 元素写 `assert.equal(el, null)` 失败时，Node 24 `util.inspect` 递归格式化 DOM 树会导致单条失败卡顿约 57 秒（改为 `assert.equal(el === null, true)` 仅 14ms）。

## 方案与取舍

1. **新增统一探索会话助手（建议落 `checks/lib/harness/exploratory-session.mjs`）：**
   - 导出 `withExploratorySession({ seed, inspector, allowMutableLocale, viewport, locale }, fn)`：自动完成 seed 物化、端口拾取与回收、Web 启动与优雅关闭、登录认证、`workspace/create`、`pinBrowserClock`、`attachConsoleTripwire`、弹窗清理，并向回调提供 `{ page, base, cookie, rpc, tripwire, wsHarness, materialized, setLocale, setTheme }`；
   - 取舍：保持纯函数式薄壳，零新增外部依赖，复用到 `client-load.entry.mjs` 或作为探索脚本共享入口，避免再次手写 80 行样板。
2. **多语言探索 overlay 参数化：**
   - 在 `exploratory-session.mjs` 或 `boot-run-body.sh` 显式提供 `allowMutableLocale` 选项（仅在探索/多语言场景生成不含强制 `locale` 覆盖的临时 overlay），不改动生产 `research.overlay.yml` 默认中文语义。
3. **收紧 `live-incident.mjs` 的 `--home` 作用域与 JSON 摘要：**
   - 当显式传入 `--home` 且未传 `--state-dir` 时，不再静默回退读取 `runtime/smoke-workspace` 的无关控制面锁与黑匣子，改为标记 `controlPlane.scoped = false` 或按 `--home` 同级状态定位；
   - 为 `--json` 增补顶层 `summary` 对象（`healthy`、`controlPlaneHealthy`、`startupDiagnosticPresent`、`blackboxErrorCount`、`stuckSessionCount`）。
4. **排查并闭环 `--inspector` 侧栏/面板可见性：**
   - 核查 `experimental-inspector` / `session-inspector` / `client-ui-stats` 在 `ResearchSidebarShell` 与 `cordis.patch.yml` 的挂载槽位及是否受 `entry-customization` 影响，确保开发者传 `--inspector` 后真的能看到并打开对应观测面。
5. **扩展 `attachConsoleTripwire` 预期噪声白名单能力（可审计、不静默吞错）：**
   - 增加可选 `ignoreConsoleErrors?: (text: string) => boolean`（并提供具名预设 `isExpectedNonGitChanges404`）且把被忽略条数记入 `tripwire.ignoredConsoleErrors`，既防误报又不丢可观测性。
6. **在 `tests/cockpit/client-dom-helpers.mjs` 补齐 `assertAbsent(el, message)`：**
   - 封装 `assert.equal(el === null || el === undefined, true, ...)` 并在文档/单测模板提示避免把 JSDOM 元素直接传进 `assert.equal(el, null)` 触发 57 秒 `util.inspect` 卡顿。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：`live-incident.mjs --json` 的 `summary` 字段与 `attachConsoleTripwire` 的 `ignoredConsoleErrors` 计数由工具脚本自身确定性计算输出；
- 读取方：探索脚本、冒烟测试与 `tests/run/` 单元测试；
- 坏输入：`--home` 指向不存在目录时 fail-loud 非零退出；`withExploratorySession` 回调抛错时 `finally` 必须 100% 释放浏览器、子进程与端口；
- 旧形态：保留既有 `live-incident.mjs` 原字段向后兼容，仅增补 `summary` 与修正跨 home 误读；
- 反证：为 `live-incident.mjs` 跨 `--home` 隔离、`attachConsoleTripwire` 忽略计数、`withExploratorySession` 异常释放补齐单元/负控测试。

## 验收标准

1. 新建一次性的多语言 + 深色模式 + WS 断连探索脚本只需 <= 30 行业务断言，不再手写启动/登录/清理样板；
2. `node probes/analyze/live-incident.mjs --home <isolated-home> --json` 不再串台读取 `runtime/smoke-workspace` 的陈旧 PID/黑匣子，并输出明确顶层 `summary`；
3. 开启 `--inspector` 启动后，开发者可在界面中实际打开并看到 Inspector / Stats 诊断面（并由轻量验证覆盖）；
4. `pnpm verify && pnpm test` 全绿，且 `tests/cockpit/` 新增 `assertAbsent` 负控失败耗时 < 1 秒。

## 关闭条件

- 确定取舍范围（落地或拆批）并完成对应代码、测试与 `docs/guides/probe-playbook.md` 更新后，归档至 `_backlog/_archived/settled_issues/`。
