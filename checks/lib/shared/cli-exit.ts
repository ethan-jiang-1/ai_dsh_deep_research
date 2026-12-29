// cli-exit.ts — CLI 退出码契约的唯一实现（正本 = checks/AGENTS.md「verdict 契约」）。
//
// 调用方把「没跑」记成「失败」（BUG-213）；run-lane 一条都没跑（全 SKIP）仍 exit 0，证据命令被
// 误读为通过（BUG-218）。契约在文档里已有，缺的是**唯一出口**：判定留在各入口，常量与汇总在这里。
export const EXIT = Object.freeze({ PASS: 0, FAIL: 1, NOT_RUN: 2 })
export interface LaneVerdictCounts {
  pass: number
  fail: number
  skip: number
}
export function usageError(message: string): never {
  console.error(message)
  return process.exit(EXIT.NOT_RUN)
}
export function verdictOf({ pass, fail, skip }: LaneVerdictCounts): number {
  if (fail > 0) return EXIT.FAIL
  if (pass === 0 && skip > 0) return EXIT.NOT_RUN
  return EXIT.PASS
}
