---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1012：validateSingleBundlePresent 放行空终稿、缺失 review.md 以及无 claims.json 时的过期 round:1 PASS

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：按 RE-51 “在场 ≠ 内容”注入空 `final/v2.md`、空白 `readable-v2.md`、缺失 `review.md` 与 `round: 1` PASS；动态复现。

## 症状

构造 `final/v2.md = ""`、`final/readable-v2.md = "   \n"`、`review.md` 缺失、`review/claims.json` 缺失、`readiness.json = { version: 2, round: 1, readiness: "PASS", counts: { all 0 } }`、`question.md` 含 HITL2，`validatePresentGuard` 返回 `null` 放行。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards（src/guards/policy.ts） / ② 行为
- DSH 不变量：fail-loud — present 前置不得以“文件存在”代替“有实质内容且审的是当前版本”
- 触及面：运行态硬边界 / 交付前置
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `validatePresentGuard`

```text
// final/v2.md='', final/readable-v2.md='   \n', review.md absent, claims.json absent, readiness.json round:1 PASS
validatePresentGuard({ args: { files: ['drt_x/final/readable-v2.md', 'drt_x/final/v2.md'] }, cwd: '/ws', workspaceRoot: '/ws', io })
// Actual:   null (allowed!)
// Expected: '[guard:present-prereq] ...'
```

## 根因（假设 → 已证）

已证：`guards/policy.ts:623-674` 对 `final/vN.md` 与 `final/readable-vN.md` 只调 `io.existsSync` 未读正文判空；`review.md` 缺失/目录/不可读时默认传 `reviewText: ""`；无 `claims.json` 时未核验 `review/readiness.json` 是否覆盖目标版本 `vN`。

## 牵出的失败类

- 同机制第 2 次（存在性假绿）｜处置：类修。

## 修法

要求 `final/vN.md` 与 `final/readable-vN.md` 均非空可读、`review.md` 在盘且非空可读（非 `quick_factual`）；若有 `readiness.json` 且缺 `claims.json` 时核验版本对齐或显式拒绝过期声明。

## 修复判据

- 空 `final/v2.md`、纯空白 `readable-v2.md`、缺失/不可读 `review.md` 任一出现即返回 `PRESENT_PREREQ_UNMET`。
- 负控：非空正文 + 非空 `review.md` + `PASS` 仍正常放行。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1012",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1012",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
