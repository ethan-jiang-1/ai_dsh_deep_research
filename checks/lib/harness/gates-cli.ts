// gates-cli.ts — gates.e2e 的 CLI 输入归一与有界并发（BUG-195 / BUG-203 类级）。
//
function positiveInt(raw: string): number {
  if (!/^\d+$/.test(raw)) throw new Error(`--jobs 需要正整数（收到 ${JSON.stringify(raw)}）`)
  const value = Number(raw)
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`--jobs 需要正整数（收到 ${JSON.stringify(raw)}）`)
  }
  return value
}
function csvValue(flag: string, raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === '' || raw.startsWith('-')) {
    throw new Error(`${flag} 需要非空列表（收到 ${raw === undefined ? '缺值' : JSON.stringify(raw)}）`)
  }
  const items = raw.split(',').map(item => item.trim())
  if (items.some(item => item === '')) throw new Error(`${flag} 含空项（收到 ${JSON.stringify(raw)}）`)
  return items
}
export function parseE2eArgs(argv: string[], fallbackJobs: number) {
  const cases: string[] = []
  const gates: string[] = []
  let jobs = fallbackJobs
  let help = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg: string = argv[i] ?? ''
    if (arg === '--help' || arg === '-h') {
      help = true
      continue
    }
    if (arg === '--case' || arg.startsWith('--case=')) {
      cases.push(...csvValue('--case', arg === '--case' ? argv[++i] : arg.slice('--case='.length)))
      continue
    }
    if (arg === '--gate' || arg.startsWith('--gate=')) {
      gates.push(...csvValue('--gate', arg === '--gate' ? argv[++i] : arg.slice('--gate='.length)))
      continue
    }
    if (arg === '--jobs' || arg.startsWith('--jobs=')) {
      const raw: string | undefined = arg === '--jobs' ? argv[++i] : arg.slice('--jobs='.length)
      if (raw === undefined || raw.trim() === '' || raw.startsWith('-')) {
        throw new Error(`--jobs 需要正整数（收到 ${raw === undefined ? '缺值' : JSON.stringify(raw)}）`)
      }
      jobs = positiveInt(raw)
      continue
    }
    if (arg.startsWith('-')) throw new Error(`未知参数 ${arg}（白名单：--case / --gate / --jobs / --help）`)
    throw new Error(`不接受位置参数 ${JSON.stringify(arg)}（白名单：--case / --gate / --jobs / --help）`)
  }
  return { cases, gates, jobs, help }
}
export function parseJobsArg(argv: string[], fallback: number): number {
  return parseE2eArgs(argv, fallback).jobs
}
export async function boundedMap<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => R | Promise<R>): Promise<R[]> {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new RangeError(`并发上限必须是正整数（收到 ${String(limit)}）`)
  }
  const results: R[] = Array.from({ length: items.length })
  const pending = items.entries()
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const step = pending.next()
      if (step.done) return
      const [index, item] = step.value
      results[index] = await fn(item, index)
    }
  })
  await Promise.all(workers)
  return results
}
