/**
 * Host 工具：`research_calc`（零审批纯 TS 确定性计算器，无磁盘/网络/eval）。
 *
 * 覆盖真实大 run 中反复穿透 Critic 的五类硬算错：
 *   - `ratio`: 分子/分母 → 比例、百分比、`1/X`；
 *   - `share_sum`: 份额求和，百分比偏离 `[99%, 101%]` 或与 `expected_total` 偏离 >1% 自动告警；
 *   - `rank_threshold`: 排名阈值计数（如 `count(ranks <= 50)`，防 `Amy Wang #46` 判错）；
 *   - `date_delta`: 两日差值（天数/近似月/年）；
 *   - `text_stats`: 精确非空白字符、CJK 字数、词数、行数与 UTF-8 字节数。
 */
import type { Context } from '@deepseek-ai/cordis'
import { logHostTool, requireAuthorizedToolCaller } from '../tool-tx.ts'
import { loadResearchManualPresetIds } from '../research-presets.ts'
import { formatToolErrorReason, type DefineToolFn } from './shared.ts'

const CALC_ALLOWED_PRESETS: ReadonlySet<string> = loadResearchManualPresetIds()

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const COMPARATORS = new Set(['<=', '<', '>=', '>'])

interface ShareOut {
  readonly label: string
  readonly value: number
  readonly sharePct: number
}

interface CalcOutcome {
  readonly op: string
  readonly summary: string
  readonly warning?: string
  readonly ratio?: number
  readonly percent?: number
  readonly oneInX?: number
  readonly formatted?: string
  readonly sum?: number
  readonly deltaFromExpected?: number
  readonly shares?: ShareOut[]
  readonly total?: number
  readonly matchedCount?: number
  readonly matchedLabels?: string[]
  readonly excludedLabels?: string[]
  readonly days?: number
  readonly approxMonths?: number
  readonly approxYears?: number
  readonly fromIsBeforeTo?: boolean
  readonly nonWhitespaceChars?: number
  readonly cjkChars?: number
  readonly wordCount?: number
  readonly lineCount?: number
  readonly utf8Bytes?: number
}

const CALC_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    op: { type: 'string', required: true },
    summary: { type: 'string', required: true },
    warning: { type: 'string' },
    ratio: { type: 'number' },
    percent: { type: 'number' },
    oneInX: { type: 'number' },
    formatted: { type: 'string' },
    sum: { type: 'number' },
    deltaFromExpected: { type: 'number' },
    shares: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          label: { type: 'string', required: true },
          value: { type: 'number', required: true },
          sharePct: { type: 'number', required: true },
        },
      },
    },
    total: { type: 'number' },
    matchedCount: { type: 'number' },
    matchedLabels: { type: 'array', items: { type: 'string' } },
    excludedLabels: { type: 'array', items: { type: 'string' } },
    days: { type: 'number' },
    approxMonths: { type: 'number' },
    approxYears: { type: 'number' },
    fromIsBeforeTo: { type: 'boolean' },
    nonWhitespaceChars: { type: 'number' },
    cjkChars: { type: 'number' },
    wordCount: { type: 'number' },
    lineCount: { type: 'number' },
    utf8Bytes: { type: 'number' },
  },
} as const

function requireFiniteNumber(raw: number | undefined, field: string): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    throw new Error(`[CALC_INVALID_ARGS] ${field} 必须是有限数字`)
  }
  return raw
}

function parseUtcDate(raw: string, field: string): number {
  const match = ISO_DATE_RE.exec(raw.trim())
  if (match === null) throw new Error(`[CALC_INVALID_ARGS] ${field} 必须是 YYYY-MM-DD（实际 ${raw}）`)
  const y = Number(match[1])
  const m = Number(match[2])
  const d = Number(match[3])
  const ms = Date.UTC(y, m - 1, d)
  const check = new Date(ms)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    throw new Error(`[CALC_INVALID_ARGS] ${field} 不是合法日历日期：${raw}`)
  }
  return ms
}

function localTodayIso(): string {
  const now = new Date()
  const y = String(now.getFullYear())
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  const rounded = Math.round(value * factor) / factor
  if (!Number.isFinite(rounded)) {
    throw new Error(`[CALC_OVERFLOW] 计算结果溢出或非有限数值：${String(value)}`)
  }
  return Object.is(rounded, -0) ? 0 : rounded
}

