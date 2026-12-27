---
status: 已修
severity: P2
opened: 2026-12-27
source: toolchain
---

# BUG-1261：withExploratorySession 的 ExploratoryPage 类型面缺 screenshot/emulateMedia/reload：所有探索脚本被迫 `as any`

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 E 修复，审查：agent，去向：none — 结构性批修）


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
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 E P2 自授权
- 批：E — 开发工具链（同批：BUG-1261、1262、1265、1266）
## 复现
复现状态：稳定 — 在 `runtime/story-e2e-round2/*.ts` 里写 `ctx.page.screenshot(...)` 即可看到类型错误。
## 根因（假设 → 已证）
ExploratoryPage（exploratory-session.ts:71-82）没有声明 screenshot/emulateMedia；测试完形手工维护、与 ClientLoadPage 不同步。
## 修法
把 ExploratoryPage 的 page 面补齐（结构签名）：screenshot、emulateMedia、reload、route、content、url 等；
或导出/复用 ClientLoadPage。补一个 type-level 的 tiny 测试。
## 修复判据
探索脚本不需要 `as any` 即可 screenshot/emulateMedia/reload；typecheck 绿。

## 修复关联

none — 批 E 结构性修复（无独立 Note）；同批卡：BUG-1261、1262、1265、1266。

## 修复落地（2026-12-27）

审查：agent — 批 E 兄弟调用点扫描 + 全量 L0/typecheck；type-level 守卫为编译期 oracle，运行时无行为面。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "checks/lib/harness/exploratory-session.ts",
    "checks/smoke/client-load.entry.ts",
    "checks/README.md",
    ".agents/skills/exploratory-verification/SKILL.md",
    "tests/fixtures/skill-golden/manifest.json"
  ],
  "red": {
    "command": "pnpm typecheck",
    "exit": 2,
    "output": "checks/smoke/client-load.entry.ts(56,3): error TS2344: Type 'false' does not satisfy the constraint 'true' — ExploratoryPage 缺 screenshot/emulateMedia/reload"
  },
  "green": {
    "command": "pnpm typecheck",
    "exit": 0
  },
  "guard": { "path": "checks/smoke/client-load.entry.ts" }
}
```
