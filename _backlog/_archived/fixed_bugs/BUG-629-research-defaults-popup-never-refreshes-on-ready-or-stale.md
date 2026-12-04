---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-629：`/research-defaults` 弹窗在 `ready` 态或遭遇 `stale` 冲突时从不刷新 `defaultsStore`，重试永远卡死 `stale revision`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — /research-defaults 弹窗打开时始终 refresh 且执行失败后立即 refresh 同步 revision，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
一旦某会话的 `defaultsStore` 进入过 `phase: 'ready'`（例如顶栏 `DefaultsButton` 挂载过），此后只要磁盘上的 `research-defaults.json` 发生外部递增（比如用户手敲 `/research-defaults set ...`、或同工作区另一会话/标签页修改了默认设置），再打开 `/research-defaults` 菜单时，弹窗因 `snap.phase !== 'loading'` 跳过 `refresh()`，既展示过期勾选状态，提交时又带上过期的 `expectedRevision`。当服务端返回 `error stale revision=2` 时，`research-commands.ts` 直接抛出错误而不调用 `defaultsStore.refresh(sessionId)`（对比 `DefaultsStore.runWrite` 会在 `stale` 后自动刷新），使保持打开的弹窗内任何重试都永久失败于同一个 `error stale revision=2`。

## 分诊与授权
- 严重级：P1 — 同工作区多会话或手敲命令修改过默认值后，`/research-defaults` 快捷弹窗进入不可恢复的 `stale` 死循环
- 表面 / 边界：`packages/deep-research-pack/src/client/research-commands.ts`（138–158 行）、`packages/deep-research-pack/src/client/defaults/store.ts`（242–244 行） / `PopupSelectController` 客户端命令边界
- DSH 不变量：fail-loud 与可自愈重试 — 遇到 `stale` 版本冲突必须刷新 store 并同步更新弹窗选项与 revision
- 触及面：none — 客户端 `/research-defaults` 弹窗版本同步缺失
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 先加载 `defaultsStore`（`revision: 1`），外部修改推进到 `revision: 2`，再用 `PopupSelectController` 打开并连续两次选择选项。
边界：`client` / `PopupSelectController` + `research-commands` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e "
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PopupSelectController } from './vendor/dsh/packages/client/ui-commands/src/client/popup.ts';
import { createDefaultsStore } from './packages/deep-research-pack/src/client/defaults/store.ts';
import { registerResearchCommands } from './packages/deep-research-pack/src/client/research-commands.ts';
import { interpretDefaultsCommandResult } from './packages/deep-research-pack/src/lib/events/research-references.ts';
import { runDefaultsCommand } from './packages/deep-research-pack/src/defaults/command.ts';
import { zh } from './packages/deep-research-pack/src/client/locales.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drp-r2-bug2-'));
const origErr = console.error; console.error = () => {};
try {
  const execCmd = async (_sid, line) => ({ ok: true, value: { result: runDefaultsCommand({ cwd: dir, rawInput: line.slice('/research-defaults'.length) }) } });
  const defaultsStore = createDefaultsStore({
    readText: async (_sid, rel) => { const p = path.join(dir, rel); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; },
    listDir: async () => fs.readdirSync(dir, { withFileTypes: true }).map((d) => ({ name: d.name, type: d.isDirectory() ? 'directory' : 'file' })),
    readLibrary: async () => ({ kind: 'absent' }), execute: execCmd,
  });
  await execCmd('s1', '/research-defaults set {\"patch\":{\"effort\":\"quick\"}}');
  await defaultsStore.refresh('s1');
  const storeRevBeforeExternal = defaultsStore.getSnapshot('s1').revision;
  await execCmd('s1', '/research-defaults set {\"patch\":{\"effort\":\"deep\"}}');
  let decoration = null;
  registerResearchCommands({ inject: (_n, cb) => cb({ commandUi: { decorate: (d) => { decoration = d; return () => {}; }, register: () => () => {} }, effect: (fn) => fn() }) }, {
    t: (k) => zh[k] ?? k, defaultsStore, readLibrary: async () => ({ state: 'absent' }),
    executeDefaultsCommand: async (sid, line) => interpretDefaultsCommandResult(await execCmd(sid, line)), openHubTab: () => {},
  });
  const popup = new PopupSelectController({ consume: () => true, focusComposer: () => {} });
  popup.open('research-defaults', decoration.ui, { sessionId: 's1' }, { via: 'enter', token: '/research-defaults' });
  await new Promise((r) => setTimeout(r, 20));
  const activeOnOpen = popup.state.getSnapshot().options.find((o) => o.active)?.id;
  const standardIdx = popup.state.getSnapshot().options.findIndex((o) => o.id === 'depth:standard');
  await popup.select(standardIdx);
  const firstError = popup.state.getSnapshot().error;
  await popup.select(standardIdx);
  const retryError = popup.state.getSnapshot().error;
  console.error = origErr;
  console.log('C-R2-2:', JSON.stringify({ storeRevBeforeExternal, activeOnOpen, firstError, retryError, storeRevAfter: defaultsStore.getSnapshot('s1').revision }));
} finally { console.error = origErr; fs.rmSync(dir, { recursive: true, force: true }); }
"
```

实测输出：
```json
{"storeRevBeforeExternal":1,"activeOnOpen":"depth:quick","firstError":"error stale revision=2","retryError":"error stale revision=2","storeRevAfter":1}
```

## 根因（假设 → 已证）
已证：`research-commands.ts:138-158` 仅在 `snap.phase === 'loading'` 时触发 `refresh`，且 `onSelect` 遭遇 `stale` 异常时直接 `throw` 而不调用 `defaultsStore.refresh(sessionId)`。

## 牵出的失败类
命令菜单未走 `DefaultsStore` 的乐观锁冲突刷新通道，绕过 `DefaultsStore.runWrite` 的 `stale` 自愈刷新语义。

## 修法

research-commands.ts options() 每次打开都 await defaultsStore.refresh，onSelect() 命令失败后 await defaultsStore.refresh 再抛错。

## 修复判据

tests/cockpit/client/research-commands-shortcuts.spec.mjs BUG-629 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-commands.ts",
    "tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-628 & BUG-629 registerResearchCommands：ready 态打开 /research-defaults popup 也必须 refresh (0 !== 1)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs tests/cockpit/client/research-commands-shortcuts.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-commands-shortcuts.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
