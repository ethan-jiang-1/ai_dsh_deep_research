// git-env.ts — verify/钩子子进程 git 环境的两态正本（BUG-793 / BUG-811）。
//
// 为什么需要两态：Git 在 `git commit <path>`（部分提交）与隔离索引测试中通过
// `GIT_INDEX_FILE` 把「本次真正要提交的索引」交给 hook/verify；剥掉它就会去读默认
// `.git/index`，检查对象从「即将入库的集合」退化成「另一个索引」——空暂存区假绿。
// 反向地，`git -C vendor/dsh` 这类子模块调用必须剥掉继承的 `GIT_DIR`，否则仓库发现被
// 父仓覆盖（pre-commit 注入实证，两次假红）。
//
// 因此没有「一把清空」的通用 env：
//   · index 面：保留 GIT_INDEX_FILE，剥 GIT_DIR/GIT_WORK_TREE/GIT_NAMESPACE；
//   · worktree 面：四者全剥，仓库身份由 cwd（或 `-C <dir>`）决定——子模块与 live 文件扫描都用它。
// 所有门禁与钩子只经本模块取 env，禁止各自 `delete env[k]` 二次发明。

/** 子进程 git 环境模式：index = 当前索引（保留 GIT_INDEX_FILE）；worktree = 当前工作树/子模块（四者全剥）。 */
export type GitEnvMode = 'index' | 'worktree'

const ALL_GIT_VARS = ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_NAMESPACE'] as const
const INDEX_MODE_STRIPPED = new Set<string>(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_NAMESPACE'])

/**
 * 按模式清洗继承的 git 环境。
 * @param mode - index（保留 GIT_INDEX_FILE）或 worktree（四者全剥）。
 * @param base - 源环境（默认 process.env；测试注入用）。
 * @returns 新对象（不修改 base）。
 */
export function gitEnv(mode: GitEnvMode, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const stripped = mode === 'index' ? INDEX_MODE_STRIPPED : new Set<string>(ALL_GIT_VARS)
  return Object.fromEntries(Object.entries(base).filter(([key]) => !stripped.has(key)))
}
