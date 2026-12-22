/**
 * secret-scan — 交付物里的高置信凭据形态检测（纯文本，不读盘）。
 *
 * 为什么只收高置信模式：研究证据经常引用安全题材的示例代码/文档；`token=`、`api_key=` 这类
 * 泛化词会大面积误伤，把正常交付判红。这里只认**格式本身即凭据**的形态；报告只给
 * `path/line/kind`，不回显命中原文（否则扫描器自己成了泄漏面）。
 *
 * 边界：这是交付物的**最后一道**卫生检查，不是完整的秘密治理；证据卡里的引用由作者负责。
 */
const PATTERNS = [
  { kind: 'provider-key', re: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{20,}\b/ },
  { kind: 'github-token', re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b/ },
  { kind: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { kind: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { kind: 'slack-token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/ },
  { kind: 'private-key', re: /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/ },
  { kind: 'bearer-token', re: /\bBearer\s+[a-z0-9._~+/=-]{20,}/i },
]

/** 一处命中（只给 kind/line：不回显命中原文）。 */
export interface SecretHit {
  kind: string
  line: number
}

/** 带路径的命中。 */
export interface SecretFinding extends SecretHit {
  path: string
}

/** 端到端扫描判据核的结果（CLI 壳与进程内单测共享的出口形状）。 */
export interface SecretScanResult {
  exitCode: 0 | 1 | 2
  fileCount: number
  findings: SecretFinding[]
  lines: string[]
  summary: string
}

/**
 * 单段文本的命中（行号 1-based；只给 kind/line）。
 */
export function findSecrets(text: string): SecretHit[] {
  const out: SecretHit[] = []
  const lines = text.split('\n')
  for (const [index, line] of lines.entries()) {
    for (const { kind, re } of PATTERNS) {
      if (re.test(line)) out.push({ kind, line: index + 1 })
    }
  }
  return out
}

/**
 * 扫描 `{path,text}` 列表；返回带路径的命中（按 path/line/kind 排序，去重同 kind 同行）。
 */
export function scanSecrets(entries: readonly { path: string, text: string }[]): SecretFinding[] {
  const out: SecretFinding[] = []
  for (const { path, text } of entries) {
    const seen = new Set<string>()
    for (const hit of findSecrets(text)) {
      const key = `${String(hit.line)}:${hit.kind}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ path, ...hit })
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : a.line - b.line))
}

import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const DELIVERABLE_FILES = ['final.md', 'acceptance.md', 'delivered.json', 'manifest.json', 'audit.md', 'node-gate.md']
const PROCESS_FILES = ['run.md', 'question.md', 'topics.md', 'plan.md', 'leads.md', 'findings.md', 'review.md', 'journal.md']

/**
 * 按范围枚举 run bundle 待扫描相对路径（默认只扫交付物面，all=true 才加过程件与 evidence/provenance）。
 */
export function collectSecretScanFiles(bundleRoot: string, { all = false }: { all?: boolean } = {}): string[] {
  const files: string[] = []
  const add = (rel: string): void => {
    try {
      const st = lstatSync(join(bundleRoot, rel))
      if (st.isSymbolicLink() || !st.isFile()) return
      files.push(rel)
    } catch {
      /* missing file */
    }
  }
  for (const rel of DELIVERABLE_FILES) add(rel)
  const finalDir = join(bundleRoot, 'final')
  if (existsSync(finalDir)) {
    const finalStat = lstatSync(finalDir)
    if (finalStat.isSymbolicLink() || !finalStat.isDirectory()) {
      throw new Error(`secret-scan: final/ 不是真实目录（拒绝 symlink 或非目录）：${finalDir}`)
    }
    // BUG-868：正式交付物不只有 .md——final/*.html、final/brief*.json 与大小写 .MD 也要进
    // secret 扫描面；递归枚举普通文件，符号链接不读穿（与原 hygiene 的边界一致）。
    const walkFinal = (dir: string, prefix: string): void => {
      for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (ent.isSymbolicLink()) continue
        if (ent.isDirectory()) { walkFinal(join(dir, ent.name), `${prefix}${ent.name}/`); continue }
        if (ent.isFile()) files.push(`final/${prefix}${ent.name}`)
      }
    }
    walkFinal(finalDir, '')
  }
  if (all) {
    for (const rel of PROCESS_FILES) add(rel)
    // BUG-895：--all 走全 bundle 递归（含 review/claims.json / readiness.json / verdicts-rN.json、
    // plan/、protocol/、waves/…）；旧实现只枚举 evidence/provenance，review 的 claim 工件漏扫。
    const seen = new Set(files)
    const walk = (dir: string, prefix = ''): void => {
      for (const ent of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (ent.isSymbolicLink() || ent.name === '.git' || ent.name === 'node_modules') continue
        const rel = prefix === '' ? ent.name : `${prefix}/${ent.name}`
        if (ent.isDirectory()) { walk(join(dir, ent.name), rel); continue }
        if (!ent.isFile() || seen.has(rel)) continue
        seen.add(rel)
        files.push(rel)
      }
    }
    walk(bundleRoot)
  }
  return files
}

/**
 * 端到端扫描判据核（CLI 壳与进程内单测共享同一范围/豁免/退出码语义）。
 */
export function evaluateSecretScan(bundleRoot: string, { all = false, allowLegacy = false }: { all?: boolean, allowLegacy?: boolean } = {}): SecretScanResult {
  if (!existsSync(bundleRoot)) {
    return { exitCode: 2, fileCount: 0, findings: [], lines: [], summary: `secret-scan: bundle 不存在：${bundleRoot}` }
  }
  const files = collectSecretScanFiles(bundleRoot, { all })
  const entries = files.map(rel => ({ path: rel, text: readFileSync(join(bundleRoot, rel), 'utf8') }))
  if (entries.length === 0) {
    // BUG-895：扫到 0 个文件不得报「干净」（checks/AGENTS 防空语料纪律）。
    return { exitCode: 1, fileCount: 0, findings: [], lines: [], summary: 'secret-scan: 扫描面为空（0 个文件）——不得当作干净（防空语料）' }
  }
  const findings = scanSecrets(entries)
  const lines = findings.map(f => formatSecretFinding(f))
  if (findings.length === 0) {
    return {
      exitCode: 0,
      fileCount: entries.length,
      findings,
      lines,
      summary: `secret-scan: 干净（${String(entries.length)} 个文件${all ? '，含证据' : '，交付物面'}）`,
    }
  }
  if (allowLegacy) {
    return {
      exitCode: 0,
      fileCount: entries.length,
      findings,
      lines,
      summary: `secret-scan: ${String(findings.length)} 处（旧 bundle 显式豁免，只报告）`,
    }
  }
  return {
    exitCode: 1,
    fileCount: entries.length,
    findings,
    lines,
    summary: `secret-scan: ${String(findings.length)} 处高置信凭据——交付前删除/换成引用（${all ? '含证据' : '可用 --all 扫证据'}）`,
  }
}

/** 人类可读的一行（绝不带命中原文）。 */
export function formatSecretFinding(finding: SecretFinding): string {
  return `${finding.path}:${String(finding.line)}  ${finding.kind}（高置信凭据形态；值已隐去）`
}
