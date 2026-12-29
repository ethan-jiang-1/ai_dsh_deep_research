#!/usr/bin/env node
// silent-zone-audit.ts —— 静默区播报零容忍审计（BUG-491 红谓词升格；CLI 壳 + zstd reader 注入）。
//
// 判据正本 = 研究手册 §交互纪律（两点之间静默自主——不问、不汇报进度、不等确认）；
// 判据核心 = checks/lib/gates/silent-zone-core.ts（静默区边界 / 豁免 / 断代口径全住那里，
// tests 消费同一核）；绑定会话 = scanWitnessLogs 的 boundSessions（bundle 不记会话 id）。
//
// 退出码（verdict 契约）：0 = PASS / PRE-CONTRACT / N-A；1 = RED（interactive 提问/要许可）或
// MAJOR（纯 narration 状态叙述——交付前同样必须为零，只是严重级可分辨；BUG-508 项目裁定）；
// 2 = 用法/前置错/UNATTESTED。
// `--require` = 不断代全判（契约纪元前的会话一并判——复检历史 / 红证复现用；同 verdict-audit 语义）。
// 默认断代 SILENT_ZONE_CONTRACT_DATE（2026-12-01）：此前的会话 PRE-CONTRACT 如实报告不计红。
//
// 用法：source tools/env.sh && node checks/run-gates/silent-zone-audit.ts <run-bundle-dir> [--sessions <dir>] [--require]
//       node checks/run-gates/silent-zone-audit.ts --latest [--require]
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditSilentZone, SILENT_ZONE_CONTRACT_DATE } from '../lib/gates/silent-zone-core.ts'
import { createSessionLogReader, resolveRunGateTarget } from '../lib/gates/run-gate-cli.ts'
import { isMain } from '../lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** 读一个会话日志文件（.jsonl 直读 / .jsonl.zstd 走 zstd CLI）。
 *  解压失败 stderr 报文件名后按空语料继续——语料缺失偏假红方向，但红必须带线索（fail-loud
 *  最低义务；与 node-gate 壳同款失败契约）；非 zstd 日志读失败同样按空语料继续。 */
const readLog = createSessionLogReader({
  gate: 'silent-zone-audit',
  onDecompressFailure: 'empty',
  onUnreadable: 'empty',
})

// ── CLI ──
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const requireAll = argv.includes('--require')
  // 前言（参数 / 会话根 / bundle 定位）正本 = lib/gates/run-gate-cli.ts；失败一律 exit 2。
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
        // turn 面收自不可信日志（`SilentZoneViolation.turn: unknown`）：只把数字原样播报，其余按「—」。
        const turn = typeof v.turn === 'number' ? v.turn : '—'
        return `    ${v.kind === 'interactive' ? 'RED' : 'MAJOR'} seq${v.seq ?? '—'} turn${turn} ${v.excerpt}`
      }).join('\n')
      : `    ${s.status} ${s.detail}`
    console.log(`  · ${s.sessionId}\n${tail}`)
  }
  console.log(`${label}: ${result.status} — ${result.detail}`)
  process.exit(result.status === 'RED' || result.status === 'MAJOR' ? 1 : result.status === 'UNATTESTED' ? 2 : 0)
}
