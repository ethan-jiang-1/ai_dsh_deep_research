# _backlog/_archived/ · 归档层操作宪章与容错速查

> **定位**：与 [notes/archived/AGENTS.md](../../notes/archived/AGENTS.md) 对称，本页是 `_backlog/_archived/` 的自足常驻宪章（无需去仓外文档或代码注释翻找规则）。全局状态机见 [../AGENTS.md](../AGENTS.md)，目录总览见 [README.md](README.md)。

## L0 / L1 / L2 分级代谢

- **L0（工作树热窗与挂起常驻）**：
  - `fixed_bugs/`（按 BUG 编号倒序）与 `settled_issues/`（按文件名倒序）在工作树保留最近归档热窗；
  - `research/` 保留近归档期的研究题目录；
  - `suspended_bugs/` 与 `suspended_issues/` **永久常驻 L0**，永不参与自动 GC 出树；
  - 默认热窗参数正本见 [backlog-archive-ledger.ts](../../checks/lib/repo/backlog-archive-ledger.ts) 的 `HOT_WINDOW_DEFAULTS`。
- **L1（[`ledger.json`](ledger.json) 机读冷账本）**：
  - 记录 `watermark.nextBugIdFloor`（单调水位线）、`prunedIds`（已出树 BUG 压缩闭区间、issue stem、research slug）、`permanentGuards`（已出树 BUG 的永久回归守卫文件路径）与 `epochs[]`（每批出树日期与 `parentSha`，零新增 Git Tag）。
  - 所有日常门禁只读 L0 + L1，对浅克隆（`--depth=1`）完全零依赖。
- **L2（Git 父提交原文还原）**：
  - 已出树历史保留在 `epochs[].parentSha` 指向的 Git 历史对象中；通过 `pnpm backlog:history <BUG-NNN | stem | slug>` 统一检索 L0 与 L2 原文。

## 硬红线（勿手改 / 勿踩坑）

1. **禁止手改或缩减 [`ledger.json`](ledger.json)**：`staged-change-pairing` 单调棘轮会拦阻删除冷账本、回退 `nextBugIdFloor` 或缩减 `prunedIds` / `epochs`；账本变更一律由 `pnpm backlog:gc --apply` 产出。
2. **禁止仅凭盘上目录推算新 BUG 号或回生已出树卡片**：开新 BUG 卡前必须运行 `pnpm backlog:gc --next-bug-id` 算号（`backlog-liveness` 拦阻工作树与 `ledger.prunedIds` 重叠）。
3. **禁止删除 `ledger.permanentGuards` 登记的守卫测试**：守卫迁移须同变更登记 [checks/test-path-redirects.json](../../checks/test-path-redirects.json)。
4. **活面冷指针纪律**：活面文档引用已出树归档记录时一律写反引号冷指针（`` `_backlog/_archived/...` ``），不可写相对 Markdown 链接（`backlog-liveness` 的 `coldBacklogPointerProblems` 对照 `盘面 ∪ ledger.json` 校验拼写）；`docs/` 遵守单向依赖，禁止 Markdown 链接指入 `_backlog/_archived/`。
5. **冻结边界**：热窗内历史卡正文与 `research/<slug>/README.md` 保持原貌不重写；本页、[README.md](README.md) 与各池根 `README.md` 属于活索引，需保持链接有效与账本同步。

## 容错速查（遇到异常怎么自救）

| 现象 / 报错 | 真实原因（不是故障） | 自救动作 |
|---|---|---|
| 盘上搜不到某张旧 BUG / Issue / Research | 已按热窗正常出树，原文在 L2 Git 历史 | 运行 `pnpm backlog:history <id>` 或 `--list` 定位还原；若当前为浅克隆，先 `git fetch --unshallow` |
| `pnpm verify` 出现 `backlog-liveness` 软容量 `note` | 热窗超出建议规模上限（非红灯、不阻断） | 空闲时运行 `pnpm backlog:gc --dry-run` 预览；确认无误后按需加 `--apply` |
| `backlog-gc --apply` 拒绝执行，报 `_backlog/_archived/` 存在未提交改动 | 防止记录的 `parentSha` 漏掉未提交原文 | 先提交或还原 `_backlog/_archived/` 下的待定改动，再重跑 `--apply` |
| `backlog-gc` 报告 `Fail-Closed 跳过 (hard-linked)` | 目标正被 `docs/`、`packages/`、`.agents/`、`tests/` 等硬保护面链接 | 默认保命机制：先迁走或解耦活面硬链接再清理，勿强行绕过 |
| 仅清理 `research/` 时报缺少 `--include-research` | 防止未核对常青沉淀误删调研正文 | 确认研究结论已按需沉淀进 `docs/` 或 `notes/` 后，显式追加 `--include-research` |
| 误改了冷指针路径导致 `backlog-liveness` 报红 | 反引号 `` `_backlog/_archived/...` `` 拼写或编号不存在 | 用 `pnpm backlog:history --list` 核对真实文件名/区间，或还原正确冷指针 |
