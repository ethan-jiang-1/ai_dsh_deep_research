---
topic: "690 张历史逃逸缺陷回溯与 DSH 0.2.2 最顺手五件套落地蓝图"
intent: "基于全仓 690 张已归档历史缺陷卡（9 P0 + 223 P1，横跨 DSH 0.2.1 与 0.2.2 两代）的实证统计，筛出过去只能靠端到端/真实运行才抓到的高痛点逃逸簇，收敛出 5 件最顺手、最通畅、零 Vitest 绊脚石、可直接落到本仓 tools/probes/checks/tests 的 DSH 0.2.2 原生借鉴方案。"
---

# 690 张历史逃逸缺陷回溯：DSH 0.2.2 最顺手「五件套」落地蓝图

> 本篇是 [全景盘点](2026-12-07-dsh-022-dev-tooling-audit.md) 与 [侦探级深挖](2026-12-07-agent-qa-forensic-deep-dive.md) 之后的**最终收敛收口稿**。
> 目标只有一个：**不做大而全清单，拿本仓 690 张真实历史逃逸缺陷说话，只留下 5 件「特别好用、特别通畅、马上能干净落进 `tools/` / `probes/` / `checks/` / `tests/`」的 DSH 0.2.2 原生能力。**
>
> 范围纪律：纯研究落盘，不修改 `_backlog/research/dsh-022-dev-tooling-audit/` 以外任何文件。

---

## 1. 历史账本回溯：真正只能靠 E2E 抓到的逃逸长什么样？

实盘扫描 `_backlog/_archived/fixed_bugs/BUG-*.md` 全量 **690 张历史缺陷卡**（`9 P0`、`223 P1`、`441 P2`、`17` 早期未分级；横跨 DSH `0.2.1` 与 `0.2.2` 两代）：

### 1.1 全仓历史上全部 9 张 P0 的共同规律

| P0 卡号 | 时代 | 简述 | 为什么纯单测没拦住、最后靠端到端/真运行才抓到 |
|---|---|---|---|
| `BUG-385` / `BUG-436` | 0.2.1 | `run-context` 40/80 行上限截断真实规模研究束与契约文件 | 合成短夹具 <40 行全绿，只有真实 run 工件才触顶 |
| `BUG-437` / `BUG-463` | 0.2.1 | 驾驶舱读 `claims/verdicts` 路径、枚举、多批合并不匹配 | 生产侧与驾驶舱消费侧各自单测用假数据，合流时才爆 |
| `BUG-470` | 0.2.1 | `/research-defaults` 弹窗 `set` 缺 `{"patch":...}` 封装必败且静默吞错 | **客户端与 Host 命令各 mock 各的**，未经过真实工具/命令执行链 |
| `BUG-515` | 0.2.1 | 归档在途会话无确认、归档当前会话陷死空屏并报释放异常 | **真实会话在飞状态 + 真实 UI 生命周期**耦合 |
| `BUG-608` | 0.2.1 | `package.json` 漏 `@deepseek-ai/dsh-client-ui-slots` 导致打包客户端缺依赖 | 源码级测试能跑，只有真打包/真装载才爆 |
| `BUG-664` | 0.2.1 | `startResearch` 落回 `uiWs.startSession(undefined)` 无限递归栈溢出 | **真实 DSH `uiWorkspace` wrapper 重入**导致，假桩永远不会递归 |
| `BUG-687` | 0.2.2 | `/permission` 斜杠命令穿透护栏暴露 `read-only` 预设一键瘫痪写盘 | **真实 DSH 宿主命令与本包共存组装**才看得到，孤立单测永远看不见宿主命令 |

### 1.2 232 张 P0/P1 中「真运行 / E2E 才能抓到」的 4 大高频痛点簇

剔除纯算法/纯解析 bug 后，横跨 0.2.1 与 0.2.2 真正折磨研发效率的 E2E 逃逸集中在 4 个簇：

