# Agent Note: Backlog 归档按池分治与 L0/L1/L2 自动化代谢

Status: implemented

## Problem

截至 2026-12-13，`_backlog/_archived/` 已膨胀至 1,219 个 git 跟踪文件（12.38 MB，占全仓 2,995 文件的 40.7%，约为产品包 `packages/` 2.29 MB 的 5.4 倍）：

1. **按自然日清理失灵的 30 天陷阱**：`fixed_bugs/` 759 张中 83.4%（633 张）在近 30 天内关闭，单纯按天数淘汰几乎无法缩减工作树；`research/` 63 题 / 271 文件（6.05 MB）占据近半归档体积。
2. **门禁热路径税**：`node checks/verify/verify.ts`（基准 4,541 ms）约 80% 耗时（~3.7s）集中在全量扫描 `_backlog/_archived/` 的 `md-links`、`md-anchors`、`backlog-liveness` 与 `archived-note-pointer`；`checks/test-path-redirects.json` 1,474 条重定向命中全部来自 `_backlog/_archived/`，`checks/archived-note-pointers.json` 547 条条目中 449 条源也在 `_backlog/_archived/`。
3. **本仓六处专属耦合**：`guard-red-record`（[f-repo.ts](../../../checks/verify/gates/f-repo.ts)）、`backlog-liveness` 永久守卫存活网与 `escape-ledger.ts` 的 `sampleBugIds`、活面溯源 Markdown 链接（`notes/implemented/`、`notes/rejected/`、`_backlog/triggers.md`）与 `.agents/` / `tests/` 硬保护链接、`_backlog/bugs/README.md` 350 条历史链接墙，以及 `checks/lib/harness/gates-cases.ts` 对真实老卡的硬编码引用，均需在不降低门禁严格度且浅克隆（`--depth=1`）零额外 `git fetch` 依赖的前提下闭环解耦。

## Decision

落地 **L0（工作树热窗 + 挂起池常驻）/ L1（单文件机读冷账本 `_backlog/_archived/ledger.json`）/ L2（Git 父提交按需还原）** 三层代谢架构与全套门禁/工具/探针，零改动 `vendor/dsh/` 与 `notes/archived/`：

1. **三池分治热窗与挂起池策略（[checks/lib/repo/backlog-archive-ledger.ts](../../../checks/lib/repo/backlog-archive-ledger.ts)、[checks/lib/repo/backlog-gc-core.ts](../../../checks/lib/repo/backlog-gc-core.ts)）**：
   - `fixed_bugs/` 按 BUG 编号倒序保留最新 60 张（`HOT_WINDOW_DEFAULTS.fixedBugs`）；
   - `settled_issues/` 按文件名倒序保留最新 30 张（`HOT_WINDOW_DEFAULTS.settledIssues`）；
   - `research/` 保留归档 30 天内研究题目录（`HOT_WINDOW_DEFAULTS.researchDays`），仅在显式 `--include-research` 时出树并在 `_backlog/_archived/research/README.md` 生成 `## 冷史摘要（L1/L2）`；
   - `suspended_bugs/` 与 `suspended_issues/` 永久常驻 L0，不参与自动出树；两池 `README.md` 中指向已出树卡片的交叉链接同步降级。
2. **L1 冷账本 `_backlog/_archived/ledger.json`（`schema: 1`）**：
   - 仅记录紧凑状态：`watermark.nextBugIdFloor`（防编号回退）、`prunedIds.fixed_bugs`（合并升序闭区间 `[[start, end], ...]`）、`prunedIds.settled_issues`、`prunedIds.research`、`permanentGuards`（已出树 BUG 卡 `json fix-evidence` 抽取的 `guard.path` 守卫网）、以及 `epochs[]`（每批记录出树日期与 `parentSha`，零新增 Git Tag）。
   - 提供 `scanInlineCodeSpanAt` / `inlineCodeSpansOf` 等长反引号扫描原语（与 [checks/lib/repo/note-owner.ts](../../../checks/lib/repo/note-owner.ts) 共用单一正本）。
