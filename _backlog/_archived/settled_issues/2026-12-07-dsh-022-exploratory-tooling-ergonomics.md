---
status: 已结
opened: 2026-12-07
closed: 2026-12-07
---

# 推敲：DSH 0.2.2 探索测试与探针工具链顺滑度与能力补齐（Batch 2）

> 立卡：2026-12-07 ｜ 状态：已结（2026-12-07 获人类授权，S1–S4 全量落地并实机 Chromium 验真） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — 合并归口既有同域主 Note [notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md](../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)（Batch 4）

**问题与期望结果：** Batch 1（`79494da0`）引入的 DSH 0.2.2 探索测试与探针原语在第三轮 UI/UX 探索（`BUG-703`–`BUG-713`）中已经证明能直接抓出真实 P0/P1，但实战暴露了 6 处工程摩擦。本卡按 Repo Owner 视角完成源码核查与架构收敛，产出 4 个垂直切片落地计划：消除重复 80 行探索样板、打通多语言/`--inspector` 组合 overlay、修复 `live-incident` 跨 `--home` 串台、提供可审计的非 git 404 过滤，以及从根上消灭 Node 24 + JSDOM DOM 断言 57 秒卡顿。
**当前情况：** S1–S4 已按计划全量交付并完成真实 Chromium 端到端验真（`bootstrapStatus=200`、观测页签与驾驶舱共存、动态切 `en`/`ja` 零 `settings/rejected`、深色主题生效、`ignored404s=5` 且非预期错误为 0、`live-incident --home` 独立态 `summary.healthy=true` 且不存在 `--home` 退 `exit 2`），同步更新 `checks/README.md`、`docs/guides/probe-playbook.md`、`tests/INDEX.generated.md`、`tests/fixtures/asset-ledger/ledger.json` 与既有主 Note，全量验收地板全绿。
**未决问题：** 无。
**下一步：** 已结归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - 受影响合同：[docs/testing.md](../../../docs/testing.md)（测试与探索分层，优先复用 `vendor/dsh` 原生能力）、[docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)（探针隔离与清理规范）、[docs/policy.md](../../../docs/policy.md)（`checks/` / `probes/` / `tools/` 边界）、[tests/AGENTS.md](../../../tests/AGENTS.md)（`client-dom-helpers.mjs` 不放断言）。
  - 核对 [notes/rejected/](../../../notes/rejected/AGENTS.md)：`2026-09-30-browser-use-adoption.md` 否决外部 browser-use 框架，本方案 100% 立足本仓原生 Playwright + DSH 机制，零新增外部依赖，严守 `vendor/dsh/` 零改动。
- **源码核查结论（纠偏两处初版假设）：**
  1. **Item 4（`--inspector` 挂载面）实证纠偏：** 查 `vendor/dsh` 源码，DSH 0.2.2 三合一观测栈的真实挂载面并非 `sidebar.panellist`——`@deepseek-ai/dsh-experimental-inspector` 走 `sidebar.footer.action` + `/api/experimental-inspector/bootstrap`，`@deepseek-ai/dsh-experimental-session-inspector` 走 `sidebarRightTabs.register` + `sidebar.right.pane.tab`，`@deepseek-ai/dsh-experimental-client-ui-stats` 走 `conversation.view`。`ResearchSidebarShell` 已完整透传 `sidebar.footer.action`；第三轮脚本没看到面板，是因为手写 YAML 用了错误键名 `use:` 与旧包名。真正缺的是「可复用的 overlay 组装器 + 一次真浏览器三面挂载实证 + `probe-playbook.md` 挂载点索引」。
  2. **Item 6（JSDOM 57s 断言卡顿）根修升级：** `tests/cockpit/client-dom-helpers.mjs` 明确禁放断言函数；根因是 `jsdom` 的 `Node.prototype` 缺 `[Symbol.for('nodejs.util.inspect.custom')]`，导致 `assert.equal(el, null)` 失败时 Node 24 递归展开整棵 JSDOM 树耗时 ~57s。在 `installClientDom()` 一次性安装简洁自定义 inspect 后，**全仓存量与新增的全部 `assert.equal(el, null)` 自动从 57s 降至 <5ms** 且输出更可读（`<button data-testid="...">`），无需新增任何断言包装 API。

