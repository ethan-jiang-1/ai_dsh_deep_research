---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-776：workingDirectory 切入 drt_<slug>/ 后 Critic 与 Method Editor 相对路径写守卫失效放行

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；P1 修理型自授权 + 去向：implemented — 批 Note [2026-12-13-apply-patch-and-write-guards-closure](../../../notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md)）

## 症状

在 `packages/deep-research-pack/src/guards/policy.ts` 中，当会话的当前 `workingDirectory`（`wd.get(session)` 或子代理启动 `cwd`）就在某个 bundle 目录内（例如 `/path/to/workspace/drt_demo`）时：
- `isCriticRestrictedTarget('run.md', '/tmp/ws/drt_demo')` 返回 `false`；
- `isCriticRestrictedTarget('journal.md', ...)` / `'manifest.json'` / `'audit.md'` / `'acceptance.md'` / `'review/verdicts-r1.json'` 全部返回 `false`；
- `isMethodEditorRestrictedTarget('protocol.json', '/tmp/ws/drt_demo')` / `'final.md'` / `'run.md'` / `'evidence/e1.md'` 全部返回 `false`！

由此导致只要 `workingDirectory`（例如 `working_directory` 工具切入或子会话以 bundle 作为 cwd）落在 `drt_<slug>/` 内，Critic 就能越过「仅允许 `review.md` 与 `review/readiness.json`」白名单篡改 `run.md` / `journal.md` / `review/verdicts-r1.json` 等核心工件；Method Editor 也能直接修改 `drt_<slug>/` 内几乎所有文件。

## 分诊与授权

- 严重级：P1 — Critic 只读契约（`CRITIC_READONLY`）与 Method Editor 只读契约（`METHOD_EDITOR_READONLY`）在 `cwd` 切入 bundle 内后对相对路径失守
- 表面 / 边界：`host plugin`（`src/guards/`） / ② 行为（`ToolRuntime` + `deep-research-guards`）
- DSH 不变量：`workingDirectory` 服务会随 `working_directory` 工具切换 `session` 的当前目录，相对路径必须与工作区目录组合解析后再判定，不能假设 `cwd` 永远停留在 `drt_<slug>/` 上层
- 触及面：none — 补齐 `cd` 进 bundle 后的同源路径解析，回归守卫原本承诺的白名单语义
- 授权：自授权（P1 修理型修复）
- 批：none

## 复现

复现状态：稳定 — `isCriticRestrictedTarget` / `isMethodEditorRestrictedTarget` 与挂载 `deep-research-guards` 的 `ToolRuntime` 100% 稳定复现。
边界：`host plugin` — `packages/deep-research-pack/src/guards/policy.ts:149-157,234-238`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-guards.ts
```

实测输出：
```text
critic in drt_demo writing run.md: restricted=false executed=true
critic in drt_demo writing journal.md: restricted=false executed=true
critic in drt_demo writing manifest.json: restricted=false executed=true
critic in drt_demo writing audit.md: restricted=false executed=true
critic in drt_demo writing acceptance.md: restricted=false executed=true
critic in drt_demo writing review/verdicts-r1.json: restricted=false executed=true
method-editor in drt_demo writing protocol.json: restricted=false executed=true
method-editor in drt_demo writing final.md: restricted=false executed=true
method-editor in drt_demo writing run.md: restricted=false executed=true
method-editor in drt_demo writing evidence/e1.md: restricted=false executed=true
control isWorkspaceMethodLibraryTarget("../method-library.md", root, bundleCwd): true
```

## 根因（假设 → 已证）

`normalizeGuardPath(pathStr, cwd)` 在解析无前导 `../` 且未走 symlink 映射的普通相对路径时，直接返回相对字符串 `collapsed`（例如 `'run.md'` 或 `'protocol.json'`），不会拼上 `cwd`（`/tmp/ws/drt_demo`）。
1. `isCriticRestrictedTarget`（`policy.ts:149-157`）先用正则 `/(?:^|\/)(?:archive\/|_abandoned\/)?drt_[\w.-]+\/(.+)$/i` 匹配 `norm`，因缺失 `drt_demo/` 前缀而未命中，退回到不完整的 `CRITIC_RESTRICTED_BARE_REL_RE` 黑名单（漏了 `run.md`、`journal.md`、`manifest.json`、`audit.md`、`acceptance.md`、`review/verdicts-r*.json` 等诸多工件，违背"只允许写 `review.md` 与 `review/readiness.json`"的白名单设计）；
2. `isMethodEditorRestrictedTarget`（`policy.ts:234-238`）直接用 `DRT_BUNDLE_RE.test(norm)`，同样因相对路径不带 `drt_<slug>/` 前缀而完全漏拦。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-guards.ts` Charter 10 实测 `cwd = /tmp/.../drt_demo` 下全部相对路径返回 `restricted=false` 且写入成功。
DSH 不变量：同一会话可通过 `working_directory` 移动当前目录；安全边界必须基于解析后的绝对真实路径（结合 `cwd`），而非词法前缀字符串假设。

## 牵出的失败类

- 同机制第 2 次（上次为 Lead `cd drt_demo` 后写 `../method-library.md` 的 R1 修复；`isWorkspaceMethodLibraryTarget` 已修，但相邻两个角色写守卫未按同一绝对路径归约思路对齐）｜处置：类修 — 在 `isCriticRestrictedTarget` 与 `isMethodEditorRestrictedTarget` 内先将目标路径结合 `cwd` 还原为绝对规范路径后再匹配 `(?:archive/|_abandoned/)?drt_[\w.-]+/(.+)$`。

## 修法

在 `packages/deep-research-pack/src/guards/policy.ts` 中：
1. 若 `cwd` 存在且 `norm` 非绝对路径，先算出绝对路径候选（含 `resolveRealThroughAncestors(resolve(cwd, norm))`）再检测是否落入 `(?:archive\/|_abandoned\/)?drt_[\w.-]+\/(.+)$`；
2. 对无 `cwd` 且仅见裸相对路径的纯单测降级分支，Critic 仍只认白名单外路径或显式补齐受限模式（保持既有无 cwd 兼容性，同时确保任何已知或真实带 `cwd` 的会话都严格执行 `{review.md, review/readiness.json}` 白名单）。

## 修复判据

1. 报告例：`cwd = /ws/drt_demo` 时，Critic 写 `run.md` / `journal.md` / `manifest.json` / `audit.md` / `acceptance.md` / `review/verdicts-r1.json` 与 Method Editor 写 `protocol.json` / `final.md` / `run.md` / `evidence/e1.md` 均返回 `restricted = true` 且执行被拦截（`executed === false`）。
2. 邻接变体：`cwd = /ws/drt_demo/review`（更深层子目录）下 Critic 写 `verdicts-r1.json` 或 `../run.md` 被拦截，写 `readiness.json`（即 `review/readiness.json`）仍放行；`cwd = /ws/archive/drt_demo` 同理。
3. 负控：`cwd = /ws/drt_demo` 时 Critic 写 `review.md` 与 `review/readiness.json` 放行；无 `drt_` 的普通工作目录写 `run.md`（若非 bundle）不误伤 Method Editor。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "BUG-776 guards: Critic cwd=drt_demo 写 run.md 必须受限 (received false)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
