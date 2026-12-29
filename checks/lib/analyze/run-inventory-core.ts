// run-inventory-core.ts — 只读保留期视图的纯折算（不读盘、不删除）。
//
const DAY = 24 * 60 * 60 * 1000
export interface RunFileStat {
  size: number
  mtimeMs: number
}
export interface RunInventoryInput {
  slug: string
  bucket: string
  files: RunFileStat[]
}
export interface RunInventoryRow {
  slug: string
  bucket: string
  files: number
  bytes: number
  oldestMtimeMs: number | null
  newestMtimeMs: number | null
  ageDays: number | null
}
export interface RunInventorySummary {
  runs: RunInventoryRow[]
  totals: { runs: number, files: number, bytes: number }
  oldestMtimeMs: number | null
}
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
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${String(bytes)} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GiB`
}
export function formatAge(days: number | null): string {
  if (days === null || !Number.isFinite(days)) return '—'
  if (days <= 0) return '今天'
  if (days < 365) return `${String(days)} 天`
  return `${(days / 365).toFixed(1)} 年`
}
