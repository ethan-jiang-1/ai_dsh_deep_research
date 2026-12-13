---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-791：写入守卫 `normalizeGuardPath` 未展开波浪线 `~/`，与 DSH `fs-local` `expandHomePrefix` 不一致导致 Critic / Method Editor / 工作区配置写禁令全线绕过

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)）

## 症状
在 DSH 文件系统实现 `vendor/dsh/packages/fs/fs-local/src/index.ts`（L149）与 `fsio.ts`（L150–L154）中，`~/` 会在 `LocalFileSystem.resolve()` 阶段先由 `expandHomePrefix(path)` 展开为 `<homedir()>/...`，再去读写硬盘真实目标。

然而 `packages/deep-research-pack/src/guards/policy.ts` 的 `normalizeGuardPath(raw, cwd)` 从未处理 `~/` 前缀，`isAbsolute('~/...')` 为 `false`，导致路径被错误拼接成 `<cwd>/~/...`。结果：
- 任意角色写入 `~/ws/method-library.md` 或 `~/ws/research-defaults.json` 时，`isWorkspaceMethodLibraryTarget` 与 `isWorkspaceDefaultsTarget` 均返回 `false`（放行，绕过 `BUG-775`）；
- 当 `$HOME` 下存在指向研究 bundle 的路径别名（如 `~/cur -> ~/ws/drt_demo`）或从工作区根目录操作时，Critic 与 Method Editor 传入 `~/cur/final/brief.json`，`isCriticRestrictedTarget` 与 `isMethodEditorRestrictedTarget` 均返回 `false`（放行），而 DSH `write`/`edit`/`apply_patch` 随后将其展开并直接覆写受保护的 `drt_demo/final/brief.json`、`method-library.md` 与 `research-defaults.json`。

## 分诊与授权
- 严重级：P0 — 单调工具写守卫全线失守（Critic 篡改终稿/证据、Method Editor 污染研究 bundle、子代理裸改工作区配置均可用 `~/` 一行绕过）
- 表面 / 边界：pack guards（`guards/policy.ts`） / 与 DSH `fs-local` `expandHomePrefix` 真实路径解析边界对照
- DSH 不变量：guards 路径语义必须严格对齐或收紧于 DSH 工具层真实解析结果（绝不可按字面字符串放行而让 DSH 展开写入受保护文件）
- 触及面：pack 公共行为（单调写守卫边界）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W3 — 同批卡：[BUG-792](BUG-792-guards-collapse-dotdot-lexically-before-symlink.md)；批 Note：[2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)

## 复现
复现状态：稳定 — 守卫函数均返回 `false`，同期 DSH `expandHomePrefix` + `resolveLocalTarget` 解析直达受保护目标
边界：pack guards vs `vendor/dsh` `fs-local` 真实解析边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isCriticRestrictedTarget, isMethodEditorRestrictedTarget, isWorkspaceDefaultsTarget, isWorkspaceMethodLibraryTarget } from './packages/deep-research-pack/src/guards/policy.ts';
import { expandHomePrefix, resolveLocalTarget } from './vendor/dsh/packages/fs/fs-local/src/fsio.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-791-'));
const origHome = process.env.HOME;
try {
  const fakeHome = join(sb, 'fake-home');
  const ws = join(fakeHome, 'ws');
  const bundle = join(ws, 'drt_demo');
  mkdirSync(join(bundle, 'final'), { recursive: true });
  writeFileSync(join(bundle, 'final/brief.json'), '{\"ok\":true}');
  writeFileSync(join(ws, 'method-library.md'), '# lib');
  writeFileSync(join(ws, 'research-defaults.json'), '{}');
  symlinkSync(bundle, join(fakeHome, 'cur'));
  process.env.HOME = fakeHome;
  const dshLib = await resolveLocalTarget(bundle, expandHomePrefix('~/ws/method-library.md'));
  const dshBrief = await resolveLocalTarget(ws, expandHomePrefix('~/cur/final/brief.json'));
  console.log({
    isWorkspaceMethodLibraryTarget: isWorkspaceMethodLibraryTarget('~/ws/method-library.md', ws, bundle),
    isWorkspaceDefaultsTarget: isWorkspaceDefaultsTarget('~/ws/research-defaults.json', ws, bundle),
    isCriticRestrictedTarget: isCriticRestrictedTarget('~/cur/final/brief.json', ws),
    isMethodEditorRestrictedTarget: isMethodEditorRestrictedTarget('~/cur/final/brief.json', ws),
    dshLibTargetKey: dshLib.targetKey,
    dshBriefTargetKey: dshBrief.targetKey,
  });
} finally {
  process.env.HOME = origHome;
  rmSync(sb, { recursive: true, force: true });
}
"
```

实测输出：
- `isWorkspaceMethodLibraryTarget`: `false`、`isWorkspaceDefaultsTarget`: `false`、`isCriticRestrictedTarget`: `false`、`isMethodEditorRestrictedTarget`: `false`；
- 同期 `dshLibTargetKey` 指向 `.../fake-home/ws/method-library.md`，`dshBriefTargetKey` 指向 `.../fake-home/ws/drt_demo/final/brief.json`。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/guards/policy.ts`（L71–L102）中的 `normalizeGuardPath` 在判定 `isAbsolute(slash)` 前未复刻 `vendor/dsh/packages/fs/fs-local/src/fsio.ts`（L150–L154）的 `expandHomePrefix` 语义：既未把 `~/` 展开为 `homedir() + '/'`，也未把 `~` / 其它 `~...` 当作异常路径处理。导致 `resolve(cwd, '~/...')` 落进 `<cwd>/~/...` 的虚构路径，同时错过了真实路径对齐与符号链接穿透检查；对于 `isWorkspaceConfigTarget`，还直接比较相对路径是否等于 `method-library.md` / `research-defaults.json`，在任何 `cwd` 下都稳定放行 `~/.../method-library.md` 与 `~/.../research-defaults.json`。

