---
status: 已结
opened: 2026-12-29
---

# 推敲：Round 3 Wave A — P0 止血、0 冲突回退 `20375df4`、8 工具链路打通与反 Goodhart 守卫

> 立卡：2026-12-29 ｜ 状态：已结 — Wave A 全部落地并通过全量电池与 Fresh-Context 双轴审查修复，去向：implemented — [Note](../../../notes/implemented/process/2026-12-29-round3-waveA-p0-repairs-and-anti-goodhart-guards.md)（2026-12-29） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/process/2026-12-29-round3-waveA-p0-repairs-and-anti-goodhart-guards.md)（业务验收 owner：用户）
> 来源研究：[what-and-eval-not-how-round3](../../research/what-and-eval-not-how-round3/README.md) · [Goodhart 验尸](../../research/what-and-eval-not-how-round3/2026-12-29-round2-goodhart-autopsy-and-p0-regressions.md) · [8 工具全生命周期规格](../../research/what-and-eval-not-how-round3/2026-12-29-8tool-lifecycle-and-cross-surface-parity-spec.md)

**问题与期望结果：** 二轮后期在裸数值代理压力下留下已交付 P0 损坏（8 个截断 lens、minified `lens-fanout.js`、单行 `delivered.json`/`verdicts.json` 模板自相矛盾、`synthesis` 跳号、`question-patterns` 假引用）、运行期 8 工具 v1+v2 死锁（`claims_submit`、`findings_commit_index`、`protocol_commit` 3 条红路径、`verdicts` 无版本隔离、`writeBundleSlugsOf` 盲区）、`mcp/bootstrap.ts` 漏拷 4 项、`20375df4` 剥除 20,443 行空行/注释/697 处 `负例留证` 与伪桶 `src/public-api.ts`、以及 `78b9c722` 留下的 8 处活文档失实。完成后所有 P0 归零，诚实度与内容完整性有咬合守卫保护，且根 `AGENTS.md` 净增 `+0 B`。
**当前情况：** 已完成全部源码取证并实证 `git revert --no-commit 20375df4` 零冲突。
**未决问题：** 无（D1 = A、D2 = A 已拍板并落地；D1 全链路预冻结/运行态措辞切换按计划归 Wave D）。
**下一步：** 用户确认 D1/D2 后以 `/goal` 启动本卡实施（首个切片执行 0 冲突回退与 P0 止血）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 已核对 `docs/contracts/code-discipline.md`、`docs/contracts/review-standards.md`、`docs/testing.md`、`docs/policy.md` 与 `notes/rejected/`（零违背既有否决项；`vendor/dsh/` 绝对只读、`checks/root-layout.json` 不动、`AGENTS.md` `+0 B`）。
- **已验证前提：** `20375df4` 之后仅有 `062c3731`、`1bceb60e` 两笔提交，与 `tests/`/`checks/`/`packages/`/`mcp/` 零重叠；`content/manual.md` 本身无断词截断；新增 `src/lib/` 文件须登记 `faces.json` 与 `tsconfig.host.json`；重构命中 `mutation-core.ts` 时须同步 40 个策展锚点。

## 方案与取舍

1. **切片 A1（0 冲突一键回退与指标纠偏）**：`git revert --no-commit 20375df4` 还原 619 文件（697 处 `负例留证`、3,568 行 JSDoc、空行）并删除未发布伪桶 `src/public-api.ts`；重写 `tools/record/measure-seam-ratio.ts`（覆盖静态 `from` + 动态 `import()`、严禁非 `package.json#exports` 桶、同步打印公平纯代码 LOC 比）。
2. **切片 A2（内容与模板 P0 止血）**：`git checkout 2ab4d8b8~1` 恢复 8 份 `content/lenses/*.md` 与 `content/waves/lens-fanout.js`；恢复多行 `content/templates/run/{delivered,verdicts,claims,protocol}.json` 并修正 `delivered.json` 模板自相矛盾（不再诱导写 `"critical":0` + `no machine audit`）；修复 `synthesis/SKILL.md` 跳号与 H2 契约、对齐 `question-patterns/SKILL.md` 及其 6 段引用。
3. **切片 A3（8 工具 v1+v2 死锁与 MCP 单源止血）**：
   - `claims_submit`：已冻结则校 `final/v<N>.md`，未冻结则校工作稿 `final.md`（强制 `finalRef === maxFrozen + 1`）；限定 `evidence[]` 为 `isEvidenceCardName`；claim URL 须逐字见于引用证据卡 `source_url`；**`finalRef` 升版时原子归档旧 `review/claims.json` + `review/verdicts-r*.json` 至 `review/v<old>/`** 彻底打通 v2 rerun。
   - `findings_commit_index`：允许 `gap !== 'supported'` 时 `evidence: []` 并校 `isEvidenceCardName` / 拒缺口卡 / 校 `lens_gaps`。
   - `protocol_commit` + `protocol-audit`：单源 `designBodyOf`（`deviations` 置外）、首次 `--write` 回填 `v1..vN` 合法快照、approved 状态强制 `protocol: vN` `decision_note`。
   - `journal-wire.ts`：定义 `RESEARCH_WRITE_TOOLS` 接入 `writeBundleSlugsOf`、`latestWriteBundleSlugOf`、`research-projection`、`status-scan.ts`。
   - v2 守卫：`delivery-prereq.ts` 在 `targetVersion >= 2` 强制命中 `v${targetVersion}`；`hasAskGuardReviewArtifact` 校 v3 `finalSha256`。
   - `mcp/src/bootstrap.ts` + `doctor.ts`：从 `dsh-deep-research-pack/domain` 导出 `requiredInstalledFilesOf(pkg)` 单源派生（补齐漏拷的 `locale-review-readiness`、`locale-research-tools`、`locale-evidence-tool`、`icon.svg`）。
