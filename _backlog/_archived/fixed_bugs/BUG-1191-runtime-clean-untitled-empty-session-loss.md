---
status: 已修
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1191：isUntitledEmptyProjcache 仅凭空标题/缺 metadata 将有效会话判为可删垃圾

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 判据输入缺损探索（Node v24.23.0 动态复现）

## 症状
对不含 `title.val` 与 `sessionListMetadata.lastPromptAt` 的 projcache 记录（如旧版 schema、API 新建未起标题或缓存刷盘不全），`isUntitledEmptyProjcache` 返回 `true`，`runtime-clean.ts --prune-home --yes` 未检查磁盘日志即永久删除该会话。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：channel / ② 行为
- DSH 不变量：verify the world
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F5-data-loss；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：channel / ② 行为
```ts
isUntitledEmptyProjcache({ record: { rows: {} } }) // true
isUntitledEmptyProjcache({ record: { rows: { title: { val: "", seq: 1 } } } }) // true
```

## 根因（假设 → 已证）
`checks/lib/channel/runtime-clean-core.ts:406-421` 缺失 `sessionListMetadata` 时回退 `seq <= 3`（缺省 `0`）返回 `true`；`tools/clean/runtime-clean.ts:126-135` 未核对实际 `session.v4.jsonl(.zstd)`。
根因证据：Node v24.23.0 动态复现：`{"a":true,"b":true}`。
DSH 不变量：违反 verify the world。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 破坏性清理前必须核实盘面真值且缺省 fail-closed

## 修法
缺 `sessionListMetadata` 或 `blank !== true` 时默认返回 `false`；删除前必须核对对应会话日志文件确实不存在或为空。

## 修复判据
`{ record: { rows: {} } }` 与缺 `blank: true` 均返回 `false`；显式 `blank: true` 且磁盘无用户消息才可清理。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/channel/runtime-clean-core.ts",
    "tests/contracts/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1191\"",
    "exit": 1,
    "output": "AssertionError: expected false got true"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave4.spec.ts -t \"BUG-1191\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave4.spec.ts"
  }
}
```
