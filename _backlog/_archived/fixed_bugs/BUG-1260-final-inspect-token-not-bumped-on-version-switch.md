---
status: 已修
severity: P2
opened: 2026-12-27
source: audit
---

# BUG-1260：终稿状态机重构丢了 inspectTokenRef 的每次 load 自增：版本切换时在途证据预览可迟到落到新版「检查器」

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 D 修复，审查：agent，去向：none — 结构性批修）


## 抓法
diff 对照 `6dfda336^` 的 ResearchFinalTab.tsx（doc effect 无条件 `inspectTokenRef.current += 1`，cleanup 也 +1）
→ 新版只在 `onDocChanged`（docChanged 时）里 +1（ResearchFinalTab.tsx:103-108）。
## 症状
同一 doc 内切版本（plan 变）时，旧版未完成的证据预览 promise 不会被 token 作废；
若 resolver 晚于新点击到达，`setInspection(...)` 可能覆盖（旧 relPath 的加载结果）。
evidence 文件与版本无关，可见影响弱（P3）。
## 分诊与授权
- 严重级：P2 — 低概率/低影响的不同步。
- 表面 / 边界：client / 状态机
- DSH 不变量：不适用
- 触及面：pack 公共行为 — 终稿 state machine
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 D P2 自授权
- 批：D — 终稿 UI 状态与 print（同批：BUG-1238、1258、1259、1260）
## 复现
复现状态：静态从 diff 确认；需人造延迟的 loadEvidencePreview 才能触发（未实测）。
## 根因（假设 → 已证）
`inspectTokenRef` 的 bump 从「每次 doc effect/cleanup」缩到「onDocChanged」。
## 修法
doc effect 本身（含 plan 变化）与 cleanup 都 bump inspectToken；或者把 inspection 归入 loader 的 fold。
## 修复判据
切版本后旧预览不得 setInspection；正常点击仍 works。

## 修复关联

none — 批 D 结构性修复（无独立 Note）；同批卡：BUG-1238、1258、1259、1260。

## 修复落地（2026-12-27）

审查：agent — 批 D 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 4 failed | 2 passed (6) — BUG-1260 迟到证据预览用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts" }
}
```
