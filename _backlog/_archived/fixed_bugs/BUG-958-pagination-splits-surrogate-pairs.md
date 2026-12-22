---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-958：paginateArtifactText 按 UTF-16 code unit 切片——一页以孤立高代理收尾，下一页以孤立低代理开头（UTF-8 化即 U+FFFD）

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/artifacts.ts:554-560` 的 slice(offset, offset + maxChars) / nextOffset = endOffset。PoC：`runtime/classics-round4/mcp-artifacts/poc-04-paginate-surrogate-split.ts`。

## 症状

含 emoji 的正文在边界被切开时：page1 末字符 = 孤立 \ud83d、page2 开头 = 孤立 \ude00；page1 用 utf8 重新编码末尾变 U+FFFD。JS 里字符串 concat 能拼回，但任何按 UTF-8 转发/校验的下游都会拿到无效文本。

## 分诊与授权

- 严重级：P2 — 分页对「字符」的声明是 code point，但实现按 code unit——多字节/代理对边界产生非法文本（且下游可能截断/替换）。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：不适用（分页边界/编码）
- 触及面：none — `mcp/src/artifacts.ts:557` 的 slice 与 nextOffset
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-04-paginate-surrogate-split.ts`

```text
is lone high surrogate? true
JSON tail: "aa\ud83d"
page2 starts with lone low surrogate? true "\ude00b"
page1 utf8 re-encode ends with U+FFFD? true "aaa�"
JS concat round-trips? true
```

## 根因（假设 → 已证）

已证：paginateArtifactText 的 slice(safeOffset, safeOffset + safeMax)（artifacts.ts:557）与 nextOffset=endOffset 以 UTF-16 下标计；边界落在代理对中间时产生孤立代理。没有向 code point 边界回退的逻辑。

## 牵出的失败类

- 同机制第 1 次（C4 编码边界）｜处置：类修 — 统一「返回的页必须可独立成合法 UTF-8 文本」的口径。

## 修法

若 slice 末尾是高位代理，回退 1 个 code unit（或推进至下一个 code point 边界并调整 nextOffset）；同时断言 offset 每次前进。

## 修复判据

- emoji 恰好落在 maxChars 边界时两页各自是合法文本，拼起来等于原文。
- nextOffset 单调且不跳；循环拼接仍相等。
- 无 emoji 的分页字节不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-958 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-958\"",
    "exit": 1,
    "output": "AssertionError: 第 1 页不得以孤立高代理结尾 — service-idempotency.spec.ts:1355 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-958\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
