---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1169：fetch-fallback/policy.ts visibleTextOf 的 /<[^>]+>/g 存在 O(N²) ReDoS

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 fuzz 与性能探索（BUG-1016 残差，Node v24.23.0 动态复现）

## 症状
仅 25KB 重复 `<` 字符即同步阻塞宿主事件循环 **380ms**；结合 5MB `maxResponseBytes` 上限可令宿主卡死数分钟。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-dos-regex；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
const t0 = performance.now(); visibleTextOf("<".repeat(25000)); performance.now() - t0 // ~380 ms
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/fetch-fallback/policy.ts:121` 仍使用 `.replace(/<[^>]+>/g, " ")`（BUG-1016 仅线性化了上方的 `stripHtmlElement`）。
根因证据：Node v24.23.0 动态复现：`25k "<" took 380 ms`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1016）｜处置：类修 — HTML 剥离全部线性扫描

## 修法
将 `/<[^>]+>/g` 替换为线性单遍状态机标签剥离器（无闭合 `>` 的 `<` 保留或按字面扫描）。

## 修复判据
200KB 重复 `<` 耗时 < 20ms；正常 HTML 标签剥离结果与原版等价。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1169\"",
    "exit": 1,
    "output": "AssertionError: elapsed 1777ms > 200ms"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1169\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
