---
topic: shape-data-and-evals-adoption
intent: 完成 C4.2–C4.5 源码级深研与量化拍板，给出 zodToDshWireSchema 实跑设计、4 组重复解析与原子写落点、ResearchFinalTab 状态机、测试减负真实 LOC 账本与研发轻流程精确行锚
---

# 主线 4（v2 挖透定性）：代码单源收口、测试抗脆减负与研发轻流程

> 对应 `05-shape-data-and-evals` 的 `input-data-and-schema.md`（权威 Schema 单源、构造式建模、并发原子写）、`output-behavior-and-evals.md`（双编辑抗脆标尺）与 `delegation-and-state-schema.md`（5 放 3 删派活 + 异源复查）。
> 本稿已对 `vendor/dsh` `assertSupportedJsonSchema`、`zod@4.6.6` 实跑、4 组重复解析源码、全仓 39 份 `readFileSync` 测试、46 份 `self-referential` 与 19 份波次堆叠文件完成精确量化核查。

---

## 〇、主线 4 最终拍板摘要

| 编号 | 子项 | 拍板 | 核心实证与纠偏 |
|---|---|---|---|
| **C4.1b** | `mcp/src/` 9 处类型逃逸清零 + `job.json` 边界强解析 | **✅ 已交付（Wave 0）** | 永久零豁免纳管 `type-escape-ledger`；`parsePersistedJobRecord` 编译期穷举（[已结卡](../../_archived/settled_issues/2026-12-26-mcp-type-escape-and-job-boundary-closure.md)） |
| **C4.1a** | `escape-rate-ledger` 2026-12 续记 | **⏸ 延后至 12 月末** | 当前 12-26 未结月，月末收口一次记实最准（门禁 2027-01-14 过期） |
| **C4.2** | MCP 三头漂移收口 & 兼容毒饵清理 | **✅ 做（输入+输出双单源；选择性删旧）** | 实跑 `zod@4.6.6` + 真 `assertSupportedJsonSchema` 证实 45 行 `zodToDshWireSchema()` 100% 覆盖 5 输入 + 5 输出 Schema（净删 ~400 行）；一波删 V1 `getReport()`，**保留有 BUG-951/956 守卫的旧指纹与 `report.content` 兜底槽** |
| **C4.3** | 4 组重复解析收口 & 非原子写补齐 | **🟡 局部做（3 并 1 收；5+2 写点补齐）** | Zstd 抽 host-only `zstd-frames.ts`；Evidence 仅并 `parseEvidenceMeta`/`isGapCardText`（**顺修 `e.supports === t.id` 多 topic 漏计真 bug**）；Semver 经 `domain.ts` 导出净删 105 行；`isRecord` 按域收 2 正本（修 3 处漏判数组）；补齐 5 处主落盘 + 2 处附属落盘（`export-dist.ts:151` 写 `mkdtempSync` 不动） |
| **C4.4** | `ResearchFinalTab` 状态机 & 测试资产减负 | **🟡 局部做（先清脆测再改 UI；修正 `≤2.63` 伪目标）** | **诚实数学结论**：当前比值 `3.29`（`159,396 / 48,477`），压回 `2.63` 需砍 31,901 LOC，但全仓脆正则 + 19 波次文件归并天花板仅 **~2,260–3,145 LOC**（46 `self-referential` 为 6,193 LOC 真纯函数测不可删）→ 诚实定标为 **0 脆 CSS 正则 + 0 波次堆叠 + 净减 ≥2,200 LOC**；先清锁 `claimsFilter` 的脆正则，再用 `FinalBundleState` reducer 收口 `ResearchFinalTab` 24 个耦合态 |
| **C4.5** | 研发轻流程增补（5 放 3 删 / 双编辑 / 异源复查） | **✅ 做（零新增门禁）** | 3 份目标文档均不在 `doc-budgets.json` 14 项上限内，按精确行锚各增 5–12 行（总增量 ~1.1 KiB） |

---

## 一、C4.2：MCP 三头漂移收口与兼容毒饵裁决

### 1.1 对照真 `vendor/dsh` `assertSupportedJsonSchema` 实测结论
`vendor/dsh/packages/core/tools/src/json-schema.ts:75-389` 仅允许 8 约束（`type`/`oneOf`/`properties`/`required`/`additionalProperties`/`items`/`enum`/`const`）+ 4 注解（`description`/`title`/`default`/`examples`）；明确拒绝 `$schema`/`anyOf`/`minLength`/`maxLength`/`minimum`/`maximum` 与 `type: ['string','null']` 数组形式。

