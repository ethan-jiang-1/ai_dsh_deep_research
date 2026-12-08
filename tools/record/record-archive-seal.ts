// record-archive-seal.ts — 冻结层封印清单的唯一写入面（对齐 vendor scripts/archived-agent-notes.ts）。
//
// 为什么：`notes/archived/` 的"永久冻结"此前只是声明——实测冻结后仍有 36 次路径改写、1 条真死链，
// 且没有任何清单能判"这一篇被改过"。封印 = 逐文件 sha256 记进 `notes/archived/manifest.json`；
// 门禁 `note-seal` 逐个复算，任何字节改动 / 缺清单 / 多条目一律红。清单只追加不重写：
// 归档动作 = 搬文件 + 插 `Archived:` 行 + `--write` 一次，之后冻结。
//
// 用法：
//   node tools/record/record-archive-seal.ts            # 只校验，漂移即 exit 1（等价门禁口径）
//   node tools/record/record-archive-seal.ts --write    # 重录（新增归档件后唯一合法入口）
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 外部 JSON 边界：只认对象（null/原始值 = 否；数组也算对象）。非 shared isRecord：shared 版排除数组。 */
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ARCHIVE = join(ROOT, 'notes', 'archived')
const MANIFEST = join(ARCHIVE, 'manifest.json')

/** 冻结层全部 Note 的仓内相对路径（`<class>/<file>.md`，排除宪章与清单）。 */
export function sealEntries(root: string = ROOT): string[] {
  const archive = join(root, 'notes', 'archived')
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name)
      if (entry.isDirectory()) { walk(abs); continue }
      if (!entry.name.endsWith('.md')) continue
      if (entry.name === 'AGENTS.md' || entry.name === 'README.md') continue
      out.push(relative(archive, abs).split('\\').join('/'))
    }
  }
  walk(archive)
  return out.sort()
}

/** 单文件封印值（`sha256:<hex>`，上游同形）。 */
export function sealOf(file: string): string {
  return `sha256:${createHash('sha256').update(readFileSync(file)).digest('hex')}`
}

/** 计算应记录的清单。 */
export function buildManifest(root: string = ROOT): { version: number, files: Record<string, string> } {
  const files: Record<string, string> = {}
  for (const rel of sealEntries(root)) files[rel] = sealOf(join(root, 'notes', 'archived', rel))
  return { version: 1, files }
}

/** 对账：返回问题列表（空 = 封印一致）。 */
export function sealProblems(root: string = ROOT): string[] {
  const problems: string[] = []
  const manifestPath = join(root, 'notes', 'archived', 'manifest.json')
  if (!existsSync(manifestPath)) return ['notes/archived/manifest.json 缺席——冻结层没有封印清单（跑 tools/record/record-archive-seal.ts --write）']
  // 外部 JSON 边界：只认对象上的 files 对象（数组/标量/缺席 = 缺 files，不静默猜）。
  let manifest: unknown = null
  try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) } catch (e) { return [`manifest.json 不可解析：${String(e).slice(0, 100)}`] }
  const rawFiles = manifest !== null && typeof manifest === 'object' && 'files' in manifest ? manifest.files : null
  if (!isRecord(rawFiles)) return ['manifest.json 缺 files 对象']
  const files = rawFiles
  const onDisk = sealEntries(root)
  for (const rel of onDisk) {
    const recorded = files[rel]
    if (typeof recorded !== 'string') { problems.push(`未封印：notes/archived/${rel} 不在 manifest.json`); continue }
    const actual = sealOf(join(root, 'notes', 'archived', rel))
    if (actual !== recorded) {
      problems.push(`冻结件被改动：notes/archived/${rel}（清单 ${recorded.slice(0, 19)}…，盘上 ${actual.slice(0, 19)}…）——冻结层不可编辑；修订结论请新开 implemented Note`)
    }
  }
  for (const rel of Object.keys(files)) {
    if (!onDisk.includes(rel)) problems.push(`清单条目失存：notes/archived/${rel}（冻结件不许删除或改名）`)
  }
  return problems
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]
if (isMain) {
  if (process.argv.includes('--write')) {
    const manifest = buildManifest()
    writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`)
    console.log(`record-archive-seal: 封印 ${Object.keys(manifest.files).length} 篇冻结件 → notes/archived/manifest.json`)
  } else {
    const problems = sealProblems()
    if (problems.length) {
      console.error(`record-archive-seal: ${problems.length} 处封印漂移`)
      for (const p of problems.slice(0, 20)) console.error(`  ${p}`)
      process.exit(1)
    }
    console.log(`record-archive-seal: ${sealEntries().length} 篇冻结件封印一致`)
  }
}
