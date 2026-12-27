---
topic: AI 时代坏注释分类学与本仓 Plane A 源码、注释及豁免账本实证审计
intent: 吸收坏注释分类学与 pstack/DSH 双哲学，对本仓 pack/src、mcp/src、维护脚本与测试树的注释、抑制指令、@silent-catch 与类型逃逸基线做全量定量+抽样审计
---

# AI 时代坏注释分类学与本仓 Plane A 源码、注释及豁免账本审计

> 性质：研究原料（100% 只读实测，数据已并入独立红队 A 校正）。
> 哲学参照：兄弟仓 `ai_dsh_assitant` 总结的 AI Coding 时代坏注释五类（注释死代码/失真注、考古滞后壳子、坏设计供词、无牙护身符/宽抑制、复述旁白）与四类不可误杀黄金注（外部怪癖、负空间不变量、并发/时序/安全契约、公开导出与结构化豁免）。

## 一、宏观体量与北极星基准（经红队 A 修正）

此前蓝方脚本以 `split('\n').length` 计数多算尾换行（每文件 +1 行），且漏计 CSS/JSON；精确基线如下：

| 层级 | 文件口径 | 文件数 | 代码总行数 | 备注 |
|---|---|---:|---:|---|
| 产品发行包 TS/TSX | `packages/deep-research-pack/src/**/*.{ts,tsx}` | 234 | **52,828** | 含 21 `.css` + 1 `.json` 全目录共 256 文件 / 59,016 行 |
| 独立 MCP 服务 | `mcp/src/**/*.ts` | 17 | **7,987** | source-only/private，已纳入 oxlint 与类型逃逸零豁免 |
| 维护脚本面 | `checks/` + `tools/` + `probes/`（`.ts`） | 297 | **68,245** | judge / operate / show 三面与共享 `checks/lib/` |
| 测试树 | `tests/` + `mcp/tests/`（`.ts`/`.tsx`） | 427 | **109,277** | `LOC(tests+checks+tools+probes) / LOC(pack+mcp src)` ≈ **2.91×** |

北极星对照：`docs/testing.md` §2.6 #4 已定义验证资产效率比 `LOC(tests+checks)/LOC(src)`（只控不涨）并冻结新增纯文档/元数据 L0 门禁；因此 Plane A 治理严守“只做确定性缺陷外科修复，不堆元基础设施”。

## 二、坏注释、抑制指令与导出 JSDoc 全量基线

| 观测维度 | `pack/src` | `mcp/src` | 最近 30 个 `src/` 提交增量（+8,077 代码 / +687 注释，7.8%） | 结论 |
|---|---:|---:|---:|---|
| 注释掉的死代码块 | **0** | **0** | **0** | 健康（零 Comment Traps） |
| `TODO` / `FIXME` / `XXX` | **0** | **0** | **0** | 健康 |
| 无牙护身符（`IMPORTANT` / `HACK` / `WORKAROUND` / `DO NOT REMOVE`） | **0** | **0** | **0** | 健康 |
| 宽抑制（`/* oxlint-disable */` / `@ts-nocheck` / `@ts-ignore`） | **0** | **0** | **0** | 由 `no-wide-suppress` 与 `.oxlintrc.json` 封死 |
| 具名 `oxlint-disable-next-line -- <理由>` | **12** | **0** | **3** | 含 1 处假理由掩盖真 bug（见 §四.1） |
| `BUG-NNN` 注释行 | **570** | **100** | **138** | L1/L2 冷库外键，严禁剥壳（见 §三） |
| `D\d+` / `V\d+` / `M1.*` / `Phase` 滞后号注释 | **133** | **13** | — | 历史引文（脚本面另有 `checks/` 30 + `tools/` 6），不做大水漫灌扫荡 |
| `@silent-catch` 结构化豁免 | **47** | **30** | **25** | 69 处合法，实锤 1 孤儿 + 7 非静默标（见 §四.2） |
| `Round-N` / `Wave-N` 注释 | **1**（`plan-core.ts:60` 合法术语） | **0** | **1** | 无滞后泛滥 |

**`export-jsdoc` 真实覆盖面**：运行 `auditExportJsdoc(ROOT)` 实测 `restrictedPackages: ["packages/deep-research-pack"]`、`resolvedEntries: 24`、`checkedNames: 97`、`violations: []`——仅守经 `package.json#exports` 可达的公开导出，不强制全部 4,723 行内部 JSDoc，保持现状即可。

## 三、为什么严禁剥除 `BUG-NNN` 注释（与 `pstack` 教条划清界限）

