---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1244：HITL2 守卫的 review 工件只查 existsSync：0 字节 review.md 或 {} readiness.json 也算「已审查」

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 A 修复，审查：agent，去向：none — 结构性批修）

## 抓法
contract 纯判据核：`probe-10-askguard-edge.ts` #6，`validateAskUserGuard` 传空内容 review.md 的 io 仍返回 null。

## 症状
single bundle、standard、无 `review/readiness.json`，只有 0 字节的 `review.md` → HITL2 被放行（返回 null）。
任意一个 `{}` 的 `review/readiness.json` 同理。`present` 门会因 reviewText 空、readiness 解析失败而拒——
同为「HITL2 前须有真实审查」的判定，两门口径不一致。

## 分诊与授权
- 严重级：P1 — 审查守卫可被空文件满足（门禁失真；「留存一份空文件」即通过）。
- 表面 / 边界：pack guards / ① 判据核
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — ask_user_question HITL2 守卫
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 A P1 自授权
- 批：A — HITL2 守卫/写绑定（同批：BUG-1240…BUG-1247）

## 复现
复现状态：稳定 — probe-10 输出 `#6 empty review.md => null`。
最小 io：`existsSync` 对 `drt_a/review.md` true，`readTextSync` 返回 `''`；`question.md` 为 standard。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:1039-1043` 的 `hasReview = existsSync(review.md)`、
`hasReadiness = existsSync(review/readiness.json)` 只看在场；不像 `validateSingleBundlePresent`（约 725-748）
那样要求 review 非空、readiness 可解析且 PASS（或至少 `readinessOfSources` 的合法结论）。
根因证据：probe-10 #6 + 两门代码对照。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 存在性≠内容（本仓老教训）；用同一个 `readinessOfSources` 口径。
- 横切：其它 「existsSync 当审查/判断有效」的守卫点（本轮未扫完）。

## 修法
`hasReview` 改为「非空文本」（`readTextSync` trim 长度 > 0），`hasReadiness` 改为「可解析声明」并通过
`readinessOfSources(...).pass === true` / 或合法的 FAIL 升级（文档：FAIL 合法升级要可读）判据；错误要给定性原因。

## 修复判据
空 review.md / 空 readiness.json / `{}` → 拒；
有 PASS 声明（含 FAIL 合法升级形态）→ 同现状放行；
邻接：只有 `review/readiness.json` 合法 PASS 而 review.md 空 → 与 present 门同判（不得一放一拒）。

## 修复关联

none — 批 A 结构性修复（无独立 Note）；同批卡：BUG-1240…BUG-1247。

## 修复落地（2026-12-27）

审查：agent — 批 A 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 3 failed | 58 passed (61) — HITL2 bundle 身份/内容/写绑定矩阵与 BUG-1241 symlink 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
