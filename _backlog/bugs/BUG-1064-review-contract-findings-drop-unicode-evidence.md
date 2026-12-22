---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1064：review-contract 与 findings-core 用 ASCII 小写正则提取证据引用——静默丢弃中文/Unicode 与 .MD 卡片

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C6（RE-51 / RE-31）：对照 `artifact-content.ts:60`（`/^[^_].*\.md$/i`）与 `review-contract.ts:200`、`findings-core.ts:210`。

## 症状

使用 `evidence/证据-1.md` 或 `evidence/E1.MD` 时，`findings-core` 将合法 `gap: supported` 误报缺证据；`review-contract` 计入总数却跳过其存在性与 lens 核验。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：run-gates（review-contract.ts · findings-core.ts） / ② 行为
- DSH 不变量：fail-loud — 证据引用提取须与 pack `isEvidenceCardName` 同源（BUG-961 同类）
- 触及面：门禁与验收合同
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（正则事实直观） — 读码确认 `review-contract.ts:200` 与 `findings-core.ts:210` 均用 `/evidence\/[A-Za-z0-9_.-]+\.md/g`

```text
// Both files use ASCII lowercase /evidence\/[A-Za-z0-9_.-]+\.md/g instead of canonical isEvidenceCardName
```

## 根因（假设 → 已证）

已证：手写 ASCII 小写文件名正则与 `isEvidenceCardName` 分叉。

## 牵出的失败类

- 同机制第 2 次（BUG-961 Unicode 证据卡名丢弃）｜处置：类修。

## 修法

复用共享 `isEvidenceCardName`（大小写无关且支持 Unicode 路径段，排除空白/标点闭合符）。

## 修复判据

- `evidence/证据-1.md` 与 `evidence/E1.MD` 在 `findings-core` 与 `review-contract` 均被正确识别并核验存在性。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/review-contract.ts",
    "checks/lib/gates/findings-core.ts",
    "tests/run/gates/review-contract.spec.ts",
    "tests/run/gates/findings-contract.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/findings-contract.spec.ts -t BUG-1064",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/findings-contract.spec.ts -t BUG-1064",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/findings-contract.spec.ts"
  }
}
```
