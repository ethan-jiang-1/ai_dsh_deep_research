---
topic: 深模块封装幻觉、正则造虫厂、残余巨石、`method-library` 46-Ref 与 `mcp/` 隐患（HEAD eb66fdcd）
intent: 通过源码级 AST 与调用图审计，定位在 Wave A–D 之后仍持续制造缺陷与 91.8% 测试穿透的结构病灶
---

# 深模块封装幻觉、正则造虫厂与残余架构病灶

> 核验基线：`HEAD eb66fdcd`（2026-12-30）。全部比率、行号与计数均实测自当前源码树与 AST 扫描（复用 `checks/lib/repo/client-domain-graph.ts#extractModuleSpecifiers` 与 `checks/lib/repo/type-escape-ledger.ts#scanTypeEscapeOccurrences`）。

---

## §1 深模块封装幻觉：`91.8%` 内部穿透与 Gate #45 覆盖盲区

### 1.1 真实导入分布（`package.json#exports` 13 个真实公开入口）

- **`tests/` → `packages/deep-research-pack/src/**`**：**`668 / 728`（`91.8%`）穿透内部非公开文件**，仅 **`60 / 728`（`8.2%`）** 走 `package.json#exports`！（注：`measure-seam-ratio.ts` 把 `src/lib/run/run-*.ts` 门面算作公开时为 `121/846 = 14.3%`；同时 `tests/` 另穿透 `checks/lib/**` `349` 次。）
- **`checks/` → `packages/deep-research-pack/src/**`**：**`22 / 23`（`95.7%`）穿透内部文件**，仅 `1` 次走公开导出（`fetch-fallback/index.ts`）。

### 1.2 为何 91.8% 穿透在 Gate #45 上线后依然存在？

1. **客户端测试 Seam 缺失（占 `373 / 668 = 55.8%`）**：`src/client/index.ts` 仅导出 Cordis 插件入口 `applyClient`，没有面向驾驶舱行为测试的公开特征入口，逼着全仓测试直插 `src/client/locales.ts`（`48` 次）、`src/client/contract/keys.ts`（`19` 次）、`rightbar-nav.ts`（`12` 次）、`status-types.ts`（`10` 次）以及单个 `.tsx` 组件（`207` 次）。
2. **领域入口缺失 + `src/domain.ts` 无人复用（占 `221 / 668 = 33.1%`）**：`src/lib/{events,plan,method-library,review,shared}` 零域入口；而 `src/domain.ts`（**`1,180L`**）为迎合单一 `.d.ts` 门面手抄了 **33 个影子 `Domain*` 接口** 并内联 ~400L 仅供 MCP 消费的逻辑，`tests/` 仅导入 **`1` 次**，`checks/` 导入 **`0` 次**。
3. **Gate #45 只护含 `internal/` 的目录——全仓仅 2 个**：[module-entrypoint-graph.ts](../../../checks/lib/repo/module-entrypoint-graph.ts) 的 `discoverDeepModules()`（L105 起）仅对存在 `internal/` 子目录的模块实施入口封装拦截。目前全仓仅 `pack/src/lib/run/internal/` 与 `mcp/src/internal/` 两个目录享受到保护，其余 `src/guards/`（10× 穿透）、`src/session-log-fallback.ts`（10×）、`src/doctor/`（13×）、`src/fetch-fallback/`（13×）、`src/host/`（9×）全处于平铺无护栏状态。
4. **Top-10 被穿透内部文件**（`tests/`）：`client/locales.ts` (48)、`lib/run/run-bundle.ts` (28)、`lib/review/review-readiness.ts` (25)、`client/contract/keys.ts` (19)、`lib/shared/i18n.ts` (19)、`client/contract/rightbar-nav.ts` (12)、`lib/method-library/library-fold.ts` (11)、`lib/run/run-delivery.ts` (11)、`ResearchHeaderPill.tsx` (11)、`client/contract/status-types.ts` (10) / `guards/policy.ts` (10) / `session-log-fallback.ts` (10)。

---

## §2 正则 / Markdown / 手写校验造虫厂（占历史缺陷 `31.4%`）

