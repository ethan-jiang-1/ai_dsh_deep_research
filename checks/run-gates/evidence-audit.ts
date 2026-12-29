#!/usr/bin/env node
// evidence-audit —— run bundle 证据溯源审计（keyless：纯 fs + zstd CLI；防伪造链接/转写幻觉/
//      路径，2026-10-16 BUG-029 类别②）；URL 形态含 %XX 编码 / 协议相对 `//host` / 裸域名
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditBundle } from '../lib/gates/evidence-audit-core.ts'
import { createSessionLogReader, resolveRunGateTarget } from '../lib/gates/run-gate-cli.ts'
import { SafeWriteError, safeWriteFile } from '../lib/shared/safe-write.ts'
import { isMain } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readLog = createSessionLogReader({ gate: 'evidence-audit', onDecompressFailure: 'skip' })
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const noWrite = !argv.includes('--write') || argv.includes('--no-write')
  const { bundleDir, sessionsRoot } = await resolveRunGateTarget({
    gate: 'evidence-audit',
    root: ROOT,
    argv,
    usage: '<run-bundle-dir> [--sessions <dir>] [--write]',
    buckets: ['root', 'archive', 'abandoned'],
    homeMismatchNote: '；本脚本不自作主张换 home（实测会审到别的 home 的会话，结论不可比）',
  })
  const { stats, report, criticalCount } = auditBundle(bundleDir, sessionsRoot, { readLog })
  if (!noWrite) {
    try { safeWriteFile(bundleDir, join(bundleDir, 'audit.md'), report) } catch (error) {
      console.error(`evidence-audit: REFUSE 写 audit.md——${error instanceof SafeWriteError ? error.message : String(error)}`)
      process.exit(1)
    }
  }
  console.log(`evidence-audit: ${stats.evidence} 份证据 · URL 溯源 ${stats.urlOk}/${stats.urlTotal} · `
    + `source_url 真抓过 ${stats.srcFetched}（未抓 ${stats.srcNeverFetched}）· `
    + `摘录回溯 ${stats.quoteOk}/${stats.quoteTotal}（复合 ${stats.quoteComposite} / 不符 ${stats.quoteBad}）· `
    + `final 链 ${stats.finalRefs - stats.finalBroken}/${stats.finalRefs}`)
  console.log(`  发现：CRITICAL ${stats.critical} · MAJOR ${stats.major} · INFO ${stats.info} —— ${noWrite ? '报告未写（默认只读；--write 才落盘）' : `报告已写 ${join(bundleDir, 'audit.md')}`}`)
  process.exit(criticalCount === 0 ? 0 : 1)
}
