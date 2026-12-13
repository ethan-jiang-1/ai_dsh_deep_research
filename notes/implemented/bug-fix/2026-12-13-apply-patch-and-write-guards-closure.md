# Agent Note: apply_patch 全链路收敛与单调写守卫闭环（BUG-773..776）

Status: implemented

## Problem

2026-12-13 第六轮探索审计揭露四项紧耦合的写边界与运行态观测缺口：

1. **P0 正则语义漂移（BUG-773）**：`guards/policy.ts` 的 `extractApplyPatchTargets` 手抄了无前导空白匹配的正则 `/^\*\*\*\s+.../`，而上游 `vendor/dsh/packages/fs/fs-patch/src/parse.ts` 的 `parsePatch` 先按 Unicode `\p{White_Space}` `trim()` 并解包 `<<EOF`/`<<'EOF'`/`<<"EOF"` heredoc；单个前导空格或 Tab 即可绕过全部三项 `apply_patch` 单调写守卫（Lead 禁裸写 `method-library.md`、Critic 只读、`Method Editor` 只读）。
2. **`WRITE_TOOLS` 与 `post-execute` 遗漏 `apply_patch`（BUG-774）**：`journal-wire.ts`（含衍生消费方 `bundle-bind`、`research-projection`、`research-turn` 与 sibling `node-gate-session-gates.ts`）、`verdict-audit-core.ts` 与 `guards/index.ts` `tools/post-execute` 未纳入 `apply_patch` 及多文件 patch 目标，导致绑定、`reopenedAt`（BUG-771）、Turn 里程碑、Critic 写核查与写后纠偏全部失明。
3. **工作区根控制文件保护残缺（BUG-775）**：`method-library.md` 裸写拦截仅限 `lead`，放行非 Lead 预设覆盖用户方法库；全预设均未被拦截裸写 `research-defaults.json`。
4. **Bundle 内相对路径切目录绕过（BUG-776）**：`working_directory` 切入 `drt_<slug>/`（或 `drt_<slug>/review/`、`archive/drt_<slug>/`）后，`normalizeGuardPath` 返回不含 `drt_<slug>/` 的相对路径，使 `isCriticRestrictedTarget` 与 `isMethodEditorRestrictedTarget` 失守。

## Decision

1. **同源共享 `patch-targets.ts` 纯核（zero Node deps / browser-safe）**：新增 `packages/deep-research-pack/src/lib/events/patch-targets.ts`，按 `vendor/dsh/packages/fs/fs-patch/src/parse.ts` 同一词法状态机实现 `extractApplyPatchOps` / `extractApplyPatchPaths`（覆盖 `<<EOF`/`<<'EOF'`/`<<"EOF"`、Unicode 空白、CRLF、`Move to:`，并对截断/畸形 patch 执行 fail-closed 回退扫描）；由 `guards/policy.ts`、`guards/index.ts` 与 `journal-wire.ts`（及其导出 `toolWritePathsOf`）统一复用，并通过 `tests/vendor/patch-targets-parity.vendor.spec.ts` 与真实 `parsePatch` 做差分对齐。
2. **`WRITE_TOOLS` 与全写后钩子对齐 `apply_patch`**：`journal-wire.ts`、`research-projection.ts`、`research-turn.ts`、`guards/index.ts` `tools/post-execute` 与 sibling `node-gate-session-gates.ts` / `verdict-audit-core.ts` 统一支持 `apply_patch` 及多文件/重命名目标（`post-execute` 对 `delete` 操作显式跳过）。
3. **工作区控制文件全预设单调阻断**：`guards/policy.ts` 泛化 `isWorkspaceConfigTarget`，`guards/index.ts` 对工作区根 `method-library.md` 与 `research-defaults.json` 按预设报错指引并全部单调拒绝裸写（保留 `tests/fixtures/` 与 `drt_<slug>/` 负控豁免；用户 2026-12-13 拍板放行）。
4. **`cwd` 感知绝对路径归约**：`isCriticRestrictedTarget` 与 `isMethodEditorRestrictedTarget` 先将相对路径结合 `cwd` 还原为规范及真实祖先路径候选后再检验 `drt_<slug>/` 与白名单，封堵切入 bundle 或其子目录后的相对路径绕过。

## Alternatives considered

- **在 `guards/policy.ts` 中直接 `import { parsePatch }` from `vendor/dsh`**：会在运行态耦合未构建/源码解析细节且无法直接复用于 browser bundle (`journal-wire.ts` / `research-turn.ts`)；纯 TS 共享核零外部依赖、兼顾 Host 与 Client 并用 `test:vendor` 差分守卫锁死语义。
- **仅在 `extractApplyPatchTargets` 正则前加 `\s*`**：无法正确处理 `Update File` 内以空格开头的 hunk 上下文行与 `<<'EOF'` heredoc / `Move to:` 状态机，且仍保留与 `journal-wire.ts` 脱节的双份实现，否决。

## Consequences

- `apply_patch` 与 `write` / `edit` 在守卫阻断、`tools/post-execute` 自愈、事件投影及 Turn 里程碑上完全对齐；后续新增任何基于工具调用路径的投影/守卫只需消费 `toolWritePathsOf` / `extractApplyPatchOps` 与 `isWorkspaceConfigTarget`，禁止再手抄 patch 头正则。

## Verification

- `pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts tests/cockpit/lib/events/research-projection.spec.ts tests/cockpit/client/research-turn.spec.ts tests/run/gates/bundle-bind.spec.ts tests/run/gates/verdict-audit.spec.ts`
- `pnpm test:vendor`（含 `tests/vendor/patch-targets-parity.vendor.spec.ts` 与 `vendor/dsh` `parsePatch` 差分对齐）
- `pnpm verify && pnpm test`

## Related

- [BUG-773](../../../_backlog/_archived/fixed_bugs/BUG-773-apply-patch-leading-whitespace-bypasses-guards.md) · [BUG-774](../../../_backlog/_archived/fixed_bugs/BUG-774-apply-patch-omitted-from-write-tools-and-post-execute.md) · [BUG-775](../../../_backlog/_archived/fixed_bugs/BUG-775-workspace-config-guards-miss-nonlead-and-defaults.md) · [BUG-776](../../../_backlog/_archived/fixed_bugs/BUG-776-relative-path-guard-bypass-when-cwd-inside-bundle.md)
