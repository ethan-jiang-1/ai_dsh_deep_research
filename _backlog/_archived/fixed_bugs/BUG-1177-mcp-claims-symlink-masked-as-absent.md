---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1177：mcp/artifacts.ts 将 symlink/不可读的 review/claims.json 静默折叠为 absent

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-51 失真投影探索（Node v24.23.0 临时目录实测）

## 症状
将 `<bundle>/review/claims.json` 替换为指向外部文件的 symlink 后，`inspectBundleState` 返回 `claimsState: "absent"`，掩盖了不可读/篡改状态。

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
建 `drt_x/review/claims.json -> <ext>/ext-claims.json`，调用 `inspectBundleState(ws)` → `claimsSummary.claimsState === "absent"`。

## 根因（假设 → 已证）
`mcp/src/artifacts.ts:371-372,405-412` 将 `readOptionalSafe` 返回的 `{ state: "unreadable", text: null }` 的 `text: null` 传入 `decodeClaimsAndVerdicts`，后者把 `null` 映为 `"absent"`，且未像 `verdictsStateOverride` 那样覆盖 `claimsState`。
根因证据：Node v24.23.0 动态复现：`{"claimsState":"absent","verdictsState":"absent",...}`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1108）｜处置：类修 — 透传文件读状态不把 `unreadable` 折叠为 `absent`

## 修法
在 `artifacts.ts` 保留 `rootClaimsRead.state`，非 `absent`/`ok` 时覆盖 `claimsSummary.claimsState` 为 `unreadable`/`empty`。

## 修复判据
symlink、硬链接、超 512KB、坏 JSON 的 `claims.json` 分别准确报告 `unreadable`/`invalid`，缺失文件仍报 `absent`。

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
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1177\"",
    "exit": 1,
    "output": "AssertionError: symlinked claims reported absent"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round7-wave4.spec.ts -t \"BUG-1177\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round7-wave4.spec.ts"
  }
}
```
