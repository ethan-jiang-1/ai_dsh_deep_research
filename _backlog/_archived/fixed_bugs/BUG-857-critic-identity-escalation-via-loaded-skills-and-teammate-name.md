---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-857：Critic 身份提权绕过 `ARTIFACT_OWNER_FORBIDDEN`，compaction 后 `CRITIC_READONLY` 丢失

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；`isCriticRole` 只认 preset（删 loadedSkills/teamMemberName 提权路径）；去向：none — 机械修复；审查：通过 — agent 自审，guards-effect.spec.ts 29 passed）

## 抓法
读 `guards/index.ts` 的 `callerIdentity` / `loadedSkillsOfSession` 与 `guards/policy.ts` 的 `isCriticRole`、`artifactOwnerRestriction`；用临时 node 脚本直接调 `isCriticRole` / `artifactOwnerRestriction` 验证。

## 症状
- 非 Critic 的 `lead` / `scout` / `analyst` / `research-worker` 只要在同轮调用 `skill({name:"adversarial-review"})`（即使调用失败，DSH `agent.ts` 先追加 `assistant/message`），`loadedSkillsOfSession` 即命中 `adversarial-review`，`isCriticRole` 返回 `true`；随后可写 `review/readiness.json`、`review.md` 伪造 PASS。
- 或通过 `subagent({name:"critic-1", agent_preset:"research-worker"})` 令 `teamMemberName` 命中 critic 正则。
- `loadedSkillsOfSession` 用 `session.deriveMessages()`（compaction 后视图），`research-worker` 跑 claim-verdict 发生 compaction 后 loadedSkills 清空 → `CRITIC_READONLY` 消失。

## 分诊与授权
- 严重级：P0 — 非 Critic 可伪造 `review/readiness.json` / `review.md` 的 PASS，交付门可信输入被污染。
- 表面 / 边界：pack lib（`src/guards/`） / ② 行为
- DSH 不变量：fail-loud / 硬边界优先于散文 — 身份授权判定可被不可信信号提权
- 触及面：pack 公共行为 — guard 身份判定
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（guard 纯函数）

```js
isCriticRole({ preset: 'lead', loadedSkills: ['adversarial-review'] }) // => true
isCriticRole({ preset: 'research-worker', teamMemberName: 'critic-1' }) // => true
artifactOwnerRestriction('drt_demo/review/readiness.json', '/ws', { isCritic: true, isTopLevelLead: false }) // => null（放行）
```

## 根因（假设 → 已证）
`isCriticRole` 是保守限制谓词（为 `isCriticRestrictedTarget` 设计），被 BUG-855 直接复用作 `artifactOwnerRestriction` 的授权判定，把不可信信号（loadedSkills / teamMemberName）当身份。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「限制谓词被反用作授权谓词；compaction 视图丢失身份证据」。

## 修法
授权判定只用受控 preset/session 身份，不把 `loadedSkills` / `teamMemberName` 当提权凭据；identity 改从 `session.header.agentPreset` / 运行期 preset（`agentPresets.presetForSession`）读取，不依赖压缩视图；`CRITIC_READONLY` 用稳定来源（header / origin / 已提交日志的全量）判定。

## 修复判据
同一 `isCriticRole` 输入在 lead/worker 上为 false；critic preset 正常写 review 文件放行；compaction 后 critic 仍受限；负控：合法 critic 写 readiness/review 仍通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/guards/guards-effect.spec.ts` 29 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/guards/index.ts", "tests/pack/guards/guards-effect.spec.ts"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 1, "output": "Tests 3 failed | 26 skipped (29)" },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 0, "output": "Tests 3 passed | 26 skipped (29)" },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
