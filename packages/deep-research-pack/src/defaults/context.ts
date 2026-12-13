/**
 * defaults/context — 项目研究默认的模型面文本（host-only；client 不 import 本文件）。
 *
 * 为什么不在共享 `research-defaults 折算件` 里写这段中文：共享件同时进 client bundle，
 * UI 面不得有中文硬编码（cjk-source 门禁）；这段文本只服务 `systemPrompt.context`（模型面），
 * 住 host 侧。`纯函数层` 只留 schema/纯折算/ASCII 命令码。
 *
 * 语义（issue 核心）：只列**已设置**字段；未列出的维度 = 自动 = Lead 自主判断，不是系统默认。
 */
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { safeWorkspaceFilePath } from '../method-library-io.ts'
import {
  DEFAULTS_FILE,
  emptyDefaults,
  resolveMethodDefaultState,
  type Authority, type DefaultsProblem, type DefaultsValue, type EffortBand,
  type OutputShape, type Recency, type SourceFamily,
  parseDefaults,
} from '../lib/workspace/research-defaults.ts'

/** 方法库文件名（与 manual / method-library-tool 同源）。 */
const LIBRARY_FILE = 'method-library.md'

const BAND_LABELS: Readonly<Record<EffortBand, string>> = {
  quick: '快答档', standard: '标准档', deep: '深度档',
}

const SHAPE_LABELS: Readonly<Record<OutputShape, string>> = {
  quick_answer: '快答',
  full_report: '完整报告',
  one_page_memo: '一页备忘',
  comparison_table: '对比表',
  timeline: '时间线',
  landscape_map: '全景地图',
}

const FAMILY_LABELS: Readonly<Record<SourceFamily, string>> = {
  official: '官方', web: '网络', academic: '学术',
  regulatory: '监管', practitioner: '从业', local: '本地',
}

const AUTHORITY_LABELS: Readonly<Record<Authority, string>> = {
  primary: '一手优先', secondary: '权威二手', any: '不限',
}

const RECENCY_LABELS: Readonly<Record<Recency, string>> = {
  '6m': '近 6 个月', '12m': '近 12 个月', '24m': '近 24 个月', 'as-of-capture': '以抓取时点',
}

/** prompt 段输入。 */
export interface DefaultsContextInput {
  readonly value: DefaultsValue
  readonly methodDefault: string | null
  readonly methodConflictNames?: readonly string[]
  readonly problems?: readonly DefaultsProblem[]
}

/**
 * 把已设置的项目默认渲染成一段短 prompt。无值且无方法默认 → 空串（不改变无配置场景的装配）。
 * @param input - 值 + 方法默认 + 解析问题。
 * @returns prompt 段文本（≤6 行）。
 */
export function defaultsContextText(input: DefaultsContextInput): string {
  const parts: string[] = []
  if (input.methodConflictNames !== undefined && input.methodConflictNames.length > 1) {
    parts.push(`方法: method-library.md 存在多个〔默认偏好〕冲突（${input.methodConflictNames.join(' / ')}），已跳过自动预选，请在 HITL1 向用户确认或整理方法库`)
  } else if (input.methodDefault !== null) {
    parts.push(`方法: 库默认「${input.methodDefault}」`)
  }
  if (input.value.effort !== undefined) parts.push(`深度: ${input.value.effort}（${BAND_LABELS[input.value.effort]}）`)
  if (input.value.output !== undefined) {
    const shape = input.value.output.shape
    const audience = input.value.output.audience
    const shapeText = shape === undefined ? '形态自动' : `${shape}（${SHAPE_LABELS[shape]}）`
    parts.push(`输出: ${shapeText}${audience === undefined ? '' : `；读者：${audience}`}`)
  }
  if (input.value.source !== undefined) {
    const { families, authority, recency } = input.value.source
    const familyText = families === undefined
      ? '家族自动'
      : families.map(family => `${family}（${FAMILY_LABELS[family]}）`).join(', ')
    const authorityText = authority === undefined ? '自动' : `${authority}（${AUTHORITY_LABELS[authority]}）`
    const recencyText = recency === undefined ? '自动' : `${recency}（${RECENCY_LABELS[recency]}）`
    parts.push(`来源: ${familyText}；权威: ${authorityText}；时效: ${recencyText}`)
  }
  const problems = input.problems ?? []
  if (parts.length === 0 && problems.length === 0) return ''

  const lines = ['## 本项目研究默认（用户设置，非硬约束）']
  if (parts.length > 0) lines.push(`- ${parts.join('；')}`)
  lines.push('- 这是立项起点：HITL1 三问仍照发，推荐项优先用已设置的值（保留英文键/读者名等设置值并标「项目默认」）；用户本次明确要求优先。')
  lines.push('- 未列出的维度（含语言/界面语言） = 自动：由你（Lead）按题型与证据判断，切勿写进带「项目默认」的选项 label，只在 description 分句注明语言。')
  lines.push('- 与题型冲突时按题型推荐并在卡上说明；偏离记 question.md §Decisions，protocol 批准后的偏离才写 protocol.deviations。')
  lines.push('- 项目 AGENTS.md 的指令优先于本默认；已批准 run 以 protocol.json 为准。')
  if (problems.length > 0) lines.push(`- （部分默认无效，已忽略：${problems.map(item => `${item.field}:${item.code}`).join('、')}）`)
  return lines.join('\n')
}

