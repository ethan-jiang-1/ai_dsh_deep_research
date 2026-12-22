---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1043：evidence-matrix 未遮罩 # 缺口卡 误删合法卡，且拒绝零缩进 YAML supports 列表

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C4（RE-51 / RE-31）：构造零缩进 `supports:\n- T1\n- T2` 且代码块含 `# 缺口卡` 的合法证据卡；动态复现。

## 症状

`foldEvidenceMatrix` 返回 `validCards: 0`，整张合法证据卡被静默从 `byTier`/`byQuality`/`cells` 中剔除，且 `supports` 解析为空数组 `[]`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/run/evidence-matrix.ts） / ② 行为
- DSH 不变量：fail-loud — 合法 YAML 与围栏引用不得导致证据卡静默消失
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `foldEvidenceMatrix`

```text
foldEvidenceMatrix({ cards: [{ name: 'e1.md', text: '---\n...\nsupports:\n- T1\n- T2\n...\n---\n## 原文摘录\n```\n# 缺口卡\n```\n' }], topics: [] })
// Actual: validCards=0  (Expected: validCards=1, supports=['T1','T2'])
```

## 根因（假设 → 已证）

已证：`evidence-matrix.ts:62` 要求 `^\s+[-*]\s+`（强制前导空白，拒收标准 YAML 零缩进块列表）；`:149` 在未遮罩正文上跑 `GAP_CARD_RE`。

## 牵出的失败类

- 同机制第 6 次（未遮罩 Markdown + YAML 子集失配）｜处置：类修。

## 修法

`isGapCardText` 改用 `maskMarkdownLines` 后的正文判定；`parseEvidenceMeta` 的 YAML 列表续行允许 `^\s*[-*]\s+`（零缩进）。

## 修复判据

- 上述卡片 `validCards === 1`、`supports === ["T1", "T2"]`；真实非围栏 `# 缺口卡` 仍被排除。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t BUG-1043",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/run/evidence-matrix.spec.ts -t BUG-1043",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  }
}
```
