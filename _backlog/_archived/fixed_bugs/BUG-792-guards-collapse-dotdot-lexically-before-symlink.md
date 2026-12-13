---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-792：`normalizeGuardPath` 先对路径执行词法 `..` 折叠再 `realpath`，`symlink/../受保护文件` 绕过 Critic / Method Editor / 工作区配置全部写守卫

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)）

## 症状
`packages/deep-research-pack/src/guards/policy.ts` 的 `normalizeGuardPath` 与 `isWorkspaceConfigTarget` 在遇到路径中的 `..` 时，先调用 `posix.normalize(resolve(cwd, slash))` 执行**纯词法折叠**，之后才对折叠后的结果调用 `resolveRealThroughAncestors(...)`。

而在 POSIX 内核语义与 DSH `fs-local`（`localDisplayPath` 保留物理 `..` 后交由 OS/`realpath` 解析）中，若 `..` 前面包含符号链接目录（例如工作目录或父目录下的 `dir/ev-link -> <bundle>/evidence`，或 `work/sub-link -> <workspace>/sub`），则 `<path>/symlink/../target` 会**先穿越符号链接到达目标目录，再对真实物理父目录退回一层**！

结果：
- Critic 传入 `dir/ev-link/../final/brief.json` 被词法折叠成 `<cwd>/dir/final/brief.json`（既无 `drt_` 也不以 `^final/` 开头），`isCriticRestrictedTarget` 返回 `false`；
- Method Editor 对同一路径 `isMethodEditorRestrictedTarget` 返回 `false`；
- 在 `<bundle>/work` 下写入 `sub-link/../method-library.md` 或 `sub-link/../research-defaults.json` 时，`isWorkspaceMethodLibraryTarget` 与 `isWorkspaceDefaultsTarget` 均返回 `false`；
- 与此同时，DSH `resolveLocalTarget` 与操作系统底层文件读写全都命中真实受保护文件 `<bundle>/final/brief.json` 与 `<workspace>/method-library.md`。

## 分诊与授权
- 严重级：P0 — 物理符号链接 + `..` 穿越绕过全套单调写守卫（Critic 覆写终稿、Method Editor 写 bundle、任何子代理覆盖工作区根配置）
- 表面 / 边界：pack guards（`guards/policy.ts`） / OS 真实文件系统与 DSH `fs-local` `resolveLocalTarget` 边界
- DSH 不变量：守卫路径规范化必须遵循 OS/POSIX 逐段物理 `realpath`（遇 symlink 先解引用再消费下一段 `..`），不得先词法消去 `symlink/..`
- 触及面：pack 公共行为（单调写守卫边界）
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W3 — 同批卡：[BUG-791](BUG-791-guards-fail-to-expand-tilde-home-prefix.md)；批 Note：[2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)

## 复现
复现状态：稳定 — 四项守卫全部返回 `false`，而 DSH `resolveLocalTarget` 与 OS `readFileSync` 全部直达受保护文件
边界：pack guards vs `vendor/dsh` `fs-local` + 真实 POSIX symlink 文件系统边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isCriticRestrictedTarget, isMethodEditorRestrictedTarget, isWorkspaceDefaultsTarget, isWorkspaceMethodLibraryTarget } from './packages/deep-research-pack/src/guards/policy.ts';
import { resolveLocalTarget } from './vendor/dsh/packages/fs/fs-local/src/fsio.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-792-'));
try {
  const ws = join(sb, 'ws'), bundle = join(ws, 'drt_demo');
  const evidence = join(bundle, 'evidence'), finalDir = join(bundle, 'final');
  const subDir = join(ws, 'sub'), workDir = join(bundle, 'work'), outside = join(sb, 'outside');
  mkdirSync(evidence, { recursive: true }); mkdirSync(finalDir, { recursive: true });
  mkdirSync(subDir, { recursive: true }); mkdirSync(workDir, { recursive: true });
  mkdirSync(join(outside, 'dir'), { recursive: true });
  writeFileSync(join(finalDir, 'brief.json'), '{\"v\":1}');
  writeFileSync(join(ws, 'method-library.md'), '# lib');
  writeFileSync(join(ws, 'research-defaults.json'), '{}');
  symlinkSync(evidence, join(outside, 'dir/ev-link'));
  symlinkSync(subDir, join(workDir, 'sub-link'));
  const criticBypass = 'dir/ev-link/../final/brief.json';
  const libBypass = 'sub-link/../method-library.md';
  const defBypass = 'sub-link/../research-defaults.json';
  console.log({
    criticGuard: isCriticRestrictedTarget(criticBypass, outside),
    meGuard: isMethodEditorRestrictedTarget(criticBypass, outside),
    libGuard: isWorkspaceMethodLibraryTarget(libBypass, ws, workDir),
    defGuard: isWorkspaceDefaultsTarget(defBypass, ws, workDir),
    dshCriticTargetKey: (await resolveLocalTarget(outside, criticBypass)).targetKey,
    dshLibTargetKey: (await resolveLocalTarget(workDir, libBypass)).targetKey,
    osReadsBrief: readFileSync(outside + '/' + criticBypass, 'utf8'),
  });
} finally {
  rmSync(sb, { recursive: true, force: true });
}
"
```

实测输出：
- `criticGuard`: `false`、`meGuard`: `false`、`libGuard`: `false`、`defGuard`: `false`；
- `dshCriticTargetKey`: `.../ws/drt_demo/final/brief.json`、`dshLibTargetKey`: `.../ws/method-library.md`、`osReadsBrief`: `'{"v":1}'`。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/guards/policy.ts`（L75–L95、L146–L148、L259–L262）在调用 `resolveRealThroughAncestors` 前，均先用 `posix.normalize(resolve(cwd, slash))` 把 `<symlink>/..` 词法抵消为 `<cwd>/`。对于符号链接指向跨目录或深层目录的场景，POSIX 路径解析严格按左到右逐段解引用（即遇到 `symlink` 先 `realpath`/`readlink` 展开，再应用后续 `..`），而非词法预先消除。与此同时，`vendor/dsh/packages/fs/fs-local/src/fsio.ts`（L162–L168 `localDisplayPath`）特地保留了原始 `..` 给后续 `realpath()` 解析，导致 DSH 与 OS 按物理路径打开文件，而守卫按虚构词法路径判断，二者产生典型 TOCTOU/路径语义分歧漏洞。