/** 注册零审批确定性计算工具 `research_calc`。 */
export function registerCalcTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'research_calc',
    description:
      '零审批纯 TS 确定性计算器（无磁盘/网络/shell）：支持 ratio（比值/百分比/1:X）、'
      + 'share_sum（份额求和与 99%–101% 偏离告警）、rank_threshold（排名阈值计数）、'
      + 'date_delta（日期差）、text_stats（字数/词数/行数/字节数）。写关键数字前先调用核实。',
    parameters: {
      op: {
        type: 'string',
        required: true,
        enum: ['ratio', 'share_sum', 'rank_threshold', 'date_delta', 'text_stats'],
        description: '计算类型',
      },
      numerator: { type: 'number', description: 'ratio: 分子' },
      denominator: { type: 'number', description: 'ratio: 分母（非 0）' },
      items: {
        type: 'array',
        description: 'share_sum: [{label, value}]；rank_threshold: [{label, rank}]',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            label: { type: 'string', required: true },
            value: { type: 'number' },
            rank: { type: 'number' },
          },
        },
      },
      values_are_percent: { type: 'boolean', description: 'share_sum: 输入 value 是否已是百分数（默认 false）' },
      expected_total: { type: 'number', description: 'share_sum: 预期总计（百分比模式默认 100）' },
      threshold: { type: 'number', description: 'rank_threshold: 排名阈值' },
      comparator: {
        type: 'string',
        enum: ['<=', '<', '>=', '>'],
        description: 'rank_threshold: 比较符（默认 <=）',
      },
      from: { type: 'string', description: 'date_delta: 起始日 YYYY-MM-DD' },
      to: { type: 'string', description: 'date_delta: 截止日 YYYY-MM-DD（省略则取本地今日）' },
      text: { type: 'string', description: 'text_stats: 待统计文本' },
    },
    output: {
      schema: CALC_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: value.warning === undefined ? value.summary : `${value.summary} | 告警: ${value.warning}`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<CalcOutcome> {
      try {
        requireAuthorizedToolCaller(ctx, exec, {
          allowedPresets: CALC_ALLOWED_PRESETS,
          codePrefix: 'CALC',
          toolName: 'research_calc',
          unauthorizedMessage: '[CALC_UNAUTHORIZED_PRESET] research_calc 仅限研究角色与 research-worker 调用',
        })
        const op: string = args.op
        if (op === 'ratio') {
          const num = requireFiniteNumber(args.numerator, 'numerator')
          const den = requireFiniteNumber(args.denominator, 'denominator')
          if (den === 0) throw new Error('[CALC_DIV_ZERO] denominator 不能为 0')
          const ratio = roundTo(num / den, 6)
          const percent = roundTo((num / den) * 100, 2)
          const oneInX = num === 0 ? 0 : roundTo(den / num, 2)
          const formatted = num === 0 ? `${percent}%` : `${percent}% (1/${oneInX})`
          return Promise.resolve({
            op,
            ratio,
            percent,
            ...(num === 0 ? {} : { oneInX }),
            formatted,
            summary: `${num} / ${den} = ${formatted}`,
          })
        }
        if (op === 'share_sum') {
          const items = args.items ?? []
          if (items.length === 0) throw new Error('[CALC_INVALID_ARGS] share_sum 必须提供非空 items')
          const numericItems = items.map((item, idx) => ({
            label: item.label.trim() || `item-${idx + 1}`,
            value: requireFiniteNumber(item.value, `items[${idx}].value`),
          }))
          const sum = roundTo(numericItems.reduce((acc, item) => acc + item.value, 0), 4)
          const isPercent = args.values_are_percent === true
          const expected = args.expected_total !== undefined
            ? requireFiniteNumber(args.expected_total, 'expected_total')
            : (isPercent ? 100 : sum)
          const delta = roundTo(sum - expected, 4)
          const shares: ShareOut[] = numericItems.map(item => ({
            label: item.label,
            value: item.value,
            sharePct: sum === 0 ? 0 : roundTo((item.value / sum) * 100, 2),
          }))
          let warning: string | undefined
          if (args.expected_total !== undefined) {
            const unit = isPercent ? '%' : ''
            if (expected === 0) {
              if (Math.abs(delta) > 0.01) {
                warning = `合计 ${sum}${unit} 与预期总计 ${expected}${unit} 偏离 ${delta >= 0 ? '+' : ''}${delta}${unit}`
              }
            } else if (Math.abs(delta / expected) > 0.01) {
              const pctOff = roundTo((delta / expected) * 100, 2)
              warning = `合计 ${sum}${unit} 与预期总计 ${expected}${unit} 偏离 ${pctOff >= 0 ? '+' : ''}${pctOff}%（超过 1%）`
            }
          } else if (isPercent && (sum < 99 || sum > 101)) {
            warning = `百分比之和 ${sum}% 偏离 [99%, 101%]（差值 ${delta >= 0 ? '+' : ''}${delta}%），请核查遗漏项/重复相加或四舍五入`
          }
          return Promise.resolve({
            op,
            sum,
            deltaFromExpected: delta,
            shares,
            ...(warning === undefined ? {} : { warning }),
            summary: `share_sum=${sum}（${numericItems.length} 项，较预期 ${expected} 差 ${delta >= 0 ? '+' : ''}${delta}）`,
          })
        }
        if (op === 'rank_threshold') {
          const items = args.items ?? []
          if (items.length === 0) throw new Error('[CALC_INVALID_ARGS] rank_threshold 必须提供非空 items')
          const threshold = requireFiniteNumber(args.threshold, 'threshold')
          const comparator = args.comparator ?? '<='
          if (!COMPARATORS.has(comparator)) {
            throw new Error(`[CALC_INVALID_ARGS] 非法 comparator：${comparator}`)
          }
          const matchedLabels: string[] = []
          const excludedLabels: string[] = []
          for (const [idx, item] of items.entries()) {
            const rank = requireFiniteNumber(item.rank, `items[${idx}].rank`)
            const label = item.label.trim() || `item-${idx + 1}`
            const hit = comparator === '<=' ? rank <= threshold
              : comparator === '<' ? rank < threshold
                : comparator === '>=' ? rank >= threshold
                  : rank > threshold
            if (hit) matchedLabels.push(`${label} (#${rank})`)
            else excludedLabels.push(`${label} (#${rank})`)
          }
          return Promise.resolve({
            op,
            total: items.length,
            matchedCount: matchedLabels.length,
            matchedLabels,
            excludedLabels,
            summary: `rank ${comparator} ${threshold}: 命中 ${matchedLabels.length}/${items.length}`,
          })
        }
        if (op === 'date_delta') {
          if (typeof args.from !== 'string' || args.from.trim() === '') {
            throw new Error('[CALC_INVALID_ARGS] date_delta 必填 from (YYYY-MM-DD)')
          }
          const toStr = args.to !== undefined && args.to.trim() !== '' ? args.to.trim() : localTodayIso()
          const fromMs = parseUtcDate(args.from, 'from')
          const toMs = parseUtcDate(toStr, 'to')
          const days = Math.round((toMs - fromMs) / 86_400_000)
          const approxMonths = roundTo(days / 30.4375, 2)
          const approxYears = roundTo(days / 365.25, 2)
          return Promise.resolve({
            op,
            days,
            approxMonths,
            approxYears,
            fromIsBeforeTo: days > 0,
            summary: `${args.from.trim()} → ${toStr}: ${days} 天（约 ${approxMonths} 月 / ${approxYears} 年）`,
          })
        }
        if (op === 'text_stats') {
          const text = args.text ?? ''
          const nonWhitespaceChars = text.replace(/\s/g, '').length
          const cjkChars = (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g) ?? []).length
          const wordCount = text.trim() === '' ? 0 : text.trim().split(/\s+/).length
          const lineCount = text === '' ? 0 : text.split('\n').length
          const utf8Bytes = Buffer.byteLength(text, 'utf8')
          return Promise.resolve({
            op,
            nonWhitespaceChars,
            cjkChars,
            wordCount,
            lineCount,
            utf8Bytes,
            summary: `非空白字符=${nonWhitespaceChars}, CJK=${cjkChars}, 词=${wordCount}, 行=${lineCount}, 字节=${utf8Bytes}`,
          })
        }
        throw new Error(`[CALC_INVALID_ARGS] 不支持的 op：${op}`)
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=research_calc_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Deterministic research calculator', kind: 'other' }),
  }))
}
