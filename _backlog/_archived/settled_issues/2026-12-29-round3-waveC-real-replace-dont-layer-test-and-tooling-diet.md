---
status: 已结
opened: 2026-12-29
---

# 推敲：Round 3 Wave C — 真 Replace-Don't-Layer 测试减负与真实边界补位

> 立卡：2026-12-29 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/testing/2026-12-29-round3-waveC-replace-dont-layer-test-diet.md`（业务验收 owner：用户）
> 来源研究：[what-and-eval-not-how-round3](../research/what-and-eval-not-how-round3/README.md) · [26 份脆测试切割表与 4 簇整合蓝图](../research/what-and-eval-not-how-round3/2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md)

**问题与期望结果：** 替代 `20375df4` 删空行/注释的假减负：按已核实的逐文件切割表将 **26 份脆 `readFileSync(pack/src)` 正则测试**（+ 2 份混杂与 6 份全树静态守卫）迁回公开 Seam / AST 或删除冗余；对 4 大叠层测试簇执行零 Oracle 流失的 **Replace-Don't-Layer** 整合；补齐 1,230+ 历史缺陷证明长期盲区的真边界 Oracle（`SessionProjectionCache`、点击前断言、`@media print`、`pnpm dsh` bin、`>32MB` zstd）；并剪除 `client-load*` 中约 150–240 L 重复的纯 DOM 文本断言。
**当前情况：** 逐文件处置清单（精确行号、覆盖关系、保留项）与 4 簇目标架构已全部写入施工图纸。
**未决问题：** 无（依赖 Wave B 收口后以最终深模块 Seam 开展零返工替换）。
**下一步：** Wave B 合入后以 `/goal` 分批执行（每批 `<=25` 文件，严格先搬迁验证后删旧）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 遵循 `docs/testing.md` 五面与失败类选层原则；不设代码覆盖率百分比硬红线；不把真模型评测或浏览器测试混入 keyless 回归；保留 `tests/cockpit/shared/` 至少 2 份多域测试（`pack-mirror.test.ts:62`）与 `test-surface.test.ts` 传递可达性。
- **反 Goodhart 硬红线：** 严禁删空行、注释、`负例留证` 或减弱断言凑 LOC 比例；每删除一个旧测试，必须能指名保留其唯一回归 Oracle 的新位置。

## 方案与取舍

1. **切片 C1（清零 26 份脆 `readFileSync(pack/src)` + M1/M2 + 6 份全树静态守卫）**：严格按 [切割表 §2](../research/what-and-eval-not-how-round3/2026-12-29-client-topology-test-cutsheet-and-real-run-forensics.md) 逐项重写至公开 Seam、升级为真实 TS AST（`credentials-status`/`approval-ux`/`data-plane-invariants`/`final-version`）、并入 `design-system-contracts` 或删除已行为覆盖项（`product-invariants:31-39`、`content-injection:31-36`、`v55:377-386`、`rerun-triage:35-41`、`research-sidebar:1706`、`v61:131`、`artifact-read:94-111`、`semantic-guardrails:1212-1217`）。
2. **切片 C2（Final Tab 与 ResearchEvidence 客户端簇整合）**：12 份叠层文件（`4,619 L`）→ 4 份聚焦文件（`final-lifecycle`、`final-studio-views`、`final-prefill`、`research-evidence`，`~2,070 L`）；2 条错放 `ResearchToolCard` 迁 `research-status/`，`v55-studio-contracts.spec.ts` 瘦身至 `~620 L`（保跨域契约）。
3. **切片 C3（Method Library、`guards-effect` 与 `research-sidebar` 整合）**：
   - Method Library：`hooks.spec.ts` / `queue.spec.ts` 随 `method-library-reducer` 去重 19×45–70 L 样板，保留 fast-check `state-machine` 迁至纯 reducer，合 3 份重复 heading/fold 小件；
   - `guards-effect.spec.ts`（`2,918 L` 代码）→ 共享 harness + 4 份主题文件（`~2,150 L`）；
   - `research-sidebar.spec.ts`（`2,301 L` 代码）→ 顶层 `afterEach(cleanup)` + 2 份 `sidebar/` 文件（`~1,440 L`），错放 `BUG-772` 与 `BUG-646/664` 归位。
4. **切片 C4（4 大真边界 Oracle 补位 + `client-load*` 瘦身）**：
   - 新增真 `SessionProjectionCache` 部分命中 `ver: 1` 集成测试（覆盖 `0.4.27` 盲区）+ 种子 `client-load-home` 加 `session_projcache`；
   - `client-load.entry.ts` 点击前先断 `[data-research-row-phase]` 与 `otherExpanded` 稳态，补 `@media print` 真浏览器几何验证；
   - 新增 `pnpm dsh` 真 bin 入口冒烟（防 `BUG-1262` 静默空跑）与 `>32MB` 合法 zstd 会话读取测试（防 `BUG-1266`）；
   - 剪除 `client-load.entry.ts` 与 `client-load-audit.support.ts` 中 ~150–240 L 已由 `tests/cockpit/client/` 覆盖的纯 DOM 文本断言（保留全部 Blink 几何/`elementFromPoint`/`color-mix`/拖区 5 点/WS 1012）。

## 判据形状

不适用（本卡重构测试组织与补位真边界 Oracle，新增判据以各自 `Pass → Fail → Pass` 负控证明）。

## 验收标准

- [x] 26 份脆 `readFileSync(pack/src)` 正则测试清零（**`26 → 0`**；14 份合法 AST/图/词典/编译守卫保留），M1/M2 与 6 份全树静态守卫按切割表收口（`b9dc7657`、`2da43e65`；`cc150e7e` 补强 `data-plane-invariants` AST 扫 `window/globalThis/self.localStorage` 与括号访问）。
- [x] 4 大叠层簇零 Oracle 流失整合完成，全部原有唯一 `BUG-*` 回归断言在新文件中可追踪，消失 `BUG-*` 为 **0**，并修复 Fresh-Context 审查发现的 `BUG-454` portal 断言与 `BUG-472`/`BUG-799` `负例留证` 头（`9da90c10`、`00ace3dd`、`7be7f6e8`、`a7cdef6b`、`cc150e7e`）。注：以零流失为先，Final Tab/Evidence 与侧栏实际重排体量如实记录于毕业 Note，未强砍测试凑 LOC 比例。
- [x] 4 项真边界测试（`SessionProjectionCache` 部分命中、点击前稳态 + `@media print`、`pnpm dsh` bin、`>32MB` zstd）核实就位并全绿，同时修复相邻漏口 `checks/smoke/team-preflight.e2e.ts:252` 的 32 MiB zstd `maxBuffer` 上限。
- [x] `pnpm docs:gen` 同步 `tests/INDEX.generated.md`；`pack-mirror.test.ts`、`test-surface.test.ts`、`verify`（45/45）、`pnpm test`（410/410 文件 / 3,620/3,620 用例）、`typecheck`（5/5）、`dup`（0 克隆 / 548 文件）、`release:check`、`client-load.entry --seed`（含 `UI=9 disk=9`）与 `mutation.e2e`（40/40 killed）全绿。
- [x] 诚实版 `measure-seam-ratio.ts` 输出非桶真实 Seam 占比 `120/838 = 14.3%`（`exports=7.2%`、`run-facades=7.2%`、`forbidden-barrel=0`）与公平纯代码比 `(tests+checks)/prod = 2.61x`（含 `probes+tools` = `2.80x`）。

## 关闭条件

已满足：毕业 Note 已沉淀于 `notes/implemented/testing/2026-12-29-round3-waveC-replace-dont-layer-test-diet.md`，Fresh-Context 双轴审查 Major/High-value Minor 已于 `cc150e7e` 修闭复验，本卡更新 `status: 已结` / `可关闭：是` 并同变更归档至 `_backlog/_archived/settled_issues/`。
