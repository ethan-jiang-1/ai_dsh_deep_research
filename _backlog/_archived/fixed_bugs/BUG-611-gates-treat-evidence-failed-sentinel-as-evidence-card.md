---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-611：`schema-scan` 与 `evidence-audit` 把失败哨兵 `evidence/_failed.md` 当成普通证据卡，导致零证据假绿与虚假 `CRITICAL` 误报

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — schema-scan、evidence-audit、review-contract 等门禁共享 isEvidenceCardName 排除 _failed.md 与支持 .MD，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
pack 规范契约（`artifact-content.ts:55`）规定 `evidence/_failed.md`（及 `_*` 前缀文件）是抓包失败登记哨兵，而非证据卡。但两个核心门禁均未排除 `_*` 哨兵：
1. `schema-scan-core.mjs`（272 行）仅判断 `evidence/` 下是否存在 `.md` 文件——当整个 run 只有 `evidence/_failed.md`、零张真实证据卡时，仍判 `red: false` 假绿放行；
2. `evidence-audit-core.mjs`（267 行）把 `evidence/_failed.md` 当普通证据卡逐条解析，不仅报 `MAJOR`（缺 frontmatter），还把 `_failed.md` 内登记的失败 URL 判成 `CRITICAL 伪造链接/未溯源`，造成合法登记抓取失败反而卡死审计门禁的悖论。

## 分诊与授权
- 严重级：P1 — 一侧把无任何证据卡的失败 bundle 假绿放行，另一侧把合规记录抓取失败的 `_failed.md` 判为 CRITICAL 伪造链接
- 表面 / 边界：`checks/lib/gates/schema-scan-core.mjs`（第 272 行）、`checks/lib/gates/evidence-audit-core.mjs`（第 267 行） / 门禁评估边界
- DSH 不变量：单一规范契约 — 门禁必须与 `artifact-content.ts` 共享同一证据卡过滤谓词
- 触及面：门禁与验收合同 — `schema-scan-core` / `evidence-audit-core`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 构造只含 `evidence/_failed.md` 的 bundle，分别调用 `scanAll` 与 `auditBundle`。
边界：`run-gates` / `schema-scan` + `evidence-audit` 边界 —

```bash
node --import tsx/esm -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanAll } from "./checks/lib/gates/schema-scan-core.mjs";
import { auditBundle } from "./checks/lib/gates/evidence-audit-core.mjs";
const tmp = mkdtempSync(join(tmpdir(), "trackf-ev-"));
try {
  const b = join(tmp, "drt_failed-only");
  mkdirSync(join(b, "evidence"), { recursive: true });
  mkdirSync(join(b, "final"), { recursive: true });
  writeFileSync(join(b, "run.md"), "# Run\n- schema: 2\n- created: 2026-12-01\n- phase: delivery\n- next: none\n- delivered: v1\n- parked: none\n");
  writeFileSync(join(b, "question.md"), "# Q\n## 研究类型\nquick_factual\n## Decisions\n- 2026-12-01 HITL2\n");
  writeFileSync(join(b, "topics.md"), "# Topics\n");
  writeFileSync(join(b, "findings.md"), "# Findings\n");
  writeFileSync(join(b, "review.md"), "# Review\nreadiness: PASS\n");
  writeFileSync(join(b, "final.md"), "# Final\nanswer\n");
  writeFileSync(join(b, "final", "v1.md"), "# v1\nanswer\n");
  writeFileSync(join(b, "evidence", "_failed.md"), "# Failed\n- https://failed.example.invalid/404\n");
  console.log("F4 schema-scan:", JSON.stringify(scanAll([b])));
  const sessions = join(tmp, "sessions");
  mkdirSync(join(sessions, "g", "s1"), { recursive: true });
  writeFileSync(join(sessions, "g", "s1", "session.v4.jsonl"), JSON.stringify({ type: "session", version: 4, id: "s1", seq: 0 }) + "\n" + JSON.stringify({ type: "tool/call", seq: 1, data: { callId: "w1", name: "write", arguments: JSON.stringify({ file_path: "drt_failed-only/question.md" }) } }) + "\n");
  console.log("F4 evidence-audit:", JSON.stringify(auditBundle(b, sessions).findings.filter(f => f.file === "_failed.md")));
} finally { rmSync(tmp, { recursive: true, force: true }); }
'
```

实测输出：
```
F4 schema-scan: {"rows":[{"slug":"drt_failed-only","core":[],"exempt":["leads.md 缺席（节点3）——quick_factual 编制豁免（类型见 question.md）"],"warn":["leads.md 缺席（quick_factual）但 journal 未见补偿把关记账——人工核对谁承担了核查"],"tail":["journal.md","audit.md","node-gate.md"],"date":"2026-12-01","era":"contract","future":null,"red":false}],"red":false}
F4 evidence-audit: [{"level":"MAJOR","file":"_failed.md","kind":"契约不符","detail":"无 frontmatter（硬五字段全缺）——存量散文式证据卡"},{"level":"CRITICAL","file":"_failed.md","kind":"伪造链接/未溯源","detail":"域名与 URL 都未出现在本 run 语料窗内的取回事件里（web_fetch/web_search/MCP 结果）：https://failed.example.invalid/404"}]
```

## 根因（假设 → 已证）
已证：`schema-scan-core.mjs:272` 与 `evidence-audit-core.mjs:267` 均只用 `.endsWith('.md')`（大小写亦不一致），未过滤 `_*` 哨兵文件名（对比 `artifact-content.ts:55` 的 `isEvidenceCardName`）。

## 牵出的失败类
门禁未复用 pack 正本 `isEvidenceCardName` 谓词，保留影子 `.endsWith('.md')` 判断导致哨兵语义错乱。

## 修法

schema-scan-core.mjs、evidence-audit-core.mjs、review-contract.mjs、verdict-audit.mjs 与 protocol-audit.mjs 统一调用 isEvidenceCardName。

## 修复判据

tests/run/gates/evidence-audit.spec.mjs 与 schema-scan.spec.mjs BUG-611 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/schema-scan-core.mjs",
    "checks/lib/gates/evidence-audit-core.mjs",
    "checks/lib/gates/review-contract.mjs",
    "checks/run-gates/verdict-audit.mjs",
    "checks/run-gates/protocol-audit.mjs",
    "tests/run/gates/evidence-audit.spec.mjs",
    "tests/run/gates/schema-scan.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/evidence-audit.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-611 evidence-audit：跳过 _failed.md 失败哨兵（不报 MAJOR/CRITICAL），并审计大写 .MD 证据卡"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/evidence-audit.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/evidence-audit.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
