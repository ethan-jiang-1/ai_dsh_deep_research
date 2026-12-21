---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-889：`runTypeFromQuestionText` 把代码围栏内的「研究类型」字段与未填模板默认值判成 `quick_factual`，打开整套编制/审查豁免

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；runType 先 maskMarkdownLines + quickValue 完整枚举（拒模板 | 占位））

## 抓法

读 `packages/deep-research-pack/src/lib/review/review-readiness.ts` 的 `runTypeFromQuestionText`（BUG-874 修复后的字段分支）；用临时脚本 `runtime/classics-round2/lead/poc-runtype.mjs` 直调 `runTypeFromQuestionText` 与 `scanBundle`（临时 bundle，未改仓）。

## 症状

- 未填写的 `content/templates/run/question.md`（占位行 `- 研究类型: quick_factual | exploratory_map | claim_verification（…）`）直接判 `quick_factual`：`runTypeFromQuestionText(template) === 'quick_factual'`。
- question.md 里一个**代码围栏**中的字段 `- 研究类型: quick_factual`，即使真实的 HITL1 字段写的是 `exploratory_map`，也判 `quick_factual`。
- 后果（`scanBundle` 实测）：同一缺 `leads.md`/`review.md` 的 bundle，真实 `exploratory_map` 报 3 条 core 违约；代码围栏版只报 1 条 core 并把 `leads.md` / `review.md` 缺席降为「quick_factual 编制豁免」。同一 `runType` 还驱动 schema-scan 编制豁免、`deliveryGate` 的 quickFactual 审查豁免、`readerGate` 的 quick 豁免、`protocol-audit` 的 quick 批准（`gates.hitl1=none`）、`verdict-audit` 的 `requiresClaimCoverage` 豁免。

## 分诊与授权

- 严重级：P1 — 一条可被围栏/模板默认值触发的判定，直接关掉 Critic / 读者版 / claim 覆盖等多个交付门；非任意代码执行，非 P0。
- 表面 / 边界：pack lib（`src/lib/review/review-readiness.ts`）+ run gates / ② 行为
- DSH 不变量：fail-loud — 判不出类型不得默认走豁免
- 触及面：门禁与验收合同 — `runTypeFromQuestionText` 是 quick_factual 豁免的单一判据
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lead/poc-runtype.mjs`

边界：② 行为（纯函数直调 + 临时 bundle 的 `scanBundle`）

```text
A) template question.md => quick_factual
B) fenced field => quick_factual

== fenced field + real other
 runType= quick_factual
 core= ["question.md 无 §Decisions 节（节点1）"]
 exempt= ["leads.md 缺席（节点3）——quick_factual 编制豁免（类型见 question.md）","review.md 缺席（节点6）——quick_factual 编制豁免（类型见 question.md）"]

== real other only (control)
 runType= other
 core= ["question.md 无 §Decisions 节（节点1）","leads.md 缺席（节点3）","review.md 缺席（节点6）"]
```

最小复现：

```js
import { runTypeFromQuestionText } from './packages/deep-research-pack/src/lib/review/review-readiness.ts'
runTypeFromQuestionText('# Q\n\n```markdown\n- 研究类型: quick_factual\n```\n\n## HITL1 Alignment Snapshot\n\n- 研究类型: exploratory_map\n')
// => 'quick_factual'（期望 'other'）
runTypeFromQuestionText(readFileSync('packages/deep-research-pack/content/templates/run/question.md', 'utf8'))
// => 'quick_factual'（未填模板，期望 'other'）
```

## 根因（假设 → 已证）

已证：`runTypeFromQuestionText` 逐行 `questionText.split('\n')` 匹配字段，**没有经过全仓唯一的结构掩码 `maskMarkdownLines`**（`verdictAnalysisOf` 已用），代码围栏里的字段照收。`quickValue` 用前缀正则 `/^(?:quick_factual|快速事实核查)/`，模板占位值 `quick_factual | exploratory_map | claim_verification…` 也命中。BUG-874 只收窄了「只认字段」，没有管字段所在位置与占位值。

## 牵出的失败类

- 同机制第 2 次（BUG-874 同源：quick_factual 判定 fail-open）｜处置：类修候选 — 所有 Markdown 结构判据先过 `maskMarkdownLines`（见 BUG-892），字段值用闭集精确匹配并拒收模板占位。
- 该失败类也涉及 `parseTopicsReport` / `parseFindingsOf` / `sectionOf` / `checkFinalSections` 等未掩码的读法。

## 修法

`runTypeFromQuestionText` 先对文本做 `maskMarkdownLines`，再解析字段/节；`quickValue` 改为完整值闭集（去掉 `|` 后缀与占位说明后再比），并拒收含 `<…>` 的模板占位。补：代码围栏字段不判 quick；未填模板不判 quick；真实 quick 仍 quick；真实 other 仍 other。

## 修复判据

代码围栏中的 `- 研究类型: quick_factual` + 真实 `exploratory_map` → `other`；未填模板 → `other`；真实 `- 研究类型: quick_factual` → `quick_factual`；`## 研究类型` 节形态正控仍 quick。`scanBundle` 对围栏版不再产生 quick_factual 豁免。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/schema-scan.spec.ts BUG-889 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/run/gates/schema-scan.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-889",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/schema-scan.spec.ts -t BUG-889",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/schema-scan.spec.ts"
  }
}
```
