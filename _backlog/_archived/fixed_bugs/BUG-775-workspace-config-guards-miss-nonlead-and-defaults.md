---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-775：工作区配置裸写守卫仅拦 Lead 写 method-library.md，其余预设可裸写且全预设可裸写 research-defaults.json

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；等人拍板（用户 2026-12-13 放行）；去向：implemented — 批 Note [2026-12-13-apply-patch-and-write-guards-closure](../../../notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md)）

## 症状

Goal A（提交 `f4fa188c` / `fc413773`）把规则收紧为：
- `method-library.md` 只准经 `lead_method_library_*`（Lead）或 `method_library_*`（Method Editor）写盘，禁止 `write`/`edit`/`apply_patch` 裸改；
- `research-defaults.json` 唯独由 `/research-defaults` 命令加锁与校验写入（`src/defaults/index.ts`：*"命令是唯一写路径"*；`research-brief/SKILL.md`：*"项目默认写入只经界面/`/research-defaults`，Lead 不写文件"*）。

但 `packages/deep-research-pack/src/guards/index.ts` 仅在第 255 行判定 `if (id.preset === 'lead' && writeTargets.some(t => isWorkspaceMethodLibraryTarget(...)))`：
1. 只读审查角色 `critic`、搜集角色 `scout`、`analyst`，以及 `research-worker` / `research-wave` 全部持有 `tool-fs`（`write`/`edit`/`apply_patch`），却**全部允许**直接覆写/破坏工作区根 `method-library.md`；
2. 仓库没有任何守卫拦截**任意 preset**（含 `lead`、`critic`、`scout`、`method-editor`、`research-worker`）用 `write`/`edit`/`apply_patch` 裸写 `research-defaults.json`，可绕过命令锁、CAS `revision` 与 `sanitizePatch` 损坏项目研究默认文件。

## 分诊与授权

- 严重级：P1 — Goal A 工作区状态单一写路径不变量存在大面积盲区（包括只读 `critic` 可篡改工作区方法库、Lead 可违背 `research-brief` 禁令裸改 `research-defaults.json`）
- 表面 / 边界：`host plugin`（`src/guards/`） / ② 行为（`ToolRuntime` + `NativeToolExecutor` + `deep-research-guards`）
- DSH 不变量：host/workspace data integrity（单一写者、不可靠只读/非主控角色不得直接裸改工作区控制文件）
- 触及面：pack 公共行为 — 新增单调工具守卫拒绝
- 授权：等人拍板（触及 pack 公共行为 / 新增工具拦截规则；由用户或 RFC 拍板后落地）
- 批：none

## 复现

复现状态：稳定 — 挂载 `deep-research-guards` 实测 5 个非 Lead 预设写 `method-library.md` 与 4 个预设写 `research-defaults.json` 全部放行。
边界：`host plugin` — `packages/deep-research-pack/src/guards/index.ts:254-285`

```sh
node --import tsx/esm runtime/tmp/exploratory-2026-12-13/repro-guards.ts
```

实测输出：
```text
write method-library.md by critic: executed=true isError=false
write method-library.md by scout: executed=true isError=false
write method-library.md by analyst: executed=true isError=false
write method-library.md by research-worker: executed=true isError=false
write method-library.md by research-wave: executed=true isError=false
write research-defaults.json by lead: executed=true isError=false
write research-defaults.json by method-editor: executed=true isError=false
write research-defaults.json by critic: executed=true isError=false
write research-defaults.json by scout: executed=true isError=false
```

## 根因（假设 → 已证）

1. `packages/deep-research-pack/src/guards/index.ts:255` 把工作区根 `method-library.md` 裸写守卫窄写成了 `id.preset === 'lead'`，忘了 `critic` / `scout` / `analyst` / `research-worker` / `research-wave`（它们都不该触碰用户方法库；而 `method-editor` 也只能走 `method_library_*` 专用工具，不能裸用 `write`）；
2. `packages/deep-research-pack/src/guards/policy.ts` 与 `guards/index.ts` 完全缺失对工作区根 `research-defaults.json` 的目标判定与单调拦截。

根因证据：`runtime/tmp/exploratory-2026-12-13/repro-guards.ts` Charter 9 实跑显示，除 `lead` 外全部预设均可裸写 `method-library.md`，且包括 `lead` 在内的所有预设均可裸写 `research-defaults.json`。
DSH 不变量：应当以 `ctx.tools.guard` 对全非授权写路径执行单调阻断，而非依赖模型遵守散文提示。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 将「工作区根状态控制文件（`method-library.md`、`research-defaults.json`）」统一收口到同一组 workspace-root target 判定与单调守卫，覆盖从 `cwd=drt_<slug>/` 使用 `../method-library.md` / `../research-defaults.json` 或 symlink 的全部入口。

## 修法

1. 把 `isWorkspaceMethodLibraryTarget` 泛化为 `isWorkspaceConfigTarget(pathStr, fileName, workspaceRoot, workingDir)`，同时覆盖 `method-library.md` 与 `research-defaults.json`（保留 `isRepoScaffoldPath` 对 `tests/fixtures/` 等仓内脚手架的豁免，且不误伤 `drt_<slug>/research-defaults.json` 之类子目录文件）；
2. 在 `guards/index.ts` 中：对工作区根 `method-library.md` 拦截全部预设（所有角色均不得走 `write`/`edit`/`apply_patch` 裸改，错误信息按 `lead` 指引 `lead_method_library_*`、`method-editor` 指引工具、研究角色告知无权限）；对工作区根 `research-defaults.json` 对全部预设一律拦截并指引使用 `/research-defaults` 或研究默认面板。

## 修复判据

1. 报告例：`critic` / `scout` / `analyst` / `research-worker` / `research-wave` / `method-editor` 裸写 `method-library.md`，以及 `lead` / `critic` / `scout` / `method-editor` 裸写 `research-defaults.json` 全部被拒（`executed === false`）。
2. 邻接变体：`cd` 切入 `drt_demo` 后写 `../method-library.md` 或 `../research-defaults.json`、使用绝对路径、使用 symlink、或通过 `edit` / `apply_patch`（含前导空格）尝试修改同样被拒。
3. 负控：`lead` 写 `drt_demo/findings.md`、任意测试仓脚手架路径（如 `tests/fixtures/...`）、或 `/research-defaults` 命令自身宿主写入与 `lead_method_library_*` / `method_library_*` 工具写盘不受影响。

## 修复落地

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json",
    "notes/implemented/bug-fix/2026-12-13-apply-patch-and-write-guards-closure.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "BUG-775 guards: lead 裸写工作区根 research-defaults.json 必须被拒 (received isError=false)"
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
