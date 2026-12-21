---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-910：verdict-audit 的 topicIds 仍裸扫 topicsText——围栏里的 `## T9` 能冒充合法 topic 让 claim-topic 判据放行

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/gates/verdict-audit-core.ts:459`：`topicsText.matchAll(/^##\s*(T\d+)/gm)` 直接扫原始文本，没走
`parseTopicsReport` 的 `maskMarkdownLines`（BUG-892 只修了 `findings-core.ts` 的两处）。PoC
`runtime/classics-round3/lead/poc-verdict-topic-fence.ts` 调用真实 `auditClaimVerdicts`，对比干净 topics 与
带围栏假 topic 的 topics。

## 症状

同一份 claims（`C1.topics=['T9']`、`evidence=['evidence/a.md']`）与一份真实 topics（只有 `## T1`）：

- 干净 topics：`problems` 含 `claim-topic`（正确拒绝）。
- topics 末尾追加 ```` ```md\n## T9\n这是文档示例，不是真实主题\n``` ````：`problems` 为空，`claim-topic` 消失。

即：一个只存在于 markdown 代码围栏里的示例标题，被当成真实 topic，让 `claim-topic` 对账整体放行。

## 分诊与授权

- 严重级：P1 — verdict-audit 是交付前的 claim 覆盖门禁；围栏示例能伪造合法 topic 集合，使不在 topics 中的 claim 归属通过（fail-open）。
- 表面 / 边界：checks/lib/gates（verdict-audit-core） / ② 行为
- DSH 不变量：fail-loud — 对账集合只能来自真实 markdown 节，不能来自围栏代码示例
- 触及面：门禁与验收合同 — `checks/lib/gates/verdict-audit-core.ts` 的 topic 对账
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/lead/poc-verdict-topic-fence.ts`

边界：② 行为（直接调用 `auditClaimVerdicts`，不经过 CLI）

```text
clean topics codes: claim-topic
fenced topics codes:
claim-topic in clean: true
claim-topic in fenced: false
all fenced problems: []
```

## 根因（假设 → 已证）

已证：`checks/lib/gates/verdict-audit-core.ts:459` 用裸正则收集 `topicIds`，而 `findings-core.ts` 的
`parseTopicsReport` 已在 BUG-892 改为 `maskMarkdownLines(stripBom(text))`。同一份 topics.md 被两个 reader 用两套
解析语义（一套剥围栏、一套不剥）。`topicsText` 由 gate 直接读文件传入，故围栏文本可达。

根因证据：PoC 的干净/围栏对照（唯一变量是围栏内的 `## T9`）→ 只有围栏版消失 `claim-topic`。

## 牵出的失败类

- 同机制第 3 次（BUG-892 的 markdown 围栏类）｜处置：类修 — verdict-audit 的 `topicIds` 改从
  `parseTopicsReport` 取值（或先 `maskMarkdownLines`），所有 markdown 节集合只留一个解析正本。

## 修法

`verdict-audit-core.ts:459` 改为对 `maskMarkdownLines(topicsText)` 匹配，或直接使用 `parseTopicsReport(topicsText)`
的 topic id 集合。不要新增第二份 heading 正则。

## 修复判据

- 围栏内 `## T9` + claim.topics=[T9] → 必须报 `claim-topic`。
- 真实 `## T1` + claim.topics=[T1] → 仍无 `claim-topic`（负控）。
- 现有 `verdict-audit` 绿基线不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/verdict-audit.spec.ts` BUG-910 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/verdict-audit-core.ts",
    "tests/run/gates/verdict-audit.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/verdict-audit.spec.ts -t BUG-910",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/verdict-audit.spec.ts -t BUG-910",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.ts"
  }
}
```
