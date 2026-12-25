---
status: 已修
severity: P2
opened: 2026-12-25
source: e2e
---

# BUG-1235：showcase-home 标杆夹具 readiness.json 自相矛盾（PASS + unverified=1）→ 驾驶舱显示「审查未定」

> 严重级别：P2｜发现：2026-12-25｜状态：已修（2026-12-25 story-e2e-round1 自授权修复）

## 抓法

Story Charter 第一轮 SC-06（[题名页](../../research/story-e2e-round1/README.md)）：真 DSH Web + 真 Chromium，`withExploratorySession` seed=`tests/fixtures/showcase-home`，打开已交付会话 → 终稿页签（读者版）看 state/banner。脚本 = `runtime/story-e2e-round1/sc06b-showcase.ts`（运行区，gitignored）。

## 症状

showcase-home 的已交付会话「DSH 插件组合架构与研究工作台评估」打开终稿页签后：

- 工具栏 state = **审查未定**；banner 文案 = `审查未定——无法确认最新审查结论。 重试`；
- 夹具自报 `review/readiness.json` 的 `readiness: "PASS"`，`review.md` 的终局判定也写 `readiness: PASS`；
- 但该 declaration 的 `counts.unverified = 1`，按 BUG-872 的规则（PASS 必须 critical=0 且 unverified=0）它是**非法声明** → `parseReadinessDeclaration` 返回 ok:false。

`pnpm demo` 的「3 分钟零 Key 标杆示范」会带这个「审查未定」状态出场（不是夹具自称的 PASS 态）。

## 分诊与授权

- 严重级：P2 — 标杆示范夹具自相矛盾（demo 首屏状态错）；不阻断核心交付路径，但误导示范体验
- 表面 / 边界：pack lib（fixture 数据） / 浏览器（真 Chromium 驾驶舱）
- DSH 不变量：fail-loud（声明非法被如实显示「审查未定」；错在夹具自身，不在渲染）
- 触及面：测试夹具（`tests/fixtures/showcase-home`）——不是产品行为
- 授权：自授权（P2 修理型修复，2026-12-25）— 夹具 + cheap 守卫
- 批：story-e2e-round1 — 同批：none；批 Note：—

## 复现

复现状态：稳定。

1. 浏览器（真入口）：`node --import tsx/esm runtime/story-e2e-round1/sc06b-showcase.ts`（需 vendor 构建产物）
   → `toolbar text 读者 审计 核查清单 审查未定 专注阅读 过程 →`
   → 正文 banner `审查未定——无法确认最新审查结论。 重试`
2. 纯函数（无浏览器、只用 tracked 文件）：
   ```
   node --import tsx/esm -e "import('./packages/deep-research-pack/src/lib/review/review-readiness.ts').then(async m=>{const fs=await import('node:fs');const b='tests/fixtures/showcase-home/workspace/research-workspace/drt_dsh-plugin-ecosystem-2026';console.log(m.readinessOfSources({reviewText:fs.readFileSync(b+'/review.md','utf8'),declarationText:fs.readFileSync(b+'/review/readiness.json','utf8'),hasReviewDir:true}))})"
   ```
   → `{"pass":false,"conditional":false,"source":"invalid","detail":"review/readiness.json 不合法：readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=0, unverified=1）"}`

## 根因（假设 → 已证）

`tests/fixtures/showcase-home/workspace/research-workspace/drt_dsh-plugin-ecosystem-2026/review/readiness.json` 是 2026-11-28 的旧夹具（commit 55d8fa92）；2026-12-20 的 BUG-872 收紧「PASS 不得带 critical/unverified 计数」后，这份 `counts.unverified=1` 的 PASS 声明变成非法。

- 根因证据：`readinessOfSources` 的 detail 如上（`source: invalid`）。
- `tests/cockpit/lib/run/showcase-fixture.spec.ts` 只验 claims/verdicts 等结构，**没有调用 `readinessOfSources`** → 夹具漂移没有被便宜层咬住（C9）。
- 同批另见：`archive/drt_agentic-eval-benchmarks/review/readiness.json` 仍是 v1 形状（`verdict`/`critical`…，version=1），同样被 v2-only parser 判非法（旧归档样本，可能是有意的 legacy；未作为本卡主诉）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 夹具与消费者（readiness parser）之间没有对账；showcase fixture spec 只验存在性，不验语义。
- 缺口的类级守卫候选：showcase fixture spec 加 `readinessOfSources` 对账（对已交付 run 期望 `pass === true`；或显式记录期望态），否则夹具漂移会静默带进 `pnpm demo`。

## 修法

- `verdicts.json` 给 C6 补 `verdict: "partial"`（C6 的 claim 文本本身写「仍需额外长期压测」→ 部分支持）；`joinClaimsVerdicts` 后 counts：supported 4 / partial 2 / unverified 0。
- `review/readiness.json` 的 `counts.unverified` 1 → 0（与 claims 一致），readiness 仍 PASS；`review.md` 摘要改口径（C6 记 partial）。
- cheap 守卫：`tests/cockpit/lib/run/showcase-fixture.spec.ts` 新增 `readinessOfSources` 对账测试（`source === 'declaration'`、`pass === true`）。

## 修复判据

- 守卫测试 `node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/showcase-fixture.spec.ts` 全绿（新增断言 `source === 'declaration'` 且 `pass === true`）。
- 负控：修复前同命令红（`source: invalid`，detail 见复现）；修复后绿。
- 既有「6 条主张含 2 条风险项 / supported=4」断言仍绿（C6 partial 仍属 risk）。
- 浏览器回归：`sc06b-showcase.ts` 重跑后工具栏不再出现「审查未定」。

## 修复关联

none — 机械/局部修复（story-e2e-round1）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "tests/fixtures/showcase-home/workspace/research-workspace/drt_dsh-plugin-ecosystem-2026/verdicts.json",
    "tests/fixtures/showcase-home/workspace/research-workspace/drt_dsh-plugin-ecosystem-2026/review/readiness.json",
    "tests/fixtures/showcase-home/workspace/research-workspace/drt_dsh-plugin-ecosystem-2026/review.md",
    "tests/cockpit/lib/run/showcase-fixture.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/showcase-fixture.spec.ts",
    "exit": 1,
    "output": "Tests 1 failed | 4 passed (5) — readiness 必须走合法声明：review/readiness.json 不合法：readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=0, unverified=1）"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/showcase-fixture.spec.ts",
    "exit": 0
  },
  "guard": { "path": "tests/cockpit/lib/run/showcase-fixture.spec.ts" }
}
```
