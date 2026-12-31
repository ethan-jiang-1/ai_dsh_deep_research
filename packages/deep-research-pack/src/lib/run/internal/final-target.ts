/**
 * final-target.ts —— 「终稿」观察面的纯折算（keyless 单测；组件只画）。
 *
 * 三件事，全部 fail-soft（畸形输入 → null，永不 throw）：
 *   ① 交付信号：journal 事件流 → 最后一条**指向终稿**的 `present` 交付（`deliverables/presented`）；
 *   ② 地址判定：`dsh-resource://file/session/<sid>/<path>` → 会话与路径，且路径整段是
 *      run bundle 的终稿（根 / archive/ / _abandoned/ 三位置）；
 *   ③ 读面定表：终稿路径 → 页签体允许读的三个路径（final.md / review.md / final/ 目录）。
 *
 * 为什么"终稿"要有自己的判定（issue 2026-10-19-final-tab-in-sidebar）：
 *   - `final.md` 在**综合步**就落盘（先于审查与 HITL2），所以"文件在场"不是交付判据——
 *     拿它点灯就是把未审草案当终稿；
 *   - 交付的机械判据是 `present`（node-gate 门②），它成功时追加 durable 事件
 *     `deliverables/presented{turn, callId, files[]}`——本文件把它折成"时刻"。
 * 地址语法正本 = vendor `vendor 的 workspace-path 地址语法`
 * （逐段 component-encode，`:` 留字面给盘符）；本文件只做最小解析，不引 Node 侧依赖
 * （client 半会被内联进浏览器 bundle）。
 */
import type { ArtifactState } from './artifact-read.ts'
import { FINAL_BRIEF_NAME, briefVersionOf } from '../brief-schema.ts'
import { asRecord } from '../../shared/text-fold.ts'
import { parseStrictJson } from '../../shared/json-strict.ts'
export { FINAL_BRIEF_NAME, briefVersionOf }

/** 交付事件：一条 `present` 声明里指向终稿的那一条。 */
interface FinalDelivery {
  /** 规范化的工作区相对路径（`drt_x/final.md` / `archive/drt_x/final.md` / `_abandoned/drt_x/final.md`）。 */
  readonly path: string
  /** 声明所在回合（事件字段，记账/说明用）。 */
  readonly turn: number
  /** present 调用的 callId——自动打开的去重键（同一次交付不重复开）。 */
  readonly callId: string
}

/**
 * 终稿自动打开的唯一判据（纯函数，观测面 index.ts 的交付监听只调用它）。
 * 三条同时成立才开：有交付 · 该次交付（sessionId + callId）没开过 · 焦点不在可编辑元素。
 * 第三条 = 不打断正在写下一条消息的人（回合尾卡与⑤的门仍在，人不会被挡在外面）。
 * @param delivery - 本次事件里的终稿交付（非终稿 → null）。
 * @param opened - 已自动打开过的键集合（`${sessionId}:${callId}`）。
 * @param sessionId - 交付所属会话。
 * @param focusedInEditor - 当前焦点是否在输入框/文本域/contenteditable。
 * @returns 是否应打开终稿页签。
 */
export function shouldOpenFinal(
  delivery: FinalDelivery | null,
  opened: ReadonlySet<string>,
  sessionId: string,
  focusedInEditor: boolean,
): boolean {
  if (delivery === null || focusedInEditor) return false
  return !opened.has(`${sessionId}:${delivery.callId}`)
}

/** 页签体允许读的三个路径——读面是一张定表，不是任意路径参数。 */
export interface FinalReadPlan {
  readonly dir: string
  readonly final: string
  readonly review: string
  readonly versions: string
  /** 地址在 bundle 内的相对路径（`final.md` / `final/v1.md` / `final/readable-v1.md`），目标身份的正本。 */
  readonly target: string
}

/** 地址目标 → 正文/读者版/版本（BUG-356：地址目标优先，版本账最高号不得覆盖它）。 */
export interface FinalTargetPlan {
  /** 地址点名的版本；null = 通用地址（`final.md` / `readable.md`），允许回退最新。 */
  readonly version: number | null
  /** 审计版正文路径（`final/v1.md`；通用地址由版本账最高号决定）。 */
  readonly audit: string
  /** 同版本读者版路径；没有 → null。通用地址可回退 `readable.md`。 */
  readonly reader: string | null
  /** true = 通用地址（允许最新/工作稿回退）；false = 地址点名的版本，缺失即失败。 */
  readonly fallback: boolean
}

/** 读面定表的文件名（finalReadPlan 与页签共用，避免两处硬编码）。 */
export const FINAL_NAME = 'final.md'
export const FINAL_REVIEW_NAME = 'review.md'
export const FINAL_LEDGER_DIR = 'final'
/** 读者版工作件（HITL2 前）与同版交付件（`readable-vN.md`；N 与 final/vN 同号）。 */
export const FINAL_READER_NAME = 'readable.md'
const FINAL_READABLE_VERSION_RE = /^readable-v([1-9]\d{0,5})\.md$/
export const FINAL_VERSION_RE = /^v([1-9]\d{0,5})\.md$/

/**
 * 终稿版本文件名 → 版本号；不是版本账（`v0.md` / `v01.md` / 超长号 / 别的名字）→ null。
 * 单一正本：client 终稿面、run-fold 的 `latestRunVersion`、scripts 的 run 门都从这里取，
 * 不允许再写第二份 `vN` 正则（2026-11-03 七维卫生审计 D2-3：canonical 曾零消费者、scripts 8 处自写）。
 */
export function finalVersionOf(name: string): number | null {
  const match = FINAL_VERSION_RE.exec(name)
  return match?.[1] === undefined ? null : Number(match[1])
}

/** 读者版文件名 `readable-vN.md` → N；非读者版 → null。 */
export function readableVersionOf(name: string): number | null {
  const match = FINAL_READABLE_VERSION_RE.exec(name)
  return match?.[1] === undefined ? null : Number(match[1])
}

