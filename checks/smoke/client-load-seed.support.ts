// client-load-seed.support.ts — client-load 冒烟的**种子夹具 materialize**（smoke 层支援件，keyless）。
// 为什么不是 checks/lib：本件只服务 client-load.entry 的 `--seed`，且无 keyless 直测面（文件系统
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import * as zlib from 'node:zlib'
export const SEED_FIXTURE_REMEDY = '夹具必须是含 sessions/ 与 workspace/research-workspace/ 的目录（默认正本 = tests/fixtures/client-load-home）'
export interface SmokeLocator {
  first(): SmokeLocator
  nth(index: number): SmokeLocator
  count(): Promise<number>
  isVisible(options?: { timeout?: number }): Promise<boolean>
  innerText(): Promise<string>
  textContent(): Promise<string | null>
  click(options?: { force?: boolean; timeout?: number }): Promise<void>
  getByRole(role: string, options?: { name?: RegExp }): SmokeLocator
}
export interface SmokePage {
  locator(selector: string): SmokeLocator
  evaluate<T>(script: () => T): Promise<T>
  waitForTimeout(ms: number): Promise<void>
  keyboard: { press(key: string): Promise<void> }
}
export interface MaterializeSeedHomeOptions {
  fixtureDir: string
  homeDir: string
  workspaceRoot: string
  repoRoot: string
  projectKey: (cwd: string) => string
  now?: number
}
export interface MaterializedSeedSession {
  sessionId: string
  logPath: string
  mtimeMs: number
}
export interface MaterializedSeedHome {
  fixtureDir: string
  home: string
  root: string
  workspace: string
  group: string
  sessions: MaterializedSeedSession[]
}
const TEXT_EXTENSIONS = new Set(['.md', '.json', '.jsonl', '.yml', '.yaml', '.txt', '.js', '.mjs', '.ts', '.csv'])
const COLD_MS = 2 * 60 * 60_000
function encodeSegment(segment: string): string {
  if (segment === '.' || segment === '..') throw new Error(`seed-home: 非法会话目录名 ${JSON.stringify(segment)}`)
  if (segment.includes('/') || segment.includes('\\')) throw new Error(`seed-home: 会话目录名不得含路径分隔符 ${JSON.stringify(segment)}`)
  return segment
}
export function resolveSeedFixture(
  spec: string,
  { root, cwd = process.cwd() }: { root: string; cwd?: string },
): { dir: string; tried: string[] } {
  if (typeof spec !== 'string' || spec.trim() === '') throw new Error('seed-home: --seed 需要目录或夹具名')
  const candidates: string[] = []
  if (spec.startsWith('/') || /^[A-Za-z]:[\\/]/.test(spec)) candidates.push(spec)
  else {
    candidates.push(resolve(cwd, spec), resolve(root, spec))
    const fixtures = join(root, 'tests', 'fixtures')
    candidates.push(join(fixtures, spec), join(fixtures, 'client-load-home', spec))
  }
  const unique = [...new Set(candidates)]
  for (const dir of unique) {
    if (existsSync(join(dir, 'sessions')) && existsSync(join(dir, 'workspace', 'research-workspace'))) {
      return { dir: resolve(dir), tried: unique }
    }
  }
  throw new Error(`seed-home: 找不到夹具 ${JSON.stringify(spec)}（候选：${unique.join('、')}）；${SEED_FIXTURE_REMEDY}`)
}
function copyTree(source: string, destination: string, replacements: Record<string, string>): void {
  mkdirSync(destination, { recursive: true })
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name)
    const to = join(destination, entry.name)
    if (entry.isDirectory()) { copyTree(from, to, replacements); continue }
    if (entry.isSymbolicLink()) throw new Error(`seed-home: 夹具不得含符号链接（${from}）`)
    if (!entry.isFile()) throw new Error(`seed-home: 夹具含非常规文件（${from}）`)
    if (TEXT_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      let text = readFileSync(from, 'utf8')
      for (const [placeholder, value] of Object.entries(replacements)) text = text.split(placeholder).join(value)
      writeFileSync(to, text, 'utf8')
    } else {
      writeFileSync(to, readFileSync(from))
    }
  }
}
const isHeaderRecord = (value: unknown): value is {
  type?: unknown
  id?: unknown
  cwd?: unknown
  agentPreset?: unknown
  createdAt?: unknown
  isSeeded?: unknown
} =>
  value !== null && typeof value === 'object'