3. **全套门禁 O(1) 接入与单调防回退（仅读 L0 + L1，浅克隆完全独立）**：
   - **归档/Note 守卫**：[checks/lib/repo/backlog-liveness.ts](../../../checks/lib/repo/backlog-liveness.ts) 校验 `ledger.json` 完整性、工作树防重与 `permanentGuards` 盘面存活；[f-repo.ts](../../../checks/verify/gates/f-repo.ts) `backlog-liveness` 调用 `coldBacklogPointerProblems` 校验活面反引号冷指针拼写与编号，并在超软容量上限（260 文件 / 120 fixed bugs）时输出建议性 `note()`（不阻断）；`guard-red-record` 扩展查询至 `isBugIdPruned(archiveLedger, num)`；[checks/lib/repo/escape-ledger.ts](../../../checks/lib/repo/escape-ledger.ts) 同步支持冷账本 `sampleBugIds` 解析。
   - **链接与暂存棘轮**：[a-docs.ts](../../../checks/verify/gates/a-docs.ts) 将 `md-links` 归档索引检查收窄到七个入口/池索引（含 `_backlog/_archived/AGENTS.md`，而 `_backlog/_archived/research/<slug>/README.md` 随冻结热窗卡片互引由 `ledger.json` 与 `checks/test-path-redirects.json` 放行）；[checks/lib/repo/staged-change-pairing.ts](../../../checks/lib/repo/staged-change-pairing.ts) 规则 ④ 禁止删除 `ledger.json`、禁止回退 `nextBugIdFloor` 或缩减 `prunedIds` / `epochs`；[checks/lib/harness/gates-cases.ts](../../../checks/lib/harness/gates-cases.ts) 退去真实老卡耦合改用合成夹具并新增冷账本与冷指针负例。
4. **Fail-Closed 入链保护、`--demote-provenance`、GC CLI、L2 还原探针与 `_backlog/` 自足规则**：
   - 默认 [tools/clean/backlog-gc.ts](../../../tools/clean/backlog-gc.ts)（`pnpm backlog:gc`）为 `--dry-run`，对所有活面入链 Fail-Closed 跳过；`.agents/`、`docs/`、`packages/`、`tests/`、`checks/`、`tools/`、`probes/`、`snapshots/` 与活跃 `_backlog/` 的入链永久无条件硬保护跳过；仅在显式 `--demote-provenance` 下将 `notes/implemented/`、`notes/rejected/` 与 `_backlog/triggers.md` 中的纯溯源链接安全改写为反引号冷指针，并同步收敛 `checks/archived-note-pointers.json` 与各池 `README.md`；`--next-bug-id` 按热窗与 `nextBugIdFloor` 上界算号（现行 `BUG-773`）。
   - [probes/analyze/backlog-history.ts](../../../probes/analyze/backlog-history.ts)（`pnpm backlog:history`）先查 L0，未命中则按 `ledger.json` 的 `epochs[].parentSha` 通过 `git ls-tree`/`git show` 还原原文，并在 [docs/policy.md](../../../docs/policy.md) 与 [docs/reference/commands.md](../../../docs/reference/commands.md) 正式登记（遵循 `docs/` 单向依赖守卫，不反向 Markdown 链接 `_backlog/_archived/`）。
   - 新增 [`_backlog/_archived/AGENTS.md`](../../../_backlog/_archived/AGENTS.md)（对称 `notes/archived/AGENTS.md`，并在 `checks/doc-budgets.json` 登记 6144 B 预算）与更新 `_backlog/{AGENTS,README,_archived/README,bugs/README}.md` 及各池索引，把 L0/L1/L2 规则、红线与异常自救表直接固化在 `_backlog/` 内部。

## Alternatives considered

