# 状态头、读序与恢复（按需细则）

> 本文件是 `content/manual.md` §状态头、读序与恢复 的下放细则，由 T0 手册按需指向；不是独立指令面。
> 路径相对 `research_pack_root`；键义模板 = `content/templates/run/run.md`。

**canonical 与恢复优先级**：run bundle 文件 = 研究/交付事实的 canonical（`run.md` → `question.md §Decisions` → `journal.md` → `final/` 最高 `vN`）；session log = 交互事实的 canonical；goal / 任务板 = 任务状态的权威；观察面 = 只读投影，永不回写事实。**五问**：阶段 / 最近拍板 / 最大未闭合 / 下一步 / 交付态。

**按意图读**（读完即停；五问答齐即停）：

| 意图 | 先读 | 停在哪 | 不读 |
|---|---|---|---|
| 继续 | `run.md`（无 → 旧场行）→ `question.md §Decisions` → `journal.md` 尾部 3–5 条 → `plan.md §剩余工作` | 五问答齐 | 全部 evidence、历史 review |
| 交付 | `run.md` → `final/` 最高 `vN` + `final.md §0` → `question.md §Decisions` → `review.md` 当前终局块 → `delivered.json`（新）/`acceptance.md`（旧） | 版本副本 + 拍板 + readiness + 回执齐 | 研究过程、evidence |
| 查证 | `final.md` 的 claim 句 → `findings.md` 的 F# → 该 `evidence/<id>.md` + `provenance/<id>.json` | 来源与口径（数字/等级/as-of/单源） | question/plan/journal、其他 evidence |
| 旧场 | 旧表（下方）→ `question.md §Decisions` → `journal.md` 尾部 → `final.md` + 最高 `final/vN` → `review.md` 当前终局块 → `acceptance.md`（旧） | 五问答齐 + 回执 | 不补 `run.md`、不读 evidence |

**交付口径**：`final/` 取最高 `vN`；`final/vN` = 只读交付副本，`final.md` = 当前稿不是副本；`final/v1-ledger.md` 不是副本。新契约看 `delivered.json`（模板见 `content/templates/run/delivered.json`：`version: 1`、`slug`、`acceptedAt`、`gate.status: "PASS"` 与 `present`/`final` 定位键）；旧场只有 `acceptance.md`。旧场 `final/v1.md` 兼作版本索引；新契约 `final/vN` 不可变。`acceptance.md` 只记硬门（CRITICAL 0）；MAJOR 数看 `audit.md`。旧场 receipt 无哈希；交付后改 review/plan 要重跑 `run-accept`；accepted 后只归档。旧场 `present` 可能指 `final.md`/v1，且不是文件（session log 事件）；有 `acceptance.md` + HITL2 行 + 最高 `final/vN` = accepted。

**终局块**：`review/readiness.json`（经 `review_submit_readiness` 落盘，含 `finalSha256`）为权威判据；`review.md` 判定行作交叉核对——无轮次标签取末条 `readiness: PASS|FAIL` 行，全带轮次标签时取最大轮次（同轮取末位）；历史轮与附录不夺权。

**冲突 / 过期**：`plan.md` 的剩余工作、`review.md` 历史轮、journal 旧条都可能过期；以**最新 journal + §Decisions + final 事实**为准。`> rerun:` 标记不是必需；rerun 以 §Decisions 的 `vN` 行 + `final/vN` 为准。**查证优先于旧场恢复**。

**恢复**：读最小集 → 答五问 → 先定范围（`run.md.next`/`phase`）→ 重问 pending HITL（一次）→ 按 `plan.md §剩余工作` 重建 Team → 继续，不重做已完成。读序含 `topics.md` / `findings.md` / `delivered.json` / `manifest.json`。

## provenance 与 hash

- provenance 可选；owner = ops/Lead。analyst 只写 kind/url/path/retrieved_at/channel/slice 等**非 hash** 元数据；hash 由 Host 窄工具（`review_submit_readiness` / `bundle_freeze_delivery`）落盘或 ops 离线脚本补齐；角色会话无 bash/shell。
- 缺 hash = UNATTESTED，不是伪造；`file://` 无 provenance = MAJOR。不要求 analyst 用 `python3 hashlib` 或在 run 内算 `sha256`；也不要把 `workflow` 当通用计算器——它不是 JS 沙箱工具。
