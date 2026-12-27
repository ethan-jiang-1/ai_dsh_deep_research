/**
 * Host 共享：bundle 的契约纪元 / 交付日与 readiness v3 内容绑定断代。
 *
 * 门 A（checks）与 present 守卫共用同一断代判据；v3 永不豁免，历史 v2 只按
 * `deliveryDate(bundleDir)`（交付文件 mtime，不由 run.md 的 `created` 控制）在契约日前放行。
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { maskMarkdownText } from '../lib/shared/markdown-mask.ts'

const toDateStr = (at: Date): string => at.toLocaleDateString('sv')
const mtimeDate = (p: string): string | null => (existsSync(p) ? toDateStr(statSync(p).mtime) : null)

/** 交付日：final.md mtime，回退 final/v1.md → question.md；全缺 = null（从严处理）。 */
export function deliveryDate(bundleDir: string): string | null {
  return (
    mtimeDate(join(bundleDir, 'final.md'))
    ?? mtimeDate(join(bundleDir, 'final', 'v1.md'))
    ?? mtimeDate(join(bundleDir, 'question.md'))
  )
}

/** 契约纪元（run.md 的 `contract:`，D28）：无 run.md → null（旧场走 mtime）；run.md 在场但
 *  无合法日期 → ''（视为新契约、交给门禁判红，不静默回退 mtime）。 */
export function contractEpochOf(bundleDir: string): string | null {
  const p = join(bundleDir, 'run.md')
  if (!existsSync(p)) return null
  return contractEpochFromText(readFileSync(p, 'utf8'))
}

/** 从 run.md 文本解析 `contract:`（无合法日期 = ''，无 run.md = null）。 */
export function contractEpochFromText(text: string | null | undefined): string | null {
  if (typeof text !== 'string') return null
  const m = /^\s*[-*]?\s*contract\s*[:：]\s*(\d{4}-\d{2}-\d{2})\b/m.exec(maskMarkdownText(text))
  return m?.[1] ?? ''
}

/** `schema` 键行（允许列表符/加粗/全角冒号；行的存在本身有意义，见 runSchemaOf）。 */
const SCHEMA_LINE_RE = /^\s*[-*]?\s*(?:\*\*)?schema(?:\*\*)?\s*[:：]\s*(.*?)\s*$/im

/** 契约版本（run.md 的 `schema:`）：无 run.md 或无本行 → null（旧形态，走日期断代）；
 *  **本行存在但值非法 → NaN**（交 schemaIssueOf 判红，绝不退化成旧形态）。 */
export function runSchemaOf(bundleDir: string): number | null {
  const p = join(bundleDir, 'run.md')
  if (!existsSync(p)) return null
  return runSchemaFromText(readFileSync(p, 'utf8'))
}

/** 从 run.md 文本解析 `schema:`（无本行 = null，非法 = NaN）。 */
export function runSchemaFromText(text: string | null | undefined): number | null {
  if (typeof text !== 'string') return null
  const m = SCHEMA_LINE_RE.exec(maskMarkdownText(text))
  if (m === null) return null
  const rawSchema = (m[1] ?? '').replace(/\s*#.*$/u, '').trim()
  return /^\d+$/u.test(rawSchema) ? Number(rawSchema) : Number.NaN
}

/** 立项日（run.md 的 `created:`，人读；schema 模式下替代 contract 承担日期展示）。 */
export function createdDateOf(bundleDir: string): string | null {
  const p = join(bundleDir, 'run.md')
  if (!existsSync(p)) return null
  const m = /^\s*[-*]?\s*created\s*[:：]\s*(\d{4}-\d{2}-\d{2})\b/m.exec(maskMarkdownText(readFileSync(p, 'utf8')))
  return m?.[1] ?? null
}

/** 契约纪元日期（人读 / 见证扫描下界）：**schema 在场就只认 `created`**——残留的旧 `contract`
 *  不能被用来把下界往回拨；旧形态（无 schema）才取 `contract`。无 run.md → null；run.md 在场但
 *  两者都非法 → ''（交门禁判红，不静默回退）。 */
export function epochDateOf(bundleDir: string): string | null {
  if (runSchemaOf(bundleDir) !== null) return createdDateOf(bundleDir) ?? ''
  return contractEpochOf(bundleDir)
}

/** 门 A 内容绑定契约日（2026-12-26 = M1.1 路径 β 落地日：`review/readiness.json` v3 绑定 `finalSha256`）。 */
export const READINESS_BINDING_CONTRACT_DATE = '2026-12-26'

/**
 * 历史 v2 `review/readiness.json` 内容绑定断代判定：
 * 只按 `deliveryDate(bundleDir)`（final.md mtime 族）对照 `READINESS_BINDING_CONTRACT_DATE`。
 * run.md 的 `created:` 可由 Lead 的通用写工具编辑，不能当豁免凭据；v3 声明永不调用本豁免。
 */
export function isPreReadinessBindingContract(bundleDir: string, asOf?: string | null): boolean {
  const date = typeof asOf === 'string' && asOf !== '' ? asOf : deliveryDate(bundleDir)
  return date !== null && date < READINESS_BINDING_CONTRACT_DATE
}
