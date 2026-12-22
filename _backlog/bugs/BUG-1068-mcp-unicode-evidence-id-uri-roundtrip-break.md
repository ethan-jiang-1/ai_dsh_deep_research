---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1068：0f724974 回归：Unicode/空格/#/?/% 证据 ID 未做 URI 编解码导致 resources/read 100% 404

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C7（RE-51 / RE-31）：JiTTests diff-aware 审查 `0f724974` 对 `normalizeEvidenceFilename` 的修改；动态复现。

## 症状

`normalizeEvidenceFilename("报告 #1 (100%)")` 与 `"q?x=1"` 均被放行，但 `service.ts:1095,1128` 未 `encodeURIComponent` 拼装 URI，`tools.ts:554-560` 未 `decodeURIComponent` 读取 `{evidenceId}`。Unicode/空格经 `URL` 转码为 `%E6%...`/`%20` 后 `resources/read` 全报 `ResourceNotFoundError`，`#`/`?` 直接截断 URI。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：mcp（mcp/src/artifacts.ts · service.ts · tools.ts） / ② 行为
- DSH 不变量：fail-loud — 列表返回的 `resourceUri` 必须可被 `resources/read` 无损往返读取
- 触及面：mcp 公共行为（`0f724974` 回归）
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `normalizeEvidenceFilename` + `URL` 编码验证

```text
normalizeEvidenceFilename('报告 #1 (100%)') // Actual: '报告 #1 (100%).md'
normalizeEvidenceFilename('q?x=1')          // Actual: 'q?x=1.md'
new URL('deep-research://jobs/drj_abc12345/evidence/报告1').href // '.../%E6%8A%A5%E5%91%8A1' -> 404!
```

## 根因（假设 → 已证）

已证：`0f724974` 切到 canonical `isEvidenceCardName` 后未同步给 `resourceUri` 拼装与 template 变量解析补 RFC 3986 percent-encoding/decoding。

## 牵出的失败类

- 同机制第 1 次（`0f724974` 回归，RE-31 往返失配）｜处置：类修。

## 修法

拼装 `resourceUri` 统一 `encodeURIComponent(id)`，`tools.ts` 读取 `{evidenceId}` 时安全 `decodeURIComponent` 并校验不含 `/` 与 `..`（非法 `%` 返回参数错）。

## 修复判据

- 含中文、空格、`#`、`?`、`%` 的证据卡从 `evidence_list` 拿到 `resourceUri` 后经 `resources/read` 无损往返读回原文。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1068",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 3 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-1068",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
