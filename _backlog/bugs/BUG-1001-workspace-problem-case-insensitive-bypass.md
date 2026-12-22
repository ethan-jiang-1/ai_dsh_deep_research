---
status: 修复落地
severity: P0
opened: 2026-12-22
source: contract
---

# BUG-1001：workspaceProblem 用大小写敏感 relative()——macOS/Windows 下改大小写即可绕过 HOME/DSH_HOME/packRoot 保护

> 严重级别：P0｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：在 macOS APFS 大小写不敏感文件系统上输入改写大小写的 `/users/bowhead` 对照 `/Users/bowhead`；动态复现。

## 症状

`realpathSync()` 保留调用方输入大小写，`path.relative()` 按大小写敏感比较返回 `../users/...`，导致 `workspaceProblem` 对 `home`、`dshHome`、`packRoot` 三道保护全部返回 `null`（可用）。

## 分诊与授权

- 严重级：P0 — 阻断核心安全/判据/可用性主路径，须优先处理
- 表面 / 边界：startup（src/startup/settings.ts） / ② 行为
- DSH 不变量：fail-loud — 不得把 HOME、$DSH_HOME 或插件安装目录作为研究工作区
- 触及面：入口链 / 安全边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定（macOS / Windows） — `node --import tsx/esm` 直调 `workspaceProblem`

```text
workspaceProblem('/users/bowhead', { home: '/Users/bowhead' })
// Actual:   null  (bypassed!)
// Expected: '不能把 HOME 或其祖先作为工作区：/users/bowhead'
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/startup/settings.ts:161-195`：`inside(root, target)` 直接比较 `relative(resolveBestEffort(root), resolveBestEffort(target))`，未在大小写不敏感平台（`darwin`/`win32`）折叠路径大小写。

## 牵出的失败类

- 同机制第 2 次（跨平台大小写边界，参考 BUG-905）｜处置：类修。

## 修法

在 `inside()` 中按平台（或通过同 inode / `statSync` + `win32`/`darwin` lower-case 折叠）判定祖先/子孙关系；优先用 `dev+ino` 遍历父链兜底大小写不敏感 FS。

## 修复判据

- `/users/bowhead`、`/USERS/BOWHEAD` 对 `home: '/Users/bowhead'` 均返回拒绝原因；`dshHome` 与 `packRoot` 大小写变体同理。
- 负控：独立目录 `/tmp/my-research` 返回 `null`。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/pack/startup/startup.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1001",
    "exit": 1,
    "output": "AssertionError: 大小写变体不得绕过 HOME 保护"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/startup/startup.spec.ts -t BUG-1001",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/startup/startup.spec.ts"
  }
}
```
