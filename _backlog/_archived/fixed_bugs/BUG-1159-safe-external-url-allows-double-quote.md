---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1159：safeExternalUrl 放行含未转义双引号与事件属性的字符串

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 XSS/URL fuzz 探索（Node v24.23.0 动态复现）

## 症状
`safeExternalUrl('https://evil.com/"onclick="alert(1)')` 原样返回未转义含 `"` 的 URL 字符串，存在 HTML 属性逃逸风险。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-html-xss；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
safeExternalUrl('https://evil.com/"onclick="alert(1)')
// Actual: 'https://evil.com/"onclick="alert(1)'
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/evidence-card.ts:107` 仅做 scheme 前缀检查，未经 `new URL()` 规范化或拒绝引号/空白/控制字符。
根因证据：Node v24.23.0 动态复现：`{"url":"https://evil.com/\"onclick=\"alert(1)"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1131）｜处置：类修 — URL 白名单经 `new URL()` 并拒引号/控制字符

## 修法
解析 `new URL(trimmed)` 仅放行 `http:`/`https:`，拒绝原始字符串含 `"`、`'`、`<`、`>`、控制字符并优先返回 `parsed.href`。

## 修复判据
含双引号/单引号/控制字符/CRLF/`javascript:`/`data:` 的输入均返回 `null`；合法 HTTPS URL 正常返回。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-card.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1159\"",
    "exit": 1,
    "output": "AssertionError: unsafe URL allowed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1159\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