## 方案与取舍（Repo Owner 四切片设计）

### 切片 1：Node 24 + JSDOM DOM 检查器根修 + 可审计 Console 绊线（高 ROI、纯 keyless 毫秒级）
- **文件归属：**
  - `tests/cockpit/client-dom-helpers.mjs`：`installClientDom()` 在 `win.Node.prototype` 上定义幂等 `[Symbol.for('nodejs.util.inspect.custom')]`，对 `Element` 输出 `<tag#id[data-testid=...].class>`，对 `Text`/`Comment`/`Document` 输出精简摘要（不放任何断言函数）。
  - `checks/lib/harness/browser-tripwire.mjs` + `checks/lib/harness/playwright.mjs`：
    - `recordConsole(message)` 同步读取 `message.location?.()?.url ?? ''`；
    - `createConsoleTripwire(options?)` 新增可选 `{ ignoreConsoleError?: (entry: { text: string, url: string }) => boolean }`，命中白名单的记录移入 **`tripwire.ignoredConsoleErrors`**（可审计、不静默吞错），不污染 `tripwire.consoleErrors`；
    - 导出具名谓词 **`isExpectedNonGitChanges404({ text, url })`**（仅匹配 `status of 404` 且 `url` 含 `/api/changes.summary?`）；默认无过滤，保持 `client-load.entry.mjs` 与既有调用方 100% 严格不变。
- **单测与负控：**
  - `tests/run/harness/browser-tripwire.spec.mjs`（新建或扩展既有 tripwire 单测，先核查现有文件）：验证默认严格、opt-in 仅放行 `/api/changes.summary?` 404 并记入 `ignoredConsoleErrors`、其它 404 或非 404 错误仍进 `consoleErrors`。
  - `tests/cockpit/` 新增负控用例：对真实 JSDOM `div` 故意触发 `assert.equal(div, null)`，断言抛错耗时 `< 500ms` 且错误信息含紧凑标签摘要而非巨型 DOM 转储。

### 切片 2：`live-incident` 跨 `--home` 作用域隔离 + 顶层 `summary`（纯核 + CLI + 单测）
- **文件归属：**
  - `checks/lib/analyze/live-incident-core.mjs`：
    - 新增纯函数 `resolveIncidentScope({ root, argvHome, argvState, argvWorkspace, instance, env })`：当显式传 `--home` 且未传 `--state`（且非 `--instance`）时，产出 `stateScoped: false`、`stateDir: null`，禁止回退读无关的 `runtime/smoke-workspace`（消除幽灵 PID / 串台黑匣子误报）；
    - 新增纯函数 `summarizeLiveIncident(report)`：计算顶层 `summary`（`healthy`、`stateScoped`、`controlPlaneHealthy`、`startupDiagnosticPresent`、`inactivePluginCount`、`missingServiceCount`、`blackboxErrorCount`、`stuckSessionCount`、`sessionLockHolderCount`、`issues`），向后兼容既有 JSON 字段与文本渲染。
  - `probes/analyze/live-incident.mjs`：
    - 接入 `resolveIncidentScope` 与 `summarizeLiveIncident`；
    - 显式传入不存在的 `--home` 时 fail-loud（`exit 2`）；
    - `stateScoped === false` 时跳过 `run-driver.pid` / `stateLock` / `web.log` / `dev-blackbox.jsonl`（明确标 `source: 'not-scoped'`），仅查该 `homeDir` 的 `homeLock`、`sessionLocks`、`sessions` 与 `logs/startup-*.log`。
