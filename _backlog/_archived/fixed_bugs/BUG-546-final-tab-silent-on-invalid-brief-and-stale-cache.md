---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-546：`ResearchFinalTab` 在 `final/brief-vN.json` 损坏或非法时静默降级无任何告警，且切页重返展示陈旧缓存

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — ResearchFinalTab 将 brief 坏/空/读错态纳入 role="alert" 横幅、失效即退回读者版、联合跟踪 brief 版本并在切回页签时即时复检，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
1. 当已交付研究目录中存在语义损坏或语法非法的 `final/brief-v1.json`（如 `{ invalid json !!!`）时，首次打开该会话的「终稿」页签，`ResearchFinalTab` 静默回退到 Markdown 视图，工具栏与正文区**没有任何错误提示、Warning 标签或 `[role="alert"]`**（用户完全不知道结构化简报读失败）。
2. 当原本合法的 `brief-v1.json` 在磁盘上被写坏，用户切去「研究状态」页签再切回「终稿」时，`ResearchFinalTab` 因仅按 Markdown 版本号决定刷新而不重读或清零旧状态，仍展示破坏前的旧 `BriefView`。

## 分诊与授权
- 严重级：P1（违反 DSH 显性五态 ArtifactState 合同：将 `invalid` 损坏工件静默折成 `absent` 隐藏，且跨页切换呈现陈旧缓存）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx` brief 工件读取与失效降级
- DSH 不变量：fail-loud / 五态可见性（对比 `ClaimsAuditView` 与 `ProtocolCard` 均显性展示 `invalid` 告警与重试按钮）
- 触及面：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`、`packages/deep-research-pack/src/lib/run/brief-schema.ts`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 浏览器两次实测（`task-526` `phaseA.corruptedBriefOnInit` 与 `task-401` `invalidBriefInFinalTab`）
边界：keyless；向 `drt_unsc-p5-members/final/brief-v1.json` 写入 `{ invalid json !!!`

1. 首开已包含坏 `brief-v1.json` 的会话时（`task-526`）：
   - `corruptedBriefOnInit`: `{ "hasBriefView": false, "hasToolbar": true, "anyBriefErrorInDom": [] }` —— 工具栏只剩 `["读者版", "审计版", "核查清单 (0)", ...]`，没有任何损坏告警或重试按钮。
2. 先加载合法 `brief-v1.json`，写坏后再切 tab 往返时（`task-401`）：
   - `invalidBriefInFinalTab`: `{ "hasBriefView": true, "hasToolbar": true, "hasModeToggle": true }` —— 继续渲染过时 `BriefView`。

## 根因（假设 → 已证）
已证：`ResearchFinalTab` 读取并解析 `brief` 后仅在 `briefState === 'ok'` 时渲染视觉简报，对 `invalid` / `empty` / `unreadable` 状态未渲染任何可见告警横幅；且刷新版本检测未覆盖 `brief-vN.json` 自身版本变化。

## 牵出的失败类
- 同机制第 1 次｜处置：核对 `ResearchFinalTab` 全套五态工件（`vN.md`、`readable-vN.md`、`brief-vN.json`、`claims.json`）在 `invalid`/`unreadable` 时的可见告警一致性

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：区分 `briefState === 'absent'`（合法未生成）与 `empty`/`invalid`/`unreadable`，非 absent 故障时在终稿页签显示紧凑告警 + 重试按钮；重扫同时核验 `briefPath` 盘面版本。

## 修复判据
1. `final/brief-v1.json` 为非法 JSON 或违反 Schema 时，终稿页签显性呈现结构化简报解析失败告警及重试入口（不再静默等同 absent）。
2. `brief-v1.json` 在盘面变化/写坏并触发重扫/切回时，界面同步刷新，不再残留旧 `BriefView`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-546：brief 失效后仍停留在简报或未显示显式 role=\"alert\" 降级条"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
