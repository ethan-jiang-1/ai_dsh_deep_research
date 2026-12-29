// provenance.ts — evidence/<id>.md 的离线来源证明（C-lite；keyless 纯 fs）。
//
// 为什么存在：审计的真相根是会话语料；语料缺席时 bundle 只能自述。provenance/<id>.json
// 让一条证据可离线复核：来源类型（web / local-file / command）+ URL/路径 + sha256 + 时间 +
// 通道 + 原文切片。它不是批准证据，也不替代 audit；只把“来源是什么”从散文变成可校对的声明。
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { resolveContainedPath } from '../../../packages/deep-research-pack/src/host/bundle-path.ts'
import { recordOf } from '../shared/unknown-readers.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'

const PROVENANCE_KINDS = ['web', 'local-file', 'command']

/** 审计 finding 的同形条目（evidence-audit 消费）。 */
export interface ProvenanceFinding {
  level: 'MAJOR' | 'CRITICAL'
  file: string
  kind: string
  detail: string
}

/** provenance 扫描结论：`records` 只含 JSON 可解析且 kind 合法的项。 */
export interface ProvenanceScanResult {
  records: Map<string, Record<string, unknown>>
  findings: ProvenanceFinding[]
}

/** 文件 sha256（缺席/不可读 → null，不抛）。 */
export function sha256OfFile(path: string): string | null {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex') } catch { return null }
}

/**
 * 读并校验 provenance/：返回 { records, findings }。
 * records: Map<evidenceId, record>（只含 JSON 可解析且 kind 合法的项）；findings: evidence-audit 同形。
 * 校验：kind 闭集 / local-file 的 path+sha256 必须匹配 / 对应 evidence/<id>.md 必须在场 /
 *       orphan JSON / 非法 JSON / 缺 retrieved_at 或 channel。
 */
export function provenanceOf(bundleDir: string): ProvenanceScanResult {
  const dir = join(bundleDir, 'provenance')
  const records = new Map<string, Record<string, unknown>>()
  const findings: ProvenanceFinding[] = []
  if (!existsSync(dir)) return { records, findings }
  for (const f of readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
    const id = basename(f, '.json')
    const fullPath = join(dir, f)
    try {
      const st = lstatSync(fullPath)
      if (st.isSymbolicLink() || !st.isFile()) {
        findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 非普通文件', detail: '拒绝 symlink 或非普通文件' })
        continue
      }
    } catch {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 不可读', detail: 'lstat 失败' })
      continue
    }
    let parsedRaw: ReturnType<typeof parseStrictJson>
    try {
      parsedRaw = parseStrictJson(readFileSync(fullPath, 'utf8'))
    } catch {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 不可解析', detail: '文件读取失败' })
      continue
    }
    if (!parsedRaw.ok) {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 不可解析', detail: `JSON 解析失败（${parsedRaw.detail}）` })
      continue
    }
    const parsed = parsedRaw.value
    const rec = recordOf(parsed)
    let valid = true
    if (!existsSync(join(bundleDir, 'evidence', `${id}.md`))) {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 孤儿', detail: `没有 evidence/${id}.md` })
      valid = false
    }
    if (rec === null || typeof rec.kind !== 'string' || !PROVENANCE_KINDS.includes(rec.kind)) {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 非法 kind', detail: `kind=${String(rec?.kind)}（允许 ${PROVENANCE_KINDS.join('/')}）` })
      continue
    }
    if (typeof rec.retrieved_at !== 'string' || rec.retrieved_at.trim() === '') {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 缺时间', detail: 'retrieved_at 缺席' })
      valid = false
    }
    if (typeof rec.channel !== 'string' || rec.channel.trim() === '') {
      findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 缺通道', detail: 'channel 缺席' })
      valid = false
    }
    if (rec.kind === 'local-file') {
      if (typeof rec.path !== 'string' || rec.path.trim() === '') {
        findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 缺路径', detail: 'local-file 需要 path' })
        valid = false
      } else if (/^([a-zA-Z]:)?[\\/]/.test(rec.path)) {
        findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 绝对路径', detail: 'local-file path 必须相对 run 根/仓根' })
        valid = false
      } else {
        const contained = resolveContainedPath(bundleDir, rec.path)
        if (contained === null) {
          findings.push({ level: 'CRITICAL', file: `provenance/${f}`, kind: 'provenance 路径越界', detail: `local-file path 必须留在 run bundle 内（拒绝 ../ 与 symlink 外逃）：${rec.path}` })
          valid = false
        } else {
          const actual = sha256OfFile(contained)
          if (actual === null) {
            findings.push({ level: 'CRITICAL', file: `provenance/${f}`, kind: 'local-file 缺席', detail: `读不到 ${rec.path}` })
            valid = false
          } else if (typeof rec.sha256 !== 'string' || rec.sha256.toLowerCase() !== actual) {
            findings.push({ level: 'CRITICAL', file: `provenance/${f}`, kind: 'local-file 哈希不符', detail: `声明 ${String(rec.sha256).slice(0, 12)}… / 实际 ${actual.slice(0, 12)}…` })
            valid = false
          }
        }
      }
    }
    if (rec.kind === 'web') {
      let validWebUrl = false
      if (typeof rec.url === 'string' && rec.url.trim() !== '') {
        try {
          const parsedUrl = new URL(rec.url.trim())
          validWebUrl = parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:'
        } catch {
          validWebUrl = false
        }
      }
      if (!validWebUrl) {
        findings.push({ level: 'MAJOR', file: `provenance/${f}`, kind: 'provenance 缺 URL', detail: 'web 需要非空 http(s) url' })
        valid = false
      }
    }
    if (valid) records.set(id, { ...rec })
  }
  return { records, findings }
}