2026-12-26 在本仓 Node 24 + `zod@4.6.6` 实跑结果：
- 5 个输入 Schema 经白名单剥离后 **100% 通过真 `assertSupportedJsonSchema()`**，且与手写 `*_INPUT_WIRE_SCHEMA` 结构逐字段全等；
- 输出 Schema 的 `.nullable()` 在 `zod@4.6.6` 会吐出 `type: ['string','null']` 或 `anyOf: [T, { type: 'null' }]`——在 `zodToDshWireSchema()` 中加 10 行规约（`type[]` 与 `anyOf` 统一拆为 `{ oneOf: [...] }` 且注解留外层），即可 **100% 覆盖全部 5 输入 + 5 输出 Schema**。

### 1.2 精确落点与兼容毒饵处置
1. `mcp/src/schemas.ts`：新增 ~45 行 `zodToDshWireSchema(zodSchema)`；给 5 个输入 Zod 补 `.describe(...)`；定义 5 个输出 Zod（含共享 `ReadinessDetailsOutputSchema` / `ClaimsSummaryOutputSchema` / `PendingQuestionOutputSchema`）；全部 10 个 `*_WIRE_SCHEMA` 改为派生，净删 ~400 行手抄对象；
2. `mcp/src/types.ts`：`JobStatus`/`HitlMode`/`CallerPreferences`/`InquireInput`/`ReportViewMode`/`ReportArtifactKind` 及输出视图类型改由 Zod 派生；**特例保护 `AnswerInput` 保持判别联合**，在 `schemas.ts` 补 6 行 `narrowAnswerInput(raw)` 供 `tools.ts` 零逃逸调用；
3. **兼容毒饵逐项拍板**：
   - **一波删**：`mcp/src/service.ts:1875-1909` V1 `getReport()`（全仓仅 `checks/smoke/mcp-contract.entry.ts:249,327,388,449` 4 处调用，同 diff 迁为 `getReportView(..., { view: 'full', exposeLocalPaths: true })`）；
   - **保留**：`legacyRequestFingerprint`（BUG-951 守卫锁死，留至 `mcp` 首次公开发版 `v1.0` 清退）、`JobReportArtifact.content`（BUG-956 无盘兜底正文活路径，仅修注释去“历史 V1”误导）、`verifiedOf`（1 行兜底，BUG-952 守卫已锁）。
4. **测试计划**：在 `mcp/tests/unit/deals-guard-compat.spec.ts` 新增 `zodToDshWireSchema()` 过真 `assertSupportedJsonSchema()` 测试 + 5 工具真实返回值过 Output Zod `safeParse()` 双向锁；跑 `pnpm test:mcp` + `mcp typecheck/build` + `mcp-contract.entry.ts --suite=all`。

---

## 二、C4.3：4 组重复解析与非原子写逐点拍板

### 2.1 4 组重复解析
1. **多帧 Zstd 日志解码（做，消除双向分叉）**：新建 `packages/deep-research-pack/src/lib/shared/zstd-frames.ts`（登记 `faces.json` `host` 面 + `tsconfig.host.json`，仅引 `node:zlib`），导出 `decodeZstdFrames(buf, opts)`（统一内置 skippable frames + `contentSize` + 8MB/32MB 防炸弹上限 + 可选三态/尾换行校验）；`session-log-fallback.ts` 与 `checks/lib/shared/session-log.ts` 双向委托，净删 ~110 行。
2. **Evidence / Topics / Question（局部做，顺修真 bug）**：`checks/lib/analyze/run-dashboard-core.ts` 直接复用 `pack/src/lib/run/evidence-matrix.ts` 的 `parseEvidenceMeta` + `isGapCardText`，**修复原 `e.supports === t.id` 导致多 topic 证据卡 `[T1, T2]` 漏计为 0 的真缺陷**；`parseTopics` / `parseQuestion` 关注不同字段，不强并。
3. **Semver 区间解析（做，净删 105 行）**：`packages/deep-research-pack/src/domain.ts` 转发导出 `satisfiesVersion`（自 `./lib/shared/version-range.ts`），`mcp/src/doctor.ts` 改为 1 行直调。
4. **`isRecord` 27 处副本（局部做，按域收 2 正本）**：`checks/` + `tools/` 的 19 处副本统一改为 import `checks/lib/shared/unknown-readers.ts`（同步修复 `release-check.ts:29`、`channel-start.e2e.ts:100`、`record-archive-seal.ts:17` 3 处漏判 `!Array.isArray` 的高危分叉）；`pack/src/` 5 处副本收进 `src/lib/shared/text-fold.ts` 导出 `isRecord`；`mcp/src/service.ts:126` 仅 1 处 3 行内部 helper 不跨包强并。