- **单测与负控：** 扩展 `tests/run/analyze/live-incident.spec.mjs`（或对应既有测试），覆盖：① 仅传 `--home <isolated>` 不读 `runtime/smoke-workspace`；② 不存在 `--home` 报 `exit 2`；③ `summary.healthy` 在 startup crash / stuck session / blackbox error 三种负控下必翻 `false`。

### 切片 3：统一探索 Overlay 组装器 + `withExploratorySession` 浏览器探索壳
- **文件归属：**
  - `checks/lib/harness/exploratory-overlay.mjs`（纯模块，零 Playwright/IO 依赖，毫秒级直测）：
    - 导出 `INSPECTOR_OVERLAY_PACKAGES`（与 `tools/channel/boot-run-body.sh` 保持同源，由单测双向对账防漂移）；
    - 导出 `buildExploratoryOverlay(rawYaml, { allowMutableLocale?: boolean, inspector?: boolean })`：基于 `tools/record/research.overlay.yml` 正本——`allowMutableLocale` 精准移除 `- id: locale` 顶层块（匹配不到时 fail-loud，不静默放行）；`inspector` 追加标准 `- insert:` 三合一观测栈块。
  - `checks/lib/harness/exploratory-session.mjs`（薄壳，登记到 `checks/README.md`，不拆动 `client-load.entry.mjs` 既有 CI 契约）：
    - 导出 `withExploratorySession(options, fn)`：自动编排 `materializeSeedHome` → `buildExploratoryOverlay` → `pickFreePort` + `bootWeb`（`scrubbedEnv`）→ `authenticate` + `workspace/create` → `launchChromium` + `pinBrowserClock` + `attachConsoleTripwire`（支持 `ignoreExpectedNonGit404`）+ `installWebSocketRecoveryHarness` → `dismissPreviewNotice` + `dismissCredentialOnboarding` → `finally` 必然释放浏览器、子进程与端口；
    - 向回调提供 `{ page, base, cookie, rpc, tripwire, wsHarness, materialized, setLocale, setTheme, openSession }`。
- **取舍说明：** 不重写 `client-load.entry.mjs` 主流程（保持其 `run-lock` / `host-health` / `saveArtifacts` / `LATEST` 的 CI 稳定性），只在 `client-load.entry.mjs` 复用到共享纯件（如有重叠的 `isExpectedNonGitChanges404`），让两者各守其责。

### 切片 4：真浏览器 `--inspector` + 多语言/深色主题端到端验真 + 文档与索引收口
- **实跑验证：**
  1. 用新的 `withExploratorySession({ allowMutableLocale: true, inspector: true, ignoreExpectedNonGit404: true })` 跑一次 ≤ 30 行的临时真浏览器验真脚本（落 `runtime/tmp/scratch/`），实证：
     - `GET /api/experimental-inspector/bootstrap` 返回 200；
     - `session-inspector` 在右栏页签注册、不破坏 `ResearchSidebarShell` 与研究驾驶舱；
     - `setLocale('en')` / `setLocale('ja')` 不再报 `settings/rejected`；
     - `setTheme('dark')` 生效且 `tripwire.consoleErrors` 为空、`tripwire.ignoredConsoleErrors` 如实记账；
  2. 若 `--inspector` 实测暴露任何与研究壳的冲突，顺手定性处理（轻修直落或按规程建 `BUG-NNN`）；
  3. 同步更新 [checks/README.md](../../../checks/README.md)、[docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)（补充 `withExploratorySession` 用法、`--inspector` 三处真实挂载点与 `live-incident --home` 口径），刷新 `node tools/record/render-test-index.mjs` 与 `pnpm docs:gen`；
  4. 全量跑 `pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify`（全绿后按规程评估是否需记 Note 并归档本卡至 `_backlog/_archived/settled_issues/`）。

## 切片台账

