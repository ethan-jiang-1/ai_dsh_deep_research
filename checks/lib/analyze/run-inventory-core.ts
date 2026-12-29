// run-inventory-core.ts — 只读保留期视图的纯折算（不读盘、不删除）。
//
// 为什么存在：run bundle 是用户数据，没有自动 GC；用户需要先看见「有多少、多大、最老多久」
// 才能决定删哪些。本模块只算，不做删除——删除始终是用户显式动作。
const DAY = 24 * 60 * 60 * 1000

/** 单个 bundle 文件的规模事实（消费方从 fs.stat 取）。 */
export interface RunFileStat {
  size: number
  mtimeMs: number
}

/** 一场 run bundle 的输入事实。 */
export interface RunInventoryInput {
  slug: string
  bucket: string
  files: RunFileStat[]
}

/** 一场 run bundle 的折算结果（`ageDays` / `*MtimeMs` 为 null = 无文件可判）。 */
export interface RunInventoryRow {
  slug: string
  bucket: string
  files: number
  bytes: number
  oldestMtimeMs: number | null
  newestMtimeMs: number | null
  ageDays: number | null
}

/** 汇总结果（`oldestMtimeMs` = 跨 run 最老；null = 没有任何文件）。 */
export interface RunInventorySummary {
  runs: RunInventoryRow[]
  totals: { runs: number, files: number, bytes: number }
  oldestMtimeMs: number | null
}

/**
 * 折算一组 run bundle 的规模与年龄。
 * @param input `now` = 折算基准时刻（ms），缺省取当前时刻
 */
export function summarizeRuns({ now = Date.now(), runs }: { now?: number, runs: RunInventoryInput[] }): RunInventorySummary {
  const out: RunInventoryRow[] = runs.map((run) => {
    const files: RunFileStat[] = Array.isArray(run.files) ? run.files : []
    const bytes = files.reduce((sum, file) => sum + (Number.isFinite(file.size) ? file.size : 0), 0)
    const times: number[] = files.map(file => file.mtimeMs).filter(value => Number.isFinite(value))
    const oldest = times.length === 0 ? null : Math.min(...times)
    const newest = times.length === 0 ? null : Math.max(...times)
    return {
      slug: run.slug,
      bucket: run.bucket,
      files: files.length,
      bytes,
      oldestMtimeMs: oldest,
      newestMtimeMs: newest,
      ageDays: oldest === null ? null : Math.max(0, Math.floor((now - oldest) / DAY)),
    }
  })
  out.sort((a, b) => (a.oldestMtimeMs ?? Infinity) - (b.oldestMtimeMs ?? Infinity) || a.slug.localeCompare(b.slug))
  const totals = {
    runs: out.length,
    files: out.reduce((sum, run) => sum + run.files, 0),
    bytes: out.reduce((sum, run) => sum + run.bytes, 0),
  }
  const oldestMtimeMs = out.reduce((min, run) => (run.oldestMtimeMs === null ? min : Math.min(min, run.oldestMtimeMs)), Infinity)
  return { runs: out, totals, oldestMtimeMs: Number.isFinite(oldestMtimeMs) ? oldestMtimeMs : null }
}

/** 人类可读字节（1024 进制，一位小数；B 不带小数）。 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`
}

/** 年龄（天）；null = 未知。 */
export function formatAge(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return '—'
  if (days <= 0) return '今天'
  if (days < 365) return `${String(days)} 天`
  return `${(days / 365).toFixed(1)} 年`
}
