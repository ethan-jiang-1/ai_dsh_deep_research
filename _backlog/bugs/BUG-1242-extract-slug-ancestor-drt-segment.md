---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1242：extractSlugFromToolArgs 取祖先 drt_* 段当 slug：绝对路径写永远绑定错地方，多 bundle 下 HITL2 永远 ambiguous

> 严重级别：P1｜发现：2026-12-27｜状态：排查中

## 抓法
contract 纯判据核：`probe-10-askguard-edge.ts` #3（`extractSlugFromToolArgs` 直调）+ 源码对照 BUG-859 修复面。

## 症状
工作区在 `/Users/alice/drt_projects/`（祖先含 `drt_` 段）下的 `drt_demo`。
写 `write({file_path: '/Users/alice/drt_projects/drt_demo/topics.md'})` 后，
`extractSlugFromToolArgs(...)` 返回 `'projects'`（第一个 `drt_` 段）→ `sessionBundleSlug='projects'` →
`bundles.includes('drt_projects')` 恒 false → `locateBundleForAskGuard` 落到多 bundle 的 **ambiguous** 分支。
即「请先向目标 bundle 写入建立绑定」的提示永远修不好：标准绝对路径写也绑成 `projects`。
同族：写一次 `drt_notes/…`（非 bundle 目录）同样污染绑定。

## 分诊与授权
- 严重级：P1 — 绝对路径（工具推荐写法）下绑定永久失效 → HITL2 永远被拒，用户无解。
- 表面 / 边界：pack lib / ① 判据核（`journal-wire.ts` 的 slug 提取）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — 研究投影 / HITL2 写绑定共用同一个 slug 提取
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定 —
```
node --import tsx/esm runtime/story-e2e-round2/probe-10-askguard-edge.ts
#3 extractSlug absolute path => projects
```
路径：`/Users/alice/drt_projects/drt_demo/topics.md`；期望 slug = `demo`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/events/journal-wire.ts:211-214`：
`/(?:^|[\/])drt_([^\/\s]+)[\/]/.exec(raw)` 取**第一个**匹配的 `drt_` 段，不按 workspaceRoot 锚定。
BUG-859 曾给 `bundleRelativeOf` 修过「祖先 drt_*」误判（测试仍用 `/Users/alice/drt_projects`），新 helper 又沿用同一路径形状匹配。
根因证据：probe-10 #3 + 代码行。

## 牵出的失败类
- 同机制第 2 次（祖先 drt_* 陷阱；BUG-859）｜处置：类修 — slug 提取必须相对 workspaceRoot（或对可用的候选做归属核验）。
- 横切：research-projection 的 `slugFromToolArgs` 是否共用该 helper（是 → 影响面更大）。

## 修法
`extractSlugFromToolArgs` 增加可选 `workspaceRoot` 参数：相对路径直接取首段 `drt_<slug>`；
绝对路径先算「相对 workspaceRoot」再取；找不到根才回退全局匹配，并校验 `drt_<slug>` 确实是 bundle 目录。
（同时 1240/1241 的修复可直接用同一 bundle 解析器。）

## 修复判据
绝对路径写 `/Users/alice/drt_projects/drt_demo/topics.md` → slug = demo；
相对路径 `drt_demo/topics.md` → demo（不倒退）；
`drt_notes/x.md` → 不产生绑定；
负控：无 workspaceRoot 的旧调用保持原样；多 bundle 下带 workspaceRoot 可按绑定命中。
