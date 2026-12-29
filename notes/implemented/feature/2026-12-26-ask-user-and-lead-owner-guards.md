# Agent Note: `ask_user_question` 四条零误伤硬守卫与 Lead 独占工件扩展（M1.2a+c）

Status: implemented

## Problem

在工具流水线硬边界落地之前，仍存在两类高频运行期漂移与越权风险：
1. `ask_user_question` 缺少同步单调守卫，模型偶发传出不存在的 `wait` / `wait_seconds` 参数（真实参数名为 `timeout`）、HITL2 漏传 `timeout: -1`、计划确认卡或 HITL2 漏写结构化 `question.id`（导致 MCP `HitlResolver` 误降级为 `clarification` 挂起），或在非 `quick_factual` 单 bundle 连 `review.md` 与 `review/readiness.json` 两者全缺时提前发 HITL2；
2. `artifactOwnerRestriction` 虽已锁住 `question.md`/`protocol.json`/`delivered.json`/`final*`/`review/claims*`/`review/verdicts*`，但尚未把同属 `owner: lead` 的 `topics.md`、`plan.md`、`plan/**`、`findings.md` 纳入顶层 Lead 独占拦截。

## Decision

在 [guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 与 [guards/index.ts](../../../packages/deep-research-pack/src/guards/index.ts) 补齐两项同步单调硬守卫，并严守防误伤边界：

1. **新增 `validateAskUserGuard`（错误码 `ASK_USER_GUARD_DENIED`），仅硬拦 4 条零误伤规则**：
   - 规则 1：顶层参数含 `wait` 或 `wait_seconds` → 拒收，提示正确键名 `timeout`；
   - 规则 2：`classifyHitlCard(args) === 'hitl2_delivery'` 且 `args.timeout !== -1` → 拒收；
   - 规则 3：`hitl1_plan` 缺 `question.id === 'hitl1_plan'` 或 `hitl2_delivery` 缺 `question.id === 'hitl2_delivery'` → 拒收（同 diff 在 [synthesis/SKILL.md](../../../packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md) 补明结构化 `id: "hitl2_delivery"` 与 `timeout: -1`）；
   - 规则 4：`hitl2_delivery` 在唯一可定位单 bundle、非 `quick_factual` 且 `review.md` 与 `review/readiness.json` **两者全缺**时拒收；多 bundle 无法唯一归属时 fail-open 放行；
   - **明确放行边界**：绝不硬拦 `readiness: FAIL` 进 HITL2（保留 3 轮超界与 `unverifiable` 合法升级）、绝不硬拦 200 字卡面限制、绝不硬拦 `clarification` 与 `hitl1_intake`（零误伤 `client-hitl` 与 `defaults-probe`）。
2. **扩展 `LEAD_OWNED_DELIVERY_REL_RE`（`artifactOwnerRestriction`）**：
   - 将 `topics.md`、`plan.md`、`plan/**`、`findings.md` 并入顶层 `lead` 独占（复用 `isTopLevelLead`，零新增角色名硬编码，守住 `role-list-sync`）；
   - `leads.md` 与 `evidence/*.md` 保持多合法写者（`scout`/`analyst`/`research-worker` 放行，`critic`/`method-editor` 继续由既有白名单/只读守卫全拦）。

## Alternatives considered

- **拦截 `readiness: FAIL` 发 HITL2 或硬拦 200 字卡面长度**：否决——会直接阻断 3 轮未过审或 `unverifiable` 的合法人工升级路径，并因字数边界误杀正常问答。
- **对 `subagent` 派发前置拉停（M1.2b）或硬锁 `leads.md` / `evidence/*.md`**：否决——前置拦 `subagent` 会击穿 `team-preflight.e2e` 与 `subagent-team-orchestration.spec` 并误伤 `quick_factual`/`wave-execution`；`research-worker` 合法写 `leads.md` 与 `evidence/*.md`。

## Consequences

- **验证证据**：
  - [guards-delivery-and-hitl.spec.ts](../../../tests/pack/guards/guards-delivery-and-hitl.spec.ts) 与 [host-tool-pipeline.spec.ts](../../../tests/pack/contract/host-tool-pipeline.spec.ts) 覆盖 5 组红例（`wait`/`wait_seconds`、HITL2 缺 `timeout:-1`、`hitl1_plan`/`hitl2_delivery` 缺结构化 `id`、无 review 工件发 HITL2、非顶层 Lead 写 `topics/plan/findings` 且 `executed === 0`）与 6 组防误伤绿例（`readiness: FAIL` 合法升级、`quick_factual`、多 bundle fail-open、`clarification`/`hitl1_intake`、顶层 Lead 写 4 类工件、`analyst`/`scout`/`worker` 写 `evidence`/`leads`）；
  - `pnpm verify`（68/68）、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）与 `snapshot-replay.entry.ts --read-only --layers a,b`（5/5 场景）全绿。
- **与后续联动**：`lead.patch.yml` persona 散文精简与 `journal.md` 纳入 Lead 独占留待 Batch 4（M1.3 + M1.4）随窄工具与 `content/manual.md` 单次快照窗口一次性收口。
