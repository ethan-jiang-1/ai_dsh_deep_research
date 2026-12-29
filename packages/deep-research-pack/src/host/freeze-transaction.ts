/**
 * freeze-transaction.ts — bundle_freeze_delivery 的成组写入编排。
 *
 * 先全部写临时件，全部成功后才逐个 rename 到目标；任一 rename 失败就回滚已提交目标并清掉
 * 全部临时件（目标在预检时确认不存在）。返回/抛错不依赖具体文件系统，便于故障注入测试。
 */

export interface FreezeTransactionFile {
  readonly targetRel: string
  readonly tempRel: string
  readonly content: string
}

export interface FreezeTransactionOps {
  writeTemp(tempRel: string, content: string): void
  rename(tempRel: string, targetRel: string): void
  remove(rel: string): void
}

export function commitFrozenFiles(
  files: readonly FreezeTransactionFile[],
  ops: FreezeTransactionOps,
): void {
  const staged: string[] = []
  const committed: string[] = []
  try {
    for (const file of files) {
      staged.push(file.tempRel)
      ops.writeTemp(file.tempRel, file.content)
    }
    for (const file of files) {
      ops.rename(file.tempRel, file.targetRel)
      committed.push(file.targetRel)
    }
  } catch (error) {
    for (const target of committed.reverse()) {
      try { ops.remove(target) } catch { /* @silent-catch: rollback cleanup must not mask the primary write error */ }
    }
    for (const temp of staged) {
      try { ops.remove(temp) } catch { /* @silent-catch: rollback cleanup must not mask the primary write error */ }
    }
    throw error
  }
}
