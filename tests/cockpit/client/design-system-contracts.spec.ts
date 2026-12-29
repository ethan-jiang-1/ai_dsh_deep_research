// design-system-contracts.spec.ts — 客户端 CSS 设计系统契约（stylesheet-scan.ts）与 UI 硬编码文案 AST（verify-client-ui-i18n.ts）。
//
// 复用 DSH 0.2.2 上游零 Vitest 静态扫库（不重复造轮子）：
//   ① vendor/dsh/packages/client/ui-theme/tests/stylesheet-scan.ts（parseRules / varReferences）
//   ② vendor/dsh/scripts/verify-client-ui-i18n.ts（findUiI18nViolations TS AST）
//
// 负例留证（内嵌合成违例正反自证）：
//   - CSS 字面色（#fff / --dsw-static-*）、drag 区域泄漏、缺 corner-shape: round、
//     绕过 --dsw-focus-ring-color、elevation+border 双框、未包装 @media (hover: hover) 的 :hover → 各自判红；
//   - 非词典 TSX 字面 UI 文案（如 <button>Save Draft</button>）→ findUiI18nViolations 判红；模型面 operation-prompts 与技术标识（drt_ / /evidence/）显式豁免不误报。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseRules, varReferences } from '../../../vendor/dsh/packages/client/ui-theme/tests/stylesheet-scan.ts'
import { findUiI18nViolations } from '../../../vendor/dsh/scripts/verify-client-ui-i18n.ts'
import { zh } from '../../../packages/deep-research-pack/src/client/locales.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const CLIENT_SRC = join(PACK, 'src', 'client')
const LOCALE_KEYS = new Set(Object.keys(zh))

function collectFiles(dir: string, ext: RegExp): string[] {
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) out.push(...collectFiles(abs, ext))
    else if (ext.test(ent.name)) out.push(abs)
  }
  return out.sort()
}

/**
 * 提取 CSS 中 `@media (hover: hover) { ... }` 的字符区间。
 */
function hoverMediaRanges(cleanCss: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  let from = 0
  while (true) {
    const idx = cleanCss.indexOf('@media (hover: hover)', from)
    if (idx === -1) break
    const open = cleanCss.indexOf('{', idx)
    if (open === -1) break
    let depth = 0
    let end = cleanCss.length
    for (let i = open; i < cleanCss.length; i += 1) {
      if (cleanCss[i] === '{') depth += 1
      else if (cleanCss[i] === '}') {
        depth -= 1
        if (depth === 0) {
          end = i
          break
        }
      }
    }
    spans.push([open, end])
    from = end + 1
  }
  return spans
}

/**
 * 扫描单个 CSS 文件文本的设计系统违例。
 */
