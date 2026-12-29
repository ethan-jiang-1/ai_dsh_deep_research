// zstd-read.ts — 会话日志 zstd 文本解压的**唯一调用段**（keyless；子进程，故只许 shells 用）。
//
import { spawnSync } from 'node:child_process'
export type ZstdReadResult = { ok: true; text: string } | { ok: false; text: null }
export function readZstdText(path: string): ZstdReadResult {
  const r = spawnSync('zstd', ['-dc', path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) return { ok: false, text: null }
  return { ok: true, text: r.stdout }
}
