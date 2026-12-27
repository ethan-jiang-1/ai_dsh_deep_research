---
topic: story-e2e-round2 的 E2E 工具链评估 — 启动 / 模拟 / 留痕 / 日志 / 截屏 / 场景还原
intent: 盘点本轮实际使用中暴露的 E2E 工具缺口，判断是否值得再投资（DSH 原生优先），给出优先级与落点
---

# E2E 工具链评估（story-e2e-round2）

> 依据：本轮 10 条 charter 实跑、`runtime/story-e2e-round2/*.ts` 的脚本形态、上一轮 `story-e2e-round1` 的教训；
> 方法论 = RE-61 `02`（原生验证面）/`03`（五层降本栈）/`05`（强模型减法）。

## 一句话判断

**已有底座够用，不值得再建框架；值得做 1 个薄投资：把「探索会话壳 + 证据收集」补齐成一个可复用的
`withExploratorySession` 体验（类型面 + 自动截屏/步骤记录 + 场景配方）。** 其余（视频录制、视觉快照、
重型 charter runner）先不做，等第三次重复再升格（RE-61 的「报废线」）。

## 现有能力盘点（2026-12-27）

| 环节 | 现状 | 评价 |
|---|---|---|
| **启动** | `withExploratorySession`（`checks/lib/harness/exploratory-session.ts`）：seed→materializeSeedHome→bootWeb（真 DSH Web）→authenticate→workspace/create→launchChromium→tripwire→WS 恢复线束→pinBrowserClock→finally 清场/收端口 | 强；一条调用 ~40–70s；本轮用了 7 次 |
| **模拟** | 真 Chromium 真点页；RPC `settings/update`；指定 seed / viewport / locale；`pinBrowserClock` 只锁 Date（timer 仍真走） | 够用；**没有** route 拦网、断流注入、时钟快进 |
| **留痕** | `ctx.tripwire` 三类数组（consoleErrors / pageErrors / httpFailures）；scratch 目录 `runtime/smoke-workspace/explore-<name>/` | **不够**：无步骤/证据目录；每次 `mkdir` 不清理；无 outcome |
| **日志** | console 只进内存；脚本 `console.log` 到 `/tmp/story2-*.log` | 散落 /tmp，不入库、不可复跑（上一轮同） |
| **截屏** | 只能 `(ctx.page as any).screenshot()`；`ExploratoryPage` 类型里没有 screenshot | 每个脚本临时 `as any` 绕（现已开 BUG-1261） |
| **场景还原** | 每 boot 重新 materialize seed；改盘（加 v2、删文件、写空、改 readiness）靠脚本手写 `readFileSync/writeFileSync` | 无配方（recipe）也无 checkpoint；每轮重写同一批变异 |
| **判据/收敛** | 无；每脚本自己写 if/console | 本轮靠人读输出判断（如 `hasToolbar=false`） |

## 本轮暴露的具体痛点（有证据）

1. **类型面缺 screenshot/emulateMedia**：`ExploratoryPage` 只 extends `SupportPage, NavPage`，缺 screenshot、emulateMedia、reload；
   本轮每个脚本都 `const page = ctx.page as any`（上一轮也是）。`client-load` 的 `ClientLoadPage` 有这两项（L86/L92）——两类型面不同步。
2. **30s 轮询只能真等**：`useFinalBundleLoader` 的 REFRESH_MS=30_000，探针每次改盘要等 ≤45s（probe-02/04/05/07 各等过）。
   `pinBrowserClock` 只固定 `Date`，**不加速 setTimeout/setInterval**。这占本轮墙钟近半。
3. **无场景配方**：本轮 7 个脚本各自手写 `writeFileSync(dir+'/v2.md', v1+'V2-MARKER')`、置空、删除、改 readiness；
   重复且容易写错（如 `exit` 之前忘了 restore）。
4. **证据不落盘**：截图写在 `ctx.materialized.root`（scratch），日志 `/tmp`；成功 run 的 scratch 目录长期堆积
   （本轮又多了 7 个 `explore-story2-*`）。没有任何「步骤→断言→截图」的机读 summary。
5. **无故障/timeout 注入**：想测「load 途中 abort」「read unreadable」「响应慢」只能改盘；没有 route 拦截或延迟。
6. **可复跑性弱**：上一轮 20+ 脚本在 gitignored `runtime/`、日志 /tmp；本轮同。charter 结论可读、脚本不可重放。

