---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1033：upsertMethodEntry 全篇压空行破坏无关围栏块，且 executeUpsertEntry update 路径漏检幸存者守恒

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 PBT 幸存者守恒性质审查 `upsertMethodEntry` 与 `executeUpsertEntry`（对比 BUG-880 `removePreservesSurvivors`）。

## 症状

(a) `.replace(/\n{3,}/g, "\n\n")` 作用在整个文档上，修改条目 A 会篡改无关条目 B 代码块里的连续空行；(b) `executeUpsertEntry` 只在 `result.action === "created"` 时核对幸存者，`updated` 分支跳过核对。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib/tool（method-library-write.ts · method-library-tool.ts） / ② 行为
- DSH 不变量：fail-loud — 编辑单条不得污染无关条目，回读须验证全部非目标条目无损
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（仅写库字符串可直验） — 读码确认 `method-library-write.ts:81,214` 与 `method-library-tool.ts:188`

```text
// method-library-write.ts:81
const next = (text.slice(0, start) + block + tail).replace(/\n{3,}/g, '\n\n') // mutates whole file!
// method-library-tool.ts:188
|| (result.action === 'created' && priorNames.some(priorName => !actualNames.includes(priorName))) // misses 'updated'!
```

## 根因（假设 → 已证）

已证：空行归一作用域过宽；回读校验未对 `updated` 动作对称断言非目标条目全等。

## 牵出的失败类

- 同机制第 2 次（BUG-880 只补了 remove，漏补 update）｜处置：类修。

## 修法

仅在拼接缝（`start` 与 `end` 邻域）收敛空行；在 `executeUpsertEntry` 中无论 `created`/`updated` 均校验全部非目标条目字段级全等。

## 修复判据

- 更新条目 A 后无关条目 B 代码块内的多行空行原样保留；注入损坏非目标条目的 mutant 被 `executeUpsertEntry` 在 `updated` 路径拦截。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "packages/deep-research-pack/src/method-library-tool.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1033",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1033",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
