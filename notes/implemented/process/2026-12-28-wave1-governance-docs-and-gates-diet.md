# Agent Note: Wave 1 治理文档压缩、68 → 45 L0 门禁收口与旧台账退役

Status: implemented

## Problem

一轮采纳治理方案后（`bee8ba38` + `e210f35a`），仓库出现明显的治理自重反噬：L0 门禁膨胀至 68 道，`gates-cases.ts` 达 1,754 行；手维护的 guard-ledger、asset-ledger 与失修的 escape-rate-ledger（停滞且与运行质量脱节）合计逾 1.3 万行 JSON/Markdown，成为历史提交返工 Top-8 的记账负担；常驻文档（根 `AGENTS.md`、验证宪法 `docs/testing.md`、操作手册 `docs/guides/dev-loop.md`、索引 `checks/README.md`）与 `_backlog/methods/`（含 6 份与全局技能重复的 `fad9000` 包装文件）共沉积逾 340 KB。Wave 0（`a78a9f38`）已解除反减法机械锁，但真正的治理减负仍待兑现。

## Decision

按「不丢 Tier-A/B 安全与产品门禁、只减 Tier-C 元门禁与重复文档」原则，在不修改 `vendor/dsh/`、`checks/root-layout.json` 及 `packages/deep-research-pack/{presets,content,workers,src}/` 的前提下完成 Wave 1 减法：

1. **退役三套旧台账与三组冗余支撑模块**（保留历史否决 Note `notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md` 并清理其中死链）：
   - 退役 guard-ledger、asset-ledger、escape-rate-ledger 及其对应生成器与测试；
   - 退役历史指针登记簿（archived-note-pointers JSON）与 doc-counts、lint-rule-fingerprint、note-owner 三组辅助库及其测试；
   - 退役 `_backlog/methods/` 中 6 份重复的 `fad9000` 包装文件，保留 4 份本仓特有方法（`bug-to-fix`、`class-level-guards`、`issue-to-note`、`judgment-design`）并由 `_backlog/methods/README.md` 路由至全局技能；
   - 24 条退役路径登记入 [checks/test-path-redirects.json](../../../checks/test-path-redirects.json) 与 [checks/waiver-metadata.json](../../../checks/waiver-metadata.json)（策略 `wave1-2026-12`，仅服务冻结历史层解析，活文档改为普通陈述或现行入口）；
   - `_backlog/_archived/ledger.json` 的 `schema`/`watermark`/`epochs` 原封不动，仅从 `permanentGuards` 移除 3 条已退役测试路径（重定向目标 `docs-consistency.test.ts` 与 `test-surface.test.ts` 均已在表）。
2. **L0 门禁 68 → 45（减少 24 道 / 新增 1 道统一门禁 `note-integrity`）**：
   - **合并为 `note-integrity`（[checks/verify/gates/c-notes.ts](../../../checks/verify/gates/c-notes.ts)）**：收敛原 7 道 Note 门禁（note-tree、note-format、note-status、note-seal、note-graduation-rewrite、note-owner、proposed-pointer-live），保留目录树闭集、隐藏目录拦截、生命周期 `AGENTS.md` 校验、`sealProblems` sha256 封印与归档日期/状态校验；
   - **统一入 `docs-reference-fresh`（[checks/verify/gates/a-docs.ts](../../../checks/verify/gates/a-docs.ts)）**：合并原 cockpit-doc-registry 与 gate-ledger-sync，覆盖 `package-catalog`、`cockpit-registry`、`gates-ledger` 与 `commands.md` 双向对账（并将原 cockpit-doc-registry 的 7 项结构边缘正负控下沉至 [tests/checks/repo/docs-reference.test.ts](../../../tests/checks/repo/docs-reference.test.ts) 毫秒级直测）；
   - **降频或退役**：archived-note-pointer、count-free、doc-now-only、surface-claims、lint-rule-fingerprint、readme-shape、release-vocab、pin-agreement、align-ledger、discipline-na-trigger、discipline-state-vocab、probe-registry、guard-red-record、test-placement（单测 [tests/checks/repo/test-placement.test.ts](../../../tests/checks/repo/test-placement.test.ts) 保留在 `pnpm test`）、entry-chain；升 pin 相关检查（`alignment-ledger.json` / 版本复述核对）归入 [bumping-vendor-pin](../../../.agents/skills/bumping-vendor-pin/SKILL.md) 流程；
   - **配套同步**：[checks/lib/harness/gates-cases.ts](../../../checks/lib/harness/gates-cases.ts) 重写压至 **968 行**（`40` 道入 `CASES`、`5` 道入 `NO_CASE_GATES`）；`checks/smoke/gates.e2e.ts` 的 Git 环境两态检查由原 pin-agreement 迁至存活的 `vendor-pin`；`checks/lib/test-infra/mutation-core.ts` 将已删逃逸账变异体替换为 `M-ME1`（守卫 Wave 0 深模块 `internal/` 边界），维持 40 个策展变异体；`checks/type-escape-baseline.json` 销账已删 `lint-rule-fingerprint.test.ts` 的过期豁免（豁免数净减 1）；`checks/verify/context.ts` 与 `checks/verify/verify.ts` 精确收口至 45 门禁。
