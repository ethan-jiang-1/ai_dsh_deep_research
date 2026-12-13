---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-809：`/research-defaults` 的 `safeTarget` 因前置 `existsSync` 放行悬空符号链接，且 `doctor` 凭据检查将空白键及不生效的 `workspace/.env` 误报就绪

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)）

## 症状
工作区配置命令与医生预检各自存在安全检测与真实性校验漏洞：
1. **`defaults/command` 的 `safeTarget`（`packages/deep-research-pack/src/defaults/command.ts` L68–L72）漏过悬空 symlink**：`safeTarget` 第一行先调 `if (!existsSync(target)) return null`，然后再调 `lstatSync(target)`。若 `<cwd>/research-defaults.json` 是一个悬空符号链接（指向工作区外尚不存在的路径 `/outside/secret.json`），`existsSync` 返回 `false` 使 `safeTarget` 提前返回 `null`（安全），后续 `/research-defaults show` 返回 `ok revision=0 empty`、`/research-defaults clear` 返回 `ok revision=0` 并**把悬空 symlink 完整留在工作区**，而非报错 `error unsafe symlink`；
2. **`doctor/credentials-status.ts`（L45–L116）多源假绿**：
   - `yamlValue` / `envValue` 对引号内纯空白（如 `.credentials.yaml` 中的 `DEEPSEEK_API_KEY: "   "` 或 `.env` 中的 `DEEPSEEK_API_KEY="   "`）不执行 `.trim()`，且 `yamlValue` 用无结构 `^\s*DEEPSEEK_API_KEY\s*:` 匹配任意缩进嵌套键（如 `disabled:\n  DEEPSEEK_API_KEY: "   "`），均返回 `{ ok: true }`；
   - `credentialStatus` 检查并把 `<workspace>/.env` 判为有效运行凭据（`ok: true, source: 'workspace-env'`），而 DSH 运行时 `credentials-local` 仅认 `$DSH_HOME/.credentials.yaml > 进程 env > 启动目录 .env`，根本不加载工作区目录 `.env`。

## 分诊与授权
- 严重级：P1 — 悬空 symlink 绕过工作区配置安全哨兵；`doctor` 面对纯空白 Key、失效嵌套键和 DSH 不加载的 `workspace/.env` 误报凭据就绪
- 表面 / 边界：host commands + doctor (`defaults/command.ts`, `doctor/credentials-status.ts`) / 真实文件系统 symlink 与凭据解析边界（`node --import tsx/esm`）
- DSH 不变量：verify the world & fail-loud（先 `lstatSync` 再看目标存在性；doctor 口径必须严格匹配 DSH 运行时实际读入链）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W11 — 批 Note：[2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)

