---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1199：session-log 的 canonical 日志读者跟随叶日志 symlink 越界读宿主文件（BUG-1175 邻接）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 路径/符号链接差分（临时目录实测，Node v24.23.0）

## 症状
把 `sessionsRoot/ws1/sid1/session.v4.jsonl` 设为指向外部文件的 symlink 后，`readSessionTextOf(sessionsRoot, "sid1")` 返回外部内容（`OUTSIDE_SECRET`），`sessionLogsInGroup(join(sessionsRoot,"ws1"))` 把它列为会话，`resolveSessionLog(sidDir)` 返回 symlink 路径。外部文件没有 64MB 上限。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：shared lib（checks/lib/shared/session-log.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：none — 共享读取器内部（hits verdict-audit / silent-zone / dashboard / hitl-answer 等消费方）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-session-log — 同源：symlink + 读体积边界（承接 BUG-1175）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：shared lib（checks/lib/shared/session-log.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/pack-lib/probe-sessionlog-symlink.mts
-> {"leaked":true,"text":"{... \"OUTSIDE_SECRET\" ...}\n"}
-> listed: ["sid1"]
```

## 根因（假设 → 已证）
`checks/lib/shared/session-log.ts:35-46` 的 `resolveSessionLog` 只做 `lstatSync` 存在性检查并把 symlink 当文件返回；`:99-104` 的 `readSessionTextOf` → `readSessionText` 跟随 symlink；`:187-200` 的 `sessionLogsInGroup` / `:346-368` 的 `sessionLogsSince` 也不拒。与已修 BUG-1175（session-log-fallback:9-27 lstat + realpath containment + 64MB）同失败类，且 `findSessionDir` 只校验目录 realpath、不校验叶文件。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1175 / BUG-1193 / BUG-1132）｜处置：类修 — 抽出带 containment 的 canonical 日志选择单源

## 修法
在 `resolveSessionLog` / 读取入口对日志文件做 lstat 拒 symlink + realpath 严格位于 sessionsRoot 内 + 普通文件 + 64MB 上限；`sessionLogsInGroup` / `sessionLogsSince` 同拒并排除 listing。

## 修复判据
叶日志 symlink 越界返回 `""`/null、不出现在 listing；session 目录 symlink 越界同样拒绝；超限文件拒绝读取；普通 `session.v4.jsonl` / `.zstd` 与合法同名日志正控不变。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/session-log.ts",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
