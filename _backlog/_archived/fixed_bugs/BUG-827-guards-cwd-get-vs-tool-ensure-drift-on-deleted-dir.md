---
status: 已修
severity: P0
opened: 2026-12-16
---

# BUG-827：cwd 目录被删后写守卫用 get() 陈旧路径解析，与 0.3.0 写工具 ensure() 回退 header.cwd 漂移，放行工作区根受控文件裸写

> 严重级别：P0｜发现：2026-12-16｜状态：已修（2026-12-16；`sessionCwdOf` 与 `isWorkspaceConfigTarget` 检查目录存在性并在 `workingDir` 被删后回退 `workspaceRoot`/`header.cwd`，对齐 0.3.0 `ensure()`；用户 2026-12-16 直派全面修复；去向：none — 写守卫解析对齐，vendor 只读不动；审查：agent — 纯函数 + 真 ToolRuntime 三工具全拦 + `cwd-drift-probe.ts` `bypass: false`）

## 症状
会话工作目录（`workingDirectory` 投影态）指向的目录在会话存活期间被删除后，研究角色用相对路径裸写工作区根受控文件（`method-library.md` / `research-defaults.json`）时，`method-library-bare-write` / `workspace-defaults-bare-write` 守卫**漏判放行**，而 0.3.0 的 `write`/`edit`/`apply_patch` 实际把文件写到了工作区根。守卫与工具对「相对路径相对哪个 cwd 解析」用了两个不同的源，删除态下二者分叉。

## 分诊与授权
- 严重级：P0 — 写守卫绕过（守卫本应拒绝的工作区根受控文件裸写被放行）。**前置条件窄**：需会话 cwd 目录在存活期被删（模型可达：`bash rm -rf` 自身 cwd，或 lead 清理/搬移 bundle）；正常路径写守卫（BUG-773/774/775/776/791/792）经本轮差分与回归全部成立，本卡不否定它们。若_triage_认定删除态非正常路径可达，可降 P1。
- 表面 / 边界：pack `src/guards`（`sessionCwdOf` / `isWorkspaceConfigTarget`）× vendor seam（`working-directory` get/ensure、`tool-fs` session-cwd）/ ② 行为（守卫半纯函数真实盘红）＋ vendor 半源码链
- DSH 不变量：fail-loud（守卫不得在 cwd 失效时静默放行受控写）；model-visible ⟺ logged 不适用
- 触及面：pack 公共行为（写守卫判定）— 证据 = 本卡复现探针
- 授权：等人拍板（P0 永不自授权）
- 批：none（030-sweep guards-patch 批；同批 H1 差分关闭、H2 链路对齐见 `runtime/explore/2026-12-16-030-sweep/guards-patch/summary.md`）

## 复现
复现状态：稳定（守卫半）— 命令；vendor 半源码已证，全链 L1 真挂载待补
边界：② 行为（守卫纯函数 + 真实临时盘）— `node --import tsx/esm runtime/explore/2026-12-16-030-sweep/guards-patch/cwd-drift-probe.ts`
最小复现步骤：
1. 临时工作区 `ws/`，建 `ws/drt_x/`、`ws/method-library.md`、`ws/research-defaults.json`。
2. 负对照（cwd 存活）：`isWorkspaceMethodLibraryTarget('../method-library.md', ws, ws/drt_x)` → `true`（BUG-775/776 已修性质仍在）。
3. `rm -rf ws/drt_x`（模拟模型删自身 cwd / lead 清理 bundle）。
4. 漂移态：`isWorkspaceMethodLibraryTarget('method-library.md', ws, ws/drt_x)` → `false`；`isWorkspaceDefaultsTarget('research-defaults.json', ws, ws/drt_x)` → `false`（漏判）。对照 `isCriticRestrictedTarget('final/v1.md', ws/drt_x)` → `true`（critic 白名单因词法 `drt_` 身份仍在而继续拦，fail-closed 方向不受影响）。
探针输出 `bypass: true`，exit 0（判据命中）。证据：`runtime/explore/2026-12-16-030-sweep/guards-patch/cwd-drift-probe.ts`。

