---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1168：validatePresentGuard 优先使用 physicalPaths 导致同 bundle symlink 颠倒首位校验

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 symlink 顺序变异（Node v24.23.0 临时目录实测）

## 症状
`drt_demo/final/v1.md` 为指向同 bundle `readable-v1.md` 的 symlink 时，`present([v1.md, readable-v1.md])` 绕过「必须把 `readable-v1.md` 置首位」守卫检查。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-symlink-escape；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录对照实测
边界：host plugin / ② 行为
同 bundle 下建 `readable-v1.md` 与 `v1.md -> readable-v1.md`，先传 `v1.md`；symlink 组无首位报错，普通文件对照组报「present 参数须把读者版 final/readable-v1.md 置首位」。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/policy.ts:816-836,862-863` 将 `physicalPaths` 放在 `lexicalPaths` 之前并据此记录 `firstPresent`。
根因证据：Node v24.23.0 动态复现：sym 组无首位报错，ctrl 组报「present 参数须把读者版 final/readable-v1.md 置首位」。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 拒绝任何交付副本 symlink 并以词法参数顺序判定首位

## 修法
在 `validatePresentGuard` 中拒绝对交付文件的任何 symlink（无论是否同 bundle），并按原始调用参数顺序记录 `firstPresent`。

## 修复判据
同 bundle symlink 与跨 bundle symlink 均被拒绝；参数首位为 `v1.md` 必触发首位报错。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1168\"",
    "exit": 1,
    "output": "AssertionError: same-bundle symlink allowed"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1168\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
