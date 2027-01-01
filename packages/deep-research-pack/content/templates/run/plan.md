# Plan — <run slug>

> 执行图（lead owner，过程件）。6 列极简节点表是 canonical；Team task 是当前会话的执行镜像；`task_id` 只是
> 映射，不是持久身份。图必须无环；审查回边用版本化节点（`repair-r1` / `review-r2`）。
> 全文 = question.md / topics.md / plan.md。
> protocol: v<N>
> - 策略: 通道=<team|spawn>；worker=<research-worker|角色>；门=<hitl1/critic/claim>；预算=<nodes_max>/<cells_max>/<depths>（上限，照 protocol.json 抄，不写实际节点数）
>
> **编号纪律：`W<wave>.<index>`。** `W2` 是 Wave 2（按 deps 算出的拓扑层）；
> `W2.1/W2.2` 是 Wave 2 内的节点；`W2.1.1` 是节点内部拆解，不是新 Wave。单节点 Wave 也写
> `W1.1`。Wave 由 deps 计算；ID 前缀必须与计算 Wave 一致。
> `kind` 闭集仅限 `broad-scan` / `deep-dive` / `cross-check` / `synthesis` / `review` / `gate` / `fetch`（`check` 是派生 stage，**不是**合法 `kind`）；`stage` 由根节点 `kind` 自动派生（`broad-scan→scan` / `deep-dive→dive` / `cross-check→check` / `synthesis→synthesis` / `review→review` / `gate→gate`；未知=unknown）。
> `task_id`：创建 Team task 后立即把返回的 `task-N` 回填本列（未派发写 `—`）。
> 如需拆解或墓碑，可按需追加可选列 `parent` / `lifecycle` / `output` / `acceptance` / `depth`（旧 12 列格式与历史 `## 剩余工作` 均兼容）。
> 图版本：v1（每次重写递增）——**重写前先把当前 `plan.md` 复制到 `plan/v<被取代的版本>.md`**（只读旧图快照）；`plan.md` 始终是唯一当前版。
> **同质并行取证**：互相独立的 cell 仍写普通证据节点，可由 Lead 按空槽一 cell 一个并行派 `research-worker`；它们不进 Team 任务板，`task_id` 仍写 `—`，也没有脚本节/报告 JSON。Lead 收到 completion notice 后按 evidence 文件对账。

## 节点表

| id | kind | question | owner_role | deps | task_id |
|---|---|---|---|---|---|
| W1.1 | broad-scan | <宽搜证据可能在哪儿> | scout | — | — |
| W2.1 | deep-dive | <深挖哪个 claim> | analyst | W1.1 | — |
| W2.2 | deep-dive | <并行的第二条深挖> | analyst | W1.1 | — |
| W3.1 | cross-check | <单源/矛盾/反例> | analyst | W2.1,W2.2 | — |
| W4.1 | synthesis | <综合成 findings/final> | lead | W3.1 | — |
| W5.1 | review | <对抗审查> | critic | W4.1 | — |