1. **簇 A · 真实宿主 × 真实插件组装穿透**（`BUG-470[P0]`、`BUG-608[P0]`、`BUG-664[P0]`、`BUG-687[P0]`、`BUG-680`、`BUG-682`、`BUG-683`、`BUG-688`、`BUG-689`、`BUG-690`、`BUG-691`、`BUG-692`、`BUG-693`、`BUG-529`、`BUG-544`、`BUG-545`、`BUG-616`、`BUG-646`）——**只测自己代码都绿，一装进真实 DSH Web/Host 整壳就互相打架或静默 `pending`**；
2. **簇 B · 流式在飞 / 断连重连 / 取消与崩溃恢复**（`BUG-515[P0]`、`BUG-022/023/024`、`BUG-475`、`BUG-481`、`BUG-488`、`BUG-505`、`BUG-633`、`BUG-699` + L4 判据④长期人肉走查）——**靠真模型碰运气太慢、靠 `sleep` 又极易抖动**；
3. **簇 C · Host 工具/守卫/多角色执行链脱节与隐性退化**（`BUG-470[P0]`、`BUG-488`、`BUG-562`、`BUG-569`、`BUG-018`、`BUG-032` + 长程 run 的 KV-Cache 静默击穿）——**每次改守卫/工具都要起慢速子进程或真模型才知道有没有打坏链路**；
4. **簇 D · 现场排障黑盒 & 浏览器特有物理暗坑**（`BUG-680` 启动 `pending`、`BUG-692` Electron 拖拽区吞浮层、`BUG-689/694` 跨语种泄漏、跑中看不见 Host fetch / SSE / 每步缓存 / DOM 对应事件）。

---

## 2. 精选收敛：DSH 0.2.2 最顺手、最通畅的「五件套」

筛选铁律：**① 不迁 Vitest（零 Runner 冲突）；② 不增重依赖；③ 不涨慢冒烟总数（守 `smoke-cost-budget`）；④ 每天开发或每次 CI 真的用得顺手；⑤ 每件都能回溯干掉上面 4 大逃逸簇里的一整片历史 BUG。**

---

### 件 ①：开发态一键「X 光机」+ 启崩/复盘取证直通（落点：`tools/` + `probes/`）

**借什么（DSH 0.2.2 原生）**：
1. **`@deepseek-ai/dsh-experimental-inspector-profile`**（`vendor/dsh/packages/experimental/inspector-profile/`）：一条 overlay 同时打开三件利器——
   - `client-ui-stats`（**0.2.2 新增 Statistics 页签**：每 turn/step 的 context 大小、token-weighted KV-cache 命中率、TTFT、model vs tool 耗时、compaction / system-prompt / tool-set / retry 事件行）；
   - `experimental-inspector`（底栏 `Ctrl/Cmd+Shift+.` 内嵌 DevTools + Host `fetch`/SSE 抓包 + 非 CDP 程序化 `ctx.inspector.cordis.getTree()`）；
   - `experimental-session-inspector`（Raw Log + Chat Group + `elementsFromPoint` 十字准星点页面元素直达 Session Event）。
2. **`$DSH_HOME/logs/startup-*.log`**（`vendor/dsh/apps/cli/src/startup-diagnostics.ts` + `packages/boot/app-boot/src/startup-diagnostics.ts`）：启崩时自动落盘的结构化诊断，直接区分缺失服务的 `same-scope` vs `other-scope`。
3. **`formatSessionMarkdown(events, sourcePath?)`**（`vendor/dsh/packages/session-query/session-log-export/src/markdown.ts`）：零 IO 纯函数，把任意 V4 会话一键渲染成可读 Markdown 复盘稿（工具调用进 `<details>`、无附件泄漏）。

**为什么特别顺手**：
- 日常开发查「为什么这步变慢/缓存跌穿」「这个 UI 卡片背后是哪条事件」「Host 发出去的 SSE 原文是什么」「通道一启动就挂到底缺哪个插件」，**再也不用人肉拼 4 条命令**；
- 与本仓已有常驻脱敏黑匣子 `dev-tab-diag`（事后抓瞬时 Toast）完全互补，且严格 opt-in（默认关闭、不进用户发布包）。

**精确落地位置**：
- `tools/channel/run-driver.mjs`（+ 极薄 dev overlay）：增加 `--inspector` 参数（默认关）；
- `probes/analyze/live-incident.mjs` + `checks/lib/analyze/live-incident-core.mjs`：顺手捞取最新 `startup-*.log` 脱敏摘要；
- `probes/analyze/run-trajectory.mjs`（或 `scene-capture.mjs`）：增加 `--markdown` 选项直调 `formatSessionMarkdown` 吐可读复盘稿。

