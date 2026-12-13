---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-808：`verdict-audit` 放行纯引用空壳 claim、非 `critic` 自审 `batch.preset` 以及缺终稿正文时的 `final-missing` 跳过

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)）

## 症状
在 `checks/lib/gates/verdict-audit-core.ts`（L112、L442–L455、L548–L559）中，claim 级裁决审计存在三处 fail-open 绕过：
1. **纯 `[来源: ...]` 空壳 claim 恒通过原文核对（L112、L445）**：`stripCitations(text)` 将 `[来源: ...]` 替换为空格并 `.trim()`。当 `claim.text` 只有 `"[来源: evidence/e1.md]"` 而没有任何实质结论文本时，`stripCitations(claim.text)` 返回 `""`，`haystack.includes("")` 在任何非空 `final/vN.md` 上均返回 **`true`**，直接绕过 `claim-not-in-final`；
2. **`batches[].preset` 只核实 `facts.preset === batch.preset`，从不禁止 `lead` / `scout` 冒充验证者（L554–L556）**：只要 `claims/verdicts` 里的 `batch.preset` 声明 `'lead'`，且 child 会话头也是 `'lead'`，`auditClaimVerdicts` 即零告警通过——完全背离「独立 `critic` 验证」契约；
3. **`finalText === null` 仅打 `warning`，`claim-not-in-final` 整步失效（L453–L455）**：当 `finalText` 缺席/不可读（且 `finalVersion` 未传/缺席）时，`auditClaimVerdicts` 只推一条 warning `'final-missing'` 便放行 `problems: []`，允许彻底凭空伪造的 claim 过审。

## 分诊与授权
- 严重级：P1 — `verdict-audit` 关键交付审计三处关键防线（真实结论原文锚定、独立验证者角色、终稿载体在场）皆可零错误绕过
- 表面 / 边界：run-gates (`checks/lib/gates/verdict-audit-core.ts`) / 纯函数审计核边界（`node --import tsx/esm`）
- DSH 不变量：fail-loud & adversarial verification boundary（不可靠空串前缀匹配、自我验证或无正本核对通过核心审计）
- 触及面：门禁与验收合同（`checks/lib/gates/verdict-audit-core.ts`）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W7 — 批 Note：[2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)

## 复现
复现状态：稳定 — 纯引用 `[来源: evidence/e1.md]` + `preset: 'lead'` 批，以及 `finalText: null` 配凭空 claim，运行 `auditClaimVerdicts` 均返回 `problems: [], stats.covered: 1`
边界：run-gates 纯函数入口边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { auditClaimVerdicts } from './checks/lib/gates/verdict-audit-core.ts';
const raw = JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: 'Official doc confirms X.', reason: 'matches', rechecked_urls: [], source_tier_ok: true }]);
const reviewText = '# Review\n\n依据 verdicts-r1。\n\nreadiness: PASS\n';
const verdictsText = JSON.stringify({ version: 1, round: 1, batches: [{ session: 's-child', preset: 'lead', depth: 1, raw }], verdicts: [{ claim_id: 'C1', batch: 0, verdict: 'supported', quote: 'Official doc confirms X.', reason: 'matches', rechecked_urls: [], source_tier_ok: true }] });
const r1 = auditClaimVerdicts({
  required: true,
  claimsText: JSON.stringify({ version: 2, finalRef: 1, claims: [{ id: 'C1', text: '[来源: evidence/e1.md]', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }] }),
  rounds: [{ round: 1, text: verdictsText }],
  finalVersion: 1, finalText: '# Final\n\nUnrelated prose.', reviewText, bundleFiles: ['evidence/e1.md'], topicsText: '## T1\n',
  sessions: { 's-child': { preset: 'lead', depth: 1, parentSession: 's-parent', assistantTexts: [raw], toolNames: ['read'] } },
});
const r2 = auditClaimVerdicts({
  required: true,
  claimsText: JSON.stringify({ version: 2, finalRef: 1, claims: [{ id: 'C1', text: 'Fabricated claim', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }] }),
  rounds: [{ round: 1, text: verdictsText.replace('\"lead\"', '\"critic\"') }],
  finalVersion: null, finalText: null, reviewText, bundleFiles: ['evidence/e1.md'], topicsText: '## T1\n',
  sessions: { 's-child': { preset: 'critic', depth: 1, parentSession: 's-parent', assistantTexts: [raw], toolNames: ['read'] } },
});
console.log({ r1Problems: r1.problems, r1Warnings: r1.warnings, r2Problems: r2.problems, r2Warnings: r2.warnings });
"
```

实测输出：
- `r1Problems`: `[]`，`r1Warnings`: `[]`（`stats.covered: 1`）；
- `r2Problems`: `[]`，`r2Warnings`: `[ { code: 'final-missing', detail: 'final/v1.md 不可读——claim 原文核对未做' } ]`（`stats.covered: 1`）。

## 根因（假设 → 已证）
已证：1）L445 未先判 `stripCitations(claim.text)` 是否为空串即喂给 `haystack.includes(...)`；2）L554 仅判断 `facts.preset !== batch.preset`，未将允许的验证者 preset 约束为 `critic`；3）L453 在 `required === true` 交付态下遇到 `finalText === null` 仍只发 `warn` 而不升级为 `problems`（或结合 `final-missing` 阻断）。

根因证据：`checks/lib/gates/verdict-audit-core.ts` L112、L442–L456、L554–L556，以及上方复现输出。
DSH 不变量：空结论文本不能靠 `String.includes('')` 判真；验证批必须核验独立的验证者角色，不得在关键前提缺席时降级静默放行。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（封死空去引用串匹配、验证者角色 whitelist 与必需 `final/vN.md` 缺席 fail-closed）

## 修法
1. 在 `auditClaimVerdicts` 的 `claim-not-in-final` 检查前先断言 `const cleanClaim = stripCitations(claim.text)` 非空，空串即记入 `problems`；
2. 要求 `batch.preset === 'critic'`（与 `facts.preset === 'critic'` 一致；其他如 `lead`/`scout` 一律记 `session-preset` 红错）；
3. 当 `required === true` 且 `finalText === null` 时将 `final-missing` 从 `warn` 升级为 `add('final-missing', ...)`（`problems`）。

## 修复判据
- 报告例：`claim.text = '[来源: evidence/e1.md]'` 返回 `claim-not-in-final` 红错；`batch.preset = 'lead'` 返回 `session-preset` 红错；`required: true` 且 `finalText === null` 返回 `final-missing` 红错；
- 邻接变体：纯空白/标点剥离后为空的 claim 文本同样被拒；`facts.preset = 'analyst'` 哪怕与 `batch.preset = 'analyst'` 相符仍判 `session-preset` 红错；
- 负控/互补态：`required: false` 的老旧场豁免以及正常 `critic` child（带实质原句 claim 与完整 `final/vN.md`）保持 `problems: []`。

## 修复关联
修复已进树（W7 批）：空壳 claim、非 critic 验证批、required 交付态缺终稿全部判红。去向：implemented — 批 Note [2026-12-13-run-gate-total-boundary-single-source](../../../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/lib/gates/verdict-audit-core.ts", "tests/run/gates/verdict-audit.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/verdict-audit.spec.ts -t 'BUG-808'（注入空串包含/只比 preset/final-missing 只警告）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/run/gates/verdict-audit.spec.ts -t 'BUG-808'", "exit": 0 },
  "guard": { "path": "tests/run/gates/verdict-audit.spec.ts" }
}
```