/** 一段 prompt 段 + 供 host 诊断的解析问题。 */
export interface DefaultsSection {
  readonly text: string
  readonly problems: readonly DefaultsProblem[]
  /** 读文件失败（非缺席）时的人类原因；调用方决定日志。 */
  readonly readError?: string
}

interface CachedSection {
  readonly cwd: string
  readonly fileStamp: string
  readonly libraryStamp: string
  readonly section: DefaultsSection
}

let cache: CachedSection | undefined

function stampOf(path: string): string {
  try {
    const info = lstatSync(path)
    return `${info.ino}:${info.ctimeMs}:${info.mtimeMs}:${info.size}:${info.isSymbolicLink() ? 1 : 0}`
  } catch {
    return 'missing'
  }
}

/**
 * 读 workspace 的两个文件并算出 prompt 段；文件缺席是合法空态。按 ino/ctime/mtime/size 缓存，
 * 避免每步 assembly 重复读盘。
 * @param cwd - 会话工作区绝对路径。
 * @returns 段文本 + 问题；不安全链接被拒绝；损坏 json 时仍保留有效单一方法库默认，多默认冲突显式报警不偷选（BUG-785）。
 */
export function defaultsSectionFor(cwd: string): DefaultsSection {
  const file = join(cwd, DEFAULTS_FILE)
  const library = join(cwd, LIBRARY_FILE)
  const fileStamp = stampOf(file)
  const libraryStamp = stampOf(library)
  if (cache !== undefined && cache.cwd === cwd && cache.fileStamp === fileStamp && cache.libraryStamp === libraryStamp) return cache.section

  let fileText: string | null = null
  let defaultsError: string | undefined
  let defaultsUnsafeOrIo = false
  try {
    const safeFilePath = safeWorkspaceFilePath(cwd, DEFAULTS_FILE, { createDir: false })
    if (existsSync(safeFilePath)) {
      fileText = readFileSync(safeFilePath, 'utf8')
    }
  } catch (error) {
    defaultsUnsafeOrIo = true
    const detail = error instanceof Error ? error.message : String(error)
    defaultsError = fileStamp.endsWith(':1') || detail.includes('symlink')
      ? `unsafe ${file}: ${detail}`
      : `read ${file}: ${detail}`
  }

  let libraryText: string | null = null
  let libraryReadError: string | undefined
  try {
    const safeLibraryPath = safeWorkspaceFilePath(cwd, LIBRARY_FILE, { createDir: false })
    libraryText = existsSync(safeLibraryPath) ? readFileSync(safeLibraryPath, 'utf8') : null
  } catch (error) {
    libraryText = null
    const detail = error instanceof Error ? error.message : String(error)
    libraryReadError = `read ${LIBRARY_FILE}: ${detail}`
  }

  const parsed = parseDefaults(fileText)
  const fatal = defaultsUnsafeOrIo || parsed.problems.some(item => item.code === 'parse' || item.code === 'shape' || item.code === 'schema')
  if (!defaultsUnsafeOrIo && fatal) defaultsError = `invalid ${DEFAULTS_FILE}`

  const methodState = resolveMethodDefaultState(libraryText)
  const conflictError = methodState.conflict
    ? `${LIBRARY_FILE} multiple defaults conflict (${methodState.methodDefaults.join(', ')})`
    : undefined

  const effectiveValue = fatal ? emptyDefaults() : parsed.value
  const effectiveProblems = defaultsUnsafeOrIo ? [] : parsed.problems
  const hasMethodSignal = (!methodState.conflict && methodState.methodDefault !== null) || methodState.conflict
  const shouldEmit = !fatal || hasMethodSignal

  const contextInput: DefaultsContextInput = {
    value: effectiveValue,
    methodDefault: methodState.conflict ? null : methodState.methodDefault,
    ...(methodState.conflict ? { methodConflictNames: methodState.methodDefaults } : {}),
    problems: effectiveProblems,
  }
  const text = shouldEmit ? defaultsContextText(contextInput) : ''

  const readErrors = [defaultsError, libraryReadError, conflictError].filter((item): item is string => item !== undefined)
  const section: DefaultsSection = {
    text,
    problems: effectiveProblems,
    ...(readErrors.length > 0 ? { readError: readErrors.join('; ') } : {}),
  }
  cache = { cwd, fileStamp, libraryStamp, section }
  return section
}

/** 测试/命令用：丢弃缓存（不参与运行时语义）。 */
export function resetDefaultsSectionCache(): void {
  cache = undefined
}
