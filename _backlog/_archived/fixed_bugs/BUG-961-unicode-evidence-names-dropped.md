---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-961：unicode 证据卡文件名被 ASCII evidenceId 正则过滤：canonical 认为是合法卡，MCP 的 evidenceCount/evidence_list 里整张消失且不可读

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/artifacts.ts:141` 的 EVIDENCE_ID_RE.test(ent.name) 与 normalizeEvidenceFilename（:35）；canonical 用 isEvidenceCardName。PoC：`runtime/classics-round4/mcp-artifacts/poc-07-unicode-evidence-name-dropped.ts`。

## 症状

evidence/证据一.md 存在且为合法卡（isEvidenceCardName('证据一.md')===true，e1.md 也在）：listEvidenceFilenames 只返回 ['e1.md']，evidenceCount/evidence_list 少 1 张；normalizeEvidenceFilename('证据一') 抛 Invalid evidenceId（INVALID_EVIDENCE_ID）。

## 分诊与授权

- 严重级：P1 — 证据文件名谓词两份：canonical 接受 unicode，MCP 的 hardening 正则只认 ASCII → 受支持的证据卡被静默漏计且不可达。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：fail-loud — 证据卡枚举与读取必须用 canonical 同一名字谓词；不能默默丢卡
- 触及面：none — `mcp/src/artifacts.ts:35,53-67,141`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-07-unicode-evidence-name-dropped.ts`

```text
listEvidenceFilenames: ["e1.md"]
canonical isEvidenceCardName("证据一.md"): true
evidenceFilenames: ["e1.md"] evidenceCount: 1
normalizeEvidenceFilename("证据一") throws: Invalid evidenceId: 证据一
```

## 根因（假设 → 已证）

已证：listEvidenceFilenames 用 ASCII 的 EVIDENCE_ID_RE 过滤（artifacts.ts:141），normalizeEvidenceFilename 也用它（:62），而 pack 的 canonical isEvidenceCardName 允许 unicode（writer/seed 也用它）。路径安全检查与「名字字符合集」被合成一份。

## 牵出的失败类

- 同机制第 1 次（C3 双谓词 / C2 消费者漏）｜处置：类修 — 名字合法性使用 canonical isEvidenceCardName，安全边界继续走穿越/链接检查。

## 修法

evidenceId 校验改用 canonical 名字谓词（同时仍拒 /、..、\、空字节、symlink/hardlink）；或 writer 侧按同一谓词限制文件命名，二选一并对齐。

## 修复判据

- unicode 证据卡被 evidence_list/evidenceCount 计入且可读。
- ../e1、e1.、symlink/hardlink 等 N21 负控仍被拒。
- 现有 e1/e2.v1 正常通过。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-961 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "packages/deep-research-pack/src/domain.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-961\"",
    "exit": 1,
    "output": "AssertionError: unicode 证据卡必须被枚举 — service-idempotency.spec.ts:1535 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-961\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