export function scanStylesheetContracts(relPath: string, cssText: string) {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const hoverSpans = hoverMediaRanges(clean)
  const rules = parseRules(clean)

  const literalColors: string[] = []
  const staticTokens: string[] = []
  const appRegionDrag: string[] = []
  const missingCornerShape: string[] = []
  const customFocusColor: string[] = []
  const elevationWithBorder: string[] = []
  let unguardedHover = 0
  let coarse1pxBorder = 0
  let offScaleRadius = 0

  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] ?? '').includes(':hover')) {
      const offset = m.index ?? 0
      const inside = hoverSpans.some(([s, e]) => offset >= s && offset <= e)
      if (!inside) unguardedHover += 1
    }
  }

  for (const rule of rules) {
    const selectorDesc = rule.selectors.join(', ')
    const declMap = new Map(rule.declarations)
    const radius = declMap.get('border-radius') ?? ''
    if (/\b(?:999px|9999px|50%)\b/.test(radius) && declMap.get('corner-shape') !== 'round') {
      missingCornerShape.push(`${relPath} (${selectorDesc}): border-radius=${radius} 缺 corner-shape: round`)
    }

    let hasElevationShadow = false
    let hasNeutralBorder = false
    for (const [prop, val] of rule.declarations) {
      if ((prop === 'app-region' || prop === '-webkit-app-region') && val.trim() === 'drag') {
        appRegionDrag.push(`${relPath} (${selectorDesc}): 禁止声明 ${prop}: drag`)
      }
      if (/(?:#[0-9a-f]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|\boklch\s*\()/i.test(val)) {
        literalColors.push(`${relPath} (${selectorDesc}): ${prop}: ${val}`)
      }
      for (const token of varReferences(val)) {
        if (token.startsWith('--dsw-static-')) {
          staticTokens.push(`${relPath} (${selectorDesc}): 禁止硬编码静态令牌 ${token}`)
        }
      }
      if (prop === 'box-shadow' && val !== 'none' && /--dsw-elevation-|\d+px\s+\d+px\s+\d+px/.test(val)) {
        hasElevationShadow = true
      }
      if (/^border(?:-(?:top|right|bottom|left))?$/.test(prop) && /solid\s+var\(--dsw-alias-border/.test(val)) {
        hasNeutralBorder = true
      }
      if (/^border(?:-(?:top|right|bottom|left))?$/.test(prop) && /\b1px\s+solid\s+var\(--dsw-alias-border/.test(val)) {
        coarse1pxBorder += 1
      }
      if (prop === 'border-radius') {
        const stripped = val.replace(/var\(--dsw-radius-[^)]+\)/g, '')
        for (const px of stripped.matchAll(/\b(\d+)px\b/g)) {
          const n = Number(px[1])
          if (n >= 5 && n <= 98) offScaleRadius += 1
        }
      }
    }
    if (hasElevationShadow && hasNeutralBorder) {
      elevationWithBorder.push(`${relPath} (${selectorDesc}): 禁止 elevation shadow 与 neutral border 叠框`)
    }
    if (rule.selectors.some(s => /:focus(?:-visible)?\b/.test(s))) {
      const setsOutlineOrShadow = rule.declarations.some(([p, v]) => (
        (p === 'outline' && !/^(?:none|0)$/.test(v))
        || p === 'outline-color'
        || (p === 'box-shadow' && v !== 'none')
      ))
      const usesToken = rule.declarations.some(([, v]) => v.includes('--dsw-focus-ring-color'))
      if (setsOutlineOrShadow && !usesToken) {
        customFocusColor.push(`${relPath} (${selectorDesc}): 自定义焦点样式必须使用 --dsw-focus-ring-color`)
      }
    }
  }

  return {
    literalColors,
    staticTokens,
    appRegionDrag,
    missingCornerShape,
    customFocusColor,
    elevationWithBorder,
    unguardedHover,
    coarse1pxBorder,
    offScaleRadius,
  }
}

// 只降不升存量棘轮（精确计数字典：缩减后须同 diff 调低或归零；新增 = 红）。
const CSS_LEGACY_RATCHET: Readonly<Record<string, { readonly hover: number; readonly border1px: number; readonly badRadius: number }>> = {
  'src/client/start-and-chrome/DirectoryBrowseDialog.module.css': { hover: 2, border1px: 0, badRadius: 0 },
  'src/client/start-and-chrome/NonLeadHeaderBadge.module.css': { hover: 0, border1px: 0, badRadius: 1 },
  'src/client/research-final/ResearchFinalTab.module.css': { hover: 2, border1px: 0, badRadius: 0 },
  'src/client/research-status/ResearchGuideTab.module.css': { hover: 1, border1px: 0, badRadius: 0 },
  'src/client/research-status/ResearchHeaderPill.module.css': { hover: 1, border1px: 0, badRadius: 1 },
  'src/client/sidebar/ResearchSidebarBrowser.module.css': { hover: 15, border1px: 1, badRadius: 0 },
  'src/client/sidebar/ResearchSidebarShell.module.css': { hover: 8, border1px: 0, badRadius: 0 },
  'src/client/start-and-chrome/StartCard.module.css': { hover: 3, border1px: 0, badRadius: 0 },
  'src/client/defaults/defaults.module.css': { hover: 3, border1px: 0, badRadius: 1 },
  'src/client/method-library/library.module.css': { hover: 1, border1px: 10, badRadius: 2 },
  'src/client/research-graph/graph.module.css': { hover: 1, border1px: 0, badRadius: 2 },
  'src/client/research-status/status.module.css': { hover: 4, border1px: 0, badRadius: 0 },
}

// 模型面文件与纯技术字面量白名单（对应 BUG-055 / 技术前缀不翻译）。
const I18N_EXEMPT_MODEL_FILES = [
  'src/client/method-library/operation-prompts.ts',
]

const TECHNICAL_LITERALS = new Set([
  'drt_',
  'drt_/',
  '/evidence/',
  'drt_/evidence/',
  'researchRef',
  'v',
])

test('① CSS 设计系统契约：零字面色/静态令牌/drag/缺 corner-shape/绕过 focus-ring/双框 + 只降不升棘轮', () => {
  const cssFiles = collectFiles(CLIENT_SRC, /\.css$/)
  assert.ok(cssFiles.length >= 20, `防空语料：client CSS 文件数过少（${cssFiles.length}）`)

  const zeroToleranceIssues: string[] = []
  const ratchetIssues: string[] = []

  for (const abs of cssFiles) {
    const rel = relative(PACK, abs).split('\\').join('/')
    const res = scanStylesheetContracts(rel, readFileSync(abs, 'utf8'))
    zeroToleranceIssues.push(
      ...res.literalColors,
      ...res.staticTokens,
      ...res.appRegionDrag,
      ...res.missingCornerShape,
      ...res.customFocusColor,
      ...res.elevationWithBorder,
    )
    const cap = CSS_LEGACY_RATCHET[rel] ?? { hover: 0, border1px: 0, badRadius: 0 }
    if (res.unguardedHover !== cap.hover) {
      ratchetIssues.push(`${rel}: unguardedHover=${res.unguardedHover}（棘轮=${cap.hover}；${res.unguardedHover > cap.hover ? '禁止新增裸 :hover' : '存量已清减，请同 diff 收紧棘轮'}）`)
    }
    if (res.coarse1pxBorder !== cap.border1px) {
      ratchetIssues.push(`${rel}: coarse1pxBorder=${res.coarse1pxBorder}（棘轮=${cap.border1px}；${res.coarse1pxBorder > cap.border1px ? '禁止新增 1px 粗边框' : '存量已清减，请同 diff 收紧棘轮'}）`)
    }
    if (res.offScaleRadius !== cap.badRadius) {
      ratchetIssues.push(`${rel}: offScaleRadius=${res.offScaleRadius}（棘轮=${cap.badRadius}；${res.offScaleRadius > cap.badRadius ? '禁止新增非令牌圆角' : '存量已清减，请同 diff 收紧棘轮'}）`)
    }
  }

  for (const rel of Object.keys(CSS_LEGACY_RATCHET)) {
    assert.ok(existsSync(join(PACK, rel)), `CSS_LEGACY_RATCHET 失效条目：${rel} 不再存在`)
  }

  assert.deepEqual(zeroToleranceIssues, [], `CSS 设计系统零容忍违规：\n${zeroToleranceIssues.join('\n')}`)
  assert.deepEqual(ratchetIssues, [], `CSS 棘轮违约：\n${ratchetIssues.join('\n')}`)

  // BUG-724（自 browser-plugin.spec.ts 迁入）：包内 CSS 模块前景禁用低对比裸高亮令牌
  const lowContrastHits: string[] = []
  for (const abs of cssFiles) {
    if (!abs.endsWith('.module.css')) continue
    const css = readFileSync(abs, 'utf8')
    const rel = relative(PACK, abs).split('\\').join('/')
    if (/\bcolor:\s*var\(--dsw-alias-state-success-primary\)/.test(css)) lowContrastHits.push(`${rel}: --dsw-alias-state-success-primary`)
    if (/\bcolor:\s*var\(--dsw-alias-state-warn-label\)/.test(css)) lowContrastHits.push(`${rel}: --dsw-alias-state-warn-label`)
    if (/\bcolor:\s*var\(--dsw-alias-label-caption\)/.test(css)) lowContrastHits.push(`${rel}: --dsw-alias-label-caption`)
  }
  assert.deepEqual(lowContrastHits, [], `BUG-724：CSS Module 前景不得直接使用低对比裸令牌：\n${lowContrastHits.join('\n')}`)

  // BUG-047（自 method-library-selection.spec.ts 迁入）：pack client TS/TSX 禁 var(--…) 后拼十六进制 alpha
  const varAlphaRe = /var\(--[A-Za-z0-9-]+\)[0-9a-fA-F]{2}(?![0-9A-Za-z%-])/g
  const varAlphaHits: string[] = []
  for (const abs of collectFiles(CLIENT_SRC, /\.(?:ts|tsx)$/)) {
    const text = readFileSync(abs, 'utf8')
    for (const match of text.matchAll(varAlphaRe)) {
      const line = text.slice(0, match.index).split('\n').length
      varAlphaHits.push(`${relative(PACK, abs).split('\\').join('/')}:${line} ${match[0]}`)
    }
  }
  assert.deepEqual(varAlphaHits, [], `BUG-047：var()+alpha 拼接会被浏览器整条丢弃：\n${varAlphaHits.join('\n')}`)
})

test('② UI 文案 AST（verify-client-ui-i18n）：src/client 零未翻译 UI 硬编码文案', () => {
  for (const rel of I18N_EXEMPT_MODEL_FILES) {
    assert.ok(existsSync(join(PACK, rel)), `I18N_EXEMPT_MODEL_FILES 失效路径：${rel}`)
  }
  const exemptSet = new Set(I18N_EXEMPT_MODEL_FILES)
  const tsFiles = collectFiles(CLIENT_SRC, /\.tsx?$/)
  assert.ok(tsFiles.length >= 100, `防空语料：client TS/TSX 过少（${tsFiles.length}）`)

  const offenders: string[] = []
  for (const abs of tsFiles) {
    const rel = relative(PACK, abs).split('\\').join('/')
    if (exemptSet.has(rel) || rel === 'src/client/contract/styles.ts') continue
    const violations = findUiI18nViolations(rel, readFileSync(abs, 'utf8'))
    for (const v of violations) {
      if (LOCALE_KEYS.has(v.text) || TECHNICAL_LITERALS.has(v.text)) continue
      offenders.push(`${v.file}:${v.line} [${v.reason}] ${JSON.stringify(v.text)}`)
    }
  }

  assert.deepEqual(offenders, [], `src/client 出现未进 zh/en 字典的硬编码 UI 文案：\n${offenders.join('\n')}`)
})

test('③ 反证：合成违例 CSS 与硬编码 JSX 文案必须各自报红', () => {
  const badCss = `
    .card {
      color: #ffffff;
      background: var(--dsw-static-bg-primary);
      -webkit-app-region: drag;
      border-radius: 999px;
      border: 1px solid var(--dsw-alias-border-l1);
      box-shadow: var(--dsw-elevation-shadow-md);
    }
    .btn:hover { opacity: 0.9; }
    .btn:focus-visible { outline: 2px solid #0000ff; }
    .box { border-radius: 13px; }
  `
  const cssRes = scanStylesheetContracts('synthetic/Bad.module.css', badCss)
  assert.ok(cssRes.literalColors.length >= 2, '字面色必须捕获')
  assert.equal(cssRes.staticTokens.length, 1, '--dsw-static-* 必须捕获')
  assert.equal(cssRes.appRegionDrag.length, 1, 'app-region: drag 必须捕获')
  assert.equal(cssRes.missingCornerShape.length, 1, '缺 corner-shape: round 必须捕获')
  assert.equal(cssRes.customFocusColor.length, 1, '绕过 --dsw-focus-ring-color 必须捕获')
  assert.equal(cssRes.elevationWithBorder.length, 1, 'elevation+border 双框必须捕获')
  assert.equal(cssRes.unguardedHover, 1, '裸 :hover 必须捕获')
  assert.equal(cssRes.coarse1pxBorder, 1, '1px 粗边框必须捕获')
  assert.equal(cssRes.offScaleRadius, 1, '越界圆角必须捕获')

  const badTsx = `
    export function BadCard() {
      return <button aria-label="Save Draft">Click Here</button>
    }
  `
  const i18nRes = findUiI18nViolations('src/client/BadCard.tsx', badTsx)
  assert.ok(i18nRes.length >= 2, '硬编码 aria-label 与 JSX 文案必须被 AST 捕获')
  const modelPromptSafe = findUiI18nViolations('src/client/locales/custom.ts', 'export const k = "Safe inside locale"')
  assert.equal(modelPromptSafe.length, 0, 'locales 字典自身不得误报')
})
