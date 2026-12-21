// pack-surface.ts — 出厂面裁剪四方对账与 Host 引擎保活的纯判据核（无 I/O）。
//
// 为什么从 checks/verify/gates/b-pack-surface.ts 拆出：判据壳只负责把 6 份文件读成 `string | null`，
// 全部判断逻辑在此 total 函数内完成——缺输入（null）/ 空语料（""）/ 锚点丢失（### 2.0 缺失）/
// 自述篡改（SURFACE_HIDDEN 与 patch 漂移、禁掉受保护 Host 行、根 README 过期）均在进程内毫秒级必红。

/** 绝不可被 bundle patch 禁用的核心 Host 引擎与服务行（前端 UI 关面不得误伤底层引擎）。 */
export const PROTECTED_HOST_ROWS: readonly string[] = ['tool-goal', 'tool-skill', 'permission', 'web', 'shortcuts']

/** `evaluatePackSurface` 的 6 份只读输入（`null` 表示文件缺席）。 */
export interface PackSurfaceInput {
  readonly patchText: string | null
  readonly specText: string | null
  readonly docText: string | null
  readonly readmeEnText: string | null
  readonly readmeZhText: string | null
  readonly rootReadmeText: string | null
}

/**
 * 解析 cordis.patch.yml 顶层 `- id: <id>` 块中所有显式声明 `disabled: true` 的行 ID。
 * 忽略整行注释与行尾注释，保证按块精确归属，不把注释示例或下一块的字段错归到前一块。
 */
export function disabledIdsFromCordisPatch(ymlText: string): string[] {
  const disabled: string[] = []
  let currentId: string | null = null
  let currentDisabled = false
  const flush = (): void => {
    if (currentId !== null && currentDisabled) disabled.push(currentId)
    currentId = null
    currentDisabled = false
  }
  for (const rawLine of ymlText.split('\n')) {
    const line = rawLine.replace(/#.*$/, '')
    const idMatch = /^- id:\s*['"]?([a-z0-9-]+)['"]?\s*$/.exec(line)
    if (idMatch !== null) {
      flush()
      currentId = idMatch[1] ?? null
      continue
    }
    if (/^-\s+/.test(line)) {
      flush()
      continue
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
export function surfaceHiddenFromVendorSpec(specText: string): string[] {
  const match = /const SURFACE_HIDDEN\s*=\s*\[([\s\S]*?)\]/.exec(specText)
  if (match === null) return []
  const body = (match[1] ?? '').replace(/\/\/[^\n]*/g, '')
  return [...body.matchAll(/'([a-z0-9-]+)'/g)].map(m => m[1] ?? '')
}

/**
 * 出厂面禁用清单四方对账（total 纯函数：缺任何必需输入均 fail-loud 返回原因列表）。
 * @returns 问题列表（空数组 = 一致）。
 */
export function evaluatePackSurface(input: PackSurfaceInput): string[] {
  const required: ReadonlyArray<readonly [string, string | null]> = [
    ['packages/deep-research-pack/cordis.patch.yml', input.patchText],
    ['tests/vendor/bundle-composition.vendor.spec.ts', input.specText],
    ['docs/contracts/client-ui.md', input.docText],
    ['packages/deep-research-pack/README.md', input.readmeEnText],
    ['packages/deep-research-pack/README.zh.md', input.readmeZhText],
  ]
  const missing: string[] = []
  for (const [label, content] of required) {
    if (content === null) {
      missing.push(`${label} 缺席——无法完成出厂面禁用清单四方对账`)
    }
  }
  if (missing.length > 0) return missing

  const patchText = input.patchText as string
  const specText = input.specText as string
  const docText = input.docText as string
  const readmeEnText = input.readmeEnText as string
  const readmeZhText = input.readmeZhText as string

  const problems: string[] = []
  const disabledIds = disabledIdsFromCordisPatch(patchText)
  const hiddenIds = surfaceHiddenFromVendorSpec(specText)
  if (disabledIds.length < 7) {
    problems.push(`防空语料：cordis.patch.yml 只解析到 ${disabledIds.length} 条 disabled: true 行（预期 ≥ 7）`)
    return problems
  }
  if (hiddenIds.length < 7) {
    problems.push(`防空语料：bundle-composition.vendor.spec.ts SURFACE_HIDDEN 只解析到 ${hiddenIds.length} 项（预期 ≥ 7）`)
    return problems
  }

  const disabledSet = new Set(disabledIds)
  const hiddenSet = new Set(hiddenIds)

  const killedHost = PROTECTED_HOST_ROWS.filter(id => disabledSet.has(id))
  if (killedHost.length > 0) {
    problems.push(`cordis.patch.yml 误禁用了受保护的 Host/基础服务行：${killedHost.join(', ')}——只许禁用对应 ui-* 前端面，严禁破坏底层引擎`)
  }

  const missingInSpec = disabledIds.filter(id => !hiddenSet.has(id))
  if (missingInSpec.length > 0) {
    problems.push(`cordis.patch.yml 的 disabled: true 行未登记到 bundle-composition SURFACE_HIDDEN：${missingInSpec.join(', ')}（修正 = tests/vendor/bundle-composition.vendor.spec.ts）`)
  }
  const extraInSpec = hiddenIds.filter(id => !disabledSet.has(id))
  if (extraInSpec.length > 0) {
    problems.push(`bundle-composition SURFACE_HIDDEN 存在未在 cordis.patch.yml 禁用的幽灵条目：${extraInSpec.join(', ')}`)
  }

  const secStart = docText.indexOf('### 2.0')
  const secEnd = secStart === -1 ? -1 : docText.indexOf('\n### ', secStart + 8)
  const sec20 = secStart === -1 ? '' : docText.slice(secStart, secEnd === -1 ? docText.length : secEnd)
  if (sec20 === '') {
    problems.push('docs/contracts/client-ui.md 缺少 ### 2.0 出厂面契约节')
  } else {
    const missingInDoc = disabledIds.filter(id => !sec20.includes(`\`${id}\``))
    if (missingInDoc.length > 0) {
      problems.push(`cordis.patch.yml 的 disabled: true 行未在 docs/contracts/client-ui.md §2.0 登记：${missingInDoc.join(', ')}`)
    }
  }

  const readmes: ReadonlyArray<readonly [string, string]> = [
    ['packages/deep-research-pack/README.md', readmeEnText],
    ['packages/deep-research-pack/README.zh.md', readmeZhText],
  ]
  for (const [label, text] of readmes) {
    const missingInReadme = disabledIds.filter(id => !text.includes(`\`${id}\``))
    if (missingInReadme.length > 0) {
      problems.push(`${label} 漏披露 cordis.patch.yml 的 host 级禁用行：${missingInReadme.join(', ')}`)
    }
  }

  // 当 ui-plugin-manager 已被禁用时，根 README 必须可读且不得再用「装好的标志：Plugins 页 → Installed plugins」误导用户验收。
  if (disabledSet.has('ui-plugin-manager')) {
    if (input.rootReadmeText === null) {
      problems.push('README.md 缺席——ui-plugin-manager 已禁用时无法核验装好标志指引（fail-loud）')
    } else if (/装好的标志[:：][^\n]*Plugins\s*页[^\n]*Installed plugins/.test(input.rootReadmeText)) {
      problems.push('README.md 仍以「Plugins 页 → Installed plugins」作为装好标志，但 cordis.patch.yml 已禁用 ui-plugin-manager（改指 dsh-deep-research-doctor / --dump-config）')
    }
  }

  return problems
}