### 2.2 非原子写逐点补齐
- `mcp/src/` 新建极简 `mcp/src/atomic-fs.ts`（`openSync(tmp, 'wx', 0o600)` + `fsyncSync` + `renameSync` + `catch` 删 tmp + symlink/hardlink 防护），统一替换 `mcp/src/service.ts:593`、`mcp/src/bootstrap.ts:76`、`mcp/src/sdk-runner.ts:166`（原裸写 `research-defaults.json`）；
- `checks/lib/shared/safe-write.ts` 拆出复用原语 `atomicWriteFile(target, text)`，统一替换 `checks/lib/channel/channel-cache.ts:255`（`writeJsonAtomic`）、`tools/channel/run-driver.ts:496-499`（3 处 `persistVerdict`）、`tools/release/export-dist.ts:217`（`_dist/安装手册.md`；L151 写 `mkdtempSync` 临时目录不动），并顺带补齐 `tools/release/market.ts:68` 与 `checks/lib/harness/artifact-freshness.ts:127`。
- **测试计划**：Zstd 同源差分（skippable/炸弹/坏中间帧/尾截断）、`run-dashboard-core` 多 topic 证据卡先红后绿、`mcp` Semver 同源验证、原子写失败零 `.tmp` 残留 + symlink 拒写负控。

---

## 三、C4.4：`ResearchFinalTab` 状态机 & 测试资产减负真实账本

### 3.1 `ResearchFinalTab.tsx` 具名数据形状与重构顺序
- **实测现状**：组件含 **34 个 `useState`**，其中 **24 个**耦合加载/刷新态，靠 `resetContentFields`/`failLoad`/`load` 手工同步 20+ 次 `setXxx`。
- **精确设计**：新建纯 reducer `src/client/research-final/final-bundle-state.ts`（`FinalBundleState = loading | failed | ready(data, reloading, reloadFailure, stale, loadEpoch)`，5 个 action：`doc-reset`/`load-start`/`load-succeeded`/`load-failed`/`mark-stale`），把轮询/监听/加载收进 `useFinalBundleLoader.ts`，`inspectedRel`+`inspectedEntry` 合并为 `StudioInspectionState | null`，其余轻量 UI 态与 DOM ref 保持独立 `useState`。
- **强制前置顺序**：因 `exploratory-round5-ui-contracts.spec.ts:178` 含源码正则锁死 `const [claimsFilter, setClaimsFilter]`、`final-tab-patterns.spec.ts:38` 扫 `ResearchFinalTab.tsx` 源码，**必须先完成下方脆正则清理，再重构 `ResearchFinalTab.tsx`**；重构后过 `final-loading-state-machine.spec.ts` PBT + 全部终稿单测 + `client-load.entry.ts` 真浏览器几何验证。

### 3.2 测试资产减负精确量化账本（粉碎 `≤ 2.63` 伪目标）

**2026-12-26 实时精确统计**：
- `pack/src`（不含 `.css`）：**48,477 LOC**（`mcp/src`：8,237 LOC，生产合计 **56,714 LOC**）；
- `tests/`：**103,081 LOC**（`mcp/tests/`：4,867 LOC）；`checks/`：**56,315 LOC**（其中 `checks/lib/` 39,295 + `checks/smoke/` 11,696）；
- `LOC(tests+checks)/LOC(pack src 无 CSS)` = **`3.29`**（要降回 `2.63` 需净减 **31,901 LOC**！）。

