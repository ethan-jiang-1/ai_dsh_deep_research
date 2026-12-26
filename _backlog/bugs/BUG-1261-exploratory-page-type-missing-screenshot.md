---
status: 排查中
severity: P2
opened: 2026-12-27
source: toolchain
---

# BUG-1261：withExploratorySession 的 ExploratoryPage 类型面缺 screenshot/emulateMedia/reload：所有探索脚本被迫 `as any`

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


## 抓法
toolchain：写 probe 时 `ctx.page.screenshot`、`ctx.page.emulateMedia` 在 `ExploratoryPage` 上不存在（TS 会红），
我们与上一轮全部脚本都用 `const page = ctx.page as any`；而 client-load 的 ClientLoadPage 明列这两个（L86/L92）。

## 症状
探索脚本的 page 被 `as any`，失去类型保护；`emulateMedia` 在类型里完全不存在（print 探索必须绕）；
`reload` / `route` / `bringToFront` / `content()` 等同缺。
`ExploratoryPage extends SupportPage, NavPage` 只补了 locator/getByText/evaluate/on/addInitScript/waitForTimeout/goto。

## 分诊与授权
- 严重级：P2 — 工具链可用性缺陷，直接导致所有 e2e 探索脚本绕开类型系统（阻碍「无痛」E2E 投资）。
- 表面 / 边界：checks/lib/harness 的类型面 / ① 类型
- DSH 不变量：不适用
- 触及面：none（测试工具链）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2
## 复现
复现状态：稳定 — 在 `runtime/story-e2e-round2/*.ts` 里写 `ctx.page.screenshot(...)` 即可看到类型错误。
## 根因（假设 → 已证）
ExploratoryPage（exploratory-session.ts:71-82）没有声明 screenshot/emulateMedia；测试完形手工维护、与 ClientLoadPage 不同步。
## 修法
把 ExploratoryPage 的 page 面补齐（结构签名）：screenshot、emulateMedia、reload、route、content、url 等；
或导出/复用 ClientLoadPage。补一个 type-level 的 tiny 测试。
## 修复判据
探索脚本不需要 `as any` 即可 screenshot/emulateMedia/reload；typecheck 绿。
