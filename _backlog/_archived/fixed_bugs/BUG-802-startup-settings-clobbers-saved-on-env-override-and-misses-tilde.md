---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-802：`startup/boot` 在临时环境变量覆盖工作区时覆写持久化 `settings.json`，且 `startup/settings` 未展开 `~/` 家目录前缀

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)）

## 症状
产品启动配置与初始化层（`packages/deep-research-pack/src/startup/boot.ts` 与 `settings.ts`）存在两处持久化配置破坏与路径解析故障：
1. **临时 `DEEP_RESEARCH_WORKSPACE` 覆盖永久覆写用户的 `settings.json`**：当用户平时使用持久工作区 `/saved-ws`（已落盘于 `$DSH_HOME/deep-research/settings.json`，含 `{ workspace, sessionId }`），仅在单次启动以环境变量 `DEEP_RESEARCH_WORKSPACE=/override-ws` 临时试用另一个目录时，`runStartup`（`boot.ts` L86）无条件执行 `writeSettings({ workspace: canonicalPath, sessionId: created.sessionId })`，将持久化配置里的工作区与会话 ID 一起覆盖为临时目录；
2. **`resolveDshHome` 与 `resolveStartupWorkspace` 未展开 `~/`**：`settings.ts` L65（`resolve(configured)`）与 L218（`resolve(configured)`）直接把 `~/...` 交给 `node:path` 的 `resolve()`，结果拼成 `<process.cwd()>/~/...`，致使 `DEEP_RESEARCH_WORKSPACE=~/my-ws` 报错 `目录不存在：<cwd>/~/my-ws`。

## 分诊与授权
- 严重级：P1 — 环境变量一次临时指定会破坏用户的默认长期工作区与会话恢复绑定，且 `~/` 路径配置全部失效
- 表面 / 边界：startup (`startup/boot.ts`, `startup/settings.ts`) / 隔离 `$DSH_HOME` 启动序列边界（`node --import tsx/esm`）
- DSH 不变量：ephemeral env override must not clobber persisted user config，且家目录前缀语义需显式展开
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W11 — 批 Note：[2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)

