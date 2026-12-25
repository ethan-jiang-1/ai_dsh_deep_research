---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1221：mcp artifacts 的空白 final 过滤按 4096 字节截断：>4KB 的纯空白 final/v2.md 仍遮蔽旧版并致交付读取 ARTIFACT_NOT_FOUND

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 尺寸邻接变异（MCP service 实调，Node v24.23.0）

## 症状
正常交付 v1+readable-v1 后写 `final/v2.md = " ".repeat(5000)`：`inspectBundleState` 返回 preferred/audit = final/v2.md、latestFinalVersion 2；`getReportView(jobId,{view:"full"})` 抛 `ResearchServiceError ARTIFACT_NOT_FOUND: No report artifact found on disk for job drj_…`。≤4096 的空白被正确过滤（BUG-1178 测试只测那个）。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为（artifacts.ts + service.ts）
- DSH 不变量：fail-loud
- 触及面：none — MCP 交付读取
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：纯空白 final 过滤（承接 BUG-1178）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / ② 行为（artifacts.ts + service.ts）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-whitespace-final.ts
-> preferred: final/v2.md ; then ERROR ARTIFACT_NOT_FOUND
```

## 根因（假设 → 已证）
`mcp/src/artifacts.ts:456-465`：`if (est.size <= 4096) return readFileSync(...).trim() !== ""; return true` —— >4096 字节文件从不做空白检查。:477-485 与 service.ts:1306-1333 选 preferred/audit；sdk-runner.ts:73-92 的 hasDiskReport 只查 exists；于是空文件也像“有报告”，旧版遮蔽。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1178）｜处置：类修 — 空白过滤不依赖尺寸；大文件至少流式/有界读取判空白或取首尾字节

## 修法
移除 <=4096 的短路（有界读首尾即可判纯空白），或对 final 候选按内容摘要判定；已交付态不应只靠 exists。

## 修复判据
任意尺寸的纯空白 final/vN.md 都被跳过并回退到旧有效版本；真实有内容大文件正常选为 preferred；≤4096 既有行为不变。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/round8-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 8 failed (8)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round8-wave4.spec.ts"
  }
}
```
