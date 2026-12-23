---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1192：e2e-sandbox materializeSymlinks 无 sourceHome 边界校验与环检测可越界复制宿主文件

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 symlink 逃逸实测（Node v24.23.0 临时目录实测）

## 症状
当源 profile 内存在指向 `sourceHome` 外部文件（如宿主私钥/配置）的 symlink 时，`createE2ESandbox` 将外部文件内容完整复制进沙箱；指向祖先目录的 symlink 则触发无限递归拷贝。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：harness / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-symlink-escape；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：harness / ② 行为
在 `srcHome/profiles/p/leak.txt` 建 symlink 指向 `tmpBase/secret-outside.txt`，调用 `createE2ESandbox` 后沙箱内 `leak.txt` 含 `OUTSIDE_HOST_SECRET`。

## 根因（假设 → 已证）
`checks/lib/harness/e2e-sandbox.ts:94-125` 对 `realpathSync(abs)` 未校验是否落在 `sourceHome` 内，且递归展开目录 symlink 未记录 visited inode 防环。
根因证据：Node v24.23.0 动态复现：`{"leaked":"OUTSIDE_HOST_SECRET"}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次｜处置：类修 — realpath 边界 + visited inode 环检测

## 修法
要求 `realpathSync(abs)` 必须位于 `realpathSync(sourceHome)` 内（或白名单 `node_modules` 包根），并维护 visited `(dev, ino)` 集合遇环即拒。

## 修复判据
外部文件 symlink 与目录环 symlink 均抛明确错误；合法内部 symlink 正常物化。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/e2e-sandbox.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1192\"",
    "exit": 1,
    "output": "AssertionError: escaping symlink materialized"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1192\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
