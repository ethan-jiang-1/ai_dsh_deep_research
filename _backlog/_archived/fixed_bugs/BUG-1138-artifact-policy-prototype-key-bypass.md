---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1138：artifactPolicyOf 原型键查找绕过 fail-closed 守卫放行空文件

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 原型键 fuzz 探索（Node v24.23.0 动态复现）

## 症状
向 `artifactPolicyOf` / `readArtifact` 传入 `constructor`、`toString`、`hasOwnProperty` 等原型键时，返回 `Function` 对象而非 `null`，`readArtifact` 对空文本返回 `{ state: "ok", text: "" }`。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-proto-pollution；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
typeof artifactPolicyOf("constructor") // "function"
await readArtifact({ read: async () => ({ ok: true, value: { text: "" } }) }, "constructor")
// Actual: { state: "ok", text: "" }
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/artifact-read.ts:120` 使用普通对象索引 `ARTIFACT_POLICY[name]`，缺少 `Object.hasOwn(ARTIFACT_POLICY, name)`。
根因证据：Node v24.23.0 动态复现：`polType=function res={"state":"ok","text":""}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1079）｜处置：类修 — 查表统一 `Object.hasOwn` / `Map`

## 修法
改用 `Object.hasOwn(ARTIFACT_POLICY, name)` 或 `Map`，原型键一律返回 `null`（`readArtifact` 返回 `invalid`）。

## 修复判据
`["constructor","toString","valueOf","hasOwnProperty","__proto__"]` 全数返回 `null`/`invalid`；合法工件策略不变。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/artifact-read.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1138\"",
    "exit": 1,
    "output": "AssertionError: prototype key returned truthy policy"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1138\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
