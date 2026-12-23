// checks/lib/channel/mirror-sync.ts —— 漂移恢复快路径的分类判据（BUG-435 修法 A）。
//
// 为什么存在：boot-run 漂移门曾只报红、恢复只有整包重建一条路（≈2–3 min + 换 token），
// 报错文本承诺的"逐文件 cp 同步"无实现。DSH 原生机制（vendor client-hmr node 半，500ms
// stat-poll → clientModules.rebuilt）让 **client 产物**盘上替换即可被运行进程热载——
// 不重启、不换 token。但 host 运行时文件（lib/*.js host 半 / presets / content / yml…）
// 在 boot 时装载并缓存于进程，同步盘上文件不更新加载面——混入 host 漂移必须拒绝快路径。
// 分类判据下沉本模块（纯函数 + 薄 fs 读），bash sync_mirror 与契约测试共用同一份。
//
// 非运行时类（G-20 同原则：不改变页面行为）= README/LICENSE + *.d.ts 类型声明。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMain } from '../shared/cli-entry.ts'

/** 非运行时文档文件（漂移只提示，不判红；同步无害）。 */
const DOC_FILES = new Set(['README.md', 'README.zh.md', 'LICENSE'])

// 保留本地版（不迁 `shared/unknown-readers.ts`）：本版把数组也当记录（canonical `recordOf` 排除数组），数组分支不同。
/** JSON 载荷的最小可读视图（package.json 是 unknown，收窄只此处一次）。 */
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null

/** catch 到的任意 throw 值 → 诊断文本。 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 漂移分类计划（未知文件默认 host）。 */
export interface DriftPlan {
  client: string[]
  doc: string[]
  host: string[]
}

/**
 * client 产物在发布集里的相对路径，取自 exports["./client"]（唯一真源，不手写第二份）。
 * 缺 ./client 导出或形态非法 → fail-loud（不猜路径）。
 * @param packDir pack 源目录（含 package.json）。
 */
export function clientArtifactRel(packDir: string): string {
  const pkg: unknown = JSON.parse(readFileSync(join(packDir, 'package.json'), 'utf8'))
  const entry = asRecord(asRecord(pkg)?.exports)?.['./client']
  const target = typeof entry === 'string' ? entry : asRecord(entry)?.default
  if (typeof target !== 'string' || target === '') {
    throw new Error(`mirror-sync: ${packDir} exports["./client"] 缺席或无 default 字符串——无法定位 client 产物`)
  }
  return target.replace(/^\.\//, '')
}

/**
 * 把漂移文件集分成三桶：client（可热载）/ doc（非运行时）/ host（须重建）。
 * 未知文件默认 host——fail-safe：不认识的不许走快路径。
 * @param input pack 源目录 + 漂移相对路径集。
 */
export function classifyDrift({ packDir, driftRels }: { packDir: string, driftRels: string[] }): DriftPlan {
  const clientRel = clientArtifactRel(packDir)
  const plan: DriftPlan = { client: [], doc: [], host: [] }
  for (const rel of driftRels) {
    // BUG-1190：拒绝路径穿越、绝对路径与反斜杠，防写穿 $PROFDIR。
    if (rel === '' || rel.startsWith('/') || rel.startsWith('\\') || rel.includes('\\') || /^[A-Za-z]:/.test(rel) || rel.split('/').some(seg => seg === '' || seg === '.' || seg === '..')) {
      throw new Error(`mirror-sync: 非法漂移相对路径（拒绝越界同步）：${rel}`)
    }
    if (rel === clientRel) plan.client.push(rel)
    else if (DOC_FILES.has(rel) || rel.endsWith('.d.ts')) plan.doc.push(rel)
    else plan.host.push(rel)
  }
  return plan
}

// CLI（bash sync_mirror 消费）：stdin 逐行漂移 rel → stdout 逐行 host 漂移 rel；
// exit 0 = 无 host 漂移（可就地同步），exit 1 = 有 host 漂移（须重建）。
if (isMain(import.meta.url)) {
  const packDir = process.argv[2]
  if (packDir === undefined) { console.error('usage: mirror-sync.ts <packDir> < drift-rels'); process.exit(2) }
  let text = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => { text += chunk })
  process.stdin.on('end', () => {
    const driftRels = text.split('\n').map(line => line.trim()).filter(Boolean)
    const plan = ((): DriftPlan => {
      try { return classifyDrift({ packDir, driftRels }) } catch (error) {
        console.error(messageOf(error)); process.exit(2)
      }
    })()
    for (const rel of plan.host) console.log(rel)
    process.exit(plan.host.length > 0 ? 1 : 0)
  })
}
