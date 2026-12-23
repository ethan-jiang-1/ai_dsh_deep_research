---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1175：session-log-fallback 跟随 symlink 越界读取宿主任意文件且无 raw 体积上限

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 symlink 与资源边界探索（Node v24.23.0 临时目录实测）

## 症状
将 `sessionsRoot/ws1/sid1/session.v4.jsonl` 设为指向外部文件的 symlink，`readRawSessionFallback` 直接读取并返回外部内容；且 `readFileSync` 在 BUG-1132 Zstd 解压上限前全量读入大文件。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-symlink-escape；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：host plugin / ② 行为
建立指向 `<outside>/outside.jsonl`（含 `SECRET_OUTSIDE`）的 symlink 后调用 `readRawSessionFallback("sid1", { sessionsRoot })`，返回值含 `SECRET_OUTSIDE`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/session-log-fallback.ts:153-163,200-202` 未对 `dirName`/`candidateDir`/`fullPath` 执行 `lstatSync`/ containment 检查，也未先限制 `statSync.size`。
根因证据：Node v24.23.0 动态复现：`{"leaked":true}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1132）｜处置：类修 — 逐段 `lstatSync` 拒 symlink + raw 文件字节上限

## 修法
逐级检查非 symlink 且 `realpath` 在 `sessionsRoot` 内；读取前校验普通文件与 `size <= MAX_RAW_LOG_BYTES`。

## 修复判据
symlink 与超限文件均被拒绝返回空/不可读；常规会话日志与 `.zstd` 恢复不受影响。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1175\"",
    "exit": 1,
    "output": "AssertionError: symlink escape read"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1175\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
