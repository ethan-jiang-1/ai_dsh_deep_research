---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1170：fetch-fallback 忽略重定向后 localOutcome.url 的 SSRF 安全校验即发起 API 回退

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 跨层/SSRF 探索（Node v24.23.0 动态复现）

## 症状
当本地 HTTP 请求被重定向至 `http://169.254.169.254/latest/meta-data/` 并返回 503 时，`fetchWithFallback` 未校验 `localOutcome.url` 即调用 DeepSeek Fetch API 回退。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-ssrf；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调 `fetchWithFallback`
边界：pack lib / ② 行为
传入 `local` 返回 `{ url: "http://169.254.169.254/latest/meta-data/", statusCode: 503 }`，初始 `request.url` 为公网域名 → 观察 `apiCalled === true`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/fetch-fallback/orchestrate.ts:281-296` 的 `fallbackTargetIsSafe` 仅校验初始 `request.url`，忽略重定向终址 `localOutcome.url`。
根因证据：Node v24.23.0 动态复现：`apiCalled=true`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1094）｜处置：类修 — 回退前同时校验 `request.url` 与 `localOutcome.url`

## 修法
若 `localOutcome.url` 与 `request.url` 不同，额外对 `localOutcome.url` 运行 `fallbackTargetIsSafe`，不安全则直接返回 `localOutcome` 不发起 API 回退。

## 修复判据
重定向至 `169.254.169.254` / `127.0.0.1` / 私网 IP 返回 503 时 `apiCalled === false`；重定向至公网仍正常回退。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/orchestrate.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1170\"",
    "exit": 1,
    "output": "AssertionError: apiCalled expected false got true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1170\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
