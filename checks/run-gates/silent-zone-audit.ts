#!/usr/bin/env node
// silent-zone-audit.ts —— 静默区播报零容忍审计（BUG-491 红谓词升格；CLI 壳 + zstd reader 注入）。
// MAJOR（纯 narration 状态叙述——交付前同样必须为零，只是严重级可分辨；BUG-508 项目裁定）；
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditSilentZone, SILENT_ZONE_CONTRACT_DATE } from '../lib/gates/silent-zone-core.ts'
import { createSessionLogReader, resolveRunGateTarget } from '../lib/gates/run-gate-cli.ts'
import { isMain } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const readLog = createSessionLogReader({
  gate: 'silent-zone-audit',
  onDecompressFailure: 'empty',
  onUnreadable: 'empty',
})
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const requireAll = argv.includes('--require')
  const { bundleDir, sessionsRoot } = await resolveRunGateTarget({
    gate: 'silent-zone-audit',
    root: ROOT,
    argv,
    usage: '<run-bundle-dir> | --latest [--sessions <dir>] [--require]',
    buckets: ['root', 'archive'],
    knownFlags: ['--latest', '--require'],
  })
  const result = auditSilentZone(sessionsRoot, basename(bundleDir), {
    readLog,
    contract: requireAll ? null : SILENT_ZONE_CONTRACT_DATE,
  })
  const label = `silent-zone-audit — ${basename(bundleDir)}${requireAll ? '（--require 不断代全判）' : ''}`
  for (const s of result.sessions) {
    const tail = s.violations.length > 0
      ? s.violations.map((v) => {
        const turn = typeof v.turn === 'number' ? v.turn : '—'
        return `    ${v.kind === 'interactive' ? 'RED' : 'MAJOR'} seq${v.seq ?? '—'} turn${turn} ${v.excerpt}`
      }).join('\n')
      : `    ${s.status} ${s.detail}`
    console.log(`  · ${s.sessionId}\n${tail}`)
  }
  console.log(`${label}: ${result.status} — ${result.detail}`)
  process.exit(result.status === 'RED' || result.status === 'MAJOR' ? 1 : result.status === 'UNATTESTED' ? 2 : 0)
}