**对应历史逃逸簇**：簇 D（排障黑盒）、簇 A（`BUG-680` 启动 `pending`）、簇 B（`BUG-022/023/024` 流故障归因）、簇 C（长程 KV-cache / context 退化）。

---

### 件 ②：浏览器冒烟「四重防假绿绊线 + 真实 WS 断连 + Electron 拖拽几何神谕 + 代理清洗」（落点：`checks/`）

**借什么（DSH 0.2.2 原生）**：
1. **`watchConsole` 四重 `console.warn` 绊线**（`vendor/dsh/apps/web/tests/scaffold.ts:1789-1812`）：拦截 `web boot: warning` / `connection lost` / `gap repair` / `discontinuous`（有意 reload 用 `acknowledgeReloadConnectionLoss` 精准放行）；
2. **`pinBrowserClock`**（`vendor/dsh/apps/web/tests/support.ts:193-207`）：15 行 `Proxy(NativeDate)` 固定日历而不卡死原生定时器；
3. **`isDraggableAt` 纯几何神谕**（直引 `vendor/dsh/packages/client/web/src/window-drag/regions.ts`）：在普通 Chromium 标 `darwin`，数学级检出顶栏/浮层被 Electron `app-region: drag` 吞点击（普通 CDP 点击永远测不出！）；
4. **`page.routeWebSocket('**/api/remote.mux')` 真实断连保草稿**（`vendor/dsh/apps/web/tests/connection-recovery.e2e.ts:31-85`）；
5. **8 个 `*_PROXY` 环境变量清洗**（`vendor/dsh/scripts/test-proxy-environment.ts`）。

**为什么特别顺手**：
- **0 条新增慢脚本**——直接插进现有的 `playwright.mjs`、`env.mjs` 和 `client-load.entry.mjs`，立刻堵住 3 处已实证的真实假绿洞（`client-load.entry.mjs:297` 漏 `console.warn`、`env.mjs:11` 漏 8 个代理变量、普通 CDP 测不出 `BUG-692`）。

**精确落地位置**：
- `checks/lib/harness/playwright.mjs`：新增 `attachConsoleTripwire` + `pinBrowserClock`；
- `checks/lib/shared/env.mjs`：`scrubbedEnv` 增洗 8 个大小写 `*_PROXY` 变量；
- `checks/smoke/client-load-audit.support.mjs` + `checks/smoke/client-load.entry.mjs`（及另 4 支浏览器冒烟）：全接入四重绊线；`client-load` 增加 `isDraggableAt` 顶栏/引用浮层抽检与 1 次 `remote.mux` WS 断连保草稿断言。

**对应历史逃逸簇**：簇 A（`BUG-680` 静默 `web boot: warning`）、簇 B（`BUG-699/475/481` 断连丢草稿）、簇 D（`BUG-692` 拖拽吞控件、`BUG-017/416` 跨午夜日期漂移、开代理污染测试）。

---

### 件 ③：`dsh-tool-testkit` + V4 `session-format-catalog` + KV-Cache 前缀稳定性双层守卫（落点：`tests/pack/` + `checks/smoke/`）

**借什么（DSH 0.2.2 原生）**：
1. **`@deepseek-ai/dsh-tool-testkit`**（0.2.2 全新，**零 Vitest 依赖**，`vendor/dsh/packages/test-support/tool-testkit/src/index.ts`）：进程内直跑真实 `ToolExecutionPipeline`（`prepare → dispatch → complete`）和 `ctx.tools.execute`；
2. **`@deepseek-ai/dsh-session-format-catalog`**（V4 正本，`vendor/dsh/packages/session/session-format-catalog/`）：替代 `dsh-host-bench-helpers.ts:20,35` 滞后的 V1 `session-format-v0-to-v1`；
3. **`expectPrefixExtension` + `cacheReadTokens > 0`**（`vendor/dsh/packages/core/agent-loop/tests/request-reconstruction.spec.ts:69-74` & `request-cache.e2e.ts:88-99`）：进程内 keyless 证明挂上本包 `content`/`defaults`/`guards`/`method-library-tool` 后多步请求严格前缀追加、工具序不变；真模型 `l4-lite.e2e.mjs` 顺手加 3 行 `cacheReadTokens > 0`（零额外 API 调用）。

