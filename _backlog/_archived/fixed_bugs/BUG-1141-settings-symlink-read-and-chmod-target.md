---
status: 已修
severity: P0
opened: 2026-12-23
source: contract
---

# BUG-1141：startup/settings.ts 跟随 settings.json symlink 读取并 chmod 0600 篡改外部目标权限

> 严重级别：P0｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 路径/symlink 探索（Node v24.23.0 动态复现）

## 症状
当 `$DSH_HOME/deep-research/settings.json` 是指向外部文件（mode `0644`）的 symlink 时，调用 `writeSettings` 会跟随 symlink 读取该文件，解析失败后 rename 该 symlink 并执行 `chmodSync(backupPath, 0o600)`，将外部目标文件权限改为 `0600`。

## 分诊与授权
- 严重级：P0 — 阻断主路径/安全防线/发布供应链
- 表面 / 边界：startup / ② 行为
- DSH 不变量：fail-loud
- 触及面：入口链 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-symlink-escape；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：startup / ② 行为
创建 `victim.txt`（mode `0644`，非 JSON），建立 `$DSH_HOME/deep-research/settings.json -> victim.txt`，调用 `writeSettings({ workspace: "/tmp/ws" }, { DSH_HOME: dshHome })`；执行后 `victim.txt` mode 变为 `600`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/startup/settings.ts:101-118` 用 `existsSync`/`readFileSync` 读取，缺 `lstatSync` / `O_NOFOLLOW` 校验；`chmodSync(backupPath, 0o600)` 在 POSIX 下跟随 symlink 作用到目标文件，直接违背同文件第 113 行注释「绝不跟随 symlink」。
根因证据：Node v24.23.0 动态复现：`victim mode 644 -> 600`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1020）｜处置：类修 — 读取与隔离备份前均须 `lstatSync` 拒 symlink

## 修法
读取与 quarantine 前调用 `lstatSync(path)`（并用 `O_NOFOLLOW` 打开），命中 symlink 直接 fail-closed 报错且绝不 `chmodSync` 非普通文件。

## 修复判据
symlink 指向合法 JSON 或非 JSON 外部文件时均被拒绝，目标文件内容与权限位 `644` 逐字节不变。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/settings.ts",
    "tests/contracts/round7-p0.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1141\"",
    "exit": 1,
    "output": "AssertionError: symlink target chmodded"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-p0.spec.ts -t \"BUG-1141\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-p0.spec.ts"
  }
}
```
