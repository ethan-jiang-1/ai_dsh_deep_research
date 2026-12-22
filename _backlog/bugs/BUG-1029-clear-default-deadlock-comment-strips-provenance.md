---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1029：clearDefaultMethodEntry 对注释内 〔默认偏好〕 永久死锁且误删 provenance 括号内标记

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：构造 `〔默认<!-- -->偏好〕` 与含 `〔默认偏好〕` 的 provenance 测试 `clearDefaultMethodEntry`；动态复现。

## 症状

(a) `## Alpha（2026-12-22）〔默认<!-- -->偏好〕〔备注〕` 被 `foldLibrary` 认作默认，但 `clearDefaultMethodEntry` 直接抛 `清除默认后仍残留默认标记，拒绝写入` 永久死锁；(b) `## Alpha（a〔默认偏好〕）〔默认偏好〕〔备注〕` 的 provenance 被篡改成 `a`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/method-library/method-library-write.ts） / ② 行为
- DSH 不变量：fail-loud — 清除默认只得移除顶层默认标记，不得死锁或篡改 provenance
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `clearDefaultMethodEntry`

```text
clearDefaultMethodEntry('## Alpha（2026-12-22）〔默认<!-- -->偏好〕〔备注〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n')
// Actual: throws '清除默认后仍残留默认标记，拒绝写入'
```

## 根因（假设 → 已证）

已证：`method-library-write.ts:116-135` 的 `stripDefaultMarkerFromHeading` 在未遮罩行上用全局 `/\s*〔[^〕]*〕/gu` 扫描首个 `[（(〔]` 之后的全部内容。

## 牵出的失败类

- 同机制第 2 次（与 BUG-1028 同源：masked vs raw 不对称）｜处置：类修。

## 修法

先对标题行去注释归一化，再按结构化分段只剔除最外层（paren 外）的默认偏好标签，不动 provenance 括号内容。

## 修复判据

- `〔默认<!-- -->偏好〕` 可被干净清除且不再抛错；provenance 括号内的 `〔默认偏好〕` 原样保留。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-library-write.ts",
    "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1029",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-library-write.spec.ts -t BUG-1029",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-library-write.spec.ts"
  }
}
```