## 建议的投资（按 ROI，最多 3 件）

### ①【做】探索壳类型补齐 + 步骤证据器（0.5–1 人日）
- 落点：`checks/lib/harness/exploratory-session.ts`（`ExploratoryPage` 增加 screenshot / emulateMedia / reload / content / url /
  route 的结构签名，或复用 `ClientLoadPage`），新 `checks/lib/harness/exploratory-evidence.ts`：
  `ctx.evidence.step(id, title)` → 写 `steps.jsonl` + screenshot PNG + 当前 body innerText 摘录 + tripwire 计数；
  `ctx.evidence.finish(verdict)` → `summary.json`；`--keep`/失败自动保留。
- 价值：省掉 `as any`；失败自动留 一张图；把「证据」从 /tmp 挪进 scratch 可查；让 success 也能审。
- 不做：不建 visual diff、不接 VLM、不进 required CI。
- 优先级证据：本轮每个脚本都手写 `snapshot` 型 evaluate 与 screenshot；BUG-1261 已开卡。

### ②【做】场景配方 + 可推进时钟（0.5–1 人日）
- 落点：`checks/lib/harness/exploratory-scenes.ts` 纯函数 + `apply`: `addFinalVersion(v2)`, `blankFinal(v2)`, `removeVersion`,
  `writeReadiness(v2/v3)`, `twoBundles()` …，对 `ctx.materialized.workspace` 做可逆操作，自动登记 undo。
- 时间：`page.clock`（Playwright 支持 fastForward）或给 loader 暴露测试注入 refreshMs（**不要**给产品加全局开关）；
  没有 Playwright 实例时至少让 30s 阈值在一个 env/参数下可改（仅 test harness）。
- 价值：本轮 7 个脚本的改盘代码全部重复；30s 真等占了近半墙钟；可把 charter 变成 2–3 分钟一轮。
- 不做：不新建「数字孪生层」；不改产品。

### ③【轻】charter 清单化（0.5 人日）
- 把本轮 `_backlog/_archived/research/story-e2e-round2/2026-12-27-story-charters.md` 的字段作为模板，散在 runtime 的
  charter 脚本按 `story-sc-xx.ts` 命名，一轮一个 `scratchName=story-e2e-round2/sc-0x`；用 DSH 的 `subagent`（每 charter
  一个干净上下文）在主机低负载时并行 2 条。不新建 registry/门禁。
- 价值：上一轮脚本丢失无法复跑；本轮只落 charters 文本 undo 还是可读的。**这是流程纪律，不是新框架**。

### 明确不投资（现在）
- 视频录制 / trace 全归档：体积大，本轮没有一次需要回看 frame；要归因用 screenshot+DOM facts 足够。
- 视觉快照（screenshot diff）：本仓直接几何/计算样式 oracle 更确定（docs/testing.md「禁止源码 CSS 正则」已明确用真 DOM）。
- 新的 E2E 框架 / page object 大层：只有 10 条 charter / 轮，`withExploratorySession` + 3 个 helper 足够。
- 把探索脚本升 required CI：违背 docs/testing.md「E2E 只是发现雷达，发现要下沉」。

## 和 DSH 原生工具 / 流程 / 插件的关系

- **该用**：`withExploratorySession` 已经是对 DSH 原生的封装；`todo_write` / `subagent` / `skill` 已用于本轮编排；
  `checks/smoke/client-load.entry` 的 `auditFinalPagePrint` 是「活 DOM 物理 oracle」的现成范式，本轮 print 探针沿用它。
- **不该用**：宿主 `ui-plugin-manager` 等已关面；不要为 E2E 启新插件或给用户 profile 装浏览器 MCP —
  探索用隔离 scratch home，不进用户环境（同一红线：e2e 产物只进测试沙箱）。
- **DSH snapshot/replay**（`snapshots/`、`snapshot-replay.entry.ts`）解决的是「模型请求/会话回放」不是「浏览器场景还原」；
  本轮**不需要**它（我们改的是盘面，不是重放模型对话）。

## 结论/停止

- 值得做 ①（类型+证据器）与 ②（场景配方/时间）；③ 用纪律即可；其余否决。
- 本轮**没有实现**工具改造（用户主诉是「抓 bug」）；已把缺口以 BUG-1261 记录 + 此评估留档。下一轮若再重复同 3 个痛点，
  直接按 ①→② 落盘（≤1.5 人日）。