**反差事实**：`packages/deep-research-pack/package.json` 的 `devDependencies` 已装 `zod ^4.6.6`，且 [tsdown.config.ts](../../../packages/deep-research-pack/tsdown.config.ts) 明确允许打包内联非外置依赖（只要公共 `.d.ts` 不泄露外部 import，与 `mdast-util-from-markdown` 同口径），但 **`packages/deep-research-pack/src/` 仅在 `method-library-commands.ts:3` 使用了 1 份 Zod**——其余协议/裁决/准备度/回执校验仍维护 **`~3,500+` 行**手写正则与命令式 JSON 校验：

> **Pass-2 红队勘误与约束**：见 [red-team-verification-and-deep-blueprint.md](2026-12-30-red-team-verification-and-deep-blueprint.md) §1。`review-readiness.ts` 与 `final-target.ts` 已打包进 `lib/client.js`（`1,902 KB`），不得引入 Zod（仅 Host 独占的 `protocol-schema.ts`、`verdicts-schema.ts` 可迁 Zod，`+0 KB` 到 `client.js`）；`credentials-parse.ts` 改用 `yaml@2.9.1` 须在 `tsdown.config.ts` host 配置启用 `nodeProtocol: true`（否则裸 `require('process'/'buffer')` 会被 `pack-deps` 拦红）；`readinessOfSources` 解耦 `review.md` 散文解析前须先在 `readiness.json` 增绑 `reviewSha256`（防 `BUG-1254` 提交后裂脑）。

| 模块 | 体量与正则密度 | 持续造虫机理 |
|---|---|---|
| [review-readiness.ts](../../../packages/deep-research-pack/src/lib/review/review-readiness.ts) | `871L` / 62 正则行 / 21 `BUG-*` | 即使 structured `readiness.json` v3 已上线，`readinessOfSources` 仍每次调用 220 行 `review.md` 散文/反引号正则扫描交叉核对（`BUG-1208/1214/1254`）；另含双语 `approvalLabelOf` 与 `§Decisions` 否定正则。 |
| [credentials-parse.ts](../../../packages/deep-research-pack/src/lib/shared/credentials-parse.ts) | `363L` / 40 正则行 | 用正则手写 YAML 解析器模仿上游 DSH 行为，连产 `BUG-904/1021/1089/1173/1226`。 |
| [protocol-schema.ts](../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts) · [verdicts-schema.ts](../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts) · `parseReadinessDeclaration` · `decodeDeliveredReceipt` | `~1,600L` | 全手写 `typeof` / `Object.keys` / `Array.isArray` 命令式 JSON 校验；且 `verdicts-schema.ts` 混放事件层 `extractChildSessionFacts`。 |
| [plan-core.ts](../../../packages/deep-research-pack/src/lib/plan/plan-core.ts) + [plan-validate.ts](../../../packages/deep-research-pack/src/lib/plan/plan-validate.ts) | `711L` / 34 正则行 / 9 `BUG-*` | 手写 12 列 Markdown 管道表词法器与 5 态单元格模型。 |
| [library-fold.ts](../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts) | `428L` / 36 正则行 / 8 `BUG-*` | 用 Markdown 标题充当数据库（`parseMethodHeading`、`〔默认偏好〕` 记号、`BUG-1030`）。 |
| [evidence-matrix.ts](../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts) + [topics-schema.ts](../../../packages/deep-research-pack/src/lib/run/topics-schema.ts) + `evidence-card.ts` | `993L` / 84 正则行 | 逐行手写 YAML frontmatter 解析；`parseTopicsLenses` 对 `topics.md` 跑两遍正则。 |
| [readable-schema.ts](../../../packages/deep-research-pack/src/lib/run/readable-schema.ts) | `198L` / 23 正则行 | `CRITICAL` 引用抓取 + 6 字符回看 `NEGATED_PREFIX_RE` 否定窗（与 `BUG-1182/1185/1212` 同族）。 |
| [domain.ts](../../../packages/deep-research-pack/src/domain.ts) | 140L 摘要爬虫 | `extractExecutiveSummary` / `extractSectionSummary` 中英标题与引用块正则爬虫（仅服务 `mcp/`）。 |

此外：**`drt_<slug>` 正则仍在 5 处各自重定义**（`run-context.ts`、`domain.ts`、`guards/policy.ts` 两处、`final-target.ts`、`guards/index.ts`）；**路径归一化存在 4 套独立实现**（`guards/policy.ts#resolvePhysicalAbsolute`、`final-target.ts#normalizeAbsolute`、`journal-wire.ts#collapseSlashPath`、`run-context.ts#safeDir`）。

