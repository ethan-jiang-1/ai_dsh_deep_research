// unconsumed-evidence —— B1（critic 差集出题）的机械基座：evidence/ 池中未被 findings.md
// 引用的证据卡清单（oss-dr 借鉴 B1 / Co-STORM Moderator 策略：检索到但未被采用的信息是
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
export interface UnconsumedEvidence {
  findingsPresent: boolean
  total: number
  cited: number
  unconsumed: string[]
}
export function unconsumedEvidence(bundleDir: string): UnconsumedEvidence {
  const evDir = join(bundleDir, 'evidence')
  const cards: string[] = existsSync(evDir)
    ? readdirSync(evDir).filter(f => f.endsWith('.md')).sort()
    : []
  const findingsPath = join(bundleDir, 'findings.md')
  const findings: string | null = existsSync(findingsPath) ? readFileSync(findingsPath, 'utf8') : null
  const esc = (raw: string) => raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const isCited = (card: string) => findings !== null && new RegExp(`(?:^|[^A-Za-z0-9_.-])${esc(card)}(?![A-Za-z0-9_.-])`).test(findings)
  const unconsumed = findings === null ? [...cards] : cards.filter(c => !isCited(c))
  return {
    findingsPresent: findings !== null,
    total: cards.length,
    cited: cards.length - unconsumed.length,
    unconsumed,
  }
}
