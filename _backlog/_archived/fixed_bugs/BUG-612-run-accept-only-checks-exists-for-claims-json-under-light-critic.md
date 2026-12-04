---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-612：`run-accept` 在 `protocol.gates.critic === 'light'` 时仅检查 `claims.json` 文件存在，对损坏 JSON 仍 exit 0 放行验收

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — run-accept.mjs 在 critic=light 下强制校验 claims.json 与 verdicts-rN.json 完整结构，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `protocol.json` 配置 `gates.critic: "light"` 且 `claim_verification: "on"` 时，`protocol-core.mjs` 的 `claimPolicyOf` 仍要求存在 `claims` 工件（`review/claims.json`）。但 `checks/run-gates/run-accept.mjs`（108–127 行）在此分支下 `verifyClaims = false`（跳过 `verdict-audit`），且 `claimsRequired` 仅做 `!existsSync(join(bundle, 'review', 'claims.json'))` 存在性检查而从不解析或校验 `claims.json` 内容；即使写入 `{NOT VALID JSON!!!`，`run-accept` 仍以 `exit 0` 宣称 `预检绿`。

## 分诊与授权
- 严重级：P1 — 交付验收总闸对要求交付的 `review/claims.json` 只查存在不查结构，损坏/伪造声明文件也能绿灯验收通过
- 表面 / 边界：`checks/run-gates/run-accept.mjs`（108–127 行） / `run-accept` 验收门禁边界
- DSH 不变量：verify the world — 要求交付的契约 JSON 工件必须通过解析与 schema 校验，存在空/损坏文件不得 exit 0
- 触及面：门禁与验收合同 — `checks/run-gates/run-accept.mjs`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 构造 `protocol.json` 为 `critic: "light"` 且 `review/claims.json` 为 `{NOT VALID JSON!!!` 的 bundle 运行 `run-accept.mjs`。
边界：`run-gates` / `run-accept` 边界 —

```bash
node --import tsx/esm -e '
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
const tmp = mkdtempSync(join(tmpdir(), "trackf-light-"));
try {
  const b = join(tmp, "drt_light-critic");
  const sessions = join(tmp, "sessions");
  mkdirSync(join(b, "final"), { recursive: true });
  mkdirSync(join(b, "review"), { recursive: true });
  mkdirSync(join(sessions, "g", "s1"), { recursive: true });
  const t0 = Date.parse("2026-10-24T10:00:00+08:00");
  writeFileSync(join(sessions, "g", "s1", "session.v4.jsonl"), [
    { type: "session", version: 4, id: "s1", cwd: tmp, delegationDepth: 0, agentPreset: "lead", seq: 0, time: t0 },
    { type: "tool/call", seq: 1, time: t0 + 1000, data: { turn: 1, callId: "ask1", name: "ask_user_question", arguments: JSON.stringify({ questions: [{ id: "research_type", header: "研究类型", question: "type?" }] }) } },
    { type: "tool/call", seq: 2, time: t0 + 2000, data: { turn: 1, callId: "w1", name: "write", arguments: JSON.stringify({ file_path: "drt_light-critic/question.md" }) } },
    { type: "tool/call", seq: 3, time: t0 + 3000, data: { turn: 1, callId: "ask2", name: "ask_user_question", arguments: JSON.stringify({ questions: [{ id: "hitl2_delivery", header: "交付审阅（HITL2）", question: "ok? drt_light-critic" }] }) } },
    { type: "tool/result", seq: 4, time: t0 + 4000, data: { turn: 1, step: 1, message: { role: "tool", source: { kind: "tool", callId: "ask2" }, toolCallId: "ask2", content: [{ type: "text", text: JSON.stringify({ answers: [{ id: "hitl2_delivery", selected: ["按现稿定稿（Recommended）"] }] }) }], isError: false, id: "r1" } } },
    { type: "deliverables/presented", seq: 5, time: t0 + 5000, data: { turn: 1, callId: "p1", files: [{ path: join(b, "final", "v1.md") }] } },
  ].map(e => JSON.stringify(e)).join("\n") + "\n");
  writeFileSync(join(b, "run.md"), "# Run\n\n- contract: 2026-10-23\n- phase: delivery\n- next: none\n");
  writeFileSync(join(b, "question.md"), "# Q\n\n## 研究类型\n\nquick_factual\n\n## Decisions（append-only，最新在上）\n\n- 2026-10-24 HITL2 定稿（delta: 新增；agent interpretation: 按现稿交付）\n");
  writeFileSync(join(b, "final.md"), "# v1\n\nclean\n");
  writeFileSync(join(b, "final", "v1.md"), "# v1\n\nclean\n");
  writeFileSync(join(b, "review.md"), "# Review\n\n## readiness: PASS\n");
  writeFileSync(join(b, "review", "readiness.json"), JSON.stringify({ version: 2, readiness: "PASS", counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }));
  writeFileSync(join(b, "audit.md"), "# Evidence Audit — drt_light-critic（2026-10-24T02:00:00.000Z）\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |\n\n## CRITICAL（伪造链接 / 溯源断链）\n\n（无）\n\n## MAJOR（契约不符 / 转写不符）\n\n（无）\n");
  writeFileSync(join(b, "protocol.json"), JSON.stringify({ gates: { critic: "light", claim_verification: "on" }, approval_basis: "card" }));
  writeFileSync(join(b, "review", "claims.json"), "{NOT VALID JSON!!!");
  const res = spawnSync(process.execPath, ["checks/run-gates/run-accept.mjs", b, "--sessions", sessions, "--no-write"], { encoding: "utf8", env: { ...process.env, DSH_HOME: tmp } });
  console.log("run-accept exit:", res.status);
  console.log(res.stdout + res.stderr);
} finally { rmSync(tmp, { recursive: true, force: true }); }
'
```

实测输出：
```
run-accept exit: 0
  PASS claim 裁决按 protocol.gates 豁免（approval_basis=card）
...
run-accept: 预检绿（drt_light-critic）
```

## 根因（假设 → 已证）
已证：`run-accept.mjs:109-127` 在 `claimPolicy === 'claims'`（`critic === 'light'`）分支中置 `verifyClaims = false` 跳过了 `verdict-audit`，而 `claimsRequired` 仅检查 `existsSync`，未调用 `claims.json` 结构解析/校验。

## 牵出的失败类
文件存在性（`existsSync`）代替结构契约校验的门禁假绿盲区。

## 修法

verdict-audit-core.mjs 新增 lightClaimsProblems，run-accept.mjs 在 claimsRequired 分支执行校验并在损坏时 exit 1。

## 修复判据

tests/run/gates/verdict-audit.spec.mjs BUG-612 红→绿，CLI 损坏 claims.json 实测 exit 1。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/verdict-audit-core.mjs",
    "checks/run-gates/run-accept.mjs",
    "tests/run/gates/verdict-audit.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/verdict-audit.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-612 lightClaimsProblems：critic=light 下缺失、损坏 claims.json 或损坏 verdicts-r1.json 必须判红"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/gates/verdict-audit.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