## 复现
复现状态：稳定 — 悬空 `research-defaults.json` symlink 在 `show`/`clear` 返回 `success` 且链接保留；纯空白与 `workspace/.env` 在 `credentialStatus` 全部返回 `{ ok: true }`
边界：磁盘符号链接与凭据文件边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runDefaultsCommand } from './packages/deep-research-pack/src/defaults/command.ts';
import { credentialStatus } from './packages/deep-research-pack/src/doctor/credentials-status.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-809-'));
try {
  const ws = join(sb, 'ws'); mkdirSync(ws, { recursive: true });
  const link = join(ws, 'research-defaults.json');
  symlinkSync(join(sb, 'nonexistent-outside.json'), link);
  const showRes = runDefaultsCommand({ cwd: ws, rawInput: 'show' });
  const clearRes = runDefaultsCommand({ cwd: ws, rawInput: 'clear' });
  const dshHome = join(sb, 'dsh'), credWs = join(sb, 'cws');
  mkdirSync(dshHome, { recursive: true }); mkdirSync(credWs, { recursive: true });
  writeFileSync(join(dshHome, '.credentials.yaml'), 'disabled:\n  DEEPSEEK_API_KEY: \"   \"\n');
  const credYamlSpaces = credentialStatus({ env: {}, dshHome, workspace: credWs, cwd: sb });
  rmSync(join(dshHome, '.credentials.yaml'));
  writeFileSync(join(credWs, '.env'), 'DEEPSEEK_API_KEY=\"   \"\n');
  const credWsEnv = credentialStatus({ env: {}, dshHome, workspace: credWs, cwd: sb });
  console.log({ showRes, clearRes, linkExists: lstatSync(link).isSymbolicLink(), target: readlinkSync(link), credYamlSpaces, credWsEnv });
} finally { rmSync(sb, { recursive: true, force: true }); }
"
```

实测输出：
- `showRes`: `{ kind: 'success', text: 'ok revision=0 empty' }`、`clearRes`: `{ kind: 'success', text: 'ok revision=0' }`，`linkExists: true`；
- `credYamlSpaces`: `{ ok: true, source: 'credentials', ... }`；
- `credWsEnv`: `{ ok: true, source: 'workspace-env', ... }`。

## 根因（假设 → 已证）
已证：1）`defaults/command.ts` L69 用遵循 symlink 的 `existsSync` 作为快路径短路，跳过了紧随其后的 `lstatSync` 检查；2）`doctor/credentials-status.ts` 未在去引号后 `.trim()`，用平铺正则扫描多层级 YAML 并将 DSH 不读取的工作区 `.env` 当作运行有效来源。

根因证据：`packages/deep-research-pack/src/defaults/command.ts` L68–L83 & L220–L223、`packages/deep-research-pack/src/doctor/credentials-status.ts` L45–L116，以及上方复现输出。
DSH 不变量：文件安全校验须以 `lstatSync` 判断实体类型（不先调 `existsSync` 放过悬空 symlink）；预检口风必须与宿主加载链一致。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（排查本仓所有先 `existsSync` 后 `lstatSync` 的安全检查；收紧 `credentials-status.ts` 引号去空白、YAML `refs:`/顶层口径与 `.env` 告警）

## 修法
1. 在 `defaults/command.ts` 的 `safeTarget` 中去掉前置 `existsSync(target)`，改为直接 `lstatSync(target)` 并捕获 `ENOENT`（仅在确实 `ENOENT` 不存在任何 inode 时返回 `null`；只要 `lstatSync` 成功且 `isSymbolicLink()` 一律报 `error unsafe symlink`）；同时在 `clear` 后确保不绕过 symlink 检测；
2. 在 `doctor/credentials-status.ts` 对去引号后的 value 执行 `.trim()` 判空；按真实 YAML 顶层 / `refs:` 解析 `.credentials.yaml`；若仅在 `<workspace>/.env` 找到 Key 则显式标示未进入 DSH 凭据链（不报假绿 `ok: true`）。

## 修复判据
- 报告例：悬空 `research-defaults.json` symlink 在 `show`/`set`/`unset`/`clear` 全部返回 `error unsafe symlink`；`DEEPSEEK_API_KEY: "   "`、嵌套于非 `refs` 节的假键及仅存于空白 `<workspace>/.env` 时 `credentialStatus` 返回 `{ ok: false }`；
- 邻接变体：经父目录 symlink 越界及多引号空格 `'  \t '` 同样判红/阻断；
- 负控/互补态：普通缺失 `research-defaults.json` 返回 `ok revision=0 empty`；`$DSH_HOME/.credentials.yaml` 中合法 `refs:\n  DEEPSEEK_API_KEY: sk-...` 与环境变量合法 Key 均正常返回 `{ ok: true }`。

## 修复关联
修复已进树（W11 批）：`safeTarget` lstat 先行拒绝悬空 symlink；doctor 只认顶层/`refs:` 并 trim、`.env` 只认启动目录。去向：implemented — 批 Note [2026-12-13-persisted-config-and-credential-truth](../../../notes/implemented/bug-fix/2026-12-13-persisted-config-and-credential-truth.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/defaults/command.ts", "packages/deep-research-pack/src/doctor/credentials-status.ts", "tests/pack/defaults/defaults-command.spec.ts", "tests/pack/scripts/credentials-status.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/credentials-status.spec.ts -t 'BUG-809'（注入旧 existsSync/yaml/workspace-env）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/defaults/defaults-command.spec.ts tests/pack/scripts/credentials-status.spec.ts -t 'BUG-809'", "exit": 0 },
  "guard": { "path": "tests/pack/defaults/defaults-command.spec.ts" }
}
```
