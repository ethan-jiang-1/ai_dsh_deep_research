---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1178：mcp/artifacts.ts 选定纯空白 final/v2.md 致假交付与读取报 ARTIFACT_NOT_FOUND

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 双面投影差分探索（Node v24.23.0 临时目录实测）

## 症状
存在有效 `final/v1.md` 与纯空白 `final/v2.md`（`"   \n"`）时，`inspectBundleState` 仍选中 `final/v2.md` 为 `preferred` 与 `audit`，使交付态与可读内容脱节。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F4-mcp-projection；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录实测
边界：mcp / ② 行为
建 `drt_x/final/v1.md`（有效正文）与 `final/v2.md`（`"   \n"`），调 `inspectBundleState(ws)` → `finalFiles.preferred === "final/v2.md"`。

## 根因（假设 → 已证）
`mcp/src/artifacts.ts:450-459` 仅检查 `est.size === 0` 未排除纯空白内容；`sdk-runner.ts:75-85,455` 以 `.exists` 判交付而 `service.ts:1308-1325` 读取时又跳过纯空白文件。
根因证据：Node v24.23.0 动态复现：`{"preferred":"final/v2.md","audit":"final/v2.md",...}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1108）｜处置：类修 — 选版与交付判定统一要求非空白内容

## 修法
在 `finalDirFiles` 过滤（或选版前）核验文件含非空白正文，保证 `inspectBundleState`、`harvestWorkspaceReport` 与 `readJobArtifactRaw` 同判。

## 修复判据
纯空白 `final/v2.md` 不被选为 `preferred` 或唯一交付依据；有效 `final/v1.md` 正常可见可读。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/round7-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1178\"",
    "exit": 1,
    "output": "AssertionError: whitespace-only final/v2.md accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1178\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-wave4.spec.ts"
  }
}
```
