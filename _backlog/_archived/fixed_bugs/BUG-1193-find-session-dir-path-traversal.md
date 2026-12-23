---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1193：findSessionDir 未校验 sessionId 允许 ../../../ 逃逸 sessionsRoot 且空串返回分组目录

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 路径穿越探索（Node v24.23.0 临时目录实测）

## 症状
向 `findSessionDir(sessionsRoot, "../../../..")` 传穿越路径可返回 `sessionsRoot` 外部目录；传 `../../outside` 可命中父级文件；传 `""` 返回第一个分组目录。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-path-uri；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：channel / ② 行为
```ts
findSessionDir(sroot, "../../outside") // "<base>/outside"
findSessionDir(sroot, "../../../..") // "<base>" (escapes sroot)
findSessionDir(sroot, "") // "<sroot>/grp"
```

## 根因（假设 → 已证）
`checks/lib/shared/session-log.ts:76-85` 直接把未经校验的 `sessionId` 拼进 `join(sessionsRoot, group, form)`，未拒 `/`、`\`、`..`、`.` 或空串。
根因证据：Node v24.23.0 动态复现：`{"a2":".../fsd/outside","esc":".../fsd","escapesRoot":true}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1092）｜处置：类修 — 复用 `isSafeSingleSegmentId`

## 修法
入口校验 `sessionId` 为合法单段 ID（禁空、`/`、`\`、`..`、`.`、`\0`），并核对返回值严格在 `sessionsRoot` 下且为目录。

## 修复判据
`""`、`.`、`..`、`../../outside`、`a/b`、`a%2fb` 均返回 `null`；合法 session ID 正常查找。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/session-log.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1193\"",
    "exit": 1,
    "output": "AssertionError: traversal sessionId resolved"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1193\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
