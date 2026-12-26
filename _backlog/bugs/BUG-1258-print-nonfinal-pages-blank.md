---
status: 排查中
severity: P2
opened: 2026-12-27
source: e2e
---

# BUG-1258：print 规则全局生效：非终稿页面（空白首屏 / 普通对话）C·P 打印为 0 字空白页 + body 横向溢出

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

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