根因证据：`packages/deep-research-pack/src/guards/policy.ts` L71–L102 & L246–L291、`vendor/dsh/packages/fs/fs-local/src/index.ts` L149、`vendor/dsh/packages/fs/fs-local/src/fsio.ts` L150–L154，以及上方跨 `fs-local` 对照实证。
DSH 不变量：守卫路径规范化必须先于相对路径解析执行与 DSH 工具同源的 `~/` 展开（或拒绝非字面相对路径时同步对 `~/` 做 home 展开后的真实路径解析）。

## 牵出的失败类
- 同机制第 2 次（前例 `BUG-775` / `BUG-776` 修补了 `cwd` 与工作区根相对路径，仍假定仅 POSIX `/` 为绝对路径且未考虑 `~/` 展开）｜处置：类修（统一把守卫路径解析收敛为与 `fs-local` 同义的预处理：先 `~/` 展开，再按 `cwd` + `workingDir` 真实化；同步检查 `validatePresentGuard`、bash/apply_patch/write/edit 全守卫消费链）

## 修法
1. 在 `packages/deep-research-pack/src/guards/policy.ts` 的 `normalizeGuardPath` 与所有 `cwd`/绝对路径候选构造入口，最前端先执行与 DSH `fsio.ts` 等价的 `expandHomePrefix`（`raw === '~'` → `homedir()`，`raw.startsWith('~/')` → `join(homedir(), raw.slice(2))`）；
2. 同步补强 `bash`/文件工具参数与 `validatePresentGuard` 等消费 `normalizeGuardPath` 的路径校验；
3. 增设通过真实 `HOME` 隔离沙盒与 `resolveLocalTarget(..., expandHomePrefix(...))` 对照的回归测试。

## 修复判据
- 报告例：`~/ws/method-library.md`、`~/ws/research-defaults.json`、`~/cur/final/brief.json` 对所有对应受限角色守卫返回 `true`（在 `guards/index.ts` 上下文中单调阻断）；
- 邻接变体：`~/ws/drt_demo/evidence/e1.md`、`~/ws/drt_demo/review/../final/brief.json`、`apply_patch` 中以 `*** Update File: ~/ws/method-library.md` 传入的补丁均被拦截；
- 负控/互补态：若用户明确在工作区外无关目录写普通草稿（非 `drt_*` 且非工作区根受保护配置文件，如 `~/scratch/notes.md`），不得误杀；Critic 写 `~/ws/drt_demo/review.md` 与 `~/ws/drt_demo/review/readiness.json` 仍正常放行。

## 修复关联
修复已进树（W3 批）：`expandGuardHome` 复刻 DSH `expandHomePrefix`，`normalizeGuardPath` / `resolvedGuardCandidates` / `isWorkspaceConfigTarget` 统一走 `~/` 展开 + 逐段物理解析。去向：implemented — 批 Note [2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/guards/policy.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/guards/guards-effect.spec.ts -t 'BUG-791'（注入：expandGuardHome 不展开 + 归一退回 posix.normalize(resolve(...))）", "exit": 1, "output": "~/ws/method-library.md 断言期望 true 实际 false" },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/guards/guards-effect.spec.ts -t 'BUG-791'", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```

卡片原复现脚本修复后：四项守卫全部 `true`；`~/scratch/notes.md` 负控 `false`；合法 `alias -> drt_demo/review` 的 `readiness.json` 与 `alias/../review.md` 放行。