1. **冷库还原外键**：`probes/analyze/backlog-history.ts:103-145,253-336` 通过 L0 盘上热窗 → L1 `_backlog/_archived/ledger.json`（当前 `schema: 1`、**13 epochs**、`nextBugIdFloor: 1177`、`209 permanentGuards`）→ L2 `git ls-tree`/`git show <parentSha>` 精确还原历史缺陷卡（非严格 O(1)，复杂度为 O(epochs) 且依赖完整 git 历史）。在 `git blame` 被批处理或重构覆写后，源码里的 `(BUG-NNN)` 是还原攻击载荷的唯一索引键。
2. **测试树双门禁硬锁**：`tests/`（共 1,578 行注释含 `BUG-NNN`）中标题声称的 `BUG-NNN` 同时被 `guard-red-record`（`checks/verify/gates/f-repo.ts:212-265`：须解析 L0/L1 并配 `// 负例留证|夹具留证 YYYY-MM-DD：…BUG-NNN…` 块）与 `tests/checks/test-infra/guard-ledger.test.ts:55-68,149`（双向对账 `tests/fixtures/guard-ledger/ledger.json`）硬锁。
3. **语义含量高**：`pack/src` 570 行 `BUG-NNN` 注释中至少 **137 行**直接包含强不变量情态词（`never` / `must` / `refuse` / `fail-closed` / `禁` / `必须` / `不得` 等），绝不可按正则盲删。

## 四、红队 A 实锤的 4 处 Plane A 真外科债

与兄弟仓“近零坏账”不同，红队 A 对本仓豁免与抑制面做逐条 AST 核查后，实锤以下 **4 处具体真问题**：

### 4.1 假理由抑制遮蔽真实 stale-callback 缺陷（`BriefView.tsx:431`）
- `packages/deep-research-pack/src/client/research-final/BriefView.tsx:431` 写着 `// oxlint-disable-next-line react-hooks/exhaustive-deps -- setters close over latest props/state for current slide`，依赖数组仅 `[mode, safeIndex, totalSlides]`。
- 实查 `BriefView.tsx:163-171`：`setSlideMode` 与 `setSlideIndex` 并非稳定 React dispatcher，而是直接闭包 `onSlideModeChange` 与 `onSlideIndexChange` 的非 memoized 内联函数。若受控父组件更新回调而未变 `[mode, safeIndex, totalSlides]`，`keydown` 监听将触发旧回调。
- 其余 11 条 `oxlint-disable-next-line`（如 `guards/index.ts:237,239`、`index.ts:729,747,813` 同步守卫暂调已弃用 `snapshotEvents`）理由与源码相符。

### 4.2 `@silent-catch` 77 处中的 1 处脱钩孤儿 + 7 处非静默标
- 不抽全局吞错 helper（同兄弟仓 M4 教训：保留 `semantic-guardrails.test.ts` 对每个静默折叠点逐处写理由的防腐摩擦）。
- 按 `tests/checks/repo/semantic-guardrails.test.ts:171-202,487-509,1091-1102` 同口径 AST 审计（核对 `isSilentCatchStatements` `:183-196`），**77 处中仅 69 处真正落在需要豁免的静默 `catch` 内**，其余 8 处摘标后均不触发该守卫：
  - **1 处脱钩孤儿（非 `catch` 块）**：`mcp/src/sdk-client.ts:222` 在重构至 `parseStrictJson` 后，`/* @silent-catch: ... */` 残留在 `if (!strict.ok)` 分支里，直接删除；
  - **7 处非静默标记**（`catch` 已显式传递错误/状态，不属静默吞错）：`mcp/src/artifacts.ts:494`、`packages/deep-research-pack/src/client/research-evidence/ResearchEvidenceTab.tsx:101`、`src/client/start-and-chrome/StartCard.tsx:362`、`src/client/research-final/useEvidencePreview.ts:87`、`src/host/bundle-path.ts:45,67`、`src/session-log-fallback.ts:163`。其中 `src/host/bundle-path.ts:45` 与上一行 `:44` 的 `BUG-1095` 说明重复，直接删 `:45`；其余 6 处将误导性的 `@silent-catch:` 豁免标改为普通 `//` 理由注释（保留人类可读原因，让 `@silent-catch:` 严格只标识受门禁强制的豁免）。

