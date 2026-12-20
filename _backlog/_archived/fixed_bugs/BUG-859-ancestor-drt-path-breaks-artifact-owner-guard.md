---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-859：祖先目录含 `drt_*` 时 `artifactOwnerRestriction` 全失效且 Critic 合法写入被封杀

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；bundle 相对路径取最末 `drt_` 段（祖先 drt_* 不再夺权）；去向：none — 机械修复；审查：通过 — agent 自审，guards-effect.spec.ts 29 passed）

## 抓法
读 `guards/policy.ts` 的正则 `/(?:^|\/)(?:archive\/|_abandoned\/)?drt_[\w.-]+\/(.+)$/i` 与 `isRepoScaffoldPath` / `resolvedGuardCandidates`；用临时 node 脚本传入 `/Users/alice/drt_projects/drt_demo/review/readiness.json` 等路径调 `isCriticRestrictedTarget` 与 `artifactOwnerRestriction`。

## 症状
工作区祖先含 `drt_*`（如 `.../drt_projects/drt_demo/...`）时，正则从左侧第一个 `drt_*` 贪婪匹配，`inBundle[1]` 变成 `drt_demo/review/readiness.json`：非 Critic / worker 的 `artifactOwnerRestriction` 返回 null（可写 `review/readiness.json`、`final/v1.md`）；Critic 的 `isCriticRestrictedTarget` 返回 true（连自己的 review 文件都被拒）。

## 分诊与授权
- 严重级：P0 — 写 owner 护栏在常见路径形态下整体失效，Critic 正常写也被误拒。
- 表面 / 边界：pack lib（`guards/policy.ts`） / ② 行为
- DSH 不变量：fail-loud — 路径身份判定不可猜、不可子串夺权
- 触及面：pack 公共行为 — guard 路径判定
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`isCriticRestrictedTarget` / `artifactOwnerRestriction`）

```js
isCriticRestrictedTarget('/Users/alice/drt_projects/drt_demo/review/readiness.json') // => true（Critic 被拒）
artifactOwnerRestriction('/Users/alice/drt_projects/drt_demo/review/readiness.json', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: true }) // => null（放行）
artifactOwnerRestriction('/Users/alice/drt_projects/drt_demo/final/v1.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false }) // => null（放行）
```

## 根因（假设 → 已证）
正则未锚定工作区根 / 末段 bundle，取首个 `drt_*` 而不是最末一个；`inBundle[1]` 因而是错误的相对路径。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「路径归属靠裸正则的 first match，而不是工作区根 + 规范化相对路径」。

## 修法
统一用工作区根 + 规范化相对路径判 bundle 段（最末 `drt_<slug>/`，或复用 `bundleDirOf` / `run-context` 单一正本），不要裸正则。

## 修复判据
祖先含 `drt_*` 时 `artifactOwnerRestriction` 仍拦非 owner；Critic 合法写 review 通过；负控：正常路径不变。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/pack/guards/guards-effect.spec.ts` 29 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "packages/deep-research-pack/src/guards/index.ts", "tests/pack/guards/guards-effect.spec.ts"],
  "red": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 1, "output": "Tests 3 failed | 26 skipped (29)" },
  "green": { "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t \"BUG-857|BUG-858|BUG-859\"", "exit": 0, "output": "Tests 3 passed | 26 skipped (29)" },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
