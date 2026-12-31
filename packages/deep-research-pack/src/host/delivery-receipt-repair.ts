/**
 * Host 共享：交付回执（delivered.json）已知旧形的修复。
 *
 * 唯一允许的形：回执存在、可解析，但 `present.path` 不在终稿族；用 `present.version` /
 * `final.version` 对照盘上实际存在的 `final/vN.md`，只把 path 归一后重走原解码器。
 * 不创建回执、不改 gate / acceptedAt / version。用户从红错面点「修回执」或 Lead 调
 * `repair_delivered_receipt` 时都走这一核。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { ensureSafeBundleSubdir, resolveBundleTarget } from './bundle-target.ts'
import { decodeDeliveredReceipt, finalVersionOf, repairDeliveredReceipt } from '../lib/run/bundle.ts'
import { parseStrictJson } from '../lib/shared/json-strict.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../method-library-io.ts'
import { registerOptionalCommand } from './optional-command.ts'
import { logHostTool } from './tool-tx.ts'

export interface BundleReceiptRepairOutcome {
  readonly kind: 'repaired' | 'already-valid' | 'unrepairable'
  readonly bundle: string
  readonly detail?: string
  readonly from?: string
  readonly to?: string
  readonly version?: number
}

const argTextOf = (raw: string): string | undefined => {
  const trimmed = raw.trim().replace(/^["']|["']$/g, '')
  return trimmed === '' ? undefined : trimmed
}

/**
 * 从 cwd 内执行一次窄修复（不经过模型工具，供 host command / Lead 窄工具共用）。
 * @param cwd - 会话工作区根。
 * @param bundleArg - `drt_<slug>` 或 `archive/drt_<slug>`；缺省交给 resolveBundleTarget 的唯一推断。
 */
export function repairBundleDeliveryReceipt(cwd: string, bundleArg?: string): BundleReceiptRepairOutcome {
  const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, bundleArg, 'RR')
  const bundleDir = bundleRelPrefix !== '' ? bundleRelPrefix.replace(/\/$/, '') : basename(bundleAbs)
  const receiptAbs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}delivered.json`, { createDir: false })
  if (!existsSync(receiptAbs)) {
    return { kind: 'unrepairable', bundle: bundleLabel, detail: 'delivered.json is absent' }
  }
  const text = readFileSync(receiptAbs, 'utf8')
  const finalDirAbs = ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RR_INVALID_FINAL_DIR', false)
  const finalVersions = existsSync(finalDirAbs)
    ? readdirSync(finalDirAbs, { withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => finalVersionOf(entry.name))
      .filter((version): version is number => version !== null)
    : []
  const repaired = repairDeliveredReceipt({ text, bundleDir, finalVersions })
  if (repaired.kind === 'already-valid') return { kind: 'already-valid', bundle: bundleLabel }
  if (repaired.kind === 'unrepairable') return { kind: 'unrepairable', bundle: bundleLabel, detail: repaired.detail }

  if (readFileSync(receiptAbs, 'utf8') !== text) {
    return { kind: 'unrepairable', bundle: bundleLabel, detail: 'delivered.json changed during repair; retry' }
  }
  writeWorkspaceFileAtomic(cwd, `${bundleRelPrefix}delivered.json`, repaired.text, { createDir: false })
  const rereadParsed = parseStrictJson(readFileSync(receiptAbs, 'utf8'))
  const rereadOk = rereadParsed.ok && decodeDeliveredReceipt(rereadParsed.value).ok
  if (!rereadOk) {
    // 验证失败就回滚到 pre-image，避免「报错了但盘已被改」；回滚失败不掩盖原错误。
    try {
      writeWorkspaceFileAtomic(cwd, `${bundleRelPrefix}delivered.json`, text, { createDir: false })
    } catch { /* @silent-catch: 回滚失败不掩盖原校验错误 */ }
    throw new Error(`[RR_WRITE_UNVERIFIED] 已写入修复后的 delivered.json，但重新读取验证未通过${rereadParsed.ok ? '' : `（${rereadParsed.detail}）`}`)
  }
  return {
    kind: 'repaired',
    bundle: bundleLabel,
    from: repaired.from,
    to: repaired.to,
    version: repaired.version,
  }
}

/**
 * 注册 Host `/research-repair-receipt` 命令：让红错面上的「修回执」按钮经
 * `remote.commands.execute` 走到同一修复核。返回文本是 JSON（客户端解析后本地化显示）。
 */
export function registerDeliveryReceiptRepairCommand(ctx: Context): void {
  registerOptionalCommand(ctx, {
    name: 'research-repair-receipt',
    description: 'Repair a malformed delivery receipt (normalizes present.path only)',
    input: { hint: '<drt_slug | archive/drt_slug>' },
    handler: (invocation) => {
      const cwd = invocation.agent?.session?.header?.cwd
      if (typeof cwd !== 'string' || cwd.trim() === '') {
        return { kind: 'error', text: JSON.stringify({ kind: 'unrepairable', bundle: '', detail: 'no session cwd' }) }
      }
      try {
        const outcome = repairBundleDeliveryReceipt(cwd, argTextOf(invocation.rawInput))
        logHostTool(ctx, 'research-tools', outcome.kind === 'repaired' ? 'info' : 'warn',
          `event=repair_receipt_${outcome.kind} bundle=${outcome.bundle}${outcome.to === undefined ? '' : ` to=${outcome.to}`}`)
        return { kind: outcome.kind === 'unrepairable' ? 'error' : 'success', text: JSON.stringify(outcome) }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        logHostTool(ctx, 'research-tools', 'warn', `event=repair_receipt_error reason=${detail.slice(0, 200)}`)
        return { kind: 'error', text: JSON.stringify({ kind: 'unrepairable', bundle: '', detail }) }
      }
    },
  }, 'deep-research-pack: /research-repair-receipt command')
}
