# 执行图重写与深度验收（按需细则）

> 用途：需要动态重写 `plan.md`（加/删/拆/并节点、改边重编号、写 `plan/vN.md` 快照）或验收 Scan/Dive 深度记录时，按需读取本文件；`research-planning` 主体仅保留立项建图与调度循环。

## 6. 重写图（动态编排）

- 加节点：未知子域 → scout；单源/冲突 → cross-check；证据缺口 → 定向补搜。新节点按
  `W<当前 Wave>.<下一个空号>`；不改旧号；不把 Wave 头当任务。
- 改边导致 Wave 变化：**重编号 + 别名**（`W2.1 → W3.2` 写重写记录）；`wave-prefix` 红必须消，
  不静默保留旧前缀。
- 拆节点：节点内部多个独立问题时，优先加 `W2.1.1/W2.1.2` 内部子号（parent 保留）；确实要拆
  多个对外结果时，新增 `W6.1/W6.2` 并写 `derived_from: W2.1`、旧节点做墓碑。
- 并节点：保留一个主号，另一个写 `merged_into: W4.1` 后墓碑；不复用旧号。
- 改边：`set_dependencies`；重派：`reassign`；完成：owner `complete`。
- 回边用**版本化节点**（`repair-r1` / `review-r2`）——这是 id 后缀而非 Wave 序号；不画环；
  复审 ≤3 轮。
- 每次重写先落快照再改：把当前 `plan.md` 复制到 `plan/v<被取代的版本>.md`（只读旧图），再改
  头部 `图版本`、节点表与重写记录，journal 记一行。`plan.md` 始终是唯一当前版；旧图只用于
  diff/追溯，不参与派工。**脚本层运行中不改 plan**；确需改，先等该层 `waves/<wave>.json`
  落盘，用报告里的 `plan_version` 对账，再重写。**scope 变更**（超出 question.md
  §Scope）回 HITL2，图内重写自主。用户点名 W 时，先读 plan 的 id 行；`W2` 是整层，
  `W2.1` 是节点；反馈记 `node_id + plan_version`。

## 7. 深度验收

- 每个 Dive 的 `解读` 节要有**深度记录**：claim → 一手链 / 独立来源 / 反例 query+结果 / 口径 /
  清单状态；没有就标“未取得，渠道…”，不静默。
- 每个 Scan 交稿要有**覆盖记录**：query 家族 / 检索器 / tier 分布 / 已排除 / 未覆盖子域。
- Critic 读两段记录；缺 = MAJOR，有记录但内容空 = 仍 MAJOR。**不发明数值 floor**；深度是结构化
  证据 + 语义审查，不是“≥N 源”打卡。