---

## §3 残余巨石、Client `method-library/` 46-Ref 与 `mcp/` 安全/性能实坑

### 3.1 四座残余后端巨石与错层文件

| 行数 | 文件 | 职责混杂诊断 |
|---:|---|---|
| `1,340L` | [mcp/src/service.ts](../../../mcp/src/service.ts) | 5 合 1：磁盘持久化/GC、并发队列与中止状态机、1s 轮询长轮询复用器、`readJobArtifactRaw` 回退链、报告视图分页。 |
| `1,180L` | [packages/deep-research-pack/src/domain.ts](../../../packages/deep-research-pack/src/domain.ts) | 33 个 `Domain*` 影子接口 + 400L MCP 专用实现 + 140L Markdown 爬虫，而非薄导出门面。 |
| `1,117L` | [packages/deep-research-pack/src/guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) | **12 月变更 40 次，全仓 prod 第一热点！** 混放失败熔断器、`namei` 路径解析、10 个目标匹配器、workflow/team/sandbox 守卫、`present` 与 `ask_user` 守卫。 |
| `838L` | [final-target.ts](../../../packages/deep-research-pack/src/lib/run/internal/final-target.ts) | **层位混乱**：`lib/run/internal/` 里竟塞着浏览器 DOM 辅助 `draftInProgress`（检查 `TEXTAREA`/`INPUT`/`isContentEditable`），混放版本正则、`dsh-resource://` URI codec 与 `delivered.json` 解码。 |
| `813L` | [mcp/src/artifacts.ts](../../../mcp/src/artifacts.ts) | 硬化 fs 读取、bundle 发现、320L `inspectBundleState` 同步全盘扫描、Markdown 大纲爬虫与 UTF-16 安全分页。 |

### 3.2 `src/client/`：为什么 `method-library/` 仍挂着 46 个 `useRef`

全 `src/client/` 共 **`132` 个 `useRef`**、`139` 个 `useEffect`、`167` 个 `useState`，却仅 **`4` 个 `useReducer`**（`method-library/` 为 **`0`**）：

- **`method-library/` 46 个 `useRef` 的真相**：`method-library-reducer.ts` 从未接入 React `useReducer`，而是装进 [useOperationQueue.ts](../../../packages/deep-research-pack/src/client/method-library/useOperationQueue.ts) 的 `operationPhaseRef` 并镜像成 4 个冗余 ref/state；为了打破与 `useDraftState` 的循环依赖，人为拆出双阶段钩子互传 **26 / 35 字段 dep bag**；`useDraftState` 保留 9 组 `useState + useRef` 镜像；[MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx) 为消 `exhaustive-deps` 告警新挂 **10 个渲染期回调镜像 ref**。→ **正道**：收敛为单一 Layer-0 `MethodLibraryStore`（同 `RunSessionStore` 的 `useSyncExternalStore` 模式），预计直接清掉 ~38 个 `useRef` 与巨型 dep bag。
- **其余客户端重复/隐患**：
  - [useGraphFeed.ts](../../../packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts) 仍跑独立 5 秒 `setInterval` 轮询 `plan.md`，无视已加载的 `RunSessionStore`；
  - [ResearchHeaderPill.tsx](../../../packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx) 仍对 `sessionState.events` 5 路重折（L76–88）；
  - [useEvidencePreview.ts](../../../packages/deep-research-pack/src/client/research-final/useEvidencePreview.ts) L25–26 在 `useRef(...)` 参数里**每次渲染重建 cache 与 `Map`**，且未向 `openRun`/`readArtifact` 传 `AbortSignal`；
  - [ResearchEvidenceTab.tsx](../../../packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx) 与 [QualityRadar.tsx](../../../packages/deep-research-pack/src/client/research-status/QualityRadar.tsx) 重复硬编码 `BUILTIN_LENS_IDS`，未复用 `topics-schema.ts#LENS_IDS`。

### 3.3 `mcp/src/` 真实安全绕过与热路径同步 I/O