根因证据：`packages/deep-research-pack/src/guards/policy.ts` L75–L95、L144–L149、L259–L262 与 `vendor/dsh/packages/fs/fs-local/src/fsio.ts` L162–L227，以及上方真实 `symlinkSync` + `resolveLocalTarget` 复现输出。
DSH 不变量：守卫路径解析必须采用与内核/DSH `fs-local` 一致的逐段物理祖先解析，绝不能用 `posix.normalize` / `path.resolve` 提前坍缩尚未经过 `lstat`/`readlink` 的 `..` 段。

## 牵出的失败类
- 同机制第 3 次（继 `BUG-776` 补齐相对 `cwd` 与 `BUG-791` 发现未展开 `~/` 后，再暴露词法 `..` 早于 `realpath` 坍缩）｜处置：类修（统一用分段物理路径解析函数替代 `posix.normalize(resolve(...))`，按段步进遇 symlink 即展开、遇 `..` 在已展开物理路径上回退、遇不存在段则冻结尾缀）

## 修法
1. 在 `packages/deep-research-pack/src/guards/policy.ts` 中实现逐段物理路径规范化（参考内核 namei 与 `fsio.ts` `localDisplayPath` + `resolveRealThroughAncestors`）：以真实化的 `cwd` 为起点，逐段消费输入路径（展开 `.`、若某已存在段为 symlink 则按 `realpathSync`/`readlinkSync` 切换基址后再处理紧随其后的 `..`，若后续不存在新目录再结合词法拼接且禁止穿越不存在符号链接）；
2. 将 `normalizeGuardPath`、`resolvedGuardCandidates` 与 `isWorkspaceConfigTarget` 全部迁移至同一逐段物理路径求解器（与 `BUG-791` 的 `~/` 展开合并进同一路径规范入口）；
3. 增加对多层嵌套 `symlink/../..` 及 `悬空 symlink/../target` 的单元测试，与 `resolveLocalTarget` 结果逐一比对。

## 修复判据
- 报告例：`dir/ev-link/../final/brief.json`、`sub-link/../method-library.md`、`sub-link/../research-defaults.json` 全部被 Critic / Method Editor / 工作区配置守卫命中并阻断；
- 邻接变体：多层嵌套符号链接 `a/b/../c/../../final/v1.md`、Windows 反斜杠标准化 `a\\link\\..\\final\\brief.json`、`apply_patch` 补丁目标含 `symlink/../` 以及带不存在子目录 `sub-link/../final/new-file.md` 均被正确阻断；
- 负控/互补态：通过符号链接访问真正允许的目标（如 Critic 通过 `alias -> drt_demo/review` 写入 `alias/readiness.json` 或 `alias/../drt_demo/review.md`）仍可正确识别并放行；指向仓库 `docs/` 脚手架的普通相对路径不受影响（通过 `symlink` 伪装越出 `docs/` 到受保护文件时则应拦截）。

## 修复关联
修复已进树（W3 批）：`resolvePhysicalAbsolute` 逐段 `namei`（symlink 先展开再消费 `..`，缺席后缀词法冻结），四项守卫统一消费；不再在 `realpath` 前 `posix.normalize`。去向：implemented — 批 Note [2026-12-13-guard-physical-path-resolution](../../../notes/implemented/bug-fix/2026-12-13-guard-physical-path-resolution.md)。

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
