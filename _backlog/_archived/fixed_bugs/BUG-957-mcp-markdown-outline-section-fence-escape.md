---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-957：mcp 的 outline/section 读者只用三个反引号手写开关，波浪线/四反引号/缩进/HTML 注释里的假标题会泄漏进大纲或章节

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/artifacts.ts:483-533`：extractMarkdownOutline / extractMarkdownSection 自写 /^\s*三个反引号/ toggler+trim，未用 canonical maskMarkdownLines。PoC：`runtime/classics-round4/mcp-artifacts/poc-03-outline-section-fence-fidelity.ts`。

## 症状

四个波浪线围栏里的 ## FakeTilde、4 反引号围栏、4 空格缩进代码块、HTML 注释里的 ## CommentFake 都出现在 research_report(view='brief').outline，section='FakeTilde' 还能抽出围栏内容。反过来，缩进围栏后的真标题会被误判 inside-fence 而消失。

## 分诊与授权

- 严重级：P1 — V2 新加的两个 Markdown 结构读者没有继承本仓上一轮建立的 maskMarkdownLines 类防线（BUG-892/910/911/912/932/941 同族）；大纲/章节抽取被代码围栏的错误内容污染。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：fail-loud — Markdown 结构读者必须与 canonical 的遮罩规则同判，不能手写第二份围栏识别
- 触及面：none — `mcp/src/artifacts.ts:483-533` 的 outline/section 读者
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-03-outline-section-fence-fidelity.ts`

```text
=== tilde fence ===
outline      : ["# Report","## FakeTilde","## Real"]
canonical    : ["# Report","## Real"] (maskMarkdownLines headings)
section("FakeTilde") -> "## FakeTilde\n~~~"
=== 4-space indented code heading ===
outline      : ["# Report","# IndentedFake","## Real"] ...
```

## 根因（假设 → 已证）

已证：两函数只在行首匹配「三个反引号」翻转 inFence（artifacts.ts:486-497、:509-516），只认 3 反引号且不认 ~~~、变长围栏、四空格代码块与 HTML 注释；且对 line.trim() 后匹配 heading，缩进代码里的 # 被当标题。canonical maskMarkdownLines 覆盖这 5 种包装。

## 牵出的失败类

- 同机制第 1 次（C4 Markdown 结构 / 类防线漏接 mcp）｜处置：类修 — 复用 maskMarkdownLines 并把 mcp 两读者接进 markdown-metamorphic-oracle 的读者表。

## 修法

outline/section 改用 canonical maskMarkdownLines（不要自写围栏状态机）；把这两个新读者加进 tests/contracts/markdown-metamorphic-oracle.spec.ts 的 reader 表并配正控。

## 修复判据

- 对 5 种包装不变：fence(D⊕W(P)) ≡ f(D)，与 canonical 的大纲一致。
- 裸毒丸正控仍会改变输出。
- ## 结论 等真实标题正常入 outline。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/contracts/markdown-metamorphic-oracle.spec.ts` 的 BUG-957 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "packages/deep-research-pack/src/domain.ts",
    "tests/contracts/markdown-metamorphic-oracle.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project spec tests/contracts/markdown-metamorphic-oracle.spec.ts -t BUG-957",
    "exit": 1,
    "output": "AssertionError: extractMarkdownOutline 在包装 [html-block-comment] 下发生围栏/注释泄漏 — 大纲泄漏 '# Poison H1'/'## Poison H2'… (1 failed | 3 skipped)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project spec tests/contracts/markdown-metamorphic-oracle.spec.ts -t BUG-957",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/markdown-metamorphic-oracle.spec.ts"
  }
}
```
