---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1166：multiedit 绕过全部五道 pre-execute 写守卫（toolWritePathsOf 未读 args.edits）

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 RES-REM 探索（BUG-1109 残差，Node v24.23.0 动态复现）

## 症状
调用 `multiedit` 仅传 `args.edits: [{ file_path: "drt_demo/final/v1.md", ... }]` 时，`toolWritePathsOf` 返回 `[]`，导致全部五道 pre-execute 写守卫放行（注：当前 `vendor/dsh` 未默认挂载 `multiedit`，属守卫契约与扩展宿主绕过）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：host plugin / ② 行为
- DSH 不变量：registrations are effects
- 触及面：pack 公共行为 — 需修复前按 _backlog/bugs/README.md 确认授权
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F3-guard-bypass；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：host plugin / ② 行为
```ts
toolWritePathsOf("multiedit", { edits: [{ file_path: "drt_demo/final/v1.md", old_string: "a", new_string: "b" }] })
// Actual: []
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/journal-wire.ts:86-128` 将 `multiedit` 列入 `WRITE_TOOLS`，但仅扫顶层 `TOOL_PATH_FIELDS`，未读取 `args.edits[].file_path` / `path`（而 post-execute `guards/index.ts:304-305` 已读）。
根因证据：Node v24.23.0 动态复现：`toolWritePathsOf` 返回 `[]`。
DSH 不变量：违反 registrations are effects。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1109）｜处置：类修 — pre/post 共用单一写目标提取器

## 修法
在 `toolWritePathsOf` 中支持 `multiedit` 的 `args.edits` 数组提取 `file_path`/`path`/`filePath`/`file`，与 post-execute 单源共用。

## 修复判据
`multiedit` 经 `edits[]` 写入 `final/`、`readiness.json`、`method-library.md`、`findings.md` 均被对应守卫拦截。

## 修复关联
BUG-1109 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1166\"",
    "exit": 1,
    "output": "AssertionError: multiedit paths empty"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1166\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