/** 版本目录的最高 vN 编号；稀疏记账按真实最高编号显示，不用文件数冒充版本。
 *  正本住本文件（final-target 拥有版本词法）；run-fold 只 re-export，避免两处解析分叉。 */
export function latestRunVersion(files: readonly string[]): number {
  let latest = 0
  for (const file of files) {
    const version = finalVersionOf(file)
    if (version !== null) latest = Math.max(latest, version)
  }
  return latest
}

/**
 * run bundle 终稿**地址族**：`final.md` / `final/vN.md` / `final/readable.md` /
 * `final/readable-vN.md` / `final/brief.json` / `final/brief-vN.json`（三位置）。同族地址落到同一「终稿」页签，
 * 避免交付卡片点 reader 或 brief 落普通预览；`drafts/final.md`、`evidence/final.md`、任意别处 final.md 仍全拒。
 */
const FINAL_FAMILY_RELATIVE = new RegExp(
  '^(?:archive\\/|\\_abandoned\\/)?drt_[\\w.-]+\\/(?:final\\.md|final\\/(?:(?:v[1-9]\\d{0,5}|readable(?:-v[1-9]\\d{0,5})?)\\.md|brief(?:-v[1-9]\\d{0,5})?\\.json))$',
)
/** 从任意书写形态里抠出终稿族后缀（绝对路径、`./` 前缀、反斜杠都收）。 */
const FINAL_FAMILY_SUFFIX = new RegExp(
  '(?:^|/)((?:archive\\/|\\_abandoned\\/)?drt_[\\w.-]+\\/(?:final\\.md|final\\/(?:(?:v[1-9]\\d{0,5}|readable(?:-v[1-9]\\d{0,5})?)\\.md|brief(?:-v[1-9]\\d{0,5})?\\.json)))$',
)
const FILE_ADDRESS_PREFIX = 'dsh-resource://file/'
const SESSION_ADDRESS_PREFIX = `${FILE_ADDRESS_PREFIX}session/`
/** vendor 同款：逐段 component-encode，`:` 留字面（盘符可读）。 */
const encodeSegment = (segment: string): string => encodeURIComponent(segment).replace(/%3A/gi, ':')

/** 从任意地址/路径尾部提取终稿族相对路径（段锚定最后一个合法 `drt_...` 后缀）；非族 → null。
 *  用于 `dsh-resource://` 地址与交付回执路径的归属校验（BUG-796/799），不替代 `finalPathOf` 的绝对路径规则。 */
export function finalFamilyPathOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.replace(/\\/g, '/').replace(/\/+$/, '')
  const match = FINAL_FAMILY_SUFFIX.exec(normalized)
  if (match?.[1] === undefined) return null
  return FINAL_FAMILY_RELATIVE.test(match[1]) ? match[1] : null
}

/**
 * 终稿族路径 → run bundle 目录（带尾 `/`）；非族路径 → null。
 * `drt_x/final.md` → `drt_x/`；`drt_x/final/v1.md` / `drt_x/final/readable-v1.md` → `drt_x/`。
 * @param path - 规范相对路径。
 * @returns bundle 目录或 null。
 */
export function bundleDirOf(path: string): string | null {
  if (!FINAL_FAMILY_RELATIVE.test(path)) return null
  return path.endsWith(`/${FINAL_NAME}`)
    ? path.slice(0, path.length - FINAL_NAME.length)
    : path.slice(0, path.lastIndexOf(`/${FINAL_LEDGER_DIR}/`) + 1)
}

/**
 * 把 `present` 声明的原始路径折成终稿的规范相对路径；不是终稿 → null。
 * 绝对路径按后缀取（客户端拿不到会话 cwd，不猜相对基准——地址由调用方按会话拼）。
 * @param raw - 事件里的路径字段（任意类型，非法即 null）。
 * @returns 规范相对路径或 null。
 */
export function finalPathOf(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const normalized = raw.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')
  if (normalized === '') return null
  const absolute = normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized)
  if (!absolute) {
    // 相对路径必须以根/archive/_abandoned 的 drt_ 开头；notes/drafts 嵌套不冒充（BUG-122）。
    if (!/^(?:archive\/|_abandoned\/)?drt_[^/]+\//.test(normalized)) return null
    return FINAL_FAMILY_RELATIVE.test(normalized) ? normalized : null
  }
  // 绝对路径：先折叠 ./.. 再拒绝明显非 bundle 容器下的嵌套；其余按终稿族后缀提取。
  const foldedAbs = normalizeAbsolute(normalized)
  if (/(?:^|\/)(?:notes|drafts|src|tests|fixtures|backups)\/drt_/.test(foldedAbs)) return null
  const match = FINAL_FAMILY_SUFFIX.exec(foldedAbs)
  if (match?.[1] === undefined) return null
  return FINAL_FAMILY_RELATIVE.test(match[1]) ? match[1] : null
}

/** POSIX 绝对路径归一（client 不能 import node:path）：折叠 `.`/`..`，保留根。 */
function normalizeAbsolute(path: string): string {
  const normalized = path.replace(/\\/g, '/')
  const drive = /^[A-Za-z]:\//.test(normalized)
  const root = drive ? normalized.slice(0, 3) : '/'
  const parts: string[] = []
  for (const part of (drive ? normalized.slice(3) : normalized.replace(/^\/+/, '')).split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') { parts.pop(); continue }
    parts.push(part)
  }
  return drive ? `${root}${parts.join('/')}` : `/${parts.join('/')}`
}

/**
 * 带工作区根的终稿路径判定：绝对路径必须 resolve 后落在 cwd（含 archive/_abandoned）内，
 * 否则 null——跨 workspace 的同 slug 不得别名成当前 cwd 的 bundle（BUG-129）。
 * 相对路径沿用 `finalPathOf` 语义（由调用方按 cwd 解读）。
 */
