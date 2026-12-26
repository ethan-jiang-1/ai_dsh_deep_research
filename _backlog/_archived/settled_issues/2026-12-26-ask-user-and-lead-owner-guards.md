---
status: 已结
opened: 2026-12-26
---

# 推敲：[3/7] `ask_user_question` 四条零误伤硬守卫与 Lead 独占工件扩展（M1.2a+c）

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 交付闭环全绿） ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [ask-user-and-lead-owner-guards Note](../../../notes/implemented/feature/2026-12-26-ask-user-and-lead-owner-guards.md)（业务验收 owner：用户；已同变更归档）

**问题与期望结果：** 现网 `ask_user_question` 完全无运行期硬守卫，模型常误传 `wait: -1`（真实参数名为 `timeout`）、HITL2 漏传 `timeout: -1`、计划确认卡/HITL2 漏写结构化 `id`（导致 MCP `HitlResolver` 误降级为 `clarification` 挂起）或在完全未做任何审查时提前发 HITL2；同时 `artifactOwnerRestriction` 尚未把 `topics.md`/`plan.md`/`plan/**`/`findings.md` 锁给顶层 `lead`。期望补齐 4 条零误伤 `ask_user_question` 硬守卫与 Lead 独占 4 类工件拦截，且严守全部防误伤边界。
**当前情况：** `vendor/dsh` `tool-ask-user` 真实 Schema、`mcp/src/hitl-resolver.ts`、`client-hitl.entry.ts`、`defaults-probe.ts` 与既有单测已全部核查定性，见 [agent-schema-and-levers.md §二](../../research/shape-data-and-evals-adoption/2026-12-26-agent-schema-and-levers.md)（研究题：[shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 已关闭归档，推进执行序 4/7。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md §2.5`（工具流水线硬边界优先于散文）、`docs/contracts/roles.md`（文件单 owner 表）；
  - `notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md`（BUG-963：MCP 只认结构化 `question.id`）；
  - 本轮研究已明确否决 `subagent` 前置拉停（M1.2b，必炸 `team-preflight.e2e` 与 `subagent-team-orchestration.spec`）及锁死 `leads.md`/`evidence/*.md`。
- **排除项：** **绝不硬拦** `readiness: FAIL` 进 HITL2（3 轮超界升级与 `unverifiable` 合法升级必需）；**绝不硬拦** 200 字卡面限制或 `clarification`/`hitl1_intake` 问数；`lead.patch.yml` 文案精简留到 [4/7] 随窄工具一次性完成，避免多刷一次快照。

## 方案与取舍

1. **新增 `validateAskUserGuard`（`src/guards/{policy,index}.ts`，错误码 `ASK_USER_GUARD_DENIED`），仅硬拦 4 条零误伤规则**：
   - 规则 1：顶层参数含废弃/错误键 `wait` 或 `wait_seconds` → 拒收，提示正确键名 `timeout`；
   - 规则 2：`classifyHitlCard(args) === 'hitl2_delivery'` 且 `args.timeout !== -1` → 拒收；
   - 规则 3：`hitl1_plan` 缺 `id: "hitl1_plan"` 或 `hitl2_delivery` 缺 `id: "hitl2_delivery"` → 拒收（同 diff 在 `presets/lead/skills/synthesis/SKILL.md:33` 补明 `id: "hitl2_delivery"` 并删重复 `wait: -1` 散文）；
   - 规则 4：`classifyHitlCard(args) === 'hitl2_delivery'`、唯一可定位单 bundle、非 `quick_factual`、且 `review.md` 与 `review/readiness.json` **两者全缺** → 拒收（多 bundle 无法唯一归属时 fail-open 放行）。
2. **扩展 `LEAD_OWNED_DELIVERY_REL_RE`（`src/guards/policy.ts:352-355`）**：
   - 将 `topics.md`、`plan.md`、`plan/**`、`findings.md` 并入顶层 `lead` 独占（复用 `isTopLevelLead`，零新增角色硬编码，自然通过 `role-list-sync`）；
   - 同步更新 `tests/pack/guards/guards-effect.spec.ts:688,1832` 两处历史单测 actor。

## 判据形状

- 权威事实：`ctx.tools.guard` 对 `ask_user_question` 入参及 `WRITE_TOOLS` 写路径的同步单调拦截。
- 读取方：`packages/deep-research-pack/src/guards/{policy,index}.ts`、`tests/pack/guards/guards-effect.spec.ts`、`tests/pack/contract/host-tool-pipeline.spec.ts`。
- 坏输入：4 条违规 `ask_user_question` 调用与非顶层 Lead 写 `topics/plan/findings` 均同步拒收（`executed === 0`）并给出可执行修法。
- 旧形态：所有既有合法路径（`FAIL` 超界升级、`quick_factual`、多 bundle、`client-hitl`、`defaults-probe`、`analyst`/`worker` 写 `evidence`、`scout`/`worker` 写 `leads`）100% 放行。
- 反证：`guards-effect.spec.ts` 与 `host-tool-pipeline.spec.ts` 的 5 红 + 6 绿防误伤互补矩阵。

## 验收标准

1. 先红后绿覆盖全部 5 组红例（`wait` 错参、HITL2 缺 `timeout:-1`、`hitl1_plan`/`hitl2_delivery` 缺结构化 `id`、无任何 review 工件发 HITL2、非顶层 Lead 写 `topics/plan/findings`）与 6 组防误伤绿例（`readiness: FAIL` 合法升级、`quick_factual` 免审、多 bundle fail-open、`clarification`/`hitl1_intake` 放行、顶层 Lead 写 4 类文件放行、`analyst`/`scout`/`worker` 写 `evidence`/`leads` 放行）。
2. `pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup` 全部通过；`snapshot-replay.entry.ts --read-only --layers a,b` 零回归。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/feature/2026-12-26-ask-user-and-lead-owner-guards.md` 并原地挂链至 `docs/contracts/roles.md`，归档本卡并更新研究题 `产出的卡`。
