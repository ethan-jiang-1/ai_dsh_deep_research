---
status: 修复落地
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1013：SANDBOX_ESCALATION_TOOLS 漏 run_code（PTC），WRITE_TOOLS 漏 str_replace_editor（且含不存在的 multiedit）

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C1（RE-51 / RE-31）：全仓检索 `vendor/dsh` 中的 `sandbox_permissions` 与文件变更工具；静态对照 `guards/policy.ts:451` 与 `journal-wire.ts:18`。

## 症状

挂载 `tool-registry-ptc`（confining 后端）时 `run_code` 接受 `sandbox_permissions` 却不在 `SANDBOX_ESCALATION_TOOLS` 内；挂载 `tool-str-replace-editor` 时 `str_replace_editor`（`create`/`str_replace`/`insert`）不在 `WRITE_TOOLS` 内，绕过全部 5 条写护栏（同时 `WRITE_TOOLS` 含 vendor 不存在的 `multiedit`）。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack guards / journal-wire × `vendor/dsh` / ② 行为
- DSH 不变量：fail-loud — 写工具与沙箱升级工具闭集必须与 `vendor/dsh` 真实工具表一致
- 触及面：运行态硬边界
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需挂载对应 vendor 工具插件） — 源码对照 vendor `tool-registry-ptc/src/ptc.ts:110,121,386-409` 与 `tool-str-replace-editor/src/index.ts:435-492`

```text
// guards/policy.ts:451
const SANDBOX_ESCALATION_TOOLS = new Set(['write', 'edit', 'apply_patch', 'bash', 'pwsh']) // missing run_code
// journal-wire.ts:18
export const WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch', 'multiedit']) // missing str_replace_editor
```

## 根因（假设 → 已证）

已证：手写工具名集合未与 `vendor/dsh` 导出工具矩阵做契约对账（`cross-surface-matrices` 未覆盖 `run_code` / `str_replace_editor`）。

## 牵出的失败类

- 同机制第 1 次（RE-51 双向 vendor 漂移）｜处置：类修。

## 修法

在 `SANDBOX_ESCALATION_TOOLS` 补 `run_code`（或对任意携带非空 `sandbox_permissions` 字段的调用直接拒绝，闭集改为全工具！），在 `WRITE_TOOLS` 补 `str_replace_editor`（并在 `guards/index.ts` `post-execute` 同步）；同时核实是否保留 `multiedit`。

## 修复判据

- `run_code` 带 `sandbox_permissions` 被 `SANDBOX_ESCALATION_FORBIDDEN` 拦截。
- `str_replace_editor` 写 `method-library.md` / `research-defaults.json` / Critic 只读路径被对应写守卫拦截。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/lib/events/journal-wire.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/pack/contract/cross-surface-matrices.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1013",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts -t BUG-1013",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
