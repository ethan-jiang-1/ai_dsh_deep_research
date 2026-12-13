// b-pack-surface.ts — Domain B · V5.5 出厂面裁剪四方对账与 Host 引擎保活门禁（从 b-pack.ts 拆出以守住 550 行上限）。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PACK, ROOT, fail, isGateActive } from '../context.ts'

/** 绝不可被 bundle patch 禁用的核心 Host 引擎与服务行（前端 UI 关面不得误伤底层引擎）。 */
const PROTECTED_HOST_ROWS = ['tool-goal', 'tool-skill', 'permission', 'web', 'shortcuts']

/**
 * 解析 cordis.patch.yml 顶层 `- id: <id>` 块中所有显式声明 `disabled: true` 的行 ID。
 * 忽略整行注释与行尾注释，保证按块精确归属，不把注释示例或下一块的字段错归到前一块。
 */
function disabledIdsFromCordisPatch(ymlText: string): string[] {
  const disabled: string[] = []
  let currentId: string | null = null
  let currentDisabled = false
  const flush = () => {
    if (currentId !== null && currentDisabled) disabled.push(currentId)
    currentId = null
    currentDisabled = false
  };
  for (const rawLine of ymlText.split('\n')) {
    const line = rawLine.replace(/#.*$/, '')
    const idMatch = /^- id:\s*['"]?([a-z0-9-]+)['"]?\s*$/.exec(line)
    if (idMatch !== null) {
      flush()
      currentId = idMatch[1] ?? null
      continue;
    }
    if (/^-\s+/.test(line)) {
      flush()
      continue;
    }
    if (currentId !== null && /^\s+disabled:\s*true\s*$/.test(line)) {
      currentDisabled = true
    }
  }
  flush()
  return disabled
}

/**
 * 解析 `tests/vendor/bundle-composition.vendor.spec.ts` 中的 `SURFACE_HIDDEN = [...]` 列表。
 */
function surfaceHiddenFromVendorSpec(specText: string): string[] {
  const match = /const SURFACE_HIDDEN\s*=\s*\[([\s\S]*?)\]/.exec(specText)
  if (match === null) return []
  const body = (match[1] ?? '').replace(/\/\/[^\n]*/g, '')
  return [...body.matchAll(/'([a-z0-9-]+)'/g)].map(m => m[1] ?? '')
}

/**
 * ── surface-disabled-sync（cordis.patch.yml 禁用清单 ↔ bundle-composition ↔ client-ui §2.0 ↔ 双语 README 四方对账，且禁误关 Host 引擎）──
 * 为什么：V5.5 用 Loader `disabled: true` 收口 26 项前端工程/开发者面；若四处清单漂移（改了 patch 漏更组合测试、合同或双语披露），
 * 或有人在收口时把底层 Host 服务（`tool-goal`/`tool-skill`/`permission`/`web`/`shortcuts`）一并关掉，单看任一文件都不会露馅。
 */
export function runPackSurface() {
  const gate = 'surface-disabled-sync'
  if (!isGateActive(gate)) return
  const patchPath = join(PACK, 'cordis.patch.yml')
  const specPath = join(ROOT, 'tests', 'vendor', 'bundle-composition.vendor.spec.ts')
  const docPath = join(ROOT, 'docs', 'contracts', 'client-ui.md')
  const readmeEnPath = join(PACK, 'README.md')
  const readmeZhPath = join(PACK, 'README.zh.md')

  const surfaceFiles: Array<[string, string]> = [
    ['packages/deep-research-pack/cordis.patch.yml', patchPath],
    ['tests/vendor/bundle-composition.vendor.spec.ts', specPath],
    ['docs/contracts/client-ui.md', docPath],
    ['packages/deep-research-pack/README.md', readmeEnPath],
    ['packages/deep-research-pack/README.zh.md', readmeZhPath],
  ]
  for (const [label, p] of surfaceFiles) {
    if (!existsSync(p)) {
      fail(gate, `${label} 缺席——无法完成出厂面禁用清单四方对账`)
      return;
    }
  }

  const disabledIds = disabledIdsFromCordisPatch(readFileSync(patchPath, 'utf8'))
  const hiddenIds = surfaceHiddenFromVendorSpec(readFileSync(specPath, 'utf8'))
  if (disabledIds.length < 7) {
    fail(gate, `防空语料：cordis.patch.yml 只解析到 ${disabledIds.length} 条 disabled: true 行（预期 ≥ 7）`)
    return;
  }
  if (hiddenIds.length < 7) {
    fail(gate, `防空语料：bundle-composition.vendor.spec.ts SURFACE_HIDDEN 只解析到 ${hiddenIds.length} 项（预期 ≥ 7）`)
    return;
  }

  const disabledSet = new Set(disabledIds)
  const hiddenSet = new Set(hiddenIds)

  const killedHost = PROTECTED_HOST_ROWS.filter(id => disabledSet.has(id))
  if (killedHost.length > 0) {
    fail(gate, `cordis.patch.yml 误禁用了受保护的 Host/基础服务行：${killedHost.join(', ')}——只许禁用对应 ui-* 前端面，严禁破坏底层引擎`)
  }

  const missingInSpec = disabledIds.filter(id => !hiddenSet.has(id))
  if (missingInSpec.length > 0) {
    fail(gate, `cordis.patch.yml 的 disabled: true 行未登记到 bundle-composition SURFACE_HIDDEN：${missingInSpec.join(', ')}（修正 = tests/vendor/bundle-composition.vendor.spec.ts）`)
  }
  const extraInSpec = hiddenIds.filter(id => !disabledSet.has(id))
  if (extraInSpec.length > 0) {
    fail(gate, `bundle-composition SURFACE_HIDDEN 存在未在 cordis.patch.yml 禁用的幽灵条目：${extraInSpec.join(', ')}`)
  }

  const clientUi = readFileSync(docPath, 'utf8')
  const secStart = clientUi.indexOf('### 2.0')
  const secEnd = secStart === -1 ? -1 : clientUi.indexOf('\n### ', secStart + 8)
  const sec20 = secStart === -1 ? '' : clientUi.slice(secStart, secEnd === -1 ? clientUi.length : secEnd)
  if (sec20 === '') {
    fail(gate, 'docs/contracts/client-ui.md 缺少 ### 2.0 出厂面契约节')
  } else {
    const missingInDoc = disabledIds.filter(id => !sec20.includes(`\`${id}\``))
    if (missingInDoc.length > 0) {
      fail(gate, `cordis.patch.yml 的 disabled: true 行未在 docs/contracts/client-ui.md §2.0 登记：${missingInDoc.join(', ')}`)
    }
  }

  const readmeFiles: Array<[string, string]> = [
    ['packages/deep-research-pack/README.md', readmeEnPath],
    ['packages/deep-research-pack/README.zh.md', readmeZhPath],
  ]
  for (const [label, p] of readmeFiles) {
    const text = readFileSync(p, 'utf8')
    const missingInReadme = disabledIds.filter(id => !text.includes(`\`${id}\``))
    if (missingInReadme.length > 0) {
      fail(gate, `${label} 漏披露 cordis.patch.yml 的 host 级禁用行：${missingInReadme.join(', ')}`)
    }
  }

  // 当 ui-plugin-manager 已被禁用时，根 README 不得再用「装好的标志：Plugins 页 → Installed plugins」误导用户验收。
  if (disabledSet.has('ui-plugin-manager')) {
    const rootReadmePath = join(ROOT, 'README.md')
    if (existsSync(rootReadmePath)) {
      const rootReadme = readFileSync(rootReadmePath, 'utf8')
      if (/装好的标志[:：][^\n]*Plugins\s*页[^\n]*Installed plugins/.test(rootReadme)) {
        fail(gate, 'README.md 仍以「Plugins 页 → Installed plugins」作为装好标志，但 cordis.patch.yml 已禁用 ui-plugin-manager（改指 dsh-deep-research-doctor / --dump-config）')
      }
    }
  }
}