**为什么特别顺手**：
- **跑完只要几百毫秒**，直接进 `pnpm test:spec`，把原本需要启子进程或真模型才能发现的 Host 工具链 / 守卫 / 命令参数错配 / V4 事件漂移 / KV-cache 击穿，全部提前到每次保存就能秒级抓红。

**精确落地位置**：
- `tests/pack/dsh-host-bench-helpers.ts`：线协议校验从 `session-format-v0-to-v1` 切到 `session-format-catalog` V4；
- `tests/pack/contract/host-tool-pipeline.spec.mjs`（新 spec，~120 行）：基于 `dsh-tool-testkit` + 真实 `AgentLoop` 覆盖 `guards/` + `method-library-tool` + `fetch-fallback` + `expectPrefixExtension` + 异常隔离；
- `checks/smoke/l4-lite.e2e.mjs`：加 3 行多步 `cacheReadTokens > 0` 断言。

**对应历史逃逸簇**：簇 C（`BUG-470[P0]`、`BUG-488`、`BUG-569`、`BUG-682`、`BUG-633` + 长程 KV-cache 静默击穿）。

---

### 件 ④：`JsonlSessionPersistence` 崩溃播种 + `dsh-llm-replay` 外科回放 + `llm/stream` 流冻结屏障（落点：`tests/run/` + `checks/smoke/`）

**借什么（DSH 0.2.2 原生）**：
1. **`JsonlSessionPersistence` 程序化崩溃现场播种**（`vendor/dsh/apps/cli/tests/profiles/headless/tests/semantic-checkpoint.expected.e2e.ts` & `subagent-diagnostic.expected.e2e.ts`）：直接写盘造出「`tool/call` 后未落 `tool/result` 崩溃」「父日志带 `subagent/catalog` 指向冷子会话」「HITL1 挂起重启」三个真实 V4 现场；
2. **`@deepseek-ai/dsh-llm-replay` 0.2.2 高级特性**（零 Vitest 依赖，`vendor/dsh/packages/test-support/llm-replay/src/index.ts`）：`replay.override.json` 的 `patches`（精准替换单步）/ `hang+readyFile`（零 sleep 取消屏障）/ `accepted: true`（post-2xx 失败）/ `{{fromRequest:<regex>}}`（动态 `drt_<slug>` 路径回填）/ `childFiles`（多角色子会话绑定）/ `assertConsumed()`（防早退假绿）；
3. **`ctx.on('llm/stream', ..., { prepend: true })` 流冻结屏障**（`vendor/dsh/apps/web/tests/session-replay-reload.e2e.ts:20-60`）：把真实回放流精准冻在首个 `text-delta` 后执行刷新/取消/切换，**零 `sleep`、零 API Key**。

**为什么特别顺手**：
- 过去每次改恢复逻辑、续跑、取消或流式 UI，都得真跑一场模型或靠人手测试 **L4 判据④**；用这套组合，**3 秒钟无密钥确定性复现崩溃、取消与在飞刷新**，彻底把“玄学偶现”变成“一跑必现”。

**精确落地位置**：
- `tests/run/harness/crash-recovery-replay.spec.mjs`（或并入 `checks/smoke/snapshot-replay.entry.mjs`）：3 个典型 Deep Research 崩溃/冷子会话恢复场景 + `assertConsumed()`；
- `checks/smoke/client-load.entry.mjs`（或 `snapshot-replay.entry.mjs` C 层）：引入 `llm/stream` prepend 屏障验证流式输出中途刷新/切页签不卡死。

**对应历史逃逸簇**：簇 B（`BUG-515[P0]`、`BUG-505`、`BUG-022/023/024`、`BUG-475`、`BUG-481` + 消灭 L4 判据④ 人肉走查）、簇 A（`BUG-681`/`BUG-683`）。

---

### 件 ⑤：构建产物级 jsdom 整壳装配（防真宿主穿透！）+ 8 语种全集校验（落点：`tests/cockpit/` + `tests/checks/`）

