# silent-zone/ — BUG-491 静默区播报审计判据夹具

> consumer = [silent-zone-core.spec.mjs](../../run/gates/silent-zone-core.spec.mjs)；判据正本 =
> [checks/lib/gates/silent-zone-core.mjs](../../../checks/lib/gates/silent-zone-core.mjs) 头注。

八份最小化 lead 会话线形（`sessions/g/<id>/session.v4.jsonl`，plain JSONL），消费
`auditSilentZone(SESSIONS, '<slug>', { readLog })`——每会话绑定各自占位 slug：

| 会话 | slug | 证明什么 |
|---|---|---|
| sess-red-broadcast | case-red | 红例：计划确认卡后两回合各一条播报（真实文本逐字）→ RED 2 条 |
| sess-silent | case-silent | 绿例：同结构末条消息仅 reasoning + 工具调用（含空白 text 块，不计数）→ PASS |
| sess-user-reply | case-user | 豁免：区内真人消息回合的直接回答不计 → PASS |
| sess-hitl2-after | case-hitl2 | 边界：HITL1 问答期文本 + HITL2 后交付叙述都在区外 → PASS |
| sess-precontract | case-pre | 断代：真实 createdAt（2026-11-30）+ 播报 → PRE-CONTRACT（`--require` 则 RED） |
| sess-no-anchor | case-noanchor | 无对象：绑定会话零 HITL1/计划卡锚点 → N/A（归 node-gate 门①） |
| sess-kickoff-span | case-kickoff | 假绿形态一（实抓 turn 1）：kickoff 在区外、同回合横跨区起点 → 播报照判 RED |
| sess-guard-injection | case-guard | 假绿形态二（实抓 turn 4）：`[guard:` 机器注入不作豁免基准 → RED |

**冻结规则**：assistant 可见文本逐字取自 BUG-491 真实会话 `session-71b2cce3`（2026-11-30
`drt_gaming-gpu-flagship-pick`）；判据内案例的 createdAt 平移到契约日（2026-12-02）之后，断代
案例保留真实值；路径用占位 slug；事件形态按真日志 wire shape 最小化（session 头 / turn 边界 /
tool-call / assistant.message / user.message）。生成器 = `runtime/bug491-build-fixtures.mjs`
（抛弃型，形态冻结后不复跑）；改夹具应预期 spec 变红——绿了说明判据钉歪了。
