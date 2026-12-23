---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1153：review-readiness 行内代码正则在双反引号处回溯泄漏引用态 FAIL 并判 ambiguous

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 CommonMark 行内代码边界探索（Node v24.23.0 动态复现）

## 症状
`` ``readiness: FAIL`` `` 被判定为真实裸 `FAIL`；合法 `readiness: PASS; ``readiness: FAIL` ` 被判定为 `ambiguous: true` 阻断交付。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-markdown-mask；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
verdictAnalysisOf("``readiness: FAIL``") // { value: "FAIL", ambiguous: false }
verdictAnalysisOf("readiness: PASS; ``readiness: FAIL`") // { value: null, ambiguous: true }
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/review/review-readiness.ts:95` 使用 `/(`+)[\s\S]*?\1/g`，允许 `` `` `` 回溯为单 `` ` `` 匹配相邻第二个 `` ` `` 形成空跨度。
根因证据：Node v24.23.0 动态复现：`r1.value="FAIL"`, `r2.ambiguous=true`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 替换为线性 CommonMark 等长反引号扫描器

## 修法
用线性扫描器按精确连续反引号长度匹配闭定界符，禁止回溯拆分定界符。

## 修复判据
双反引号/三反引号引用与未闭合多反引号均不误提取 verdict；裸 `readiness: PASS/FAIL` 行为不变。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1153\"",
    "exit": 1,
    "output": "AssertionError: double-backtick line leaked verdict"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1153\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
