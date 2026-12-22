---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-989：同款 CJK \b：extractExecutiveSummary 的「> 方法：…」中文元信息引用行永不跳过，摘要只剩元信息行

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `packages/deep-research-pack/src/domain.ts:872`：/^>\s*(?:设计|研究类型|方法|...|来源|Scope|...)\b/i 末尾 \b。PoC：`runtime/classics-round4/lead/poc-summary-zh-meta-line.ts`。

## 症状

文本开头两行 > 方法：方案比较 / > 状态：已定稿 后接正文 + ## 结论：extractExecutiveSummary 返回 "方法：方案比较 > 状态：已定稿"（元信息行没被 skip，拼接成摘要，正文/结论都没进）。

## 分诊与授权

- 严重级：P1 — 同一 CJK \b 根因在 extractSectionSummary 的元信息引用行过滤上重演：本应跳过的中文 metadata 行成了摘要候选，且 cleanParagraph 把 > 去掉后粘成一段。
- 表面 / 边界：pack/domain / ② 行为
- DSH 不变量：fail-loud — 元信息引用行在中文前缀下也必须被识别并跳过，摘要不能取它们
- 触及面：none — `packages/deep-research-pack/src/domain.ts:872` 的 metadata 行过滤
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/lead/poc-summary-zh-meta-line.ts`

```text
"方法：方案比较 > 状态：已定稿"
```

## 根因（假设 → 已证）

已证：extractSectionSummary 的 if (/^>\s*(?:设计|研究类型|方法|口径|时点|状态|版本|生成|读者版|来源|Scope|Method|Status|Version|Generated|Reader)\b/i.test(trimmed)) continue（domain.ts:872）在中文前缀下同样被 \b 挡住；测试输入两条 > 方法：…/> 状态：… 没被 continue，进入 current 后成为第一个 ≥16 字的 paragraph 返回。

## 牵出的失败类

- 同机制第 1 次（C4 正则边界 / CJK）｜处置：类修 — 与 SUMMARY_SECTION_RE 同一修法（CJK 后看空白/冒号/行尾）。

## 修法

去掉/替换 \b 为 (?=\s|:|：|$) 的 lookahead；补中英元信息行正测（必须跳过）与非元信息引用（保留）负控。

## 修复判据

- 中文元信息引用行被跳过，摘要返回正文/结论。
- 普通 > 引用（非元信息）仍可当正文。
- 英文元信息行行为不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/pack/contract/core-decoupling.spec.ts` 的 BUG-989 用例红→绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/core-decoupling.spec.ts -t BUG-989",
    "exit": 1,
    "output": "AssertionError: 中文元信息行 > 方法：… 必须被跳过 — true !== false (1 failed | 6 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/core-decoupling.spec.ts -t BUG-989",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
