---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-790：`appendFallbackSessionTitle` 写入 `messageSeqs: []` 与 `source: { kind: 'fallback' }`，违反 DSH V4 `assertReleasedV4Relationships` 导致落盘会话无法恢复

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)）

## 症状
`packages/deep-research-pack/src/index.ts`（L499）在首轮用户消息/run 事件出现后触发会话标题兜底，优先调用 `packages/deep-research-pack/src/host/dsh-seam.ts` 的 `appendFallbackSessionTitle(session, fallbackTitle)`：
`session.append('session/title', { title, messageSeqs: [], source: { kind: 'fallback' } })`。

`Session.append(...)` 在内存追加期放行该事件并返回 `true`（因此根本不会走 L500 的 `scoped.sessionTitle.rename` 回退路径）；然而一旦该会话持久化到磁盘并在后续重载/迁移/校验时经过 DSH V4 `restoreReleasedV4Artifact`（底层调用 `assertReleasedV4Relationships`），立即抛出 `SessionFormatError: session/title messageSeqs must be empty exactly for a user title`，导致整条会话损坏、无法恢复。

## 分诊与授权
- 严重级：P0 — 会话落盘后重载即触发 V4 格式契约异常（`SessionFormatError`），直接毁坏研究根会话恢复主路径
- 表面 / 边界：host plugin（`dsh-seam` + `index.ts`） / DSH Session V4 校验边界（`restoreReleasedV4Artifact`）
- DSH 不变量：host/protocol seam contract（扩展调用必须严格服从宿主 V4 事件关系不变量，不得以 `as` 类型强转绕开校验写坏事件日志）
- 触及面：pack host seam（`host/dsh-seam.ts` 与 `index.ts` 会话标题兜底流）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W4 — 同批卡：[BUG-800](BUG-800-projection-safe-events-emits-dataless-turn-start-crashing-projections.md)；批 Note：[2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)

## 复现
复现状态：稳定 — 直接调用 `appendFallbackSessionTitle` + `restoreReleasedV4Artifact` 复现 `SessionFormatError`
边界：DSH Session + V4 artifact restore 边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendFallbackSessionTitle } from './packages/deep-research-pack/src/host/dsh-seam.ts';
import { KNOWN_SESSION_EVENT_TYPES, SESSION_FORMAT_VERSION, Session, SessionId } from './vendor/dsh/packages/core/session/src/index.ts';
import { restoreReleasedV4Artifact } from './vendor/dsh/packages/session/session-format-v3-to-v4/src/index.ts';
const cwd = mkdtempSync(join(tmpdir(), 'r7-790-'));
try {
  const sid = SessionId('sess-r7-v4-title');
  const session = Session.create(sid, [], { version: SESSION_FORMAT_VERSION, id: sid, createdAt: Date.now(), cwd, isSeeded: false, delegationDepth: 0, agentPreset: 'lead' });
  const appended = appendFallbackSessionTitle(session, 'AI Compute Supply Chain');
  restoreReleasedV4Artifact({ header: session.header, inheritedEventCount: 0, events: session.snapshotEvents() }, KNOWN_SESSION_EVENT_TYPES);
  console.log({ appended, ok: true });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
"
```

实测输出：
- `appendFallbackSessionTitle` 返回 `true`，写入 `{ type: 'session/title', data: { title: 'AI Compute Supply Chain', messageSeqs: [], source: { kind: 'fallback' } } }`；
- `restoreReleasedV4Artifact` 抛错：`SessionFormatError: session/title messageSeqs must be empty exactly for a user title`。

## 根因（假设 → 已证）
已证：在 `vendor/dsh/packages/session/session-format-v3-to-v4/src/relationships.ts`（L349–L355 `titleSources`）中，DSH V4 关系校验硬性规定：`session/title` 事件的 `messageSeqs` 必须“当且仅当 `source.kind === 'user'` 时为空”；任何非 `'user'` 的 `source.kind`（如 `{ kind: 'fallback' }`）若 `messageSeqs` 为 `[]`，均属非法关系。

而 `packages/deep-research-pack/src/host/dsh-seam.ts`（L63–L72）绕过 `SessionTitleService` 语义契约，直接通过 `(session as ...).append('session/title', { title, messageSeqs: [], source: { kind: 'fallback' } })` 手工拼装底层事件；内存 `SurfaceManager` 追加时不运行全量关系校验，致使非法事件悄然落盘并在恢复期引爆。

根因证据：`packages/deep-research-pack/src/host/dsh-seam.ts` L63–L72、`packages/deep-research-pack/src/index.ts` L499–L500 与 `vendor/dsh/packages/session/session-format-v3-to-v4/src/relationships.ts` L349–L355，及上方复现命令实际抛出 `SessionFormatError`。
DSH 不变量：遵循宿主服务入口（`sessionTitle` 服务）与 V4 事件关系不变量，禁止手工拼造绕过语义服务的底层核心事件。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（全仓排查 `host/dsh-seam.ts` 及所有 `as unknown as` 向核心 `Session` 直接写入底层事件的缝隙，确认每类写入口在 `restoreReleasedV4Artifact` 下仍合法）

## 修法
1. 停止手工 `append('session/title', { messageSeqs: [], source: { kind: 'fallback' } })`，改为全部交由 DSH 原生 `sessionTitle` 服务（或使用符合 V4 `session/title` 合法关系的原生 API / 非空 `messageSeqs` 关联真实消息序列，优先直接消费 `scoped.sessionTitle`）；
2. 在宿主测试中加入构造真实 `Session` 并经 `restoreReleasedV4Artifact(artifact, KNOWN_SESSION_EVENT_TYPES)` 往返恢复的回归测试，确保兜底标题写入后整条会话仍可通过 V4 全量关系校验。

## 修复判据
- 报告例：触发 fallback title 后导出会话 artifact 并运行 `restoreReleasedV4Artifact(..., KNOWN_SESSION_EVENT_TYPES)` 不抛出 `SessionFormatError`，且能正确读回衍生标题；
- 邻接变体：占位教练标题（placeholder coach title）在研究启动后被升级覆盖的场景，多次生成/覆盖标题后的事件日志同样通过 `restoreReleasedV4Artifact`；
- 负控/互补态：已有用户手动标题（`source: { kind: 'user' }`）的会话不被兜底标题覆盖。

## 修复关联
修复已进树（W4 批）：fallback title 经 `session.snapshotEvents()` 取最近 human `user/message` seq 写 `messageSeqs`；无消息时不手写核心事件。去向：implemented — 批 Note [2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/host/dsh-seam.ts", "packages/deep-research-pack/src/session-log-fallback.ts", "tests/pack/contract/host-title-state-machine.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/host-title-state-machine.spec.ts -t 'BUG-790 BUG-800'（注入旧 messageSeqs: [] 与无 data turn）", "exit": 1, "output": "非 user 标题 messageSeqs 断言失败；restoreReleasedV4Artifact 抛 SessionFormatError" },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/host-title-state-machine.spec.ts -t 'BUG-790 BUG-800'", "exit": 0 },
  "guard": { "path": "tests/pack/contract/host-title-state-machine.spec.ts" }
}
```

另：`appendFallbackSessionTitle` 在无 human user/message 时返回 `false`（调用方回退合法 `sessionTitle.rename`）；冷恢复对旧日志中的破损 turn/title 事件做同形状修补。