4. **切片 A4（永久内化与文档对账，按 D2）**：新增 `content-integrity` 守卫（防截断/未闭合引号括号/跳号/超长单行压缩）；新增 keyless 8 工具 v1+v2 全生命周期集成测试（`<2s`）；`docs/contracts/review-standards.md` 新增 **RS7 · 反 Goodhart 与指标诚实性**、`reviewing-a-delivery` 加 Goodhart 核查项；按 D2 清理 8 处活文档/台账失实并补回 `module-entrypoint-graph` 文档行。

## 判据形状

- 权威事实：`package.json#files`、`final.md` / `final/vN.md`、`review/v<old>/`、单源 `designBodyOf` 与 `content/` 原文。
- 读取方：`content-integrity` 守卫、keyless 8 工具生命周期测试、`measure-seam-ratio.ts`、`protocol-audit`、`mcp/bootstrap` / `doctor` 与审查期 RS7。
- 坏输入：截断/未闭合引号括号/跳号/压缩 JSON/JS → 红；伪桶 `export *` → 红；`claims_submit` 缺 `final/v1.md`（有 `final.md`）或 v2 rerun → 绿（错误 `finalRef` 或缺工作稿 → 红）；`bootstrap` 漏任一 `package.json#files` → 红。
- 旧形态：`src/public-api.ts`、`PACK_ITEMS_TO_COPY` 手抄清单、`coreDesignBodyStringOf` 6 键副本、单行压缩模板直接删除/替换。
- 反证：每个新守卫与修复均实跑 `Pass → Fail（注入回归）→ Pass`。

## 验收标准

- [x] `20375df4` 剥除的空行、697 处 `负例留证` 续行与 `checks/lib/` JSDoc 已无损恢复，且 `packages/deep-research-pack/src/public-api.ts` 已删除。
- [x] `content-integrity` 通过（且故意截断句/跳号/未闭合引号反证必红）；8 个 lens 与 `lens-fanout.js` 可读完整，`delivered.json` 模板不再自相矛盾。
- [x] keyless 8 工具全生命周期集成测试（覆盖 **v1 首交付** + **v2 证据扩张 rerun 含 v1 用满 2 轮** + 全空 `evidence: []` `findings_commit_index` + `protocol_commit` 追加 `deviations` 与 run 内升版 + 窄工具会话 `writeBundleSlugsOf`）`<2s` 全绿且见过红灯。
- [x] `mcp/src/bootstrap.ts` 与 `doctor.ts` 均由 `requiredInstalledFilesOf(pkg)` 单源驱动（缺任一 `locale-*` 或 `icon.svg` 必红）。
- [x] 诚实版 `measure-seam-ratio.ts` 计入动态 `import()`、排除未发布桶并同时输出公平纯代码 LOC 比（不设刷分式强制阈值）。
- [x] `docs/contracts/review-standards.md` 已落 **RS7**、`reviewing-a-delivery` 已加 Goodhart 核查、8 处活文档失实清零（含补回 `module-entrypoint-graph`），且根 `AGENTS.md` 字节数 `<= 6,212 B`（净增 `<= 0 B`）。
- [x] 全切片 `<=25` 文件（`git revert 20375df4` 单独一笔除外），经 Fresh-Context `Spec + Standards + RS7` 三查通过；`node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm release:check`、`pack.e2e`、`preset.e2e` 全绿。

## 关闭条件

全部验收标准满足、同变更沉淀 `notes/implemented/process/2026-12-29-round3-waveA-p0-repairs-and-anti-goodhart-guards.md`、更新本卡 `status: 已结` 与 `可关闭：是` 并 `git mv` 入 `_backlog/_archived/settled_issues/`。
