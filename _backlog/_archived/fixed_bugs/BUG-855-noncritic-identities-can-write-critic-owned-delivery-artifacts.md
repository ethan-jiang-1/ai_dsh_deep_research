---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-855：非 critic 身份可写 critic 专属交付工件（review.md / review/readiness.json）与 final 族——交付质量门可被 worker/team 伪造

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；新增 `artifactOwnerRestriction` `[guard:artifact-owner]` 单调按角色守护 critic 交付区与 lead 交付族；用户 2026-12-16 直派全面修复；去向：none — 补齐 R1 硬边界；审查：agent — 全角色矩阵 + 真 `AgentLoop` `h1-worker-final-block` / `h1-worker-readyforge-block` PASS）

## 症状
`research-worker` preset 会话对 `drt_demo/final.md` 与
`drt_demo/review/readiness.json`（内容 `{"version":2,"readiness":"PASS",…}`）的裸写
**全部放行**（真 AgentLoop × 真守卫挂载链实测）。守卫白名单是单向的：critic 身份被
`CRITIC_READONLY` 挡在 final/evidence 之外（负对照同链 PASS），但 worker / research-wave /
team descendant 对 critic 拥有的工件（review.md 终局块、review/readiness.json）与 final 族
（final.md、final/vN、final/readable-vN）零硬护栏——只有 persona/手册散文
（「只有 critic 能写 review.md」）。「不可翻盘单调守卫 vs 散文」的 R1 硬边界原则
在这一族工件上缺位：非 critic 会话可伪造 readiness PASS / review.md / final 副本，
而 `present` 前置守卫恰以这批工件为判据（`readinessOfBundle` 读 readiness.json +
review.md 判定行）——即交付门的可信输入可被无权身份改写。

## 分诊与授权
- 严重级：P1 — 交付质量门（critic 终局 + present-prereq）的判据工件对非 owner 身份
  零写护栏；伪造链完整（写 readiness.json PASS → present 前置读 PASS）
- 表面 / 边界：pack lib（`src/guards/` 写守卫归属规则） / ④ 真挂载
- DSH 不变量：registrations are effects 的反面——guard 注册面覆盖了 critic 单向，
  未覆盖 owner 归属；硬边界优先于散文（R1）在该族失守
- 触及面：pack 公共行为 — 守卫白名单语义变化（修法走等人拍板，本卡仅排查）
- 授权：等人拍板（修复触及 pack 公共行为；本卡状态排查中，仅记录）
- 批：cluster `guards-030-runtime` — 同批卡：BUG-853、BUG-854

## 复现
复现状态：稳定 — 命令
边界：④ 真挂载 — `source tools/env.sh && node --import tsx/esm runtime/explore/2026-12-16-030-sweep/guards-final/run.ts`
最小序列：`ctx.agents.create({ meta: { cwd, agentPreset: 'research-worker' } })` +
挂 worker patch → scripted `write drt_demo/final.md`、`write drt_demo/review/readiness.json`
→ 两条 `tool/result` 均 `isError=false`，盘上内容落地。
证据：`runtime/explore/2026-12-16-030-sweep/guards-final/events/h1-worker-final.jsonl`、
`events/h1-worker-readyforge.jsonl`、`verdicts.json`（`h1-worker-final-ALLOWED` /
`h1-worker-readyforge-ALLOWED`）；对照 `events/h1-sub-critic-final.jsonl`
（critic 写同路径被 `[guard:critic-readonly]` 拒——不对称即证）。

## 根因（假设 → 已证）
`src/guards/index.ts` 写守卫只有四条归属规则：根库/defaults（全 preset）、
method-editor 禁 drt_、critic 白名单（仅 `callerIsCritic` 时触发）、present 前置。
worker/wave/lead 对 `drt_<slug>/` 内部本应放行（worker 取证写 evidence/findings 是职责），
于是 critic 拥有的工件（review.md、review/readiness.json）与 lead 拥有的 final 族
搭便车放行——缺的是**按工件 owner 归属的反向规则**（谁没有资格写），而非又一个
白名单。手册 owner 表（`content/`：review.md=critic、final 族=lead、
readiness.json=critic）已是单一事实源，守卫未消费它。
根因证据：上节复现（worker 写双工件放行 + critic 写 final 被拒的不对称对照）。
DSH 不变量：R1 硬边界优先于散文被违反（该族目前只有散文）。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「写守卫只按『调用者身份收窄』单向建，未按
  『工件 owner 归属』反向建」。同族嫌疑：claims/verdicts（lead 拥有）对 worker 无防护、
  question/topics/plan 对 worker 无防护（当前只有 method-editor 有 drt_ 全禁，
  lead/critic/worker 均可改任意 bundle 工件）。

## 修法
pack 侧 `src/guards/` 新增 owner 归属规则（消费手册 owner 表单一事实源，不另抄清单）：
critic 拥有族（review.md、review/readiness.json）仅 critic 身份可写（isCriticRole 三维
判定复用）；final 族（final.md、final/**）与 claims/verdicts 仅 lead 可写；
worker/wave/method-editor/team-descendant 越界写 → 拒。负控必须保住合法写：
critic 写 review.md/readiness.json、lead 写 final/claims、worker 写 evidence/findings/journal
一律放行。修复触及 pack 公共行为 → 按 `_backlog/AGENTS.md` 翻 `等人拍板` 后落地。

## 修复判据
同一真链 harness：worker 写 `review/readiness.json` / `review.md` / `final.md` /
`final/v1.md` 全部被拒（拒绝文案点名 owner 归属）；负控四条（critic 写 review 族、
lead 写 final/claims 族、worker 写 evidence/findings、wave 写 wave 产物）全放行；
邻接变体：team descendant（origin=subagent）+ 非 critic preset 越界写同样被拒；
现有 `present-prereq` 行为不回归（合法交付链 0.3.0 形状照常过）。

## 修复关联
已修进树（`packages/deep-research-pack/src/guards/policy.ts` + `index.ts` + `tests/pack/guards/guards-effect.spec.ts`）；真 `AgentLoop` `guards-final/run.ts` 实测 `PASS h1-worker-final-block` 与 `PASS h1-worker-readyforge-block`。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-855：worker/wave/team-descendant 写 drt_demo/review.md / readiness.json / final.md 未被拒 (isError=false)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```

四条合法负控（critic 写 review 族、顶层 lead 写 final/claims、worker 写 evidence/findings/journal、wave 写 wave 产物）及 `present-prereq` 均保持放行。
