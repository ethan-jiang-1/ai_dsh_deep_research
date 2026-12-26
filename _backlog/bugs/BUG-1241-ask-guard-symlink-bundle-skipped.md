---
status: 排查中
severity: P1
opened: 2026-12-27
source: contract
---

# BUG-1241：HITL2 守卫的 listDrtBundlesSync 过滤掉符号链接 bundle：写绑定丢失 → 查错 bundle 或直接漏审放行

> 严重级别：P1｜发现：2026-12-27｜状态：排查中

## 抓法
contract 纯判据核 + 源码对照：`probe-10-askguard-edge.ts` #2/#2b；
符号链接 bundle 是受支持布局（`tests/pack/guards/guards-effect.spec.ts:652-666`「drt_ 目录 symlink 双向与配置 symlink 均不得丢身份」）。

## 症状
工作区 `drt_demo` 是指向 `data-v2` 的目录 symlink（守卫测试明确支持），另有一个真目录 `drt_other`。
Lead 已写 `drt_demo/question.md`（sessionBundleSlug=`demo`）后发 HITL2：
`listDrtBundlesSync` 过滤 `ent.isSymbolicLink()` → 只返回 `['drt_other']` → 绑定 `drt_demo` 不在 → 走「唯一 bundle」回落 → **检查 `drt_other`**。
若 `drt_other` 有 `review.md` → 未审的 `drt_demo` 被放行（fail-open）。
若工作区只有 symlink bundle → `bundles=[]` → `bundleAbs=null` → **完全不检查** → 直接放行 HITL2。

## 分诊与授权
- 严重级：P1 — HITL2 交付前审查守卫可被漏放（门禁失真）。
- 表面 / 边界：pack guards / ① 判据核（`validateAskUserGuard` + 真实磁盘布局）
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — HITL2 守卫 + bundle 识别
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：story-e2e-round2

## 复现
复现状态：稳定 — probe-10 输出：
`#2 symlink-bound missing, one other => null`（放行）
`#2b only symlink bundle, list=[] => null`（完全不查）
真实布局复现：cwd 下 `ln -s data-v2 drt_demo` + 真 `drt_other`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/guards/index.ts:170-177` 的 `listDrtBundlesSync`：
`.filter(ent => ent.isDirectory() && !ent.isSymbolicLink() && /^drt_[\w.-]+$/i.test(ent.name))`。
`ent.isDirectory()` 对 symlink 为 false（需 stat/readdir follow），`!isSymbolicLink()` 更是显式排除。
而 `bundleRelativeOf`/`resolveFinalWithinCwd` 与本任务其它守卫用 realpath 容纳 symlink bundle（tests:652-666）。
根因证据：正反两处源码对照 + probe-10。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 「bundle 发现」要与其它守卫的 bundle 身份判定同一口径（realpath within workspace）。
- 横切：其它用 `!isSymbolicLink()` 过滤 bundle 的 helper。

## 修法
listDrtBundlesSync 要跟随 symlink 并 `realpathSync` 后校验仍在 workspace 内（与 BUG-859 的 containment 校验同口径），
不要用 `isSymbolicLink()` 一刀切；拿不到 realpath 的跳过而非丢身份。

## 修复判据
symlink `drt_demo` 的写绑定在 `listDrtBundlesSync` 结果中（按名字命中）；
`drt_other` 有 review 而 symlink 目标未审 → 拒；
只有 symlink bundle 且未审 → 拒（不得回 null 放行）；
越界 symlink → 仍拒。
