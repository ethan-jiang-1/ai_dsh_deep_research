---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-988：extractExecutiveSummary 的中文结论标题永不命中：SUMMARY_SECTION_RE 末尾的 \b 对 CJK 不成立 → 摘要取到正文前言

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `packages/deep-research-pack/src/domain.ts:800-804` 的 SUMMARY_SECTION_RE —— 中文 alternatives 后面跟 \b；JS \w 仅 ASCII。PoC：`runtime/classics-round4/domain-surface/poc-cn-summary.ts`。

## 症状

含「前言段落 → ## 结论 → 真正结论」的 final：返回的是前言段（英文标题正常）。## 结论/摘要/核心结论/关键结论 全都匹配不到（\b 在中文与换行之间不成立）；research_status.summary 与 research_report(view='brief').summary 都被污染。

## 分诊与授权

- 严重级：P1 — 中文是本仓主要语言，而摘要抽取对中文标准标题系统性失效——用户看到的 brief 摘要/status.summary 是错误段落，且 fallback 可能返回与结论无关的导语。
- 表面 / 边界：pack/domain / ② 行为
- DSH 不变量：fail-loud — 结构标题匹配对 CJK 必须成立（不能只认英文 word boundary）
- 触及面：none — `packages/deep-research-pack/src/domain.ts:800-804` 的 SUMMARY_SECTION_RE
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/domain-surface/poc-cn-summary.ts`

```text
"这是一段开头的背景介绍，它并不是结论，但会被当作摘要返回，因为正则没有匹配到中文标题。"
```

## 根因（假设 → 已证）

已证：SUMMARY_SECTION_RE 是 ^#{2,3}\s*(?:一句话结论|...|结论|...|Executive\s+Summary|...|Verdict)\b（domain.ts:800-804）；在 '## 结论' 上，结论 后是行尾（\W 与 \W 之间没有 \b），test=false；英文 Conclusion 末尾是 word char → true。fallback 于是取第一个正文段落。

## 牵出的失败类

- 同机制第 1 次（C4 正则边界 / CJK）｜处置：类修 — 去掉或在 CJK 分支正确收尾（用 (?=\s|:|：|$)）。

## 修法

把 \b 改为 (?=$|\s|[:：]) 之类（或对 CJK alternatives 单独匹配），并补所有中文标题 variant 的用例（结论/摘要/核心结论/关键结论/执行摘要）。

## 修复判据

- ## 结论 等中文标题下的段落被正确提取（英文同样）。
- 标题后接标点/空格/行尾均可。
- 负控：正文中不是标题的「结论」不匹配；无标题时仍走 fallback。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/pack/contract/core-decoupling.spec.ts` 的 BUG-988 用例红→绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/domain.ts",
    "tests/pack/contract/core-decoupling.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/core-decoupling.spec.ts -t BUG-988",
    "exit": 1,
    "output": "AssertionError: 中文标题 ## 一句话结论 必须命中 — Expected true, Received false (1 failed | 6 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/core-decoupling.spec.ts -t BUG-988",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/core-decoupling.spec.ts"
  }
}
```
