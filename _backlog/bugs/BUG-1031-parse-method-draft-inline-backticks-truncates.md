---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1031：parseMethodDraft 用朴素正则匹配围栏——字段内含 ```json 直接截断草稿丢弃后续字段

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：按 RE-31 蜕变神谕注入行内 ```` ```json ````；动态复现。

## 症状

coach 输出的 `method-draft` 字段正文含 ```` ```json ```` 时，被当成闭合围栏当场截断，`verify`/`report`/`limit` 全变 `null`。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/method-library/method-draft.ts） / ② 行为
- DSH 不变量：fail-loud — 全仓 Markdown 围栏抽取须复用唯一 CommonMark 正本 `extractFencedBlocks`
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：稳定 — `node --import tsx/esm` 直调 `parseMethodDraft`

```text
parseMethodDraft('```method-draft\n## Test\n- 找来源: 解析 ```json 块\n- 怎么核实: 双源\n- 报告怎么写: 表格\n- 不承诺: 不预测\n```')
// Actual: {"source":"解析","verify":null,"report":null,"limit":null}
```

## 根因（假设 → 已证）

已证：`packages/deep-research-pack/src/lib/method-library/method-draft.ts:11,19-39` 手写 `/```method-draft[ \t]*\r?\n([\s\S]*?)```/g`，未复用 `markdown-mask.ts` 的 `extractFencedBlocks`。

## 牵出的失败类

- 同机制第 3 次（手写围栏正则绕过深缝层）｜处置：类修。

## 修法

改用 `extractFencedBlocks` 过滤 `info === "method-draft"`（且 `closed === true`），并同步加入 `markdown-metamorphic-oracle` 与 `semantic-guardrails`。

## 修复判据

- 字段内含 ```` ```json ```` 的 draft 完整保留四字段；`~~~~` 或长度匹配的闭合围栏按 CommonMark 正常识别。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/method-library/method-draft.ts",
    "tests/cockpit/lib/method-library/method-draft.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-draft.spec.ts -t BUG-1031",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 1 RED run"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/method-library/method-draft.spec.ts -t BUG-1031",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/method-library/method-draft.spec.ts"
  }
}
```
