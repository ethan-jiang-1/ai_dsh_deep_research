---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1230：extractSlugFromToolArgs 不下探 multiedit args.edits[]：宿主 researchRun 投影忽略全部 multiedit 写入（slug 不绑、交付后不重开）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影（pre-execute 写守卫的路径提取 vs researchRun 投影的 slug 提取）× RE-31 邻接变异（probe.mts，Node v24.23.0）

## 症状
`toolWritePathsOf("multiedit", {edits:[{file_path:"drt_demo/final/v1.md"}]})` 返回 `["drt_demo/final/v1.md"]`，但 `extractSlugFromToolArgs("multiedit", 同 args, RUN_SLUG_RE)` 返回 `null`。`foldResearchRunEvents([{type:"tool/call", data:{name:"multiedit", callId:"c1", turn:1, arguments:multi}}])` → `{slug:null, phase:"idle"}`（事件被当 uninterested，updatedAt 也不推进）。已交付后 turn-3 multiedit → `phase:"delivered", reopenedAt:null`（BUG-771 的重开语义消失）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 宿主 researchRun 投影 / status tab / run-anchor 消费
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-guards — 同源：multiedit 路径提取（承接 BUG-1166）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```
node --import tsx/esm runtime/bughunt8/guards/probe.mts
-> toolWritePathsOf multiedit = ["drt_demo/final/v1.md"]
-> extractSlugFromToolArgs multiedit = null
-> projection after multiedit = {"slug":null,"phase":"idle",...}
-> after delivery + multiedit = {"slug":"demo","phase":"delivered","reopenedAt":null,...}
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/journal-wire.ts:201-216` 的 `extractSlugFromToolArgs` 只为 `apply_patch` 特判；其他工具只在顶层循环 `TOOL_PATH_FIELDS`（:208）。round-7 BUG-1166 已把 `toolWritePathsOf`（:121-129）修成遍历 `args.edits[]`，但 slug 提取没跟着改。消费点：research-projection.ts:108-110 → :256-267。
根因证据：probe.mts 上述输出；pre-execute 防御能看见路径，投影却看不见。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1166）｜处置：类修 — slug 提取复用 `toolWritePathsOf` 的唯一路径提取

## 修法
让 `extractSlugFromToolArgs` 对全部 WRITE_TOOLS 复用 `toolWritePathsOf`（含 multiedit edits[] 的 file_path/path/filePath/file/paths 等），再抽 slug；消除第二份字段遍历。

## 修复判据
multiedit（file_path 与 filePath/path 拼写）写入能绑定 slug、交付后 multiedit 置 reopenedAt；write/edit/apply_patch/str_replace_editor 既有绑定不变；无路径/非写工具仍 null。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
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
