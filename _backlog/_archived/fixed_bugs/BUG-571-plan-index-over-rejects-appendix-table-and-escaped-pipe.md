---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-571：`planIndex` 因附录 `id` 表或转义竖线 `\|` 整表判 `invalid` 并丢弃全部 DAG 节点

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — planIndex 要求候选表含 id+另一列并支持单元格转义竖线 \|，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在以下两种常见合法 `plan.md` 写法下，`planIndex()` 直接把 `table.status` 判为 `'invalid'` 并返回 `nodes: []`，导致「研究图谱」DAG 整张消失：
1. 主波次表之后存在任意带 `id` 列的辅助表格（如附录指标表/术语表/示例表）；
2. 任务表单元格描述中包含 Markdown 转义竖线 `\|`（如 `foo \| bar`）。

## 分诊与授权
- 严重级：P2（Lead 若在 `plan.md` 附录追加对照表或在任务说明中写 `\|`，研究图谱完全空白无节点）
- 表面 / 边界：`packages/deep-research-pack/src/lib/plan/plan-index.ts`（`tableOf`）
- DSH 不变量：合法波次表解析不应被文末无关附录表破坏；Markdown 转义竖线应按表格单元转义语义解码而非整表拒收
- 触及面：`packages/deep-research-pack/src/lib/plan/plan-index.ts`、`ResearchGraphTab.tsx`
- 授权：待定（需确认多表只采首张 plan 表或按表头识别、以及 `\|` 解码规范）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3.mjs` `B2_planIndexOverRejects` 直接调用 `planIndex()`。

实测输出：
```json
{
  "appendixTableStatus": "invalid",
  "appendixNodesCount": 0,
  "escapedPipeTableStatus": "invalid",
  "escapedPipeNodesCount": 0
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/lib/plan/plan-index.ts` 在扫描到多张含 `id` 列的表格时直接判定全文件冲突置 `invalid` 并清空 `nodes`；遇到单元格内 `\|` 时直接触发 `unsupported-escaped-pipe` 错误并整表拒收，而非按转义字符解码后继续切列。

## 牵出的失败类
文档型结构化解析器将全文附录污染与常规 Markdown 转义全部升级为致命整表失效，缺乏主表范围限定与宽容解码。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/plan/plan-index.ts",
    "tests/cockpit/lib/plan/plan-index.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/plan/plan-index.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-571：含 id 的附录表触发 ambiguous-table 或标题含 \\| 被判 unsupported-escaped-pipe"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/plan/plan-index.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/plan/plan-index.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
