// git-env.ts — verify/钩子子进程 git 环境的两态正本（BUG-793 / BUG-811）。
//
export type GitEnvMode = 'index' | 'worktree'
const ALL_GIT_VARS = ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_NAMESPACE'] as const
const INDEX_MODE_STRIPPED = new Set<string>(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_NAMESPACE'])
export function gitEnv(mode: GitEnvMode, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const stripped = mode === 'index' ? INDEX_MODE_STRIPPED : new Set<string>(ALL_GIT_VARS)
  return Object.fromEntries(Object.entries(base).filter(([key]) => !stripped.has(key)))
}