- **工作树内新建 `_cold/` 子目录并加入 `.rgignore`**：虽隐藏了搜索噪声，但仍留在 `git ls-files`、GitHub diff 统计、`md-links`/`doc-paths` 扫描与 IDE 文件树中，且需要为迁移支付双重成本；在 L0 已由 Git 对象完整备份的前提下无必要保留工作树。
- **按 `YYYY-MM/` 按月拆分归档子目录**：83.4% 已修 BUG 卡集中在近 30 天内，按月拆包不减小文件规模反而破坏既有卡片路径与双址解析约定。
- **使用独立 `refs/tags/backlog-archive-*` Git 标签或 orphan 历史分支**：每次 `git fetch` 与发布 tag 检查（`release-version`）都会额外暴露同步开销；直接把 `parentSha` 存入 `ledger.json` 的 `epochs[]` 更轻且对 shallow clone 自洽。
- **同步淘汰 `notes/archived/`**：`notes/archived/` 已受 `note-seal` sha256 封印且仅 204 篇、扫描耗时仅几十毫秒，本决定仅同步清理 `checks/archived-note-pointers.json` 中的失效 `_backlog/` 源指针，不改动 `notes/archived/` 正文与封印。
- **`fixed_bugs` 仅按自然日热窗裁剪**：在高频 AI 开发密度下会保留 ~83% 归档文件；按 BUG 编号倒序固定热窗（60 张）确保工作树规模有确定性上界。

## Consequences

- **规模与门禁速度**：`_backlog/_archived/` 工作树由 1,219 文件降至 217 文件（不含 `ledger.json`），首轮出树 1,002 文件（699 fixed_bugs / 136 settled_issues / 32 research 题），沉淀 142 个永久守卫文件路径与 `nextBugIdFloor=711`；降级 60 份溯源文档中的 157 条链接，清理 `checks/archived-note-pointers.json` 433 条历史条目（再早清理 `_backlog/bugs/README.md` 21 条，总计 547 → 93 条）；硬链保护精确跳过 7 项活跃依赖卡/研究题；`node checks/verify/verify.ts` 总耗时由 4,541 ms 降至 2,389 ms（-47.4%）。
- **浅克隆与防退化语义**：日常开发、`pnpm verify` 与 CI `--depth=1` 浅克隆只读 L0 + L1，无历史对象依赖；历史原文检索经 `pnpm backlog:history <id>` 在完整本地对象库（或 `git fetch --unshallow` 后）按 `parentSha` 精确复现。
- **操作约束**：执行 `pnpm backlog:gc --apply` 须在 `_backlog/_archived/` 无未提交改动时进行，确保记录的 `parentSha` 完整持有所有出树原文；新增 BUG 卡编号须取 `pnpm backlog:gc --next-bug-id`（当前 `BUG-773`）避免撞号或低于 `nextBugIdFloor`。

## Verification

- Commit 1（地基与工具，`ac561218`）：`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`（460 文件 0 克隆）、`pnpm docs:check`、`pnpm test`（`spec` 279 文件 / 2,399 用例；`checks` 85 文件 / 410 用例）、`pnpm verify`（65/65 全绿）、`node checks/smoke/gates.e2e.ts --gate=backlog-liveness --gate=guard-red-record --gate=md-links`（39 注入案例 + 9 对照）全绿。
- 首轮 GC 实测与幂等：针对 `ac561218` 执行 `pnpm backlog:gc --pool all --include-research --demote-provenance --apply`，紧接重跑 `--dry-run` 输出 `出树文件总数: 0`、`溯源链接降级: 0 份文档 / 0 条链接`、`清理 archived-note-pointers: 0 条`；`pnpm backlog:history` 成功从 L2 还原 `BUG-001`、`2026-10-18-research-method-config-ux`、`run-bundle-charter`，从 L0 命中 `BUG-772`，`--next-bug-id` 返回 `BUG-773`。
- 收口验证（Option A 修复 + 文档与卡归档同变更提交后）：`node checks/verify/verify.ts` 65/65 全绿（2,389 ms），`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm docs:check`、`gates.e2e` 全绿，`git -C vendor/dsh status --porcelain` 为空。
