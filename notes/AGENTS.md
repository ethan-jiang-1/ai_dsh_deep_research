# AGENTS.md — Agent Note 常驻指令

Agent Note 本质是 agent 写的决策记录/RFC：保住**决定理由、输掉的方案、后果与必需验证**。
写作规范、class 闭集与归档判据住在 [README.md](README.md)（本目录宪法）；文档标准 = [docs/AGENTS.md](../docs/AGENTS.md)。

## 每新增一篇 Note：取代与复活核销检查（硬触发）

写之前**先按全仓 ADR 三步找法核对同域现状**（受影响 `docs/contracts/*.md` 或顶层合同 `docs/{architecture,testing,policy}.md` → [docs/decisions.md](../docs/decisions.md) 对应领域节 → 活跃 `notes/`；仓根 `.rgignore` 默认屏蔽 `notes/archived/`），重点核查三类对象：

- **`notes/implemented/`（同决定或同机制旧 Note）**三选一：
  - 已有 owner 拥有同一决定 → **改它**，不建重复；
  - **部分取代** → 两篇都留、相对链接互链、更新仍然成立的每一条事实；
  - **完整取代** → 新篇吸收旧篇全部独有的理由/替代方案/后果/验证/具名缺口后，旧篇才可以删或归档。
- **`notes/rejected/`（是否触发重启/复活条件）**：若新决定命中某篇否决件的重启条件，须同变更吸收独有负知识并删除旧件（或收窄保留未满足轨道并互链），同步清理/更新活 `docs/` 合同入链。新写 `rejected/` 须在所属活 `docs/` 挂入链（`note-owner` 门禁把守）。
- **`docs/decisions.md`（仅触及既有 D 号时）**：同步更新对应 D 行路由或移入 `## 已退役`；日常新决策默认落 `notes/` + 挂靠对应合同页，不新开 D 号。若旧 D 号唯一出处在 `notes/archived/`，显式查阅历史快照作背景但不编辑冻结件。

完整取代的旧篇若仍在 `implemented/`，同一变更里按 [§归档与删除](README.md#归档与删除) 处置——
本仓不再用"第三态"（`> 历史注记：`）承载被取代件：被取代的现在时结论要么更新为真，要么搬进冻结层。

## 生命周期宪章 = 自动加载的 AGENTS.md

进入哪一层就加载哪一层的条款，不必靠"记得去读"：

- [proposed/AGENTS.md](proposed/AGENTS.md) — 待评审提案的收件门与状态词表；
- [implemented/AGENTS.md](implemented/AGENTS.md) — 已交付决定的事实保真义务；
- [rejected/AGENTS.md](rejected/AGENTS.md) — 否决件的保留判据与重启条件；
- [archived/AGENTS.md](archived/AGENTS.md) — **冻结层**：永不编辑、不作当前权威。

## 收件边界

Note 只收**决定理由**、输掉的方案、实际验证与残余风险；问题澄清、选项枚举与质量契约留在发起方
（[`_backlog/`](../_backlog/AGENTS.md)）。本目录不是收件箱/队列，发起方记录的状态机不在这里复述。

## 与上游的关系

机制权威 = `vendor/dsh/.agents/notes/README.md`（只读）。本仓的差异**只有**语言与根路径两项，
全部登记在 [README §与上游的差异](README.md#与上游的差异)；新增差异必须先登记再落地。