| 切片 | 内容 | 状态 | 验收证据 |
|---|---|---|---|
| S1 | JSDOM `util.inspect.custom` 根修 + `browser-tripwire` 可审计 404 白名单 | 已完成 | `ui-perturbation-contract.spec.mjs` 6/6（JSDOM 失败 `<10ms`）+ `browser-tripwire.spec.mjs` 5/5（默认严格 + opt-in 审计记账） |
| S2 | `live-incident-core` 跨 `--home` 隔离 + 顶层 `summary` + CLI 接入 | 已完成 | `live-incident-core.spec.mjs` 4/4 + CLI 实跑 `--home <isolated> --json`（`stateDir:null`/`stateScoped:false`/`healthy:true`）及缺失 `--home` 退 `exit 2` |
| S3 | `exploratory-overlay.mjs`（与 `boot-run-body.sh` 同源对账）+ `exploratory-session.mjs` | 已完成 | `exploratory-overlay.spec.mjs` 3/3（YAML 合法性 + 双向对账 + 5 路径 `finally` 资源释放）+ `layering`/`test-surface` 绿 |
| S4 | 真浏览器 `--inspector` + 多语言/深色主题验真 + 文档/索引同步 + 归档 | 已完成 | 29 行 Chromium 实测 12s 全绿（`bootstrap=200`/`en`&`ja`/`dark`/`ignored404s=5`/0 错误）+ `build`/`typecheck`/`lint`/`test`/`test:vendor`/`verify` 全绿 |

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：`live-incident.mjs --json` 的 `summary` 由 `summarizeLiveIncident()` 确定性派生；`tripwire.ignoredConsoleErrors` 由 `createConsoleTripwire()` 确定性记账；`INSPECTOR_OVERLAY_PACKAGES` 与 `boot-run-body.sh` 双向对账；
- 读取方：探索脚本、冒烟入口、`tests/run/` 与 `tests/checks/` 守卫；
- 坏输入：`live-incident --home <missing>` 必 `exit 2`；`buildExploratoryOverlay(..., { allowMutableLocale: true })` 找不到 `- id: locale` 块时抛错 fail-loud；`withExploratorySession` 回调抛错时 `finally` 必须释放浏览器/子进程/端口；
- 旧形态：`live-incident` 原 JSON 顶层字段与 `createConsoleTripwire()` 默认严格行为保持 100% 向后兼容；
- 反证：每个切片均交付对应负控单测（见 S1–S3），并在 S4 跑真浏览器闭环验真。

## 验收标准

1. **S1：** JSDOM `assert.equal(element, null)` 故意失败耗时 `< 500ms` 且输出紧凑标签；`createConsoleTripwire({ ignoreConsoleError: isExpectedNonGitChanges404 })` 仅把 `/api/changes.summary?` 404 记入 `ignoredConsoleErrors`，其它 404 / 运行时报错仍留 `consoleErrors`；
2. **S2：** `node probes/analyze/live-incident.mjs --home <isolated-home> --json` 的 `summary.stateScoped === false` 且零串台读取 `runtime/smoke-workspace`；不存在的 `--home` 退出码 `2`；
3. **S3：** `buildExploratoryOverlay` 与 `tools/channel/boot-run-body.sh` 的 inspector 三包列表单测双向一致，且 `withExploratorySession` 异常路径 100% 清理资源；
4. **S4：** 用 `withExploratorySession({ allowMutableLocale: true, inspector: true, ignoreExpectedNonGit404: true })` 写出 ≤ 30 行验真脚本，在真 Chromium 中实证 `--inspector` 三面挂载健康、动态切语言无 `settings/rejected`、全程零非预期错误；
5. 全量地板：`pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm test:vendor && pnpm verify` 全绿，且 `tests/INDEX.generated.md` / `checks/README.md` / `docs/guides/probe-playbook.md` 同步无漂移。

## 关闭条件

- S1–S4 全部交付并满足 5 条验收标准，复核 `git diff` 无冗余后，更新/决定是否落 `notes/implemented/`（若无新顶层机制变更则归档留痕在卡内）并 `git mv` 归档至 `_backlog/_archived/settled_issues/`。
