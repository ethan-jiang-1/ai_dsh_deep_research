# Agent Note: 写守卫路径按 DSH fs-local 物理语义解析（BUG-791 / BUG-792）

Status: implemented
Archived: 2026-12-30

## Problem

`guards/policy.ts` 的单调写守卫（Critic / Method Editor 只读、工作区根 `method-library.md` /
`research-defaults.json` 禁裸写）此前把路径当字符串处理，与 DSH `fs-local` 的真实写入语义分叉：

1. **`~/` 未展开（BUG-791）**：`isAbsolute('~/ws/x')` 为 false，路径被拼成 `<cwd>/~/ws/x`；
   DSH 的 `expandHomePrefix` 却展开到 `$HOME/ws/x` 并真实写入。于是 `~/ws/method-library.md`、
   `~/ws/research-defaults.json`、`~/cur/final/brief.json` 对四项守卫全部放行。
2. **`..` 先词法折叠（BUG-792）**：`posix.normalize(resolve(cwd, path))` 在 `realpath` 之前把
   `symlink/..` 抵消为父目录，而 POSIX 内核先解引用 symlink 再消费 `..`。`dir/ev-link/../final/brief.json`
   与 `sub-link/../method-library.md` 因此对守卫“消失”，对 OS 仍命中受保护文件。

两项都是 P0：一条 `~/` 或一个 symlink 即可绕过全部写边界。

## Decision

1. **`normalizeGuardPath` 改为两段式**：
   - `expandGuardHome` 复刻 `fs-local` 的 `expandHomePrefix`（`~` → 家目录，`~/x` → 家目录/x）；
     `~/` 展开**不经过 `path.join`**（它会再次词法折叠 `..`）。
   - `resolvePhysicalAbsolute` 逐段 `namei` 式解析：遇 symlink 先 `realpath`（悬空时按 `readlink`
     相对 dirname 解析）再消费紧随的 `..`；不存在段继续按词法前进，后续重新进入已存在目录时
     仍会 `lstat`/展开；深度上限防 symlink 环。
2. **四类守卫共用同一条归一**：`normalizeGuardPath` / `resolvedGuardCandidates` /
   `isWorkspaceConfigTarget` 全部改走上述解析；相对路径在 cwd 内返回物理相对路径，逃出 cwd 或
   绝对输入返回物理绝对路径。
3. **工作区根比较用物理根**：`isWorkspaceConfigTarget` 同时对照词法根与物理根，symlink 工作区
   不再把 `drt_demo/<file>` 或 `../<file>` 误判。

## Alternatives considered

- **直接复用 vendor `resolveLocalTarget`**：它是 host-only async API，guards 在 client/host 两侧的
  纯判据面都要用；引入运行态依赖会把 keyless 守卫测试拖成真进程，且 `guards/policy.ts` 的合同是
  零 DSH 运行时依赖。否决。
- **只补 `~/` 展开、保留词法 `..`**：BUG-792 的 symlink/.. 绕过仍成立。否决。
- **先 `realpathSync` 全路径再判**：不存在的后缀（新文件）会抛错，且会要求全路径已存在；守卫需要
  对“将要创建的文件”也给出判断。逐段解析 + 缺席段冻结同时覆盖两者。
- **在 `isWorkspaceConfigTarget` 里单独特判 `~`**：四处守卫会继续各写一套，BUG-775/776 已证明
  这种补丁必然漏 sibling。否决。

## Consequences

- 守卫路径语义与 DSH `fs-local` / OS 内核一致：`~/`、`./`、`symlink/..`、悬空 symlink、缺席后缀
  都有确定结果；写守卫不再依赖字符串形态。
- `guards-effect.spec.ts` 增加真实 symlink + `HOME` 隔离沙箱回归，同时覆盖合法 alias 放行
  （`alias-review/readiness.json`、`alias-review/../review.md`）。
- 新增守卫逻辑若再手写 `posix.normalize(resolve(...))` 会重新引入同类绕过；路径归一必须走本件。

## Verification

- `node_modules/.bin/vitest run --project spec tests/pack/guards/guards-effect.spec.ts`（新增
  `BUG-791/792` 用例；注入旧归一后转红，还原后绿）。
- `node --import tsx/esm` 原样复现卡内脚本：四项守卫全部 `true`；`~/scratch/notes.md` 负控仍
  `false`；合法 alias 指向 `drt_demo/review` 时放行。
- `node checks/verify/verify.ts` 与 `pnpm test`。

## Related

- BUG-791（`_backlog/_archived/fixed_bugs/BUG-791-guards-fail-to-expand-tilde-home-prefix.md`）
- BUG-792（`_backlog/_archived/fixed_bugs/BUG-792-guards-collapse-dotdot-lexically-before-symlink.md`）
