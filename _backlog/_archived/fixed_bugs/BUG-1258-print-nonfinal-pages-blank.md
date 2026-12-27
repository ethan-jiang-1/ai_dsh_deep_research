---
status: 已修
severity: P2
opened: 2026-12-27
source: e2e
---

# BUG-1258：print 规则全局生效：非终稿页面（空白首屏 / 普通对话）C·P 打印为 0 字空白页 + body 横向溢出

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 D 修复，审查：agent，去向：none — 结构性批修）


## 抓法
e2e：`withExploratorySession`；脚本 `runtime/story-e2e-round2/probe-06-print-nofinal.ts`，日志 `/tmp/story2-probe06.log`。
blank 首屏与未绑定（Scout）会话各 `emulateMedia('print')` 一次。

## 症状
打印任一非终稿页面：`textLen:0`（全空）、center/sidebar display none、frame h=42，`body.scrollWidth=2088`（vw 1440，横向溢出 648px）。
new `:has(+ [data-rightbar-col])` 在 Any 页面永远命中 vendor 无条件渲染的 CenterColumn（即使右栏空），
且空白首屏/普通对话没有 `[data-sidebar-right-panel]` → 什么都不剩。旧 CSS（`.FGIY2q_centerCol` 等）也是全局，属存量。

## 分诊与授权
- 严重级：P2 — 打印非主路径；但用户 Cmd+P 得空白页。
- 表面 / 边界：client / 浏览器
- DSH 不变量：不适用
- 触及面：pack 公共行为 — 全局 print CSS
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 D P2 自授权
- 批：D — 终稿 UI 状态与 print（同批：BUG-1238、1258、1259、1260）

## 复现
复现状态：稳定 — probe-06 两次 `textLen:0`；probe 打印日志在 /tmp。
## 根因（假设 → 已证）
`src/client/contract/styles.ts:184-195` 的 FINAL_PRINT_RULES 由 apply.ts 全局安装（不按「是否终稿 tab」门控）；
CenterColumn 被 `:has(+ [data-rightbar-col])` 隐掉；无 final panel 时页面无内容。旧规则也有全局问题（存量）。
## 牵出的失败类
- 同机制第 1 次｜处置：类修 — print 规则要按「终稿页签激活」加上限（如 html[data-final-print]）而不是全局。
## 修法
仅终稿页签挂载时设置 print 作用域 marker；普通页面不得套用 FINAL_PRINT_RULES。
## 修复判据
空白/普通对话 print 不得为 0 字；终稿 print 仍绿（现 auditFinalPagePrint）；无横向溢出。

## 修复关联

none — 批 D 结构性修复（无独立 Note）；同批卡：BUG-1238、1258、1259、1260。

## 修复落地（2026-12-27）

审查：agent — 批 D 兄弟调用点扫描 + 全量 L0/typecheck；真浏览器 probe-06：空白/普通对话 print 从 0 字恢复为 489/580 字、无横向溢出；client-load 新 smoke 步骤 PASS（同次 smoke 另有与本题无关的既存 blank defaults 断言失败）。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/styles.ts",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "checks/smoke/client-load-audit.support.ts",
    "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts",
    "tests/cockpit/client/browser-plugin.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 4 failed | 2 passed (6) — BUG-1258 全局 print 作用域用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts" }
}
```