**借什么（DSH 0.2.2 原生）**：
1. **`apps/web/tests/assembled-boot.ts` 无 Chromium 整壳装配思路**（用 `AppWebEntry` + `ModuleLoader` + `RemoteMock` + `remoteDefaultResponses` 直接加载真实构建后的 `packages/deep-research-pack/lib/client.js` 与宿主核心行，全员激活零 `web boot: warning`，支持 `reload`/`unload` HMR 实测；剥离 `vitest` 壳适配 `node:test`）；
2. **`SHIPPED_LOCALE_IDS` 8 语种出厂全集**（`vendor/dsh/scripts/shipped-locales.ts` + `apps/web/tests/additional-locales.e2e.ts`）与 **`verify-plugin-entry-exports` / `verify-no-top-level-await`** 两条 TypeChecker 规则（并入既有 `semantic-guardrails.test.mjs`）。

**为什么特别顺手**：
- 历史上杀伤力最大的整类 P0/P1（`BUG-687[P0]` `/permission` 穿透、`BUG-664[P0]` `uiWorkspace` 递归、`BUG-608[P0]` 打包缺依赖、`BUG-690` 官方 whale 漏进 Hero、`BUG-689` 6 新语种打爆隐藏规则、`BUG-693` 死命令漏进菜单）共同根因都是「**源码单测没装真实宿主整壳，真 Chromium 又太慢覆盖不全**」；
- 这件落地后，**1 秒内**在 `pnpm test` 里就能测真实 `lib/client.js` 打包加载、与宿主行共存、HMR 热重载与 8 语种兼容。

**精确落地位置**：
- `tests/cockpit/client/assembled-client-boot.spec.mjs`（新 spec，精简版无 Vitest `assembled-boot`，直载 `lib/client.js` + `RemoteMock`）；
- `tests/cockpit/client/host-capability-matrix.spec.mjs`（扩充 1 个矩阵维度）：遍历上游 `SHIPPED_LOCALE_IDS`（8 语种）；
- `tests/checks/repo/semantic-guardrails.test.mjs`：并入「函数插件入口禁多余运行时值导出」与「插件入口禁顶层 `await`」。

**对应历史逃逸簇**：簇 A（`BUG-608[P0]`、`BUG-664[P0]`、`BUG-687[P0]`、`BUG-689`、`BUG-690`、`BUG-693`、`BUG-529`）。

---

## 3. 一图看清「五件套」落地地图与顺序

| 顺序 | 件 | 最终落点目录 | 改动体量 | 零 Vitest? | 不涨慢冒烟? | 优先理由 |
|---|---|---|---|---|---|---|
| **第 1 批** | **件 ①** 一键 `--inspector` + `startup-*.log` + `formatSessionMarkdown` | `tools/channel/`、`probes/analyze/` | 极小（~70 行） | ✅ | ✅ | 当天装上当天爽，长 run 排障效率直接翻十倍 |
| **第 1 批** | **件 ②** `watchConsole` 四重绊线 + `pinBrowserClock` + `isDraggableAt` + WS 掐断 + 代理清洗 | `checks/lib/`、`checks/smoke/` | 极小（~90 行） | ✅ | ✅ | 立刻堵住 3 处已实证假绿洞 + 复仇 `BUG-692/699` |
| **第 2 批** | **件 ③** `dsh-tool-testkit` + V4 `session-format-catalog` + KV-Cache 双层断言 | `tests/pack/`、`checks/smoke/` | 小（~140 行） | ✅ | ✅ | 把 Host 工具/守卫/V4 协议/KV-cache 全部压进毫秒级 `pnpm test:spec` |
| **第 2 批** | **件 ④** `JsonlSessionPersistence` 崩溃播种 + `dsh-llm-replay` 外科回放 + `llm/stream` 屏障 | `tests/run/`、`checks/smoke/` | 中（~180 行） | ✅ | ✅ | 干掉最痛苦的人肉 L4 判据④ 与在飞流刷新/取消盲区 |
| **第 3 批** | **件 ⑤** 构建产物级 jsdom 整壳装配 + 8 语种全集 + 2 条入口 AST 规则 | `tests/cockpit/`、`tests/checks/` | 中（~200 行） | ✅ | ✅ | 根治「单测绿、一装进真实 DSH 宿主就穿透」的头号 P0 源头 |

> **总计**：5 件全落完合计不过 ~680 行干净代码，**零新第三方重包、零 Vitest 侵入、零新增慢冒烟脚本、零新增 L0 纯文档门禁**，却能正面罩住本仓 690 张历史缺陷中几乎全部高危 E2E 逃逸面。等你拍板「哪些要做、按哪批立卡」，即可按仓规建 issue 卡分批先红后绿落地。
