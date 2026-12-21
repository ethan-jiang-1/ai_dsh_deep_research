---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-941：evidence-audit 的「原文摘录」节扫描不 mask 围栏——围栏里的 `## 其他` 标题能吞掉其后真实摘录，伪造引文不再报 MAJOR 转写不符

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `checks/lib/gates/evidence-audit-core.ts:366-376`：`for (const line of linesOf(body)) { if (/^##\s/.test(line)) { inQuoteSec = /^##\s*原文摘录/.test(line); continue } ... }` 直接扫未掩码的行（BUG-892 只修了
`parseTopicsReport`/`parseFindingsOf` 等）。PoC `runtime/classics-round3/lead/poc-evidence-quote-fence.ts` 造真实
bundle（web_fetch 语料 + 证据卡 + final 引用 + topics），对照正常 `## 原文摘录` 与在其前插入围栏 `## 其他` 两版。

## 症状

证据卡 `## 原文摘录` 里有一条语料里不存在的伪造引文（应当 `MAJOR 转写不符`）：

```text
normal             {"quoteTotal":1,"quoteBad":1,"major":1,"transferFindings":1,"kinds":["转写不符"]}
fenced-after-quote {"quoteTotal":0,"quoteBad":0,"major":0,"transferFindings":0,"kinds":[]}
```

在真实摘录前加一个围栏示例：

````md
## 原文摘录

```md
## 其他
示例
```

> THIS QUOTE IS COMPLETELY MADE UP AND NOT IN THE FETCHED SOURCE
````

围栏里的 `## 其他` 行让 `inQuoteSec=false`，后面的伪造引文全部不被收集 → quoteTotal=0、quoteBad=0、major=0，
证据卡看起来「没有摘录问题」。这是 `MAJOR` 级的审计发现被静默抹掉（`evidence-audit` 的 exit code 只看
CRITICAL，故不改变交付门 exit）。

## 分诊与授权

- 严重级：P2 — 审计报告里的 MAJOR「转写不符」可被围栏标题消掉（不阻断 exit，但审计结论失真）。
- 表面 / 边界：checks/lib/gates（evidence-audit-core） / ② 行为
- DSH 不变量：fail-loud — 结构扫描只认真实 markdown 节，不得被围栏示例中断
- 触及面：门禁与验收合同 — `checks/lib/gates/evidence-audit-core.ts`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/lead/poc-evidence-quote-fence.ts`

边界：② 行为（真实 `auditBundle` + 临时 bundle/session）

```text
normal             {"quoteTotal":1,"quoteBad":1,"major":1,"transferFindings":1}
fenced-after-quote {"quoteTotal":0,"quoteBad":0,"major":0,"transferFindings":0}
```

## 根因（假设 → 已证）

已证：quote 节的进入/退出完全依赖对原始行 `/^##\s/` 的匹配；围栏中的标题与真实标题无法区分。BUG-892 修了
`findings-core.ts` 的 `parseTopicsReport`/`parseFindingsOf`，`evidence-audit-core.ts` 的这一段未迁移。

## 牵出的失败类

- 同机制第 5 次（BUG-892 的 markdown 围栏类）｜处置：类修 — quote 节扫描前 `maskMarkdownLines(body)`，全仓
  markdown 节解析统一走掩码。

## 修法

`evidence-audit-core.ts:366` 的 `linesOf(body)` 改为 `maskMarkdownLines(body)`（保持行数/行号）；`path-hygiene.ts`
的 `stripEvidenceVerbatimQuotes` 同样未掩码，建议一并迁移。

## 修复判据

- 上述围栏 `## 其他` + 伪造引文 → 仍报 `MAJOR 转写不符`（quoteTotal 1）。
- 正常摘录卡仍正确回溯（负控）。
- 证据卡内普通围栏代码示例不被当成摘录（不误报）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/run/gates/evidence-audit.spec.ts` BUG-941 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/evidence-audit-core.ts",
    "checks/lib/shared/path-hygiene.ts",
    "tests/run/gates/evidence-audit.spec.ts",
    "tests/run/gates/path-hygiene.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-941",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-941",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/evidence-audit.spec.ts"
  }
}
```
