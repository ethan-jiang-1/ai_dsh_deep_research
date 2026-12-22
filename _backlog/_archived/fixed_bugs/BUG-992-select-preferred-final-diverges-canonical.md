---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-992：selectPreferredFinalFiles 的 >= 规则与 canonical finalTargetOf 相反：有 v2 审计时读到孤儿 readable-v3 而不是拒绝/取 v2

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `packages/deep-research-pack/src/domain.ts:659-681` 的 preferred 逻辑 vs final-target.ts:523-549 的 finalTargetOf（版本锚定只取 final 文件）。PoC：`runtime/classics-round4/domain-surface/poc-final-preference.ts` + `poc-final-preference-canonical.ts`。

## 症状

文件集 ['v2.md','readable-v3.md']（没有 v3.md）：domain 返回 preferred/reader='final/readable-v3.md'、latestFinalVersion=2, latestReaderVersion=3；canonical finalTargetOf('final.md') 返回 {version:2, audit:'final/v2.md', reader:null}。

## 分诊与授权

- 严重级：P2 — 新 domain 的终稿首选规则与 pack 的 canonical finalTargetOf 不同判：一个 orphan 的更高版本 reader 会盖过当前 audit 版。
- 表面 / 边界：pack/domain / ② 行为
- DSH 不变量：fail-loud — 终稿首选只能取与最新审计版同版或更低的 reader；不得让孤儿更高版抢走 preferred
- 触及面：none — `packages/deep-research-pack/src/domain.ts:659-681` 的 preferred 选择
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/domain-surface/poc-final-preference.ts`

```text
{ "preferred": "final/readable-v3.md", "audit": "final/v2.md",
  "reader": "final/readable-v3.md", "brief": null,
  "latestFinalVersion": 2, "latestReaderVersion": 3 }
```

## 根因（假设 → 已证）

已证：domain 的 preferred 只要 latestReaderVersion >= latestFinalVersion 就取 reader（domain.ts:672-681）；canonical finalTargetOf 以 latestRunVersion（final 文件）为版本锚，reader 必须同版（final-target.ts:523-549）。没有对应的 final/v3 时 domain 仍选 readable-v3。

## 牵出的失败类

- 同机制第 1 次（C3 双事实 / 版本选择）｜处置：类修 — domain 的 select 直接复刻 canonical 的 finalTargetOf 语义（或调用它）。

## 修法

以 latestFinalVersion 为锚：只有 latestReaderVersion === latestFinalVersion 才选 reader；多余的更高 reader 忽略。

## 修复判据

- ['v2.md','readable-v3.md'] 的 preferred 为 final/v2.md（canonical 同）。
- ['v10.md','readable-v10.md'] 仍选 readable-v10（N22）。
- 无 final 的 legacy/unversioned 路径保持。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/pack/contract/core-decoupling.spec.ts` 的 BUG-992 用例红→绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-992",
    "exit": 1,
    "output": ""
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/core-decoupling.spec.ts -t BUG-992",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
