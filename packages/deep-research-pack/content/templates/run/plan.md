# Plan — <run slug>

> 执行图（lead owner，过程件）。6 列极简节点表是 canonical；Team task 是当前会话的执行镜像；`task_id` 只是
> 映射，不是持久身份。图必须无环；审查回边用版本化节点（`repair-r1` / `review-r2`）。
> 全文 = question.md / topics.md / plan.md。
> protocol: v<N>
> - 策略: 通道=<team|spawn|workflow>；worker=<research-worker|research-wave|角色>；门=<hitl1/critic/claim>；预算=<nodes_max>/<cells_max>/<depths>（上限，照 protocol.json 抄，不写实际节点数）
>
> **编号纪律：`W<wave>.<index>`。** `W2` 是 Wave 2（按 deps 算出的拓扑层）；
> `W2.1/W2.2` 是 Wave 2 内的节点；`W2.1.1` 是节点内部拆解，不是新 Wave。单节点 Wave 也写
> `W1.1`。Wave 由 deps 计算；ID 前缀必须与计算 Wave 一致。
> `kind` 闭集仅限 `broad-scan` / `deep-dive` / `cross-check` / `synthesis` / `review` / `gate` / `fetch`（`check` 是派生 stage，**不是**合法 `kind`）；`stage` 由根节点 `kind` 自动派生（`broad-scan→scan` / `deep-dive→dive` / `cross-check→check` / `synthesis→synthesis` / `review→review` / `gate→gate`；未知=unknown）。
> `task_id`：创建 Team task 后立即把返回的 `task-N` 回填本列（脚本层写 `plan-only`；未派发写 `—`）。
> 如需拆解或墓碑，可按需追加可选列 `parent` / `lifecycle` / `output` / `acceptance` / `depth`（旧 12 列格式与历史 `## 剩余工作` 均兼容）。
> 图版本：v1（每次重写递增）——**重写前先把当前 `plan.md` 复制到 `plan/v<被取代的版本>.md`**（只读旧图快照）；`plan.md` 始终是唯一当前版。
> **脚本层**：同质取证层在 `## Wave 执行` 节声明；该层节点 `task_id` 写 `plan-only`，**不加 engine/channel 列**。

## 节点表

| id | kind | question | owner_role | deps | task_id |
|---|---|---|---|---|---|
| W1.1 | broad-scan | <宽搜证据可能在哪儿> | scout | — | — |
| W2.1 | deep-dive | <深挖哪个 claim> | analyst | W1.1 | plan-only |
| W2.2 | deep-dive | <并行的第二条深挖> | analyst | W1.1 | plan-only |
| W3.1 | cross-check | <单源/矛盾/反例> | analyst | W2.1,W2.2 | — |
| W4.1 | synthesis | <综合成 findings/final> | lead | W3.1 | — |
| W5.1 | review | <对抗审查> | critic | W4.1 | — |

## Wave 执行

<!-- 只有同质、独立、产物自足、无 HITL 的层才写在这里；一层一个通道；v1 最多一层。
     该层节点在节点表 `task_id` 写 `plan-only`。没有这一节 = 没有脚本层。 -->
- W2：`lens-fanout` ×4；executor = research-wave（spawn，depth 1）；
  cells = T1×official, T1×quant, T2×practitioner, T2×adversarial；
  报告 = waves/W2.json
