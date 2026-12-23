---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1194：export-handoff 将含明文 token 的 repoUrl 原样写入 HANDOFF.md 且校验前覆盖 outPath

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 凭据外泄探索（Node v24.23.0 动态复现）

## 症状
若 `git remote get-url origin` 或 `repository.url` 含 `https://user:ghp_SECRETTOKEN@...`，`handoffInstructions` 会将明文 token 写入交付 tarball 的 `HANDOFF.md`；同时 `tar -czf outPath` 在边界校验前覆盖已有归档并在失败时 `rmSync`，且未检查 `git rev-parse HEAD` 退出码。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：release / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-secret-leak；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调 `handoffInstructions`
边界：release / ② 行为
```ts
handoffInstructions({ version: "1.0.0", head: "abc1234", tarball: "t.tgz", repoUrl: "https://user:ghp_SECRETTOKEN@github.com/org/repo.git", submoduleSha: "def5678" })
// Output contains "ghp_SECRETTOKEN"
```

## 根因（假设 → 已证）
`tools/release/export-handoff.ts:150,163-165,187-191,205-206` 未剥离 URL userinfo、未先打包到临时路径校验通过再 `renameSync`、且忽略 `git rev-parse` 的 `status`。
根因证据：Node v24.23.0 动态复现：`leaksToken=true`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 剥离 URL 凭据 + 先验再原子落盘

## 修法
通过 `new URL()` 剥离 `username`/`password`（无法解析的 SCP/SSH 形式剔除明文密码），检查 `git rev-parse` 非 0 即中止，tar 先写入 temp 再过边界检查后原子 `renameSync` 到 `outPath`。

## 修复判据
含 userinfo token 的 `repoUrl` 输出零 token；校验失败时不删除已存在的目标 `outPath`。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "tools/release/export-handoff.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1194\"",
    "exit": 1,
    "output": "AssertionError: credential leaked into HANDOFF.md"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1194\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