## 根因（假设 → 已证）
守卫与 0.3.0 写工具用了两个不同的 cwd 解析源，删除态下分叉：
- 守卫半（已证）：`guards/index.ts#sessionCwdOf` 读 `workingDirectory.get(session)`（同步、无存在性检查、无回退）；投影态在目录删除后仍是陈旧 `ws/drt_x`，`get()` 返回非空陈旧值即直接采用，**不会**回退 `header.cwd`。`policy.ts#isWorkspaceConfigTarget` 只按该 `workingDir` 解析相对路径，再对照 `workspaceRoot`；陈旧 cwd 把 `method-library.md` 解析成 `ws/drt_x/method-library.md` ≠ `ws/method-library.md` → 漏判。
- vendor 半（源码已证）：`vendor/dsh/packages/session/working-directory/src/index.ts#ensure`（L187–204）在 `fs.stat(current)` 非目录时回退 `original = session.header.cwd ?? defaultDirectory` 并 `commit`（append `workspace-root/change`）；`vendor/dsh/packages/fs/tool-fs/src/session-cwd.ts#sessionResolveOptions` 用 `ensure(exec.agent)`；0.3.0 `apply-patch.ts` 经 `selection.files(exec)` → `sessionResolveOptions` 取 cwd。故删除态下工具实际按 `header.cwd = ws` 落盘 `ws/method-library.md`，而守卫已先用陈旧 `ws/drt_x` 判过。
根因证据：cwd-drift-probe.ts（守卫半红 + 负对照绿）＋ 上述 vendor 源码行 — 证明两源在删除态分叉且守卫漏判受控根写。
DSH 不变量：fail-loud 被违反——cwd 失效时守卫静默放行受控写，而非拒绝或回退到与工具一致的有效 cwd。
注：守卫是同步单调函数，无法直接调异步 `ensure()`；这是设计张力，不是简单改一行。`host:'bound'` + `selection.files(exec)` 是 0.3.0 新增执行路径，使该源分叉在 apply_patch 上同样成立。

## 牵出的失败类
- 同机制第 1 次（cwd 解析源分叉）｜处置：类修 — 守卫的 cwd 解析须与写工具 `ensure()` 的有效解析对齐（存在性检查 + 回退 `header.cwd`），或对 `get()` 与 `header.cwd` 双 base 都判受控根目标。
- 这是「守卫与工具对同一事实（有效 cwd）各读一份」的契约探针；与 BUG-776（cwd 在 bundle 内的相对路径还原）相邻但机制不同——776 是还原算法，本卡是**解析源**在删除态分叉。横切排查：凡守卫读 `workingDirectory.get()` 而工具走 `ensure()` 的写判定（method-library / defaults / critic / method-editor）都应在删除态复核。

## 修法
pack 源（`src/guards`）：让守卫的有效 cwd 与写工具 `ensure()` 对齐——同步检查 `get()` 目录存在性，不存在则回退 `session.header.cwd`（与 ensure 同序）；或 `isWorkspaceConfigTarget` 对 `workingDir` 与 `workspaceRoot` 双 base 解析后都对照受控根名。不在 vendor 打补丁（只读铁律）。拆 follow-up：critic/method-editor 写判定同批复核。

## 修复判据
报告例（删除态 `method-library.md` 漏判）＋邻接变体（`research-defaults.json`、`write`/`edit`/`apply_patch` 三工具同判）＋负对照（cwd 存活时 `../method-library.md` 仍须拦；critic 白名单删除态仍 fail-closed）＋互补态（cwd 从未 set、投影态为 null 时 `get()` 回退 defaultDirectory 的行为不回归）。守卫半纯函数矩阵＋L1 真挂载删除态全链红→绿。可搭车：030-sweep 后续守卫批复跑。

## 修复关联
已修进树（`packages/deep-research-pack/src/guards/policy.ts` + `index.ts` + `tests/pack/guards/guards-effect.spec.ts`）；同批 `cwd-drift-probe.ts` 已实测 `drifted: { ml: true, defaults: true, criticFinal: true }, bypass: false`。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-827：deleted cwd 后裸写 method-library.md / research-defaults.json 被判 false 并放行 write/edit/apply_patch"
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

同批对照：`node --import tsx/esm runtime/explore/2026-12-16-030-sweep/guards-patch/cwd-drift-probe.ts` 修复前 `bypass: true` → 修复后 `bypass: false`。
