---
status: 已修
severity: P1
opened: 2026-12-20
source: audit
---

# BUG-886：V6.1 HTML 版视图在 Studio 不可达 + 非 ASCII/大写 `.html` 发现与读取策略分裂 + 无监视/版本切换

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；Studio HTML 分支、发现/policy 共享命名、按版本选 HTML 并监听；去向：none — 机械修复；审查：通过 — agent 自审，5 spec 72 passed）

## 抓法
读 `ResearchFinalTab.tsx` 的 `studioActive` 分支、`html-views.ts` 的 `htmlViewNamesOf`、`artifact-read.ts` 的 `artifactPolicyOf`、`brief-status.ts` 的 watchTarget 构造；临时 node 脚本调 `htmlViewNamesOf` / `artifactPolicyOf`。

## 症状
- 608 行只排除 claims；`studioActive` 时仍渲染 studio-shell 的 `proseContent`，`<iframe data-testid="final-html-frame">` 分支不可达。
- `htmlViewNamesOf` 大小写不敏感发现任意 `.html`，但 `artifactPolicyOf` 只认 `/^final\/[A-Za-z0-9_.-]+\.html$/` → 两者 null（`E7d_HTML_POLICY_SPLIT: {"discovered":["报告-v1.html","Report.HTML"],"policyCn":null,"policyUpper":null}`）。
- `brief-status.ts` 未给 `watchTargetOf` 传 `htmlName` 且恒读 `htmlViews[0]`，无视版本切换。

## 分诊与授权
- 严重级：P1 — V6.1 HTML 成品在 Studio 不可见；中文 / 大写文件名读取失败；无监视 / 版本切换。
- 表面 / 边界：client（`src/client/research-final`） / ② 行为
- DSH 不变量：判据同源 — 发现与读取必须同一路径语法
- 触及面：pack 公共行为 — 终稿页签
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`htmlViewNamesOf` / `artifactPolicyOf`）

```text
E7d_HTML_POLICY_SPLIT: {"discovered":["报告-v1.html","Report.HTML"],"policyCn":null,"policyUpper":null}
```

## 根因（假设 → 已证）
Studio 分支没有 html view 分支；发现与 policy 的命名语法不一致；watch 构造漏 html。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「文件发现用一套规则，读取 policy 用另一套」。

## 修法
Studio 分支支持 html；policy 与发现同源（大小写 / 非 ASCII）；watch target 传 htmlName 并按版本选。

## 修复判据
上述三例正确。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；html-views / v61-final-html / artifact-read / run-context / final-target 五 spec 72 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/run/artifact-read.ts", "packages/deep-research-pack/src/lib/run/run-context.ts", "packages/deep-research-pack/src/client/research-final/html-views.ts", "packages/deep-research-pack/src/client/research-final/brief-status.ts", "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx", "tests/cockpit/client/research-final/html-views.spec.ts", "tests/cockpit/client/v61-final-html.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/cockpit/client/research-final/html-views.spec.ts tests/cockpit/client/v61-final-html.spec.ts tests/cockpit/lib/run/artifact-read.spec.ts tests/run/gates/run-context.spec.ts tests/run/gates/final-target.spec.ts -t BUG-886", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/cockpit/client/research-final/html-views.spec.ts tests/cockpit/client/v61-final-html.spec.ts tests/cockpit/lib/run/artifact-read.spec.ts tests/run/gates/run-context.spec.ts tests/run/gates/final-target.spec.ts -t BUG-886", "exit": 0 },
  "guard": { "path": "tests/cockpit/client/v61-final-html.spec.ts" }
}
```
