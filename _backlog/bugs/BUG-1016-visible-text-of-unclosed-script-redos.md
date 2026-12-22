---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1016：visibleTextOf 对重复未闭合 <script>/<style> 标签呈 O(N²) ReDoS 阻塞主线程

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：按 RE-31 畸形 HTML fuzz 构造 `maxBodyChars` 量级未闭合 `<script>`；动态计时复现。

## 症状

仅 64KB 的 `"<script>".repeat(8000) + "hello"` 即同步阻塞 Node 主线程 **79–164ms**（随长度平方级放大，可被恶意网页用于 DoS）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：fetch-fallback（src/fetch-fallback/policy.ts） / ② 行为
- DSH 不变量：fail-loud — 解析不可信网页响应不得造成事件循环阻塞
- 触及面：pack 公共行为 / 可用性
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 计时调用 `visibleTextOf`

```text
visibleTextOf('<script>'.repeat(8000) + 'hello')
// Actual: synchronous stall ~79-164ms (quadratic backtracking on /<script[\s\S]*?<\/script>/gi)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/fetch-fallback/policy.ts:93-101` 使用 `/<script[\s\S]*?<\/script>/gi` 与 `/<style[\s\S]*?<\/style>/gi`，每次无闭合标签都回溯扫到文末。

## 牵出的失败类

- 同机制第 1 次（正则回溯 ReDoS）｜处置：类修。

## 修法

改用单遍线性扫描（`indexOf` 追踪 open/close 状态；无闭合则截断到末尾并停止匹配）。

## 修复判据

- 100KB `"<script>".repeat(12500)` 执行耗时 `<10ms`；正常 `<script>x</script>ok` 仍正确输出 `ok`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-1016",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-1016",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  }
}
```
