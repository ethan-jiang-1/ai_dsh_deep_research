---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-801：`method-library-tool` 与 `methodLibraryOperationProjection` 均忽略 `agent-preset/selected` 运行时角色切换，导致授权与 UI 操作认领漂移

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-method-library-runtime-preset](../../../notes/implemented/bug-fix/2026-12-13-method-library-runtime-preset.md)）

## 症状
在 DSH 会话模型中，会话角色可经由 `agent-preset/selected` 事件动态切换，但方法库宿主双通道仍只认会话初始创建时的静态 `session.header.agentPreset`：
1. **`methodLibraryOperationProjection`（`packages/deep-research-pack/src/lib/method-library/method-library-commands.ts` L139、L39–L99）**：仅在 `init: header => ({ ..., methodEditor: header.agentPreset === 'method-editor' })` 时读取一次 `header.agentPreset`，`applyMethodLibraryOperationEvent` 完全未消费 `agent-preset/selected` 事件——若以 `lead` 启动后通过 `agent-preset/selected` 切至 `method-editor`，`methodEditor` 永远为 `false`（全部 `【方法库操作】` 命令被静默丢弃，`pending` 恒为 `null`）；若以 `method-editor` 启动后切走，`methodEditor` 仍保持 `true`；
2. **`requireAuthorizedSession`（`packages/deep-research-pack/src/method-library-tool.ts` L120–L136）**：仅比对 `session.header.agentPreset !== requiredPreset`，既不查询 `agentPresets.presetForSession(session)`，也不认运行期经 `agent-preset/selected` 切入 `lead` / `method-editor` 的会话，导致已切换为 `lead` 的会话调用 `lead_method_library_save` 时被报错 `[ML_UNAUTHORIZED_PRESET]` 拒收，而切离 `method-editor` 的会话仍持有静态 header 权限。

## 分诊与授权
- 严重级：P1 — 在会话中通过 `agent-preset/selected` 切换至 `lead` 或 `method-editor` 后，方法库专有工具与 UI 命令认领同时失效，或在切离后仍误保留越权通道
- 表面 / 边界：host plugin (`method-library-tool`) + pack lib (`method-library-commands`) / 直接函数与投影事件回放边界（`node --import tsx/esm`）
- DSH 不变量：preset resolution alignment（运行期有效预设必须经 `agentPresets.presetForSession` 与 `agent-preset/selected` 折叠一致，禁止仅读不可变的 `session.header.agentPreset`）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W12 — 批 Note：[2026-12-13-method-library-runtime-preset](../../../notes/implemented/bug-fix/2026-12-13-method-library-runtime-preset.md)