1. **安全绕过（含空格路径穿越）**：[mcp/src/bootstrap.ts](../../../mcp/src/bootstrap.ts) 第 108 行 `tarballEntryProblem` 用 **`/\s(\S+)$/`** 解析 `tar -tzvf` 文本行——若 tarball 条目含空格（如 `../evil dir/file.txt`），正则只捕获末段 `dir/file.txt`，**直接放过开头的 `../` 越界**！
2. **热路径同步全盘扫描阻塞单事件循环**：[mcp/src/service.ts](../../../mcp/src/service.ts) 第 576–578 行（1 秒 `setInterval` 进度推送）与 [mcp/src/sdk-runner.ts](../../../mcp/src/sdk-runner.ts)（每次 `tool/result` 通知）同步调用 `inspectBundleState()`，重读全部 `evidence/*.md` 与全部 `final/*`；且 [mcp/src/artifacts.ts](../../../mcp/src/artifacts.ts) 第 493 行 `readFileSync(entryPath, 'utf8').trim() !== ''` **无大小上限**，第 516 行绕过 512 KB 上限传 `Number.MAX_SAFE_INTEGER`。
3. **跨包重复与硬编码**：[mcp/src/credential-status.ts](../../../mcp/src/credential-status.ts) 与 [credentials-status.ts](../../../packages/deep-research-pack/src/doctor/internal/credentials-status.ts) 逐行雷同；[mcp/src/hitl-resolver.ts](../../../mcp/src/hitl-resolver.ts) 独立维护 5 正则中英否定引擎（连产 `BUG-965/1078/1144/1222/1224/1225`）；`sdk-runner.ts` 在 `suspend`/`finalize_partial` 处返回永不 resolve 的悬空 `Promise` 并硬编码 `deepseek-v4-flash`。

---

## §4 类型逃逸账本深查（156 豁免 + 11 `seamCaps`）与单 `as` 盲区

实测分布：总受控逃逸 **`167` = `156` 豁免 + `11` `seamCaps`**（`client/contract/dsh-seam.ts`: 5、`host/dsh-seam.ts`: 6）；`mcp/src`、`mcp/tests`、`checks/`、`probes/`、`tools/` 为永久零豁免区。

- **`tests/`（104 条，占 `66.7%`）**：其中 `72` 条是 `as { ... }` 结构强转（`tests/pack`: 50、`tests/cockpit`: 28、`tests/run`: 17、`tests/checks`: 7、`tests/vendor`: 2），多用于检查 `JSON.parse` / 错误对象 / mock 结果，可经 `asRecord` / 类型化夹具消解。
- **`src/` 非 seam（52 条 = `src/client` 43 + 其余 9）三分诊**：
  1. **9 条真不安全未校验 RPC/JSON 收窄（应立即消除）**：`run-source-browser.ts` (4)、`startup.ts:37`、`workspace-files.ts:116`、`ResearchSidebarBrowser.tsx:275`、`useSidebarSessionActions.ts:14` 以及 [fetch-fallback/index.ts](../../../packages/deep-research-pack/src/fetch-fallback/index.ts) 第 66 行（实为 `ctx.get('credentials')`，豁免理由误标）。
  2. **21 条散落 Cordis / slot 重复强转（应归入 `dsh-seam.ts`）**：`content/index.ts`、`defaults/index.ts` (2)、`guards/index.ts`、`startup/boot.ts` (2) 仍手写 `ctx as unknown as { ... }`；3 个 Tab 组件各抄一遍 `tab.actions`/`inputActions` 强转（8 条）；4 处重复 `sessionsState as unknown as ResearchSessionsSnapshotLike`；**`ResearchHeaderPill.tsx:60` 竟忽略了 `dsh-seam.ts` 已导出的 `sessionHookOf(props)`**。
  3. **18 条合法 vendor branded-ID / Cordis 互操作**：仍散落各文件，宜收拢进 `dsh-seam.ts` 单点托管。
- **账本盲区**：[type-escape-ledger.ts](../../../checks/lib/repo/type-escape-ledger.ts) 拦截 `as any`、`as never`、`as { ... }`、`as unknown as T` 与泛型 `as T`，但**漏放 `unknown` → 具名接口的单 `as` 断言**！全仓实测存在 **`pack/src` `110` 处 + `mcp/src` `18` 处**单 `as`（含 `host/dsh-seam.ts:44`、`guards/index.ts:95` `as InspectorLike`、`mcp/src/sdk-client.ts`、`mcp/src/service.ts`、`mcp/src/doctor.ts`）。