### 4.3 `checks/type-escape-baseline.json`（v4）的 20 处过期行号与失实理由
- 当前账本共 **248 条**（`src/` 64 + `tests/` 184，`seamCaps: { 'src/client/contract/dsh-seam.ts': 5, 'src/host/dsh-seam.ts': 6 }`）。
- **20/64 条 `src/` 条目 `line` 已漂移指向非强转行**（如 `run-source-browser.ts:51,82,101,123`、`ResearchFinalTab.tsx:189,396,434`、`guards/index.ts:248,252,346`）——因 `checks/lib/repo/type-escape-ledger.ts` 只按 `(file, fingerprint)` 匹配而忽略 `line`。
- **全部 44 条 `src/client/*` 豁免复制粘贴同一 vendor 边界模板理由**，掩盖了纯局部逃逸：`src/client/method-library/model.ts:65` 的 `summaryOfEntry(entry as never)` 与 `vendor/dsh` 毫无关系，另有若干 `src/client/contract/`、`src/lib/`、`src/fetch-fallback/` 处可用 `isRecord`/`asRecord` 收窄。
- **`model.ts:65` 隐藏空安全隐患（二次核查实锤）**：`tests/cockpit/client/method-library/method-library-model.spec.ts:104-108` 传入不含 `legacyText` 的 `{ name, sections }`，而 `src/lib/method-library/library-fold.ts:374` 使用严格相等 `entry.legacyText === null`。移除 `entry as never` 时必须同步放宽 `summaryOfEntry` 入参为 `Pick<LibraryEntry, 'meta' | 'sections'> & { readonly legacyText?: string | null }`、将 `:374` 改为 `entry.legacyText == null`（或 `typeof entry.legacyText !== 'string'`），并把 `filterLibraryEntries` 泛型约束到该最小结构类型，否则测试编译失败或运行期抛 `TypeError`。

### 4.4 类型逃逸守卫漏拦 `as { ... } | undefined|null`（AST 实扫 `pack/src` 21 + `tests/` 43）
- `checks/lib/repo/type-escape-ledger.ts:44` 的 `isTypeEscapeAs()` 只判断 `ts.isTypeLiteralNode(node.type)`，**放过了联合类型包装的字面量强转**（`as { ... } | undefined`、`as { ... } | null`）。
- 真实 TS AST 扫描（`ts.isUnionTypeNode` 含 `ts.isTypeLiteralNode`）实测全仓共 **64 处**现存绕过：
  - **`pack/src` 21 处（13 文件）**：含 19 处非 seam（`session-follow.ts:121`、`workspace-files.ts:24`、`ResearchHubPanel.tsx:100,119`、`ResearchHeaderPill.tsx:47,105`、`ResearchSidebarBrowser.tsx:191,204,218`、`ResearchInboxCard.tsx:141`、`StartCard.tsx:307,309`、`guards/index.ts:396`、`index.ts:798`、`hitl-fold.ts:54,63`、`research-projection.ts:131,139,424`）+ **2 处 seam**（`src/host/dsh-seam.ts:67,80`）；
  - **`mcp/src` 0 处**；
  - **`tests/` 43 处**（v4 账本同样管辖 `tests/`）。
- **棘轮硬约束**：`tools/hooks/type-escape-ratchet.ts` 与 `compareTypeEscapeLedgers`（`checks/lib/repo/type-escape-ledger.ts:191-226`）硬锁**禁增任何新豁免、禁抬高 `seamCaps`**，且两份 seam 文件当前均已满顶（`client/contract/dsh-seam.ts` 5/5、`host/dsh-seam.ts` 6/6）。因此 S2b **不可**对新增命中“按规定登记”，必须在同一提交内将纳入扫描的命中全部收窄重构至零新增豁免。建议 S2b 范围仅限生产 `pack/src`（21 处），将 `tests/` 43 处测试夹具排除在外。

## 五、Plane A 结论边界

- **不做**：不剥 `(BUG-NNN)`、不批清 133+13 行 `D\d+`/`V\d+` 滞后号、不抽通用 `@silent-catch` 封装、不拆 `export-jsdoc`、不把注释检视混入 `reviewing-a-delivery`。
- **建议修（归入 S2a/S2b）**：修 `BriefView.tsx:431` 真实闭包缺陷；清 `mcp/src/sdk-client.ts:222` 孤儿，7 处非静默 `@silent-catch` 去假豁免标（`bundle-path.ts:45` 去重删除，其余 6 处转为常规 `//` 理由注释）；修 `model.ts:65` `entry as never` 并同步修复 `library-fold.ts:374` 空安全与入参类型，对齐 `type-escape-baseline.json` 过期行号与模板理由；将 `type-escape-ledger.ts` 联合字面量扩面（建议仅扩 `pack/src` 21 处、同提交零豁免收口）列为独立可选子切片 S2b。