export function finalPathOfWithin(raw: unknown, cwd: string | undefined): string | null {
  if (typeof raw !== 'string') return null
  // BUG-899：先剥 `./` 前缀再判绝对——`.//other/ws/drt_x/final/v1.md` 不能被当相对路径走后缀提取。
  const normalizedRaw = raw.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  // BUG-879：Windows 盘符绝对路径同样要过 cwd containment；旧实现当相对路径 → finalPathOf 拒。
  if (!normalizedRaw.startsWith('/') && !/^[A-Za-z]:\//.test(normalizedRaw)) return finalPathOf(raw)
  if (typeof cwd !== 'string' || cwd.trim() === '') return null
  const base = normalizeAbsolute(cwd.replace(/\\/g, '/'))
  const target = normalizeAbsolute(normalizedRaw)
  // BUG-905：Windows 盘符/路径段大小写不敏感（C:\ws vs c:\ws）——按折叠后比较，slice 仍用原 target。
  const fold = (v: string): string => (/^[A-Za-z]:\//.test(v) ? v.toLowerCase() : v)
  const prefix = base.endsWith('/') ? base : `${base}/`
  if (!fold(target).startsWith(fold(prefix))) return null
  // 落入 cwd 内的绝对路径统一剥除 cwd 前缀后再按相对路径规则校验，拒绝 backups/drt_x 等嵌套子目录（BUG-624）。
  return finalPathOf(target.slice(prefix.length))
}

/** 终稿族内的显示优先级：读者版 > 版本副本 > 工作稿（自动打开先开人读的那份）。 */
function familyRank(path: string): number {
  if (path.includes('/final/readable')) return 3
  if (finalVersionOf(path.slice(path.lastIndexOf('/') + 1)) !== null) return 2
  return 1
}

interface PresentedRecord {
  readonly turn: number
  readonly callId: string
  readonly paths: readonly string[]
}

function slugPathFilterOf(activeSlug: string): (relPath: string) => boolean {
  const prefix = `drt_${activeSlug}/`
  const archivePrefix = `archive/${prefix}`
  const abandonedPrefix = `_abandoned/${prefix}`
  return (relPath: string): boolean =>
    relPath.startsWith(prefix) || relPath.startsWith(archivePrefix) || relPath.startsWith(abandonedPrefix)
}

function scanPresentedDeliveries(
  events: readonly unknown[],
  cwd: string | undefined,
  activeSlug?: string | null,
): readonly PresentedRecord[] {
  let filterSlug: ((relPath: string) => boolean) | null = null
  if (activeSlug !== undefined) {
    if (typeof activeSlug !== 'string' || activeSlug === '') return []
    filterSlug = slugPathFilterOf(activeSlug)
  }
  const records: PresentedRecord[] = []
  for (const event of events) {
    const record = asRecord(event)
    if (record === null || record.type !== 'deliverables/presented') continue
    const data = asRecord(record.data)
    if (data === null || !Array.isArray(data.files)) continue
    const paths: string[] = []
    for (const entry of data.files) {
      const path = finalPathOfWithin(asRecord(entry)?.path, cwd)
      if (path === null) continue
      if (filterSlug !== null && !filterSlug(path)) continue
      paths.push(path)
    }
    if (paths.length === 0) continue
    records.push({
      turn: typeof data.turn === 'number' && Number.isSafeInteger(data.turn) ? data.turn : 0,
      callId: typeof data.callId === 'string' ? data.callId : '',
      paths,
    })
  }
  return records
}

function bestDeliveryOfRecord(item: PresentedRecord): FinalDelivery | null {
  let best: { path: string; rank: number } | null = null
  for (const path of item.paths) {
    const rank = familyRank(path)
    if (best === null || rank > best.rank) best = { path, rank }
  }
  return best === null ? null : { path: best.path, turn: item.turn, callId: item.callId }
}

/** 事件流 → 归属到当前 activeSlug 的最后一条终稿交付（BUG-601）。 */
export function latestFinalDeliveryForSlug(
  events: readonly unknown[],
  cwd: string | undefined,
  activeSlug: string | null | undefined,
): FinalDelivery | null {
  let latest: FinalDelivery | null = null
  for (const item of scanPresentedDeliveries(events, cwd, activeSlug)) {
    if (item.callId === '') continue
    const candidate = bestDeliveryOfRecord(item)
    if (candidate !== null) latest = candidate
  }
  return latest
}

/** 仅统计当前 activeSlug 的最后一次已交付版本号（BUG-601）。 */
export function latestPresentedFinalVersionForSlug(
  events: readonly unknown[],
  cwd: string | undefined,
  activeSlug: string | null | undefined,
): number | null {
  let latest: number | null = null
  for (const item of scanPresentedDeliveries(events, cwd, activeSlug)) {
    let roundMax: number | null = null
    for (const path of item.paths) {
      const v = finalVersionOfPath(path)
      if (v !== null && (roundMax === null || v > roundMax)) roundMax = v
    }
    latest = roundMax
  }
  return latest
}

/** 事件流 → 最后一条指向终稿族的交付；同一声明多份时取读者版优先。无 / 畸形 → null。 */
export function latestFinalDelivery(events: readonly unknown[], cwd?: string): FinalDelivery | null {
  let latest: FinalDelivery | null = null
  for (const item of scanPresentedDeliveries(events, cwd)) {
    const candidate = bestDeliveryOfRecord(item)
    if (candidate !== null) latest = candidate
  }
  return latest
}

/**
 * 最后一条 present 声明里点名的**版本化终稿**（`final/vN.md`）；没有 → null。
 *
 * 为什么单独折：`present` 事件不带版本号，只能从它点名的文件反推。交付时若点名
 * `final/v2.md`，版本面就能说准；只点名可变的 `final.md` 时版本未知（调用方据此
 * 说「版本未记载」，而不是按版本账猜一个）。
 * @param events - 会话事件流。
 * @returns 最高版本号或 null。
 */
export function latestPresentedFinalVersion(events: readonly unknown[], cwd?: string): number | null {
  let latest: number | null = null
  for (const item of scanPresentedDeliveries(events, cwd)) {
    const versions: number[] = []
    for (const path of item.paths) {
      const version = finalVersionOfPath(path)
      if (version !== null) versions.push(version)
    }
    // 最后一条**含终稿族**的 present 胜出；该条无版本 → null（与 latestFinalDelivery 同步，BUG-116）；
    // 同一事件多份取最高（BUG-103：不是全历史 max）。
    latest = versions.length > 0 ? Math.max(...versions) : null
  }
  return latest
}

/**
 * 交付回执（`delivered.json`）→ 交付见证（D51）：回执是 ops 写的**持久结构化事实**，
 * 会话日志窗口可能不含旧的 `deliverables/presented` 事件（驾驶舱只折窗口）。门禁仍以
 * present 事件 + 回执哈希为准；这里只给观察面一个不随窗口丢失的交付态。
 *
 * @param receipt - 解析后的 delivered.json；畸形 → null。
 * @param slug - bundle slug（回执缺 present.path 时用于合成 `drt_<slug>/final/vN.md`）。
 * @returns 规范化交付见证或 null。
 */
/** 终稿族路径 → 版本号（`final/vN.md` / `readable-vN.md` / `brief-vN.json`）；非版本族 → null。 */
export function finalVersionOfPath(path: string | null | undefined): number | null {
  if (typeof path !== 'string') return null
  const match = /(?:^|\/)final\/(?:(?:v|readable-v)([1-9]\d{0,5})\.md|brief-v([1-9]\d{0,5})\.json)$/.exec(path)
  const raw = match?.[1] ?? match?.[2]
  return raw === undefined ? null : Number(raw)
}

/** 回执身份 = bundle 目录名（`drt_<slug>`）；驾驶舱传裸 slug。比较前只在一处剥前缀（BUG-352）。 */
const SAFE_BUNDLE_SLUG_RE = /^[\w.-]+$/
const MAX_DELIVERY_VERSION = 999_999
const isValidDeliveryVersion = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= MAX_DELIVERY_VERSION

/** `drt_<slug>` / `<slug>` → bare slug；非法 → null（回执 slug 与 bundle 目录对账共用）。 */
export const bareBundleSlugOf = (value: unknown, options?: { readonly allowTemplate?: boolean }): string | null => {
  if (typeof value !== 'string') return null
  const bare = value.trim().replace(/^drt_/, '')
  if (bare === '') return null
  if (bare === '<slug>') return options?.allowTemplate === true ? bare : null
  if (bare === '.' || bare === '..' || !SAFE_BUNDLE_SLUG_RE.test(bare)) return null
  return bare
}

/** canonical `delivered.json` 边界校验结构（D51）。 */
export interface DeliveredReceiptData {
  readonly version: 1
  readonly slug: string
  readonly acceptedAt: string
  readonly gate: { readonly status: 'PASS' }
  readonly present?: { readonly path?: string; readonly callId?: string; readonly version?: number }
  readonly final?: { readonly version?: number; readonly freezeCallId?: string }
}

/** 边界 Schema 解码器：验证 `delivered.json` 必须具备 `version=1`、非空 `slug/acceptedAt`、`gate.status=PASS` 与可定位的 `present`/`final` 目标。 */
export function isLegacyDeliveredReceipt(raw: unknown): boolean {
  const record = asRecord(raw)
  if (record === null) return false
  if (record.version === 1) return false
  const gate = asRecord(record.gate)
  if (gate?.status === 'FAIL') return false
  const hasBundle = typeof record.bundle === 'string' && record.bundle.trim() !== ''
  const hasFiles = Array.isArray(record.files) && record.files.some(f => typeof f === 'string' && f.trim() !== '')
  const hasLegacyVersion = (typeof record.version === 'string' && record.version.trim() !== '') || record.version === 2
  const hasDeliveredAt = typeof record.delivered_at === 'string' && record.delivered_at.trim() !== ''
  return (hasBundle && (hasFiles || hasLegacyVersion)) || (hasFiles && (hasLegacyVersion || hasDeliveredAt))
}

export function decodeDeliveredReceipt(
  raw: unknown,
): { readonly ok: true; readonly value: DeliveredReceiptData } | { readonly ok: false; readonly detail: string } {
  return decodeDeliveredReceiptWithOptions(raw)
}

/** 显式选项版 `decodeDeliveredReceipt`（供模板校验场景传 `{ allowTemplate: true }`，避免与 `JsonDecoder` 第二参 `text: string` 冲突）。 */
export function decodeDeliveredReceiptWithOptions(
  raw: unknown,
  options?: { readonly allowTemplate?: boolean },
): { readonly ok: true; readonly value: DeliveredReceiptData } | { readonly ok: false; readonly detail: string } {
  const record = asRecord(raw)
  if (record === null) {
    return { ok: false, detail: 'delivered.json root must be an object' }
  }
  if (record.version !== 1) return { ok: false, detail: 'delivered.json version must be 1' }
  const present = asRecord(record.present)
  const final = asRecord(record.final)
  const templatePresentPath = /^drt_<slug>\/final\/v[1-9]\d{0,5}\.md$/
  const rawSlugBare = typeof record.slug === 'string' ? bareBundleSlugOf(record.slug, { allowTemplate: true }) : null
  const isCanonicalTemplateReceipt = rawSlugBare === '<slug>'
    && typeof present?.path === 'string'
    && templatePresentPath.test(present.path)
  const effectiveOpts = isCanonicalTemplateReceipt ? { allowTemplate: true } : options
  const slug = typeof record.slug === 'string' && bareBundleSlugOf(record.slug, effectiveOpts) !== null ? record.slug : null
  if (slug === null) return { ok: false, detail: 'delivered.json missing valid slug' }
  if (typeof record.acceptedAt !== 'string' || record.acceptedAt.trim() === '') {
    return { ok: false, detail: 'delivered.json missing acceptedAt' }
  }
  const gate = asRecord(record.gate)
  if (gate?.status !== 'PASS') return { ok: false, detail: 'delivered.json gate.status must be PASS' }
  if (present !== null && 'version' in present && present.version !== undefined && !isValidDeliveryVersion(present.version)) {
    return { ok: false, detail: 'delivered.json present.version must be a positive safe integer' }
  }
  if (final !== null && 'version' in final && final.version !== undefined && !isValidDeliveryVersion(final.version)) {
    return { ok: false, detail: 'delivered.json final.version must be a positive safe integer' }
  }
  if (
    final !== null
    && 'freezeCallId' in final
    && final.freezeCallId !== undefined
    && (typeof final.freezeCallId !== 'string' || final.freezeCallId.trim() === '')
  ) {
    return { ok: false, detail: 'delivered.json final.freezeCallId must be a non-empty string' }
  }
  const hasPresentPath = typeof present?.path === 'string' && present.path.trim() !== ''
  const hasPresentVersion = isValidDeliveryVersion(present?.version)
  const hasFinalVersion = isValidDeliveryVersion(final?.version)
  if (!hasPresentPath && !hasPresentVersion && !hasFinalVersion) {
    return { ok: false, detail: 'delivered.json missing present/final delivery target' }
  }
  const decodedPresent = present !== null
    ? {
      ...(typeof present.path === 'string' ? { path: present.path } : {}),
      ...(typeof present.callId === 'string' ? { callId: present.callId } : {}),
      ...(typeof present.version === 'number' ? { version: present.version } : {}),
    }
    : undefined
  const decodedFinal = final !== null
    ? {
      ...(typeof final.version === 'number' ? { version: final.version } : {}),
      ...(typeof final.freezeCallId === 'string' && final.freezeCallId.trim() !== '' ? { freezeCallId: final.freezeCallId.trim() } : {}),
    }
    : undefined
  // BUG-864 / BUG-1139：只放行 templates/run/delivered.json 里那一枚 `drt_<slug>/final/vN.md` 模板占位（须与 slug 同为 `<slug>`）。
  if (typeof present?.path === 'string' && present.path.trim() !== '') {
    const slugBare = bareBundleSlugOf(slug, effectiveOpts)
    const isTemplatePresent = isCanonicalTemplateReceipt || (options?.allowTemplate === true && templatePresentPath.test(present.path) && slugBare === '<slug>')
    if (!isTemplatePresent) {
      // BUG-1139：拒绝绝对路径/盘符路径绕过 cwd 归属校验。
      if (present.path.startsWith('/') || present.path.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(present.path)) {
        return { ok: false, detail: 'delivered.json present.path must be bundle-relative (not absolute)' }
      }
      const declaredPath = finalPathOf(present.path)
      const bundleDir = declaredPath === null ? null : bundleDirOf(declaredPath)
      const declaredSlug = bundleDir === null
        ? null
        : bareBundleSlugOf(bundleDir.split('/').filter(Boolean).at(-1) ?? '')
      if (declaredPath === null || declaredSlug === null || declaredSlug !== slugBare) {
        return { ok: false, detail: 'delivered.json present.path must belong to drt_<slug>/ final family' }
      }
    }
  }
  return {
    ok: true,
    value: {
      version: 1,
      slug,
      acceptedAt: record.acceptedAt,
      gate: { status: 'PASS' },
      ...(decodedPresent === undefined ? {} : { present: decodedPresent }),
      ...(decodedFinal === undefined ? {} : { final: decodedFinal }),
    },
  }
}

/** 交付回执「present.path 不在终稿族」旧形的修复结果（不碰 gate / acceptedAt / version）。 */
export type DeliveredReceiptRepairResult =
  | { readonly kind: 'repaired'; readonly text: string; readonly from: string; readonly to: string; readonly version: number }
  | { readonly kind: 'already-valid' }
  | { readonly kind: 'unrepairable'; readonly detail: string }

/**
 * 修复一种已知旧形：`delivered.json` 可解码，但 `present.path` 不是终稿族
 * （如 Lead 在旧版本里写成 `final/report-v1.html`）。
 *
 * 只改 `present.path`：用 `present.version`（缺省 `final.version`）定位调用方确认存在的
 * `final/vN.md`，把 path 归一为 `<bundleDir>/final/vN.md` 后重新走 `decodeDeliveredReceipt`。
 * 不创建回执，不改 `gate` / `acceptedAt` / 版本，不碰其它字段。其它非法形一律 unrepairable。
 * @param input.text - `delivered.json` 原文。
 * @param input.bundleDir - 工作区相对的 bundle 路径（`drt_x` 或 `archive/drt_x`）。
 * @param input.finalVersions - 调用方从盘上读到的 `final/vN.md` 版本号（只认这里的 N）。
 * @returns 修复后的文本，或可解释的拒绝原因。
 */
export function repairDeliveredReceipt(input: {
  readonly text: string
  readonly bundleDir: string
  readonly finalVersions: readonly number[]
}): DeliveredReceiptRepairResult {
  const parsed = parseStrictJson(input.text)
  if (!parsed.ok) return { kind: 'unrepairable', detail: `delivered.json is not valid JSON (${parsed.detail})` }
  const raw: unknown = parsed.value
  const decoded = decodeDeliveredReceipt(raw)
  if (decoded.ok) return { kind: 'already-valid' }
  if (!decoded.detail.startsWith('delivered.json present.path must belong')) {
    return { kind: 'unrepairable', detail: decoded.detail }
  }
  const record = asRecord(raw)
  const present = record === null ? null : asRecord(record.present)
  if (record === null || present === null || typeof present.path !== 'string' || present.path.trim() === '') {
    return { kind: 'unrepairable', detail: decoded.detail }
  }
  const version = receiptDeclaredVersionOf(raw)
  if (version === null) {
    return { kind: 'unrepairable', detail: 'delivered.json has no delivery version to locate final/vN.md' }
  }
  if (!input.finalVersions.includes(version)) {
    return { kind: 'unrepairable', detail: `no final/v${String(version)}.md exists in this bundle` }
  }
  const bundleDir = input.bundleDir.replaceAll('\\', '/').replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')
  if (bundleDir === '' || bundleDir.split('/').includes('..')) {
    return { kind: 'unrepairable', detail: 'invalid bundle directory' }
  }
  const to = `${bundleDir}/final/v${String(version)}.md`
  const candidate: Record<string, unknown> = { ...record, present: { ...present, path: to } }
  const checked = decodeDeliveredReceipt(candidate)
  if (!checked.ok) return { kind: 'unrepairable', detail: checked.detail }
  return {
    kind: 'repaired',
    text: `${JSON.stringify(candidate, null, 2)}\n`,
    from: present.path,
    to,
    version,
  }
}

/**
 * 回执**声称**的终稿版本（`present.version` 优先，其次 `final.version`）；读不出 → null。
 * 用途：观察面必须用盘上在场事实核对这条声明，不能只凭回执自证已交付（BUG-424）。
 * @param raw - `delivered.json` 解析值（任意形态）。
 * @returns 正整数版本号或 null。
 */
export function receiptDeclaredVersionOf(raw: unknown): number | null {
  const record = asRecord(raw)
  if (record === null) return null
  const present = asRecord(record.present)
  const final = asRecord(record.final)
  const raw_version = typeof present?.version === 'number' ? present.version : final?.version
  return typeof raw_version === 'number' && Number.isSafeInteger(raw_version) && raw_version > 0 ? raw_version : null
}

/** 交付回执所声明目标文件在盘上的四态核验（`unknown` = 声明了账本目标但目录不可读；`untargeted` = 回执无具体目标）。 */
export type ReceiptTargetPresence = 'present' | 'missing' | 'unknown' | 'untargeted'

/**
 * 单源核验交付回执声明的终稿文件是否存在：
 *   - 根 `final.md` 按 `hasRootFinal` 判断（若同时声明 `declaredVersion`，则一并核验 `vN.md`）；
 *   - `final/` 账本目标同时校验 `declaredVersion`（`vN.md`）与具体 `declaredPath` 文件名；
 *   - 声明了账本目标但 `final/` 目录不可读返回 `'unknown'`（BUG-475），未声明任何具体目标返回 `'untargeted'`。
 */
export function receiptTargetPresenceOf(input: {
  readonly slug: string
  readonly declaredPath: string | null
  readonly declaredVersion: number | null
  readonly hasRootFinal: boolean
  readonly finalDirState: 'ok' | 'absent' | 'unreadable'
  readonly finalFileNames: ReadonlySet<string> | readonly string[]
}): ReceiptTargetPresence {
  const bare = bareBundleSlugOf(input.slug)
  const normalizedPath = input.declaredPath === null ? null : input.declaredPath.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  let relPath = normalizedPath
  if (normalizedPath !== null && bare !== null) {
    const marker = `drt_${bare}/`
    const idx = normalizedPath.lastIndexOf(`/${marker}`)
    if (idx >= 0) {
      relPath = normalizedPath.slice(idx + 1 + marker.length)
    } else if (normalizedPath.startsWith(marker)) {
      relPath = normalizedPath.slice(marker.length)
    }
  }
  const versionName = input.declaredVersion !== null ? `v${input.declaredVersion}.md` : null
  const isRootFinal = relPath === 'final.md'
  const ledgerTargetName = relPath !== null && relPath.startsWith('final/')
    ? relPath.slice('final/'.length)
    : (normalizedPath !== null && normalizedPath.includes('/final/')
      ? normalizedPath.slice(normalizedPath.lastIndexOf('/final/') + '/final/'.length)
      : null)
  const targetName = ledgerTargetName !== null && ledgerTargetName !== '' ? ledgerTargetName : null

  if (!isRootFinal && targetName === null && versionName === null) return 'untargeted'
  if (isRootFinal && !input.hasRootFinal) return 'missing'
  if (isRootFinal && versionName === null) return 'present'
  if (input.finalDirState === 'unreadable') return 'unknown'
  if (input.finalDirState === 'absent') return 'missing'
  const hasFile = (name: string): boolean => (
    input.finalFileNames instanceof Set
      ? input.finalFileNames.has(name)
      : (input.finalFileNames as readonly string[]).includes(name)
  )
  if (versionName !== null && !hasFile(versionName)) return 'missing'
  if (targetName !== null && !hasFile(targetName)) return 'missing'
  return 'present'
}

export function deliveryFromReceipt(receipt: unknown, slug?: string): FinalDelivery | null {
  const decoded = decodeDeliveredReceipt(receipt)
  if (!decoded.ok) return null
  const record = decoded.value
  const receiptSlug = bareBundleSlugOf(record.slug, { allowTemplate: true })
  if (receiptSlug === null) return null
  if (slug !== undefined && bareBundleSlugOf(slug, { allowTemplate: true }) !== receiptSlug) return null
  const present = record.present ?? null
  const final = record.final ?? null
  const version = typeof present?.version === 'number' ? present.version : (typeof final?.version === 'number' ? final.version : null)
  const declared = typeof present?.path === 'string' && present.path.trim() !== '' ? present.path : null
  const declaredIsTemplate = declared !== null && receiptSlug === '<slug>'
    && /^drt_<slug>\/final\/v[1-9]\d{0,5}\.md$/.test(declared)
  const declaredPath = declared === null ? null : (declaredIsTemplate ? null : finalPathOf(declared))
  if (declared !== null && declaredPath === null && !declaredIsTemplate) return null
  const path = declaredPath ?? (version !== null ? `drt_${receiptSlug}/final/v${version}.md` : null)
  if (path === null) return null
  return { path, turn: 0, callId: typeof present?.callId === 'string' ? present.callId : '' }
}

/**
 * 终稿族路径 → 页签体的读面定表；非法路径 → null。
 * 不论地址是 final.md、final/vN.md 还是 readable(-vN).md，页签都从同一 bundle 读
 * final.md / review.md / final/；地址只决定「打开哪个页签」，不决定读哪份正文。
 * @param path - 规范相对路径（`finalPathOf` 的产物）。
 * @returns 三个固定读路径，或 null。
 */
export function finalReadPlan(path: string): FinalReadPlan | null {
  const dir = bundleDirOf(path)
  if (dir === null) return null
  return {
    dir,
    final: `${dir}${FINAL_NAME}`,
    review: `${dir}${FINAL_REVIEW_NAME}`,
    versions: `${dir}${FINAL_LEDGER_DIR}`,
    target: path.slice(dir.length),
  }
}

/**
 * 地址目标 → 读哪一版（BUG-356）。规则：
 *   - `final/vN.md` / `final/readable-vN.md`：地址点名的版本是权威；同版本读者版存在才展示；
 *   - `final.md` / `final/readable.md`：通用地址，才允许回退版本账最高号 / 当前工作稿；
 *   - 地址目标缺失时调用方必须走失败态，不得拿别的版本/工作稿冒充。
 * @param plan - `finalReadPlan` 的产物。
 * @param versionNames - `final/` 目录内的文件名（`vN.md` / `readable-vN.md` / `readable.md`）。
 * @returns 目标计划；非终稿地址 → null。
 */
export function finalTargetOf(plan: FinalReadPlan, versionNames: readonly string[]): FinalTargetPlan | null {
  const relative = plan.target.startsWith(`${FINAL_LEDGER_DIR}/`) ? plan.target.slice(FINAL_LEDGER_DIR.length + 1) : plan.target
  if (relative === FINAL_NAME || relative === FINAL_READER_NAME || relative === FINAL_BRIEF_NAME) {
    const latest = latestRunVersion(versionNames)
    const version = latest >= 1 ? latest : null
    const audit = version !== null && versionNames.includes(`v${String(version)}.md`)
      ? `${FINAL_LEDGER_DIR}/v${String(version)}.md`
      : FINAL_NAME
    const versionedReader = version !== null && versionNames.includes(`readable-v${String(version)}.md`)
      ? `${FINAL_LEDGER_DIR}/readable-v${String(version)}.md`
      : null
    const reader = versionedReader ?? (versionNames.includes(FINAL_READER_NAME) ? `${FINAL_LEDGER_DIR}/${FINAL_READER_NAME}` : null)
    return { version, audit, reader, fallback: true }
  }
  const version = finalVersionOf(relative)
  if (version !== null) {
    return {
      version,
      audit: `${FINAL_LEDGER_DIR}/${relative}`,
      reader: versionNames.includes(`readable-v${String(version)}.md`) ? `${FINAL_LEDGER_DIR}/readable-v${String(version)}.md` : null,
      fallback: false,
    }
  }
  const readerVersion = readableVersionOf(relative)
  if (readerVersion !== null) {
    return {
      version: readerVersion,
      audit: `${FINAL_LEDGER_DIR}/v${String(readerVersion)}.md`,
      reader: `${FINAL_LEDGER_DIR}/${relative}`,
      fallback: false,
    }
  }
  const briefVer = briefVersionOf(relative)
  if (briefVer !== null) {
    return {
      version: briefVer,
      audit: `${FINAL_LEDGER_DIR}/v${String(briefVer)}.md`,
      reader: versionNames.includes(`readable-v${String(briefVer)}.md`) ? `${FINAL_LEDGER_DIR}/readable-v${String(briefVer)}.md` : null,
      fallback: false,
    }
  }
  return null
}

/**
 * 地址目标 × `final/` 目录 → 同版本视觉简报 JSON 路径（`final/brief-vN.json` 或回退 `final/brief.json`）；
 * 点名特定 `vN` 但对应 `brief-vN.json` 缺席时返回 null（不跨版本冒充）。
 */
export function briefTargetOf(target: FinalTargetPlan, versionNames: readonly string[]): string | null {
  if (target.version !== null) {
    const versioned = `brief-v${String(target.version)}.json`
    if (versionNames.includes(versioned)) return `${FINAL_LEDGER_DIR}/${versioned}`
    if (!target.fallback) {
      // final/ 内仅存在单一 vN.md 版本且无任何 brief-v*.json 时，允许回退到盘上合法的 final/brief.json（UI-15）；
      // 一旦存在多个 vN.md 或显式 brief-v*.json，仍严禁跨版本冒充。
      const hasVersionedBrief = versionNames.some(name => briefVersionOf(name) !== null)
      const distinctFinalVersions = new Set(versionNames.map(finalVersionOf).filter((v): v is number => v !== null))
      if (
        distinctFinalVersions.size === 1
        && distinctFinalVersions.has(target.version)
        && !hasVersionedBrief
        && versionNames.includes(FINAL_BRIEF_NAME)
      ) {
        return `${FINAL_LEDGER_DIR}/${FINAL_BRIEF_NAME}`
      }
      return null
    }
  }
  return versionNames.includes(FINAL_BRIEF_NAME) ? `${FINAL_LEDGER_DIR}/${FINAL_BRIEF_NAME}` : null
}

/** 会话域文件地址的解析结果。 */
interface SessionFile {
  readonly sessionId: string
  /** 解码后的路径（相对工作区根或绝对）。 */
  readonly path: string
}

/** 判断解码后的单段 `sessionId` 是否安全（拒 `%2f`/`%5c`/`%00`、分隔符、`.`/`..` 与空白，BUG-1092）。 */
export function isSafeSessionId(rawId: string): boolean {
  if (rawId.trim() === '' || /%2f|%5c|%00/i.test(rawId)) return false
  let decoded: string
  try {
    decoded = decodeURIComponent(rawId)
  } catch {
    return false
  }
  return decoded.trim() !== ''
    && decoded !== '.'
    && decoded !== '..'
    && !decoded.includes('/')
    && !decoded.includes('\\')
    && !decoded.includes('\0')
}

/**
 * 解析 `dsh-resource://file/session/<sid>/<path>`；绝对域、其他协议、编码畸形 → null。
 * `absolute` 域故意不认：页签体只能经会话文件面读，绝对地址留给 vendor 预览兜底。
 * @param address - 候选地址。
 * @returns 会话与路径，或 null。
 */
export function sessionFileOf(address: string): SessionFile | null {
  if (!address.startsWith(SESSION_ADDRESS_PREFIX)) return null
  const end = address.search(/[?#]/)
  const body = address.slice(SESSION_ADDRESS_PREFIX.length, end === -1 ? undefined : end)
  const [rawId, ...segments] = body.split('/')
  if (rawId === undefined || rawId === '' || segments.length === 0) return null
  if (!isSafeSessionId(rawId)) return null
  if (segments.some(segment => /%2f|%5c|%00/i.test(segment))) return null
  try {
    const decodedPath = segments.map(segment => decodeURIComponent(segment)).join('/')
    if (decodedPath.includes('\0')) return null
    return { sessionId: decodeURIComponent(rawId), path: decodedPath }
  } catch {
    return null
  }
}

/**
 * 该地址是否是终稿页签认领的文件（会话域 + 路径整段匹配）。
 * 门的形态：只认三个位置，`drt_x/drafts/final.md`、`drt_x/evidence/x.md`、任意别处 `final.md` 全拒。
 * @param address - 候选地址。
 * @returns 是否认领。
 */
export function isFinalAddress(address: string): boolean {
  const file = sessionFileOf(address)
  return file !== null && FINAL_FAMILY_RELATIVE.test(file.path)
}

/**
 * 由会话与规范相对路径拼文件地址（与 vendor `sessionFileAddress` 同形）。
 * @param sessionId - 会话 id。
 * @param path - 规范相对路径。
 * @returns `dsh-resource://file/session/<sid>/<path>`。
 */
export function finalAddressOf(sessionId: string, path: string): string {
  const normalized = path.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '')
  return `${SESSION_ADDRESS_PREFIX}${encodeSegment(sessionId)}/${normalized.split('/').map(encodeSegment).join('/')}`
}

/** 终稿视图的提示：互补版本回退（reader↔audit）必须可见（BUG-364/368）。 */
export type FinalNotice =
  | 'readerEmpty'
  | 'readerUnreadable'
  | 'auditEmpty'
  | 'auditUnreadable'
  | 'auditMissing'
  | null

/** 终稿视图判定：展示哪一版、是否有回退提示、失败时是哪一态。 */
export interface FinalViewDecision {
  readonly view: 'reader' | 'audit' | 'empty' | 'unreadable'
  readonly notice: FinalNotice
  readonly failure: 'empty' | 'unreadable' | 'missing' | null
}

/**
 * 终稿正文/读者版状态 × 请求视图 → 展示决策（BUG-364/365/368）。
 *
 * 规则：请求的那一版 ok 就展示它；请求版空/读失败时，若另一版 ok 则回退并给可见提示；
 * 两版都不可用 → empty/unreadable/missing 失败态；跨版本绝不回退（地址目标已由 finalTargetOf 定）。
 * 审计版空/坏而读者版 ok 时也提示，不把审计问题藏起来。
 * @param input - 正文/读者版状态与请求视图（reader/audit）。
 * @returns 展示决策。
 */
export function finalViewOf(input: {
  readonly body: ArtifactState
  readonly reader: ArtifactState
  readonly requested: 'reader' | 'audit'
}): FinalViewDecision {
  const bodyOk = input.body === 'ok'
  const readerOk = input.reader === 'ok'
  const readerNotice: FinalNotice = input.reader === 'empty'
    ? 'readerEmpty'
    : input.reader === 'unreadable' || input.reader === 'invalid' ? 'readerUnreadable' : null
  const auditNotice: FinalNotice = input.body === 'empty'
    ? 'auditEmpty'
    : input.body === 'unreadable' || input.body === 'invalid' ? 'auditUnreadable' : input.body === 'absent' ? 'auditMissing' : null
  if (input.requested === 'reader') {
    if (readerOk) {
      // 读者版可读；审计版空/坏仍提示（不把审计问题藏起来）。
      return { view: 'reader', notice: bodyOk ? null : auditNotice, failure: null }
    }
    if (bodyOk) {
      return { view: 'audit', notice: readerNotice, failure: null }
    }
    const failure = failureOf(input.body)
    return { view: failure === 'empty' ? 'empty' : 'unreadable', notice: null, failure }
  }
  if (bodyOk) {
    // 审计版可读；请求审计版时读者版的问题不打扰。
    return { view: 'audit', notice: null, failure: null }
  }
  if (readerOk) {
    return { view: 'reader', notice: auditNotice, failure: null }
  }
  const failure = failureOf(input.body)
  return { view: failure === 'empty' ? 'empty' : 'unreadable', notice: null, failure }
}

/** 两版都不可用时，按正文状态给最具体的失败态（缺席优先于读失败，空单独成态）。 */
function failureOf(body: ArtifactState): 'empty' | 'unreadable' | 'missing' {
  if (body === 'absent') return 'missing'
  if (body === 'empty') return 'empty'
  return 'unreadable'
}

/**
 * 终稿 stale watcher 应盯的文件（BUG-371）：盯**当前显示件**，不是固定 audit。
 *
 * reader 视图且 reader 可读 → reader；draft 视图 → draft（final.md）；其余 → audit；
 * 正文不可读但 reader 可读 → reader；两版都不可用 → audit（终稿页签已进入失败态）。
 * @param input - 当前视图、body/reader 状态与三个候选文件名。
 * @returns 相对 bundle 的文件名。
 */
export function watchTargetOf(input: {
  readonly view: 'brief' | 'reader' | 'audit' | 'draft' | 'html'
  readonly body: ArtifactState
  readonly reader: ArtifactState
  readonly brief?: ArtifactState
  readonly audit: string
  readonly readerName: string | null
  readonly briefName?: string | null
  readonly htmlName?: string | null
  readonly draft: string
}): string {
  if (input.view === 'draft') return input.draft
  if (input.view === 'html' && input.htmlName !== undefined && input.htmlName !== null) return input.htmlName
  if (input.view === 'brief' && input.brief === 'ok' && input.briefName !== undefined && input.briefName !== null) return input.briefName
  if (input.view === 'reader' && input.reader === 'ok' && input.readerName !== null) return input.readerName
  if (input.body === 'ok') return input.audit
  if (input.reader === 'ok' && input.readerName !== null) return input.readerName
  return input.audit
}
