---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1017：detectBlockedShell 误杀含 captcha/ray id 的正常短页，且未闭合 <script> 绕过真实挑战页检测

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：构建正常短技术文档与未闭合 `<script>` 挑战页正负矩阵；动态复现。

## 症状

短 HTML `<h1>How to handle CAPTCHA in testing</h1>`（或引入 recaptcha 脚本/footer 含 Ray ID）被判 `soft_blocked` 并被扁平化丢弃 HTML 结构；反之 `Just a moment<script>` + 900 个字符因未闭合导致 `visible.length >= 800` 而漏判 `blocked: false`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：fetch-fallback（src/fetch-fallback/policy.ts · orchestrate.ts） / ② 行为
- DSH 不变量：fail-loud — 反爬提示不得破坏正常网页正文，也不得被未闭合 `<script>` 轻易绕过
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `detectBlockedShell`

```text
detectBlockedShell({ statusCode: 200, body: { kind: 'html', content: '<html><body><h1>How to handle CAPTCHA in testing</h1></body></html>' } })
// Actual: { blocked: true, kind: 'captcha-challenge' }  (Expected: blocked=false)
detectBlockedShell({ statusCode: 200, body: { kind: 'html', content: '<html><body>Just a moment<script>' + 'a'.repeat(900) + '</body></html>' } })
// Actual: { blocked: false }  (Expected: blocked=true)
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/fetch-fallback/policy.ts:108-127` 在原 HTML（含属性/脚本/注释）上做宽松子串匹配，且 `visibleTextOf` 对未闭合 `<script>` 泄漏脚本正文。

## 牵出的失败类

- 同机制第 1 次（结构化检测退化为子串匹配）｜处置：类修。

## 修法

修复 `visibleTextOf` 线性剥离未闭合 `<script>`/`<style>` 后，仅在可见文本与关键特征标签（如 `<title>Just a moment` / `cf-browser-verification` / `__cf_chl`）上联合判定挑战页。

## 修复判据

- 正常短文档提及 CAPTCHA/security check 不再被标 `soft_blocked`。
- 含 `Just a moment` + 未闭合 `<script>` 长填充仍被识别为挑战页。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/policy.ts",
    "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-1017",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/fetch-fallback/fetch-fallback.spec.ts -t BUG-1017",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback.spec.ts"
  }
}
```