## 复现
复现状态：稳定 — 隔离 `DSH_HOME` 下实测 `runStartup` 在 `DEEP_RESEARCH_WORKSPACE` 覆盖时将 `settings.json` 从 `saved-ws` / `sess-persistent` 改写为 `override-ws` / `sess-ephemeral`；`resolveDshHome` 与 `resolveStartupWorkspace` 将 `~/` 拼成 `<cwd>/~/`
边界：startup 真实磁盘设置边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSettings, resolveDshHome, resolveStartupWorkspace, writeSettings } from './packages/deep-research-pack/src/startup/settings.ts';
import { runStartup } from './packages/deep-research-pack/src/startup/boot.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-802-'));
const origDsh = process.env.DSH_HOME, origWs = process.env.DEEP_RESEARCH_WORKSPACE;
try {
  const homeFake = resolveDshHome({ HOME: sb, DSH_HOME: '~/.dsh-custom' });
  const wsTilde = resolveStartupWorkspace({ DEEP_RESEARCH_WORKSPACE: '~/my-ws' }, { home: sb, dshHome: sb });
  const dshTmp = join(sb, 'dsh-boot');
  const savedWs = join(sb, 'saved-ws'), overrideWs = join(sb, 'override-ws');
  mkdirSync(savedWs, { recursive: true }); mkdirSync(overrideWs, { recursive: true });
  process.env.DSH_HOME = dshTmp; delete process.env.DEEP_RESEARCH_WORKSPACE;
  writeSettings({ workspace: savedWs, sessionId: 'sess-persistent' }, { DSH_HOME: dshTmp });
  process.env.DEEP_RESEARCH_WORKSPACE = overrideWs;
  await runStartup({
    logger: { info: () => {}, warn: () => {} },
    workspaceRegistry: { async create(p) { return { path: p }; } },
    get: (k) => k === 'sessionController' ? { async create() { return { sessionId: 'sess-ephemeral' }; } } : undefined,
  }, new AbortController().signal);
  console.log({ homeFake, wsTildeProblem: wsTilde?.problem, afterOverride: readSettings({ DSH_HOME: dshTmp }) });
} finally {
  process.env.DSH_HOME = origDsh;
  if (origWs === undefined) delete process.env.DEEP_RESEARCH_WORKSPACE; else process.env.DEEP_RESEARCH_WORKSPACE = origWs;
  rmSync(sb, { recursive: true, force: true });
}
"
```

实测输出：
- `homeFake`: `'/Users/bowhead/ai_dsh_deep_research/~/.dsh-custom'`；
- `wsTildeProblem`: `'目录不存在：/Users/bowhead/ai_dsh_deep_research/~/my-ws'`；
- `afterOverride.value`: `{ workspace: '.../override-ws', sessionId: 'sess-ephemeral', ... }`（原 `saved-ws` / `sess-persistent` 被覆盖丢失）。

## 根因（假设 → 已证）
已证：1）`packages/deep-research-pack/src/startup/boot.ts` L85–L86 未区分 `resolved.source === 'env'` 与 `resolved.source === 'settings'`，对临时环境变量覆盖后的工作区与新会话无差别调用 `writeSettings` 持久化；2）`packages/deep-research-pack/src/startup/settings.ts` L63–L66 与 L218 直接用 `path.resolve` 解析用户环境字符串，未在 `resolve` 前处理 `~/` 与 `~` 展开。

根因证据：`packages/deep-research-pack/src/startup/boot.ts` L41–L90 与 `packages/deep-research-pack/src/startup/settings.ts` L63–L66、L209–L220，以及上方隔离实测输出。
DSH 不变量：命令行/环境变量单次覆盖不得偷偷篡改持久磁盘配置（unless 显式保存/切换命令）。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（`boot.ts` 当 `resolved.source === 'env'` 且已有不同持久化 `workspace` 时不覆盖用户 `settings.json`；`settings.ts` 统一先展开 `~/`）

## 修法
1. 在 `packages/deep-research-pack/src/startup/settings.ts` 为 `resolveDshHome` 与 `resolveStartupWorkspace` 添加同源 `expandHomePrefix`（`~` / `~/` 展开至 `env.HOME || homedir()`）；
2. 在 `packages/deep-research-pack/src/startup/boot.ts`：当 `resolved.source === 'env'` 且与现有 `previous` 设置工作区不同（或仅由 env 临时启动）时，跳过覆盖写入持久 `settings.json` 的 `workspace` / `sessionId`（或仅在尚无可用持久化配置、`source === 'settings'` 时更新 `sessionId`）。

## 修复判据
- 报告例：持久化 `settings.json` 指向 `saved-ws` + `sess-persistent` 时，携带 `DEEP_RESEARCH_WORKSPACE=override-ws` 启动 `runStartup` 后，`settings.json` 仍保留 `saved-ws` 与 `sess-persistent`；`DSH_HOME=~/.dsh-custom` 与 `DEEP_RESEARCH_WORKSPACE=~/my-ws` 正确展开到 `$HOME`；
- 邻接变体：经 env 指向与现有设置**相同**工作区目录（含符号链接等价路径 `realpath` 一致）且只是新建/升级 `sessionId` 时可正常更新或复用 `sessionId`；
- 负控/互补态：首次运行尚无 `settings.json` 或由设置页显式 `source === 'settings'` 切换工作区时仍正常落盘记录。

## 修复关联
修复已进树（W11 批）：env 覆盖到不同工作区时跳过持久写；`~/` 复用 `expandHomePath` 展开。去向：implemented — 批 Note [2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/startup/boot.ts", "packages/deep-research-pack/src/startup/settings.ts", "tests/pack/startup/startup.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/startup/startup.spec.ts -t 'BUG-802'（注入旧无条件写/去 tilde）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/startup/startup.spec.ts -t 'BUG-802'", "exit": 0 },
  "guard": { "path": "tests/pack/startup/startup.spec.ts" }
}
```
