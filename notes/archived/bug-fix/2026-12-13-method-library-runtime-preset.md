# Agent Note: 方法库授权与投影只认运行期有效预设（BUG-801）

Status: implemented
Archived: 2026-12-30

## Problem

方法库宿主双通道都只读会话创建时的 `session.header.agentPreset`：

- `methodLibraryOperationProjection.init` 只在 init 时算 `methodEditor`，`apply` 不消费
  `agent-preset/selected`。以 `lead` 启动后切到 `method-editor`，UI 命令永远 `pending=null`；
  切离后 `methodEditor` 仍为 true。
- `method-library-tool` 的 `requireAuthorizedSession` 只比 `header.agentPreset`，不查
  `agentPresets.presetForSession`。切到 `lead` 后 `lead_method_library_*` 被 `[ML_UNAUTHORIZED_PRESET]`
  拒收，切离 `method-editor` 后 `method_library_*` 仍越权可用。

DSH 的 `agent-preset/selected` 是运行期角色事实，header 只是创建时快照；双通道读快照导致授权与
UI 认领同时漂移。

## Decision

1. **投影消费运行期切换**：`applyMethodLibraryOperationEvent` 处理 `agent-preset/selected`，
   更新 `methodEditor`；离开 `method-editor` 时清空 `pending`/`claims`，进入时保留当前 turn 状态；
   预设未变化返回同一 state。
2. **工具授权查同一事实源**：`requireAuthorizedSession(ctx, ...)` 通过
   `ctx.get('agentPresets')?.presetForSession(session)` 取有效预设，回落 `header.agentPreset`；
   `lead` 仍禁止 subagent。
3. **双通道同源**：投影与工具都按运行期预设判权，不新增第二套 header 兜底分支。

## Alternatives considered

- **只修投影或只修工具**：另一侧仍会漂移；UI 认领与工具授权必须同源。否决。
- **在 header 上打补丁（切换时回写 header）**：header 是创建快照，回写会破坏会话恢复语义。
  否决。
- **用 `agent-preset/selected` 事件重建整条预设链**：方法库只关心 `method-editor` 布尔，过度耦合。
  否决。

## Consequences

- 会话内切到 `method-editor` 后 UI `【方法库操作】` 立即被认领；切走后未决命令与 claim 失效。
- `lead_method_library_*` / `method_library_*` 在运行期切换后立即按新预设授权，不再读快照。
- 无 `agentPresets` 服务的精简上下文仍回落 header；subagent 仍被 lead 分支拒绝。

## Verification

- `node_modules/.bin/vitest run --project spec tests/cockpit/lib/method-library/method-library-commands.spec.ts tests/pack/contract/method-library-tool-defaults.spec.ts`
  （注入旧 header-only 行为后两文件对应用例转红，还原后绿）。
- `pnpm test`、`pnpm typecheck`。

## Related

- BUG-801（`_backlog/_archived/fixed_bugs/BUG-801-method-library-ignores-agent-preset-selected-transitions.md`）
