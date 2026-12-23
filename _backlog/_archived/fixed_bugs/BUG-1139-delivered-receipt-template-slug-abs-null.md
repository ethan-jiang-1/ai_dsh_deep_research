---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1139：decodeDeliveredReceipt 放行 <slug> 与工作区外绝对路径且 sessionFileOf 放行 %00

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 边界与 URI fuzz 探索（Node v24.23.0 动态复现）

## 症状
(a) `slug: "<slug>"` 的模板回执通过校验并返回 `drt_<slug>/final/v1.md`；(b) `present.path: "/etc/evil/drt_foo/final/v1.md"` 无 cwd 约束直接通过；(c) `sessionFileOf("dsh-resource://file/session/s1/drt_a/final%00.md")` 解码出含空字节 `\u0000` 的路径。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-path-uri；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
const tmpl = { version: 1, slug: "<slug>", acceptedAt: "2026-01-01", gate: { status: "PASS" }, final: { version: 1 } }
decodeDeliveredReceipt(tmpl).ok // true, path: "drt_<slug>/final/v1.md"
decodeDeliveredReceipt({ version: 1, slug: "foo", acceptedAt: "2026-01-01", gate: { status: "PASS" }, present: { path: "/etc/evil/drt_foo/final/v1.md" } }).ok // true
sessionFileOf("dsh-resource://file/session/s1/drt_a/final%00.md") // { sessionId: "s1", path: "drt_a/final\u0000.md" }
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/final-target.ts:390` 显式放行 `bare === "<slug>"`；`:452` 仅调 `finalPathOf` 未校验 workspace 边界/相对性；`:632` `sessionFileOf` 拒 `%2f`/`%5c` 却遗漏 `%00` / `\0`。
根因证据：Node v24.23.0 动态复现：`{"r1ok":true,"d1":{"path":"drt_<slug>/final/v1.md","turn":0,"callId":""},"r2ok":true,"sf":{"sessionId":"s1","path":"drt_a/final\u0000.md"}}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1092）｜处置：类修 — 统一单段 ID/URI 校验拒绝模板占位符、工作区外路径与控制/空字节

## 修法
拒绝 `<slug>` 字面占位符（仅在显式模板校验场景白名单处理）；`decodeDeliveredReceipt` 拒绝对路径逃逸或强制规范 bundle 相对路径；`sessionFileOf` 拒 `%00` 与 `\u0000`。

## 修复判据
`<slug>`、`/etc/evil/drt_foo/final/v1.md`、`final%00.md`、`final%2f..%2fx.md` 均被拒绝；合法相对路径与 `drt_<slug>` 正常通过。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

同步更新 tests/run/gates/final-target.spec.ts:396（BUG-799 遗留绝对路径断言与 path-hygiene 合同及 BUG-1139 冲突）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/final-target.ts",
    "tests/run/gates/final-target.spec.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1139\"",
    "exit": 1,
    "output": "AssertionError: expected false to be false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1139\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
