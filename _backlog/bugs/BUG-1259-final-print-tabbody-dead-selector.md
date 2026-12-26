---
status: 排查中
severity: P2
opened: 2026-12-27
source: audit
---

# BUG-1259：终稿 print CSS 里 `[data-sidebar-right-panel] .tabBody` 是 CSS Modules 哈希类名（实际 FIQYxa_tabBody）：死选择器

> 严重级别：P2｜发现：2026-12-27｜状态：排查中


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
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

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