3. **常驻治理文档与双 OS 包装压缩**（严格遵循 `writing-for-agents`）：
   - `AGENTS.md`：`10,235 → 6,212 B`（收紧 [checks/doc-budgets.json](../../../checks/doc-budgets.json) 上限 `16384 → 8192 B`，完整保留授权升级、意图鉴别、根布局与 E2E 沙箱红线）；
   - `docs/testing.md`：`66,465 → ~16.6 KB`（保留全部锚点、测试词汇桥、落家序、L4 机器/人工分栏、五面退出语义与 `notes/rejected/` 入链）；
   - `docs/guides/dev-loop.md`：`44,804 → 12,057 B`（覆盖全部 12 支仓级技能与任务路由）；
   - `checks/README.md`：`80,476 → 5,293 B`（以域目录总览替代 58.9 KB 手抄逐文件消费矩阵）；
   - `_backlog/methods/`：`138,136 → 16,581 B`（11 文件 → 5 文件）。
4. **双轴隔离审查收口**：同步清理活跃合同、子树 `AGENTS.md`、`notes/` 宪章、技能文件、`_backlog/triggers.md` 与 `.github/workflows/ci.yml` 中指向退役门禁的过时指令；在 `docs-reference.ts` 中对 `CASES`/`NO_CASE_GATES`/`CONTROLS` 索引切片补齐 fail-loud 断言，并消除 `tools/clean/backlog-gc.ts` 与 `probes/analyze/backlog-history.ts` 的 8 行 `git()` 克隆。

## Alternatives considered

- **保留 68 道门禁仅合并文档**：无法消除 `gates-cases.ts`（1,754 行）和大量 Tier-C 元门禁的维护与反证税，仍维持「规则文档 → 门禁 → 门禁自测 → 账本」四重同步成本。
- **保留双台账 JSON 作为只读快照**：仍留在工作树被检索与 `md-links` 干扰，且 git 历史（`a78a9f38`）本身已是完整只读快照。
- **删减 `cockpit-doc-registry` 时一并丢弃结构负控**：被 Standards 审查驳回；改将 7 项结构正负控（未登记/嵌套/重名/空格路径/文件 symlink/忽略 `node_modules` 与目录 symlink）下沉至 `docs-reference.test.ts` 进程内直测，更便宜且零退化。
- **在 `AGENTS.md` 中为压字节省掉 `等人拍板` 与沙箱禁写路径**：被 Standards 审查驳回；恢复关键红线短句后 `AGENTS.md` 仍为 `6,212 B`（低于目标 `6,500 B` 与预算 `8,192 B`）。

## Consequences

- **体量实测（相对基线 `a78a9f38`）**：
  - 文档面：`docs/ + _backlog/methods/ + AGENTS.md` 净减 **~211 KB**（另含 `checks/README.md` 净减 **75.2 KB**）；
  - 代码与台账 honest 分列：`checks/ + tests/checks/ + tools/` 纯代码（`.ts/.mjs/.sh`）净减 **~4,080 LOC**（非 JSON 总计约 -4,350 行），配置文件 JSON 净减 **654 行**，三套退役台账（含逃逸率页面）净减 **13,090 行**，合计净减 **~18,090 行**。
  - 诚实备注：`checks/lib/repo/` 保留的活跃模块（如 `note-tree.ts`、`note-scan.ts`、`test-placement.ts`、`doc-prose-paths.ts`、`type-escape-ledger.ts`）均有真实消费者与单测，未盲目删除。
- **代价与边界**：失去日常自动运行的 `lint-rule-fingerprint`（改为 `.oxlintrc.json` 审查 + `pack-lint` / `lint:type-aware`）与 `align-ledger`（移至人工升 pin 流程 `bumping-vendor-pin`）；`note-integrity` 将归档日期检查置于 `sealProblems.length === 0` 之后（延续原 `note-seal` 防级联噪声行为）。
- **下游**：Wave 1 结束后交回规划进入 Wave 2（深模块 `OwnSessionJournal`、`RunBundle` Core `internal/`、`ArtifactCodec`、`useStatusFeed` 与 `stubAs` 清理）。

## Verification

- **归档与重生成**：`pnpm docs:gen`、`node tools/record/render-test-index.ts`、`pnpm docs:check` 全绿（3 份 `.generated.md` 与 `commands.md` 零漂移）。
- **门禁与定向红→绿**：`node checks/verify/verify.ts` **45/45 PASS**；`node checks/smoke/gates.e2e.ts --gate=note-integrity`（9 注入 + 1 对照）、`--gate=docs-reference-fresh`（4 注入）、`--gate=staged-change-pairing,vendor-pin`（git-env 两态真 CLI）全绿；`node checks/smoke/mutation.e2e.ts --id=M-ME1` **1/1 KILLED**（0.4s）。
- **全量回归与静态检查**：`pnpm test`（4 projects）、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm docs:check`、`pnpm release:check` 在最终树上实跑通过（详细最终计数见交付报告与提交记录）。
- **Fresh-Context 双轴审查**：`Spec Reviewer` 返回 **PASS**；`Standards Reviewer` 指出的 3 项 blocker（活跃文档陈旧门禁指令、`cockpit-doc-registry` 负控下沉、`AGENTS.md` 红线短句恢复）及 `dup` 8 行克隆均已在提交前闭环修复。
- **边界核对**：`vendor/dsh/`、`checks/root-layout.json` 与 `packages/deep-research-pack/{presets,content,workers,src}/` 零修改。
