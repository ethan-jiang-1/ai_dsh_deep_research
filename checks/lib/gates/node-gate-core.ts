// node-gate-core.ts — bundle-level gate aggregation (the only export is gateBundle).
// Gate implementations live in cohesive keyless modules; consumers import those directly.
import { basename, dirname } from 'node:path'
import { deliveryGate } from './node-gate-delivery-gate.ts'
import { emptyOnUnreadableLogReader, hitlAskGate, hitl2RowGate, presentGate, scanWitnessLogs } from '../shared/node-gate-session-gates.ts'
import { findingsGate, headingGate, leadsGate, topicsGate, versionGate } from './node-gate-run-gates.ts'
import { planGate } from './plan-gate.ts'
import { readerGate } from './node-gate-reader-gate.ts'
import { epochDateOf } from './schema-scan-core.ts'
interface GateBundleOptions {
  readLog?: (path: string) => string | null
  hitlDate?: string | null
  leadsDate?: string | null
  findingsDate?: string | null
  topicsDate?: string | null
  planDate?: string | null
  versionDate?: string | null
  headingDate?: string | null
  auditDate?: string | null
  readerDate?: string | null
  requireReview?: boolean
}
export function gateBundle(bundleDir: string, sessionsRoot: string, opts: GateBundleOptions = {}) {
  const readLog = opts.readLog ?? emptyOnUnreadableLogReader
  const epoch = epochDateOf(bundleDir)
  // BUG-897：workspaceRoot = bundle 的工作区根（archive/_abandoned 上退一级）；witness 绑定按 (cwd, slug)。
  const parent = dirname(bundleDir)
  const parentBase = basename(parent)
  const workspaceRoot = parentBase === 'archive' || parentBase === '_abandoned' ? dirname(parent) : parent
  const witness = scanWitnessLogs(sessionsRoot, basename(bundleDir), { readLog, contract: epoch === '' || epoch === null ? null : epoch, workspaceRoot })
  const { gate: hitl2Row, rows: hitl2Rows } = hitl2RowGate(bundleDir, sessionsRoot, readLog, witness)
  const present = presentGate(bundleDir, sessionsRoot, hitl2Rows, readLog, witness)
  const gates = {
    hitlAsk: hitlAskGate(bundleDir, sessionsRoot, opts.hitlDate, readLog),
    hitl2Row,
    present,
    leads: leadsGate(bundleDir, opts.leadsDate),
    findings: findingsGate(bundleDir, opts.findingsDate),
    topics: topicsGate(bundleDir, opts.topicsDate),
    plan: planGate(bundleDir, opts.planDate),
    version: versionGate(bundleDir, opts.versionDate),
    degeneration: headingGate(bundleDir, opts.headingDate),
    delivery: deliveryGate(bundleDir, opts.auditDate, { requireReview: opts.requireReview !== false }),
    reader: readerGate(bundleDir, { asOf: opts.readerDate }),
  }
  const all = [gates.hitlAsk, hitl2Row, present, gates.leads, gates.findings, gates.topics, gates.plan, gates.version, gates.degeneration, gates.delivery, gates.reader]
  const red = all.some(gate => gate.status === 'RED')
  const unattested = all.some(gate => gate.status === 'UNATTESTED')
  return { gates, red, unattested }
}
