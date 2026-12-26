---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1240：HITL2 守卫把基名为 drt_* 的普通工作区根当 bundle：drt_projects 下所有 HITL2 被误挡

> 严重级别：P1｜发现：2026-12-27｜状态：排查中

## 抓法
contract 纯判据核：`runtime/story-e2e-round2/probe-10-askguard-edge.ts` #1（内存 io 直调 `validateAskUserGuard`）。

## 症状
工作区根目录名为 `drt_projects`（或任何 `drt_` 前缀的普通目录，仓内 BUG-859 的测试就用 `/Users/alice/drt_projects`）时，
其中的 `drt_demo/` 已有 `question.md` 且 `review.md` 在场，发 HITL2（带 `hitl2_delivery` / `timeout:-1`）仍被拒：
`[guard:ask-user] 非 quick_factual 研究在 review.md 与 review/readiness.json 两者全缺时禁止发 HITL2 交付审阅卡`。
守卫把 **cwd 本身**当成 bundle，从未去读 `drt_demo/` 的 review 工件。

## 分诊与授权
- 严重级：P1 — 常见目录名下 HITL2 全局永久误挡（研究主路径卡死），根因是边界识别错。
- 表面 / 边界：pack guards / ① 判据核（`validateAskUserGuard`）
- DSH 不变量：fail-loud（此处误报）
- 触及面：pack 公共行为 — ask_user_question 守卫
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定 — `node --import tsx/esm runtime/story-e2e-round2/probe-10-askguard-edge.ts`
`cwd=/ws/workspaceRoot=/ws/drt_projects`；里面 `drt_demo/question.md`（standard）+ `review.md` 在场；`listDrtBundlesSync` 返回 `['drt_demo']`。
输出 = 上面的「非 quick_factual … review.md 与 review/readiness.json 两者全缺」；按合同该放行。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:954-959` 的 `locateBundleForAskGuard` 第一分支
只做 `DRT_SEGMENT_RE.test(basename(cwdTrim)) && io.existsSync(cwdTrim)` 就 `return { bundleAbs: cwdTrim }`，
**不验 `question.md` / 不验 `sessionBundleSlug` 是否指向它**；之后 1037-1043 读取 `drt_projects/question.md`
（不存在 → 非 quick）→ `review.md`/`review/readiness.json` 都不在 `drt_projects/` 根 → 拒。
`bundleRelativeOf` 已有防「祖先 drt_*」的修复（BUG-859），这个新 helper 又犯一遍。
根因证据：probe-10 #1 输出 + 源码路径。
DSH 不变量：fail-loud 被误触发。

## 牵出的失败类
- 同机制第 2 次（BUG-859 的祖先 drt_* 陷阱在 ask guard 重演）｜处置：类修 —
  「以 basename 形状就认定 bundle」的判定要回到「含 question.md / run.md 的真实 bundle」。
- 横切排查：其它以 `DRT_SEGMENT_RE.test(basename(...))` 即认 bundle 的 helper。

## 修法
第一分支应要求 cwd 是**真实 bundle**（至少 `question.md`/`run.md` 在场，或与 `resolveBundleTarget` 同一判定），
且 sessionBundleSlug 指向别的 bundle 时不得被 cwd 抢占；无 question.md 的 `drt_projects` 应回落到 bundle 扫描。

## 修复判据
workspaceRoot 名为 `drt_projects`、真 bundle `drt_demo` 已审 → HITL2 放行；
cwd 真在 bundle 内（有 question.md）→ 同现状；
负控：真的无 review 工件（同 bundle）→ 仍拒；`drt_projects` 里没有 bundle → 不得误认。
