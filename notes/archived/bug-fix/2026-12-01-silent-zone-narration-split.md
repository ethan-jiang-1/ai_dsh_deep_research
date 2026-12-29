# Agent Note: 静默区播报分两类（narration / interactive）与零宽占位判据（BUG-508 / BUG-511 / D65）

Status: implemented
Archived: 2026-12-30

## Problem

BUG-491 的「静默区可见文本 = 0」在 2026-12-01 复测时被证明**不能只靠散文达成**：BUG-508 的
修法（lead persona + `research-planning` §5：每次派发后唯一动作 = 写 `journal.md` 一行、对话零
可见文本）落地后，连续复测三场真模型 run：

| 样本 | run | 结果 |
|---|---|---|
| ① | `runtime/instances/agent-c/workspace/drt_typescript-6-breaking-changes` | PASS 0 |
| ② | `runtime/instances/agent-d/workspace/drt_deepseek-api-model-list` | PASS 0（另有 11 条 U+200B 零宽占位，见 BUG-511） |
| ③ | `runtime/instances/agent-e/workspace/drt_anthropic-api-model-context` | 1 条 narration（「W1.1、W1.2 的取证已分别派发…正在等待证据卡保存到文件中。」） |

第 ③ 场证明：机制有效但不是零容忍——模型在立项后的第一次派发仍会顺手汇报一句，之后才回到
journal-only。BUG-508 卡上的用户裁定预先给了出路：narration 与 interactive 拆成两类判据，
interactive 继续阻断，narration 记「交付前必须为零」的 MAJOR。

第二个问题来自同一批复测：agent-d 的 8–11 条「播报」其实是**只含 U+200B 的收尾占位**——模型
按「零对话文本」收尾时用零宽字符占位，`String.trim()` 不剥 Cf 类别字符，门把不可见占位计成
可见播报（BUG-511）。

## Decision

1. **可见文本定义收紧到「剥 Cf 后非空」**（BUG-511）：`silent-zone-core` 在判空前剥
   `U+00AD / U+061C / U+180E / U+200B–200F / U+202A–202E / U+2060–2064 / U+2066–206F / U+FEFF`；
   仅零宽占位的块计入 `invisibleOnly`（detail 显性化），不计违约；含零宽的真实正文照旧计红。
2. **播报分两类**（D65）：`classifySilentText` 把可见文本判成 `interactive`（问句 / 要不要 /
   请确认 / 许可 / approve 等）或 `narration`（状态叙述）。保守启发式：拿不准偏 interactive
   （拦下来比放过去安全）。
3. **两级状态，同一交付门**：`silent-zone-audit` 对 interactive 返回 `RED`、对纯 narration 返回
   `MAJOR`；**两者 CLI 都是 exit 1**——交付前必须为零（「MAJOR」只表达严重级与卡的分诊，
   不是放行）。`run-accept` 仍按 exit code 拦截。
4. **卡片分诊**：BUG-508 的「连续 3 场为 0」验收由本裁定取代——机制 + 分类已入树，模型偶发
   narration 是交付门上的 MAJOR，不再是未修的代码缺陷；BUG-511 把零宽假红关闭。
5. **Goal A `quick_factual` 派工前有界回读豁免**（BUG-779，2026-12-13 补裁）：无计划确认卡时，允许在 HITL1 之后、首个 `subagent`/`spawn_teammate` 派发之前出现至多 1 条非 `interactive`、≤6 个非空行且 ≤360 字的约束回读 `narration`；派发后文本、第 2 条叙述、超限文本、含计划卡 run 及一切 `interactive` 问询仍严格判违约。

## Alternatives considered

- **继续复测到 3 连 0 再关卡**：第 ③ 场的 narration 发生在第一次派发，属于模型侧稳定性而非
  机制缺口；继续等 3 连 0 不可控，且卡上的用户裁定已给出替代口径。
- **narration 降为不阻断的 warning**：会实际放宽「静默区零播报」的交付合同（用户已拍板的价值），
  否决；MAJOR 仍 exit 1。
- **在 `tools/post-execute` 注入「只许写 journal」的上下文**：只能追加模型上下文、不能改写
  assistant 文本；可作为后续强化项，但没有证据能保证第一次派发不播报，不作为本轮的关闭条件。
- **UI 过滤播报**：会让投影撒谎（用户看不到但日志里有），否决。

## Verification

- `node --import tsx/esm --test tests/run/gates/silent-zone-core.spec.ts` → 22/22（含零宽三例、
  interactive RED、narration MAJOR）。
- 真跑复判：agent-d 由 RED（8 条 U+200B）→ PASS（0 可见 + 11 零宽）；agent-e → MAJOR（narration 1，
  exit 1）；agent-c → PASS 0；agent-b（修复前）→ RED 5（对照）。
- `pnpm verify` 绿；`pnpm test` 全绿（spec + checks）。

## Related

- BUG-508（`_backlog/_archived/fixed_bugs/BUG-508-silent-zone-broadcast-recurrence-after-fix.md`）
- BUG-511（`_backlog/_archived/fixed_bugs/BUG-511-silent-zone-audit-counts-zero-width-only-as-visible.md`）
- [run-ops §4](../../../docs/guides/run-ops.md) · `checks/lib/gates/silent-zone-core.ts`

## Consequences

- 交付门行为不变：interactive 与 narration 都使 `silent-zone-audit` exit 1；区别在报告标签与卡的分诊。
- 零宽占位不再造成假红，但空消息行仍可能出现在 UI；若产品要求「连空行也没有」，另立判据。
- 分类器是启发式；新的播报形态（例如无问号的许可请求）可能被归 narration——遇到时先补词表/样例，
  不靠改合同。
