---
status: 已修
severity: P2
opened: 2026-12-27
source: audit
---

# BUG-1259：终稿 print CSS 里 `[data-sidebar-right-panel] .tabBody` 是 CSS Modules 哈希类名（实际 FIQYxa_tabBody）：死选择器

> 严重级别：P2｜发现：2026-12-27｜状态：已修（2026-12-27 批 D 修复，审查：agent，去向：none — 结构性批修）


## 抓法
e2e 活 DOM 实测（probe-03 输出）+ 源码：print 时 `[class*="tabBody"]` 的 class 是 `FIQYxa_tabBody`，
`styles.ts:193` 的 `.tabBody` 匹配不到（本轮改动把其它 hash 类名换成了 data 锚点，这一条没换）。

## 症状
该 print 规则（overflow visible / height auto）永不生效。当前终稿 print 由 ResearchFinalTab.module.css 的 .body 兜住
（probe-03 打印宽 1440 满宽通过），所以是**潜在**的：任何依赖 tabBody 去锁高的场景失效（如未来宿主换结构）。

## 分诊与授权
- 严重级：P2 — 死选择器（静默无效），当前无可见后果。
- 表面 / 边界：client / 打印样式
- DSH 不变量：不适用
- 触及面：pack 公共行为 — print CSS
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 D P2 自授权
- 批：D — 终稿 UI 状态与 print（同批：BUG-1238、1258、1259、1260）

## 复现
复现状态：稳定 — probe-03 的 `tabBodyLike` 证明 class 是 `FIQYxa_tabBody`。
## 根因（假设 → 已证）
`styles.ts:193` 用 `.tabBody` 静态串；上游 CSS Modules → hash。同一 commit 已为其余哈希选择器换 data 锚点，漏此条。
## 牵出的失败类
- 同机制第 2+ 次（本次修复的「hash 类名会漂」）｜处置：类修 — 全部 print 选择器对 data 锚点/结构验证（grep 其它 hash 形类名）。
## 修法
换稳定 data 锚点；或删除该冗余规则并说明由 .body 承担。
## 修复判据
print 下该元素确有生效的 overflow/height 设定（computed 实测），不靠源码正则；其它 hash 类名清零。

## 修复关联

none — 批 D 结构性修复（无独立 Note）；同批卡：BUG-1238、1258、1259、1260。

## 修复落地（2026-12-27）

审查：agent — 批 D 兄弟调用点扫描 + 全量 L0/typecheck；真浏览器 probe-11：旧 .tabBody 选择器 print overflow=hidden，修复后 data-sidebar-right-tab 命中为 overflow=visible；client-load BUG-1259 步骤 PASS。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/contract/styles.ts",
    "checks/smoke/client-load-audit.support.ts",
    "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 4 failed | 2 passed (6) — BUG-1259 .tabBody 死选择器用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-final/final-loading-state-machine.spec.ts --reporter=dot",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/client/research-final/final-loading-state-machine.spec.ts" }
}
```
