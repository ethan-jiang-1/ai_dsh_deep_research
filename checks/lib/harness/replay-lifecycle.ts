// replay-lifecycle.ts — 快照回放入口的子进程所有权：中断或清理未确认后不再接纳新 child，
// 清理串行，并且只释放被停掉的那个句柄。
export interface ReplayLifecycleChild {
  readonly pid?: number | undefined
}
export interface ReplayLifecycle<T extends ReplayLifecycleChild> {
  readonly interrupted: boolean
  readonly unconfirmed: boolean
  active(): T | null
  canStartScene(): boolean
  markInterrupted(): void
  markUnconfirmed(): void
  attach(child: T): boolean
  stopOwned(stop: (child: T) => Promise<string | null>): Promise<string | null>
  mustRetainLock(): boolean
}
export function createReplayLifecycle<T extends ReplayLifecycleChild>(): ReplayLifecycle<T> {
  let interrupted = false
  let unconfirmed = false
  let owned: T | null = null
  const orphans: T[] = []
  // canStartScene 必须 false、mustRetainLock 必须 true、attach 必须拒绝（BUG-1204）。
  let stopping = 0
  let chain: Promise<void> = Promise.resolve()
  const enqueue = <R>(task: () => Promise<R>): Promise<R> => {
    const run = chain.then(task, task)
    chain = run.then(() => undefined, () => undefined)
    return run
  }
  const sameChild = (left: T | null, right: T): boolean => left === right
  return {
    get interrupted() { return interrupted },
    get unconfirmed() { return unconfirmed },
    active: () => owned,
    canStartScene: () => !interrupted && !unconfirmed && stopping === 0 && owned === null && orphans.length === 0,
    markInterrupted: () => { interrupted = true },
    markUnconfirmed: () => { unconfirmed = true },
    attach: (child) => {
      if (interrupted || unconfirmed || stopping > 0 || (owned !== null && !sameChild(owned, child))) {
        if (!orphans.includes(child) && !sameChild(owned, child)) orphans.push(child)
        return false
      }
      owned = child
      return true
    },
    stopOwned: (stop) => enqueue(async () => {
      stopping += 1
      try {
        const problems: string[] = []
        const current = owned
        if (current !== null) {
          const problem = await stop(current)
          if (problem !== null) {
            unconfirmed = true
            problems.push(problem)
          } else if (sameChild(owned, current)) {
            owned = null
          }
        }
        const pending = orphans.splice(0, orphans.length)
        for (const child of pending) {
          const problem = await stop(child)
          if (problem !== null) {
            unconfirmed = true
            orphans.push(child)
            problems.push(problem)
          }
        }
        return problems[0] ?? null
      } finally {
        stopping -= 1
      }
    }),
    mustRetainLock: () => owned !== null || orphans.length > 0 || unconfirmed || stopping > 0,
  }
}