## 复现
复现状态：稳定 — `agent-preset/selected` 切换后 `methodLibraryOperationProjection` 的 `methodEditor` 不发生转移，`lead_method_library_save` 对运行态切换后的会话仍抛出 `[ML_UNAUTHORIZED_PRESET]`
边界：投影折叠与工具执行边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { apply as applyMethodLibraryTool } from './packages/deep-research-pack/src/method-library-tool.ts';
import { methodLibraryOperationProjection } from './packages/deep-research-pack/src/lib/method-library/method-library-commands.ts';
import { methodLibraryCommandText } from './packages/deep-research-pack/src/lib/method-library/method-library-operation.ts';
let s1 = methodLibraryOperationProjection.init({ agentPreset: 'lead' });
s1 = methodLibraryOperationProjection.apply(s1, { type: 'agent-preset/selected', seq: 1, time: 1, data: { agentPreset: 'method-editor' } });
s1 = methodLibraryOperationProjection.apply(s1, { type: 'turn/start', seq: 2, time: 2, data: { turn: 1 } });
s1 = methodLibraryOperationProjection.apply(s1, { type: 'user/message', seq: 3, time: 3, data: { source: { kind: 'user', rpcId: 'r1' }, content: [{ type: 'text', text: methodLibraryCommandText({ operationId: 'op-1234567890123456', action: 'set-default', name: 'M1' }) }] } });
let s2 = methodLibraryOperationProjection.init({ agentPreset: 'method-editor' });
s2 = methodLibraryOperationProjection.apply(s2, { type: 'agent-preset/selected', seq: 1, time: 1, data: { agentPreset: 'lead' } });
const tools = [];
await applyMethodLibraryTool({ tools: { register: t => { tools.push(t); return () => {}; } }, logger: { info: () => {}, warn: () => {} } }, { mode: 'lead' });
let err;
try { await tools[0].execute({ name: 'M', source: 's', verify: 'v', report: 'r', limit: 'l' }, { callId: 'c1', agent: { session: { header: { agentPreset: 'scout', cwd: '/tmp' }, preset: 'lead' } } }); } catch (e) { err = String(e); }
console.log({ leadToEditorPending: s1.pending, leadToEditorFlag: s1.methodEditor, editorToLeadFlag: s2.methodEditor, err });
"
```

实测输出：
- `leadToEditorPending`: `null`，`leadToEditorFlag`: `false`；
- `editorToLeadFlag`: `true`；
- `err`: `'Error: [ML_UNAUTHORIZED_PRESET] lead_method_library_save 只允许 Lead owning session'`。

## 根因（假设 → 已证）
已证：`method-library-commands.ts` 未在 `applyMethodLibraryOperationEvent` 中响应 `agent-preset/selected` 转移 `state.methodEditor`（同时未参考 `assembly-preset.ts` 的 `agentPresets.presetForSession` 语义）；`method-library-tool.ts` 的 `requireAuthorizedSession` 也仅读取静态 `session.header.agentPreset`，未通过可选宿主 `agentPresets` 服务获取当前真实预设。

根因证据：`packages/deep-research-pack/src/lib/method-library/method-library-commands.ts` L39–L142 与 `packages/deep-research-pack/src/method-library-tool.ts` L120–L136，以及上方复现输出。
DSH 不变量：插件运行态授权与投影判据应与 `agentPresets.presetForSession` / `agent-preset/selected` 保持同一事实源。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（投影同步处理 `agent-preset/selected` 并在切换离开 `method-editor` 时清空未决命令；宿主 `requireAuthorizedSession` 通过 `agentPresets?.presetForSession(session) ?? session.header.agentPreset` 判权，与 `host/assembly-preset.ts` 同源）

## 修法
1. 在 `applyMethodLibraryOperationEvent` 中处理 `agent-preset/selected`：更新 `methodEditor = data.agentPreset === 'method-editor'`，并在离开 `method-editor` 时清理 `pending` 与 `claims`；
2. 在 `method-library-tool.ts` 的 `requireAuthorizedSession` 传入 `ctx`，优先读取 `agentPresets?.presetForSession(session)`（回落 `session.header.agentPreset`）后再校验 `requiredPreset`。

## 修复判据
- 报告例：初始 `lead` 经 `agent-preset/selected -> method-editor` 后，`methodLibraryOperationProjection` 成功认领 `【方法库操作】` 命令；初始 `method-editor` 切出后 `methodEditor === false` 且 `pending`/`claims` 清空；宿主 `agentPresets.presetForSession` 返回 `'lead'` 时允许 `lead_method_library_*` 执行；
- 邻接变体：以 `method-editor` 建会话后经 `agent-preset/selected -> scout` 切换，后续调用 `method_library_*` 被 `[ML_UNAUTHORIZED_PRESET]` 拒收；
- 负控/互补态：未挂载 `agentPresets` 的精简测试上下文继续回落至 `session.header.agentPreset`；subagent 仍禁止调用 `lead_method_library_*`。

## 修复关联
修复已进树（W12 批）：投影消费 `agent-preset/selected`；工具经 `agentPresets.presetForSession` 取运行期预设，header 仅回落。去向：implemented — 批 Note [2026-12-13-method-library-runtime-preset](../../../notes/implemented/bug-fix/2026-12-13-method-library-runtime-preset.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/method-library/method-library-commands.ts", "packages/deep-research-pack/src/method-library-tool.ts", "tests/cockpit/lib/method-library/method-library-commands.spec.ts", "tests/pack/contract/method-library-tool-defaults.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/method-library/method-library-commands.spec.ts tests/pack/contract/method-library-tool-defaults.spec.ts -t 'BUG-801'（注入旧 header-only 行为）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/method-library/method-library-commands.spec.ts tests/pack/contract/method-library-tool-defaults.spec.ts -t 'BUG-801'", "exit": 0 },
  "guard": { "path": "tests/cockpit/lib/method-library/method-library-commands.spec.ts" }
}
```
