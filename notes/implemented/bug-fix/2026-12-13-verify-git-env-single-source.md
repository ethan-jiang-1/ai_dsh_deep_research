# Agent Note: verify 子进程 git 环境两态收口（BUG-793 / BUG-811）

Status: implemented

## Problem

`verify` 的 Git 子进程此前各自手写环境清洗，两个方向的错误同时存在：

1. **该保留的被剥掉（假绿，BUG-793）**：`staged-change-pairing` 为防外层 `GIT_DIR` 污染，把
   `GIT_INDEX_FILE` 与 `GIT_DIR` 等一并 `delete`。但 pre-commit 的部分提交与隔离索引测试正是通过
   `GIT_INDEX_FILE` 传入「本次真正要提交的索引」；剥掉后门禁去读默认 `.git/index`，检查对象从
   「即将入库的集合」退化为空/另一份索引，未配对归档卡可以零证据进历史。
2. **该剥掉的被继承（假红，BUG-811）**：`pin-agreement` 的 `git -C vendor/dsh describe` 与
   `vendor-pin`/`pin-agreement` 的 `submodule status` 继承父进程 `GIT_DIR`，被外层仓库发现覆盖，
   `describe` 读不到 tag，正常仓库在 hook 语境下必红。同卡的 `md-utf8-newline` 又用
   `EF BF BD`（U+FFFD 的**合法**编码）作前置守卫，原始非法字节永不进入逐字节比较——检查是死代码。

## Decision

1. **新增 `checks/lib/repo/git-env.ts` 作为唯一 env 正本**，只有两态：
   - `index`：保留 `GIT_INDEX_FILE`，剥 `GIT_DIR` / `GIT_WORK_TREE` / `GIT_NAMESPACE`；
   - `worktree`：四者全剥，仓库身份由 cwd（或 `-C <dir>`）决定。
2. **门禁与钩子只经共享助手取 env**：`verify/context.ts` 的 `gitSpawn(args, mode)` /
   `gitOnce(args, mode)` 缓存键含模式；`trackedFiles` 增加 `envMode`（默认 `index`，live 文件/子模块
   扫描传 `worktree`）；`f-repo`、`d-vendor`、`tools/hooks/write-boundary-check.ts` 全部迁移，
   不再各自 `delete env[k]`。
3. **`md-utf8-newline` 改为无前置的 Buffer roundtrip**：`Buffer.from(text, 'utf8').equals(raw)` 不等即
   非法 UTF-8；合法书写 U+FFFD 字面量仍通过。

## Alternatives considered

- **只修两张卡、各自补 env**：下一道读索引/子模块的门禁还会再发明一次；实测已是同文件第二次踩
  `GIT_DIR`（`vendor-clean` 注释两次假红）。否决。
- **一律剥全部 `GIT_*`**：会让 `staged-change-pairing` 与 `root-layout` 等索引面在 pre-commit 局部
  提交下读错索引，正是 BUG-793 的假绿源。否决。
- **一律继承 `GIT_*`**：子模块调用被父仓 `GIT_DIR` 覆盖，正是 BUG-811 的假红源。否决。
- **用 `TextDecoder('utf-8', { fatal: true })` 代替 roundtrip**：也能判非法字节，但要在 decode 失败
  处另起分支；roundtrip 一行同时覆盖非法字节与合法 U+FFFD 的互补态，保持门禁判据单一。未采用。

## Consequences

- 索引面门禁（`staged-change-pairing`、`root-layout`、`trackedFiles` 默认）与 worktree 面门禁
  （`pin-agreement`、`vendor-clean`、`hooks-active`、live 文件枚举）语义分明；新增门禁选模式即可，
  不再按门禁复制 env 清洗。
- `checks/AGENTS.md` 的「子进程环境」纪律由「一律剥 `GIT_*`」改为两态描述，并指向本 Note。
- 隔离索引测试（`GIT_INDEX_FILE`）从此能被 `staged-change-pairing` 真实检查；子模块钉身份在
  hook/继承 `GIT_DIR` 语境下稳定可读。

## Verification

- `node_modules/.bin/vitest run --project checks tests/checks/repo/git-env.test.ts tests/checks/repo/verify-git-env.test.ts`
- 回归注入：把 `staged-change-pairing` 改回 `worktree` 面 → BUG-793 用例红；把 `worktree` 面保留
  `GIT_DIR` → BUG-811 用例红；还原后均绿。
- `node checks/smoke/gates.e2e.ts --case=md-utf8-newline-invalid-bytes`（旧 `EF BF BD` 前置下案例红，
  修复后绿）。
- `node checks/verify/verify.ts`（全量）与 `pnpm test`。

## Related

- [BUG-793](../../../_backlog/_archived/fixed_bugs/BUG-793-staged-change-pairing-strips-git-index-file-env.md)
- [BUG-811](../../../_backlog/_archived/fixed_bugs/BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md)
