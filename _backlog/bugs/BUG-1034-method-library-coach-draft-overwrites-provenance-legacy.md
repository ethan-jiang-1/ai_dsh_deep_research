---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1034：MethodLibraryView coach 草稿合并静默覆盖 locked provenance 并注入只读不可删的 legacyText

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C3（RE-51 / RE-31）：审读 `MethodLibraryView.tsx:375-376` 与 `views.tsx:468-472` 的编辑态表单绑定。

## 症状

编辑已有方法时，`mergeCoachDraft` 虽锁住 `name`，但 `:375-376` 仍执行 `provenance: entry.provenance ?? current.provenance` 与 `legacyText: entry.legacyText ?? current.legacyText`。coach 输出的 `method-draft` 可覆盖来源注记并注入用户在 `EditorView` 里无法编辑/删除的 `legacyText` 并永久落盘。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：client（client/method-library/MethodLibraryView.tsx · views.tsx） / ② 行为
- DSH 不变量：fail-loud — 锁定字段与只读遗留文本不得被模型围栏静默覆写/注入
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需组件渲染或抽纯合并断言） — 读码确认 `MethodLibraryView.tsx:375-376`

```text
// MethodLibraryView.tsx:375-376
provenance: entry.provenance ?? current.provenance,
legacyText: entry.legacyText ?? current.legacyText,
```

## 根因（假设 → 已证）

已证：草稿合并白名单未排除 `provenance`（编辑态/源派生态）与只读 `legacyText`。

## 牵出的失败类

- 同机制第 1 次（AI 围栏越权覆盖用户/系统字段）｜处置：类修。

## 修法

在 `edit` 模式与源派生新建态保留 `current.provenance`；绝不从 coach `method-draft` 接受并写入 `legacyText`。

## 修复判据

- 编辑态 coach 输出新 provenance 或 `- 调查要求: x` 时，表单 `provenance` 与 `legacyText` 均保持原值不变。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx",
    "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-1034",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/cockpit/client/method-library/method-library-queue.spec.ts -t BUG-1034",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/method-library-queue.spec.ts"
  }
}
```