export function encodeSessionLog(text: string): Buffer {
  const newline = text.indexOf('\n')
  if (newline === -1) throw new Error('seed-home: 会话日志缺少 header 行（首行没有换行符）')
  const header = text.slice(0, newline + 1)
  const rest = text.slice(newline + 1)
  if (typeof zlib.zstdCompressSync !== 'function') throw new Error('seed-home: 当前 Node 缺 zlib.zstdCompressSync（引擎下限见 package.json engines.node）')
  const frames = [zlib.zstdCompressSync(Buffer.from(header, 'utf8'))]
  if (rest.length > 0) frames.push(zlib.zstdCompressSync(Buffer.from(rest, 'utf8')))
  return Buffer.concat(frames)
}
export function materializeSeedHome({ fixtureDir, homeDir, workspaceRoot, repoRoot, projectKey, now = Date.now() }: MaterializeSeedHomeOptions): MaterializedSeedHome {
  const fixture = resolve(fixtureDir)
  const home = resolve(homeDir)
  const root = resolve(workspaceRoot)
  if (typeof repoRoot !== 'string' || repoRoot === '') throw new Error('seed-home: materializeSeedHome 需要 repoRoot（__REPO_ROOT__ 占位替换目标）')
  if (typeof projectKey !== 'function') throw new Error('seed-home: materializeSeedHome 需要 projectKey（组目录名正本 = lib/session-log 的再导出）')
  const workspace = join(root, 'research-workspace')
  const fixtureWorkspace = join(fixture, 'workspace', 'research-workspace')
  if (!existsSync(fixtureWorkspace)) throw new Error(`seed-home: 夹具缺 workspace/research-workspace（${fixtureWorkspace}）；${SEED_FIXTURE_REMEDY}`)
  const replacements = { __WORKSPACE__: workspace, __REPO_ROOT__: repoRoot }
  rmSync(home, { recursive: true, force: true })
  rmSync(root, { recursive: true, force: true })
  mkdirSync(home, { recursive: true })
  copyTree(fixtureWorkspace, workspace, replacements)
  const group = projectKey(workspace)
  const sessionsDir = join(fixture, 'sessions')
  if (!existsSync(sessionsDir)) throw new Error(`seed-home: 夹具缺 sessions/（${sessionsDir}）；${SEED_FIXTURE_REMEDY}`)
  const sessions: MaterializedSeedSession[] = []
  for (const entry of readdirSync(sessionsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const sessionId = encodeSegment(entry.name)
    const sourceLog = join(sessionsDir, entry.name, 'session.v4.jsonl')
    if (!existsSync(sourceLog)) throw new Error(`seed-home: 会话 ${sessionId} 缺 session.v4.jsonl（明文夹具正本）`)
    let text = readFileSync(sourceLog, 'utf8')
    for (const [placeholder, value] of Object.entries(replacements)) text = text.split(placeholder).join(value)
    let header: unknown
    try { header = JSON.parse(text.slice(0, text.indexOf('\n'))) } catch (cause) {
      const detail = cause instanceof Error ? cause.message : String(cause)
      throw new Error(`seed-home: 会话 ${sessionId} 的 header 行不是合法 JSON：${detail}`)
    }
    if (!isHeaderRecord(header) || header.type !== 'session') throw new Error(`seed-home: 会话 ${sessionId} 首行不是 type=session 的 header`)
    if (header.id !== sessionId) {
      throw new Error(`seed-home: 会话 ${sessionId} 的 header id = ${JSON.stringify(header.id)} 与目录名不符（vendor assertStoredIdentity 会拒绝）`)
    }
    if (header.cwd !== workspace) {
      throw new Error(`seed-home: 会话 ${sessionId} 的 header cwd = ${JSON.stringify(header.cwd)}，与 materialize 的工作区 ${workspace} 不一致（夹具须用 __WORKSPACE__ 占位）`)
    }
    const targetDir = join(home, 'sessions', group, sessionId)
    mkdirSync(targetDir, { recursive: true })
    const logPath = join(targetDir, 'session.v4.jsonl.zstd')
    writeFileSync(logPath, encodeSessionLog(text))
    const mtime = new Date(now - COLD_MS)
    utimesSync(logPath, mtime, mtime)
    if (header.agentPreset === 'lead') {
      const events = text.split('\n').slice(1).filter(Boolean).map(
        line => JSON.parse(line) as Record<string, unknown>,
      )
      const lastSeq = events.reduce((max, e) => (typeof e.seq === 'number' && e.seq > max ? e.seq : max), 0)
      const titleEvent = [...events].reverse().find(e => e.type === 'session/title')
      const titleData = titleEvent !== undefined && typeof titleEvent.data === 'object' && titleEvent.data !== null
        ? titleEvent.data as Record<string, unknown>
        : null
      const latestTitle = typeof titleData?.title === 'string' && titleData.title.trim() !== ''
        ? titleData.title.trim()
        : 'Seeded Lead Session'
      const lastPromptEvent = [...events].reverse().find((e) => {
        if (e.type !== 'user/message' || typeof e.data !== 'object' || e.data === null) return false
        const src = (e.data as Record<string, unknown>).source
        return typeof src === 'object' && src !== null && (src as Record<string, unknown>).kind === 'user'
      })
      const lastPromptAt = typeof lastPromptEvent?.time === 'number' ? lastPromptEvent.time : null
      const createdAt = typeof header.createdAt === 'number' ? header.createdAt : 0
      const hasTurn = events.some(e => e.type === 'turn/start')
      const cacheDir = join(home, 'storages', 'session_projcache', 'sessions')
      mkdirSync(cacheDir, { recursive: true })
      writeFileSync(join(cacheDir, `${sessionId}.json`), JSON.stringify({
        version: 7,
        record: {
          identity: {
            formatVersion: 4,
            createdAt,
            cwd: workspace,
            isSeeded: header.isSeeded === true,
            inheritedEventCount: 0,
          },
          rows: {
            title: { ver: 1, seq: lastSeq, val: latestTitle },
            agentPreset: { ver: 1, seq: lastSeq, val: 'lead' },
            sessionListMetadata: { ver: 1, seq: lastSeq, val: { blank: !hasTurn, lastPromptAt } },
            researchRun: {
              ver: 1,
              seq: lastSeq,
              val: {
                schemaVersion: 1,
                writeSlug: null,
                readSlug: null,
                kickoffSeen: false,
                pendingAskCallId: null,
                hitlKind: null,
                deliveredPath: null,
                cwd: workspace,
                deliveredTurn: null,
                reopenedAt: null,
                updatedAt: createdAt,
              },
            },
          },
        },
      }))
    }
    sessions.push({ sessionId, logPath, mtimeMs: mtime.getTime() })
  }
  if (sessions.length === 0) throw new Error(`seed-home: 夹具 sessions/ 下没有会话目录（${sessionsDir}）`)
  return { fixtureDir: fixture, home, root, workspace, group, sessions }
}
export function seedFixtureSize(dir: string): { files: number; bytes: number } {
  let bytes = 0
  let files = 0
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, entry.name)
      if (entry.isDirectory()) walk(p)
      else if (entry.isFile()) { files += 1; bytes += statSync(p).size }
      else if (entry.isSymbolicLink() && lstatSync(p).isSymbolicLink()) throw new Error(`seed-home: 夹具含符号链接（${p}）`)
    }
  }
  walk(resolve(dir))
  return { files, bytes }
}
export async function assertBlankHeroBrand(page: SmokePage, { title, badge }: { title: string; badge: string }): Promise<{ ok: boolean; detail: string }> {
  const heroBrand = page.locator('[data-testid="deep-research-hero-brand"]').first()
  const visible = await heroBrand.isVisible({ timeout: 10_000 }).catch(() => false)
  const titleText = visible ? await heroBrand.innerText().catch(() => '') : ''
  const bodyText = await page.evaluate(() => document.body.innerText)
  const noNativeLeak = !/探索未至之境|Into the Unknown|预览版|Preview/.test(
    bodyText.replace(/Preview Notice|预览版说明/g, ''),
  )
  return {
    ok: visible && titleText.includes(title) && titleText.includes(badge) && noNativeLeak,
    detail: titleText.replace(/\s+/g, ' ').trim() || 'heroBrand=absent',
  }
}
export async function dismissCredentialOnboarding(page: SmokePage, timeoutMs = 10_000): Promise<void> {
  const findDialog = async () => {
    const dialogs = page.locator('[role="dialog"]')
    const n = await dialogs.count().catch(() => 0)
    for (let i = 0; i < n; i++) {
      const d = dialogs.nth(i)
      const t = (await d.textContent().catch(() => '')) ?? ''
      if (/Get started|Add API Key|Sign in to your DeepSeek account|开始使用|开始设置|添加 API Key|登录 DeepSeek/.test(t)) return d
    }
    return null
  }
  let dialog = null
  for (let w = 0; w < timeoutMs && dialog === null; w += 250) {
    dialog = await findDialog()
    if (dialog === null) await page.waitForTimeout(250)
  }
  if (dialog === null) return
  const close = dialog.getByRole('button', { name: /^(Close|关闭)$/ }).first()
  if (await close.isVisible().catch(() => false)) await close.click({ force: true, timeout: 5_000 }).catch(() => {})
  if (await findDialog() !== null) await page.keyboard.press('Escape').catch(() => {})
  for (let w = 0; w < 6_000 && (await findDialog()) !== null; w += 250) await page.waitForTimeout(250)
}
