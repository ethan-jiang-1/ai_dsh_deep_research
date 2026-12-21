---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-932：parseMethodSection 不 mask 代码围栏——围栏里的 `## 研究方法` / `- 采用:` 冒充「本次研究」采用方法

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/method-library/method-of-question.ts:83-95`：`lines.findIndex(l => SECTION_HEADING.test(l))`
与 `rest.findIndex(l => NEXT_SECTION.test(l))` 都直接扫 `questionText.split(...)` 原始行，没有
`maskMarkdownLines`（BUG-892 的 fix-evidence 没触及此文件）。PoC
`runtime/classics-round3/method-lib/poc-fenced-method-question.ts`。

## 症状

question.md 里代码围栏内先出现 `## 研究方法（本次实际采用）` + `- 采用: 伪造方法`，围栏外才是真正的
`- 采用: **真方法**（主）`：

```text
C3a fenced parse: {"adoptedRaw":"伪造方法","adoptionKind":"recorded","adopted":"伪造方法","origin":"示例"}
C3a expected: adopted === "真方法" (or unrecorded); observed adopted = "伪造方法"
```

`foldMethodAdoption` 据此返回 `recorded` + 假名，界面显示错误的「本次采用的方法」。

## 分诊与授权

- 严重级：P2 — 只读展示面显示错误方法（围栏示例冒充真实节）；非交付阻断。
- 表面 / 边界：pack lib（lib/method-library/method-of-question.ts） / ② 行为
- DSH 不变量：不适用（markdown 结构判定）
- 触及面：pack 公共行为 — 方法采用投影
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/method-lib/poc-fenced-method-question.ts`

边界：② 行为（纯函数）

```text
C3a fenced parse: {"adoptedRaw":"伪造方法","adoptionKind":"recorded","adopted":"伪造方法","origin":"示例"}
```

## 根因（假设 → 已证）

已证：`parseMethodSection` 未调用 `maskMarkdownLines`；围栏内标题先命中，后续 `- 采用:` 行被当成真实节正文。
BUG-892 只修了 checks/lib/gates 与 review-readiness 的 6 个谓词，`method-of-question.ts` 是未迁移消费者。

## 牵出的失败类

- 同机制第 4 次（BUG-892 的 markdown 围栏类）｜处置：类修 — `parseMethodSection` 切行前
  `maskMarkdownLines(questionText)`；全仓 markdown 节解析只留一个掩码入口。

## 修法

`parseMethodSection` 用 `maskMarkdownLines(questionText)`（保留 BOM/CRLF 归一）后再找标题/下一节。

## 修复判据

- 围栏内假 `## 研究方法` + `- 采用:`，围栏外真节 → `adopted === "真方法"`。
- 只有围栏假节 → `unrecorded`（不得显示假名）。
- 真节正常（负控）不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/method-library/method-of-question.spec.ts` BUG-932 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-of-question.ts",
    "tests/cockpit/lib/method-library/method-of-question.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-of-question.spec.ts -t BUG-932",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-of-question.spec.ts -t BUG-932",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-of-question.spec.ts"
  }
}
```
