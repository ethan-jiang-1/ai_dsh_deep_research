---
status: 已修
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1242：extractSlugFromToolArgs 取祖先 drt_* 段当 slug：绝对路径写永远绑定错地方，多 bundle 下 HITL2 永远 ambiguous

> 严重级别：P1｜发现：2026-12-27｜状态：已修（2026-12-27 批 A 修复，审查：agent，去向：none — 结构性批修）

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
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」；批 A P1 自授权
- 批：A — HITL2 守卫/写绑定（同批：BUG-1240…BUG-1247）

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

## 修复关联

none — 批 A 结构性修复（无独立 Note）；同批卡：BUG-1240…BUG-1247。

## 修复落地（2026-12-27）

审查：agent — 批 A 兄弟调用点扫描 + 全量 L0/typecheck；未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "packages/deep-research-pack/src/lib/run/bundle-bind.ts",
    "packages/deep-research-pack/src/lib/run/binding-trust.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/guards/index.ts",
    "checks/lib/shared/run-state.ts",
    "checks/lib/shared/hitl-provenance.ts",
    "checks/lib/channel/resume-kickoff.ts",
    "checks/lib/shared/node-gate-session-gates.ts",
    "checks/lib/gates/verdict-audit-core.ts",
    "checks/lib/analyze/bundle-sessions.ts",
    "checks/smoke/client-load-reference.support.ts",
    "tools/channel/hitl-answer.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/run/gates/bundle-bind.spec.ts",
    "tests/run/gates/verdict-audit.spec.ts",
    "tests/run/gates/node-gate-witness.spec.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts",
    "tests/run/channel/hitl-provenance.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 3 failed | 58 passed (61) — HITL2 bundle 身份/内容/写绑定矩阵与 BUG-1241 symlink 用例在旧实现上红"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
