---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-544：多工作区下在侧栏筛选第二工作区后点「新研究」，仍把会话建进第一工作区（`selectedWorkspacePath` 被忽略）

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 将侧栏 selectedWorkspacePath 提升到 research-sidebar-wiring 共享状态，Shell / HeaderLeading / Hub / session.new 同步跟随，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在存在两个已注册产品工作区（`WS1 = research-workspace` 与 `WS2 = second-research-ws`）时，用户在左侧栏工作区筛选器选择 `WS2`（侧栏列表已过滤为只显示 `WS2` 会话），随后点击左侧栏主按钮「新研究」（`[data-testid="research-sidebar-new"]`），结果新打开/复用的空白会话并不属于 `WS2`，其持久化工作区 `cwd` 仍是 `WS1`！

## 分诊与授权
- 严重级：P1（用户明确切换到 `WS2` 视图后发起新研究却落进 `WS1`，后续所有读写与档案全写错目录）
- 表面 / 边界：`packages/deep-research-pack/src/client/index.ts` `startResearch` × `ResearchSidebarBrowser` `selectedWorkspacePath`
- DSH 不变量：工作区隔离 / 所见即所建
- 触及面：`packages/deep-research-pack/src/client/index.ts:219-236`、`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/client/ResearchSidebarShell.tsx`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 多工作区实时浏览器 + 磁盘 `.v4.jsonl.zstd` 会话头检查（`explore-e2e-5.mjs` Phase B）
边界：keyless；同时挂载带 `Deep Research — ` 前缀的两个产品工作区 `WS1` 与 `WS2`

1. 在 `[data-testid="research-sidebar-ws-picker"]` 下拉选择 `second-research-ws`（`WS2`），此时点击「新研究」`[data-testid="research-sidebar-new"]`。
2. `index.ts:219-236` 的 `startResearch(prompt, preferredCwd)` 未接收侧栏当前选中的 `selectedWorkspacePath`（`ResearchSidebarShell` 主钮调用 `startResearch()` 无参），于是回落解析 `pickProductWorkspace` 选定 `WS1`。
3. 实测日志（`task-526` `phaseB.ws2FilteredNewResearch`）：
   - `ws2Path`: `.../ws-root/second-research-ws`
   - `actualHeader.cwd`: `.../ws-root/research-workspace`（`ws1Path`！）

## 根因（假设 → 已证）
已证：`ResearchSidebarShell` 顶栏主入口及 `index.ts:startResearch()` 只在归档当前会话回调时传递 `preferredCwd`，正常点击「新研究」不读取也不传入左侧栏当前选定的工作区筛选路径 `selectedWorkspacePath`。

## 牵出的失败类
- 同机制第 1 次｜处置：排查 Hub「发起新研究」与 StartCard「切换工作区后新建」在多工作区下的工作区定位逻辑

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当侧栏工作区筛选选中具体单一工作区（非「全部空间」）时，将对应工作区 `cwd`/ID 作为 `preferredCwd` 传给 `startResearch`（或与当前主视会话同优先级的用户显式选择）。

## 修复判据
1. 多工作区下侧栏选定 `WS2` 后点「新研究」，新建/复用的空白研究会话 `cwd` 等于 `WS2` 路径。
2. 补充多工作区筛选 + 点击「新研究」的无密钥回归测试。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/index.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-544：侧栏选中工作区过滤后 startResearch 必须沿用选中的 /ws/b"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
