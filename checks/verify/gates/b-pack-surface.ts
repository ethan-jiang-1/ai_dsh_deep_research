// b-pack-surface.ts — Domain B · V5.5 出厂面裁剪四方对账与 Host 引擎保活门禁（薄 I/O 壳；纯判据核 = checks/lib/repo/pack-surface.ts）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACK, ROOT, fail, isGateActive } from '../context.ts'
import { evaluatePackSurface } from '../../lib/repo/pack-surface.ts'

const readOrNull = (absPath: string): string | null => (existsSync(absPath) ? readFileSync(absPath, 'utf8') : null)

/**
 * ── surface-disabled-sync（cordis.patch.yml 禁用清单 ↔ bundle-composition ↔ client-ui §2.0 ↔ 双语 README 四方对账，且禁误关 Host 引擎）──
 * 薄壳：缺失文件统一读成 `null` 交给 total 纯判据核 `evaluatePackSurface`，严禁在壳内 `if (existsSync)` 静默跳过。
 */
export function runPackSurface(): void {
  const gate = 'surface-disabled-sync'
  if (!isGateActive(gate)) return
  const problems = evaluatePackSurface({
    patchText: readOrNull(join(PACK, 'cordis.patch.yml')),
    specText: readOrNull(join(ROOT, 'tests', 'vendor', 'bundle-composition.vendor.spec.ts')),
    docText: readOrNull(join(ROOT, 'docs', 'contracts', 'client-ui.md')),
    readmeEnText: readOrNull(join(PACK, 'README.md')),
    readmeZhText: readOrNull(join(PACK, 'README.zh.md')),
    rootReadmeText: readOrNull(join(ROOT, 'README.md')),
  })
  for (const msg of problems) fail(gate, msg)
}
