---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-898：`EOF_NAME` 对 `evidence/*.md` 大小写敏感，而 discovery/policy 都接受 `.MD` → 大写证据卡被 40 行截断成 unreadable

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；readPolicyOf evidence .MD 大小写不敏感 eof）

## 抓法

读 `packages/deep-research-pack/src/lib/run/run-context.ts:102-122` 的 `EOF_NAME` / `readPolicyOf`；对照 `artifactPolicyOf`（`artifact-read.ts:121`，`/i`）、`isEvidenceCardName`（`artifact-content.ts:61`，`/i`）、`EVIDENCE_REL_RE`（`evidence-card.ts:32`，`/i`）。`runtime/classics-round2/parsegap-hunter/probe7.ts` 直调 `readPolicyOf` 并比 `isEvidenceCardName`。

## 症状

`evidence/FOO.MD`（大写后缀）与 `evidence/Café.MD`：`isEvidenceCardName === true`、`artifactPolicyOf` 认可（nonEmpty:true），但 `readPolicyOf('evidence/FOO.MD') === 40`（不是 `'eof'`）；`evidence/foo.md` 为 `'eof'`。超过 40 行的 `.MD` 证据会被读成 `truncated` → `artifactStateOf` 判 `unreadable`。BUG-886 修了 HTML 的 discovery/policy/EOF 三面，evidence 的 EOF 上限漏掉。

## 分诊与授权

- 严重级：P1 — 同一证据卡按扩展名大小写被截断成 unreadable（读不出正文）；discovery 认可但读端拒。
- 表面 / 边界：pack lib（`src/lib/run/run-context.ts`） / ② 行为
- DSH 不变量：verify the world — 发现/策略/读上限三处对同一文件名同判
- 触及面：pack 公共行为 — 终稿页 / 证据读面
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/parsegap-hunter/probe7.ts`

边界：② 行为（`readPolicyOf` 直调）

```text
evidence/FOO.MD | policy: {"nonEmpty":true,"json":false} | readPolicy: 40 | isEvidenceCardName: true
evidence/foo.md | policy: {"nonEmpty":true,"json":false} | readPolicy: eof | isEvidenceCardName: true
evidence/Café.MD | policy: ... | readPolicy: 40 | isEvidenceCardName: true
```

## 根因（假设 → 已证）

已证：`EOF_NAME` 的 evidence 分支是 `evidence\/[^/]+\.md`（无 `i` flag），而 `readPolicyOf` 的 HTML 分支走了 `isHtmlViewFileName` 的大小写不敏感判定。`readPolicyOf('evidence/FOO.MD')` 落回 `DEFAULT_LINES=40`。

## 牵出的失败类

- 同机制第 2 次（BUG-886 的 discovery/policy/EOF 三面同判）｜处置：实例修 + 类修 — `readPolicyOf` 应直接消费 `artifactPolicyOf` 的同一判据，不再自写一份扩展名正则。

## 修法

给 `EOF_NAME` 的 evidence 分支加 `i` flag，或 `readPolicyOf` 先判 `isEvidenceCardName` 再给 `'eof'`（与 discovery 同源）。

## 修复判据

`readPolicyOf('evidence/FOO.MD')==='eof'`、`evidence/Café.MD` 同；`evidence/foo.md` 仍 eof（正控）；非证据普通文件仍 40（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/run-context.spec.ts BUG-898 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-context.ts",
    "tests/run/gates/run-context.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/run-context.spec.ts -t BUG-898",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/run-context.spec.ts -t BUG-898",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/run-context.spec.ts"
  }
}
```
