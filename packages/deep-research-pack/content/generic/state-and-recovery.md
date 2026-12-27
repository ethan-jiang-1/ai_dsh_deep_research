# 状态头、读序与恢复（按需细则）

> 本文件是 `content/manual.md` §状态头、读序与恢复 的下放细则，由 T0 手册按需指向；不是独立指令面。
> 路径相对 `research_pack_root`；键义模板 = `content/templates/run/run.md`。

**canonical 与恢复优先级**（四类事实各一个权威源，观察面只是投影）：
- run bundle 文件 = 研究/交付事实的 canonical（`run.md` → `question.md §Decisions` → `journal.md` → `final/` 最高 `vN`）；
- session log = 交互事实的 canonical（present / 发送 / 代答以会话事件为准，盘侧副本不夺权）；
- goal / 任务板 = 任务状态的权威（观察面按它投影，不从 resume 重建）；
- 观察面 = 只读投影，永不回写事实；恢复顺序 = 本文件「恢复」节。

**五问**：阶段 / 最近拍板 / 最大未闭合 / 下一步 / 交付态。

**按意图读**（读完即停；五问答齐即停）：

| 意图 | 先读 | 停在哪 | 不读 |
|---|---|---|---|
| 继续 | `run.md`（无 → 旧场行；旧场行替代本行，不叠加）→ `question.md §Decisions` → `journal.md` 尾部 3–5 条（旧场兼看顶部）→ `plan.md §剩余工作` | 五问答齐 | 全部 evidence、历史 review |
| 交付 | `run.md`（旧场跳过）→ `final/` 最高 `vN` + `final.md §0` → `question.md §Decisions` → `review.md` 当前终局块 → `delivered.json`（新）/`acceptance.md`（旧） | 版本副本 + 拍板 + readiness + 回执齐 | 研究过程、evidence |
| 查证 | `final.md` 的 claim 句（多卡逐卡）→ `findings.md` 的 F# → 该 `evidence/<id>.md` + `provenance/<id>.json`（若在场；旧场常缺） | 来源与口径（数字/等级/as-of/单源；丢限定语 = 不符） | question/plan/journal、其他 evidence |
| 旧场 | 旧表（下方）→ `question.md §Decisions` → `journal.md` 尾部（旧场兼看顶部）→ `final.md` + 最高 `final/vN` → `review.md` 当前终局块 → `acceptance.md`（旧） | 五问答齐 + 回执 | 不补 `run.md`、不读 evidence（查证行除外） |

**交付口径**：`final/` 取最高 `vN`；`final/vN` = 不可变交付副本，`final.md` = 当前稿，不是副本；`final/v1-ledger.md` 不是副本。新契约看 `delivered.json`（canonical 键集与模板见 `content/templates/run/delivered.json`：`version: 1`、`slug`、`acceptedAt`、`gate.status: "PASS"` 与 `present`/`final` 定位键）；旧场只有 `acceptance.md`（二选一，不是都要）。旧场 `final/v1.md` 兼作版本索引：修复回填可在文末加索引行、正文不改；新契约 `final/vN` 不可变。`acceptance.md` 只记硬门（CRITICAL 0）；MAJOR 数看 `audit.md`，不因它重判交付。旧场 receipt 无哈希；交付后改 review/plan 要重跑 `run-accept`；accepted 后只归档。旧场 `present` 可能指 `final.md`/v1，且不是文件（session log 事件）；有 `acceptance.md` + HITL2 行 + 最高 `final/vN` = accepted，present 不指 v2 时注明“操作侧验收”，不伪造模型 present。

**终局块**：`review/readiness.json`（经 `review_submit_readiness` 落盘，含 `finalSha256`）为权威判据；`review.md` 判定行作交叉核对——按解析器规则，无轮次标签时取末条 `readiness: PASS|FAIL` 行，全带轮次标签时取最大轮次（同轮次取末位）；历史轮与附录不得夺权。

**claim 表**：`review/claims.json` v2，形状 = `content/templates/run/claims.json`；`critical` 必填，禁 `verdict`/`must_answer` 字段——裁决只住 `review/verdicts-rN.json`，同一事实不写两份。
**终局声明**：critic 写完 `review.md` 后同轮调用 `review_submit_readiness` 由 Host 原子落盘 `review/readiness.json`（现行 `version:3`：含 `readiness`、`conditional`、`round`、`at`、`counts` 五项与绑定过审 `final.md` 的 `finalSha256` / 可选 `finalRef`；历史归档兼容 `version:2`）；门禁以声明与内容哈希绑定为准，review.md 的判定行只做副本——不一致/缺席/非法/审后改稿失配 = 红。历史轮/附录不夺权；lead 升级须引 critic 授权并落新的终局块。无 `run.md` 的旧场不出结构化证据，门禁记 UNATTESTED（不是通过）。

**旧 run 推导表**（无 `run.md`；不补）：

| 事实 | phase | 下一步 |
|---|---|---|
| 无 `question.md` | 立项前 | 问用户是否立项 |
| `review.md` 无 PASS 或 `final/` 不在场 | research/review | 继续研究 |
| review 终局 PASS、无 HITL2 行 | delivery | 呈 HITL2 |
| HITL2 行 + 最高 `final/vN` +（present 指同一 `vN` 或 `acceptance.md` 在场） | accepted | 可 `run-accept` |
| 最高 `final/vN` 无对应拍板，或 present 指旧 `vN` 且无 acceptance | delivery | 先补拍板/present |
| `_abandoned/` + 停放原因 | parked | 按复活条件 |

**冲突 / 过期**：`plan.md` 的剩余工作、`review.md` 历史轮、journal 旧条都可能过期；以**最新 journal + §Decisions + final 事实**为准，不按 stale plan 继续。`> rerun:` 标记不是必需；rerun 以 §Decisions 的 `vN` 行 + `final/vN` 为准。**查证优先于旧场恢复**：先 claim → findings/evidence，不先读 question/plan/journal。

**恢复**：读最小集 → 答五问 → 先定范围（`run.md.next`/`phase`；不明只问一个带范围的澄清问）→ 重问 pending HITL（一次）→ 按 `plan.md §剩余工作` 重建 Team（若已过期以 journal/§Decisions 为准）→ 继续，不重做已完成。

## provenance 与 hash

- provenance 可选；owner = ops/Lead。analyst 只写 kind/url/path/retrieved_at/channel/slice 等
  **非 hash** 元数据；hash 由 Host 窄工具（`review_submit_readiness` / `bundle_freeze_delivery`）落盘或 ops 离线脚本补齐；角色会话（含 Lead）无 bash/shell 工具，勿试调 bash 算 hash。
- 不要要求 analyst 用 `python3 hashlib` 或在 run 内算 `sha256`；也不要把 `workflow` 当通用
  计算器——它不是 JS 沙箱工具。
- 缺 hash = UNATTESTED，不是伪造；`file://` 无 provenance = MAJOR。