**三类债务真实天花板**：
1. **脆 `readFileSync` 源码/CSS 正则块**（全仓 39 个命中文件中，24 个含脆正则块共 ~2,050 LOC，12 个为合法架构静态守卫不可盲删，3+ 个读 temp/fixture）：全部清退/迁真浏览器 `client-load.entry` 或 RTL 行为断言 → 预计净减 **~800–1,200 LOC**；
2. **19 个波次 / BUG 堆叠文件**（合计 5,756 LOC / 175 条 `guard-ledger` 绑定：`research-bugs-657-679` 1,898L、`research-bugs-640-656` 1,307L、`exploratory-round5-ui-contracts` 246L、`research-bugs-771/772`、`round8-wave5`、`round7-*` 6 份、`round8-*` 4 份、`mcp` `round*` 3 份）：按行为域归并去重样板（**零丢失行为覆盖**）→ 预计净减 **~1,310–1,695 LOC**；
3. **46 个 `self-referential` 文件**（6,193 LOC）：经核查全部为有价值的纯函数单测（仅因未用 `fsRead`/`react`/`vendor` 归类），**绝不可删**；仅约 6–8 份可对接规范语料/真 `Context` 压降 `SELF_REFERENTIAL_BUDGET`（`46 → ≤40`，不净减 LOC）。

**诚实拍板**：
- **Wave 2（Batch 8 / C4.4 必达指标）**：① 脆 CSS `readFileSync` 正则块清零（24 文件拔除）；② 19 份波次/BUG 堆叠文件归并清零（19 → 0）；③ 净减测试与校验资产 **≥ 2,200 LOC**；④ `SELF_REFERENTIAL_BUDGET` 压降至 `≤ 40`。
- **Wave 3（独立体量治理专题，若确需压总比值）**：以 `pack+mcp` 为分母并将 `LOC(checks)/LOC(prod)`（现 0.99）单独立账，专攻 `checks/lib/`（39.3k LOC）死代码审计 + 慢冒烟退役 + `tests/cockpit/` 公共 RTL 工厂抽取（潜在减 8k–12k LOC）。
- **不可跳过的 4 步机械维护**：① 迁入目标域 spec 的用例标题保留 `BUG-nnn`；② 同步 `tests/fixtures/guard-ledger/ledger.json`（被 `client-load.entry` 吸收的 CSS 项转 `smoke-only`）；③ 旧路径登记进 `checks/test-path-redirects.json`；④ 跑 `node tools/record/record-asset-ledger.ts` 并同步调低 `SELF_REFERENTIAL_BUDGET`。

---

## 四、C4.5：研发轻流程精确改动点（零新门禁、零预算冲突）

3 份目标文件均不在 `checks/doc-budgets.json` 14 项上限表内（不动根 `AGENTS.md`），总增量 ~1.1 KiB：
1. `docs/guides/dev-loop.md` §1.3 第 91 行后追加 1 条 bullet（~320 B）：**子代理派活短约（5 放 3 删）**（放：输入/输出形状、边界不变量、最小红灯命令、精确 file:line、明确不做；删：过程叙事、写死内部 How、无关背景卷）。
2. `.agents/skills/reviewing-a-delivery/SKILL.md` 第 23–25 行追加 1 句（条件允许优先异源/跨厂商模型独立复核；单厂商时在「显式未覆盖」注明同厂商复核局限）+ 第 38–39 行补入**双编辑标尺第二翼（等价内部重构不红）**（共 ~480 B）。
3. `.agents/skills/adding-a-test-asset/SKILL.md` §四第 70 行后追加 1 条 bullet（~280 B）：**双编辑抗脆标尺（改坏必红 + 重构不红，禁 `readFileSync` 源码/CSS 正则）**。

---

## 五、推荐分批顺序与什么会改变结论

- **Batch 7（Issue #9：C4.2 + C4.3）**：MCP 单源 Schema + 删 V1 `getReport()` + 4 组重复解析收口 + 7 处原子写补齐；
- **Batch 8（Issue #10：C4.4 + C4.5）**：**先清脆正则 + 归并 19 份波次文件（过 `guard-ledger` + `asset-ledger` + `test-path-redirects`）→ 再重构 `ResearchFinalTab.tsx`（过 PBT + `client-load.entry`）→ 补 C4.5 三处轻文案**。
- **什么会改变结论**：① 12 月末续记 `escape-rate-ledger` 若显示 `src/client/` 仍是 P0/P1 主逃逸面，应把 Batch 8 提到 Batch 7 之前；② 若 `vendor/dsh` 上游未来放宽 `assertSupportedJsonSchema` 关键字子集，`zodToDshWireSchema()` 可进一步收缩。
