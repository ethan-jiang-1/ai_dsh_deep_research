// boundary-surfaces.spec.ts — Uncovered locale sub-dictionary, runtime style-patch (BUG-748 350px
// narrow viewport / BUG-733 @media print / refcount coexistence), and CSS Modules scoping invariants.
//
// Zero duplication with existing suites:
//   - Merged zh/en key parity & en CJK checks live in tests/cockpit/client/locales/client-locale.spec.ts
//     and tests/cockpit/client/method-library/locales.spec.ts.
//   - CLI exit contracts live in tests/checks/shared/cli-exit-contract.test.ts + checks/smoke/cli-exit.e2e.ts.
//   - CSS token/color/hover/border/radius ratchets live in tests/cockpit/client/design-system-contracts.spec.ts.
//   - BUG-1258/1259 & BUG-642/657 presence checks live in final-lifecycle.spec.ts & browser-plugin.spec.ts.
//
// Here we guard only the unguarded seams:
//   1. Sub-dictionary parity/placeholders/en-CJK for zhFold/enFold, zhCockpit/enCockpit, zhV55/enV55,
//      preset-fallback, plus zero cross-dictionary key collisions across spread layers.
//   2. Runtime DOM invariants of installCockpitStylePatches() & installFinalPrintStyles() under isolated
//      jsdom (all rules scoped under html[data-dsh-deep-research], BUG-748 hero top-align rules,
//      zero hashed CSS Module selectors, @media print shell hiding & refcount coexistence on dispose).
//   3. CSS Modules scoping (zero unanchored bare :global(...) leaks) & ResearchFinalTab @media print
//      collapse/unfold rules via vendor stylesheet-scan.ts parseRules.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseRules } from '../../../vendor/dsh/packages/client/ui-theme/tests/stylesheet-scan.ts'
import { zhFold } from '../../../packages/deep-research-pack/src/client/locales/zh-fold.ts'
import { enFold } from '../../../packages/deep-research-pack/src/client/locales/en-fold.ts'
import { zhCockpit } from '../../../packages/deep-research-pack/src/client/locales/zh-cockpit.ts'
import { enCockpit } from '../../../packages/deep-research-pack/src/client/locales/en-cockpit.ts'
import { zhV55 } from '../../../packages/deep-research-pack/src/client/locales/zh-v55.ts'
import { enV55 } from '../../../packages/deep-research-pack/src/client/locales/en-v55.ts'
import {
  agentPresetFallbackEn,
  agentPresetFallbackZh,
} from '../../../packages/deep-research-pack/src/client/locales/preset-fallback.ts'
import {
  COCKPIT_HOST_OVERRIDE_SELECTORS,
  installCockpitStylePatches,
  installFinalPrintStyles,
} from '../../../packages/deep-research-pack/src/client/contract/styles.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CLIENT_SRC = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')
const CJK_RE = /[\u4e00-\u9fa5]/
const MARKER_PREFIX = 'html[data-dsh-deep-research]'
const HASHED_CLASS_RE = /\.[A-Za-z0-9_-]*_[A-Za-z0-9]{5,}\b/

const placeholdersOf = (text: string): string[] =>
  [...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map(m => m[1] ?? '').sort()

function localePairIssues(label: string, zhDict: Record<string, string>, enDict: Record<string, string>): string[] {
  const issues: string[] = []
  const zhKeys = Object.keys(zhDict).sort()
  const enKeys = Object.keys(enDict).sort()
  const zhSet = new Set(zhKeys)
  const enSet = new Set(enKeys)
  for (const key of zhKeys) {
    if (!enSet.has(key)) issues.push(`${label}: missing en key "${key}"`)
  }
  for (const key of enKeys) {
    if (!zhSet.has(key)) issues.push(`${label}: extra en key "${key}"`)
  }
  for (const key of zhKeys) {
    if (!enSet.has(key)) continue
    const zv = zhDict[key] ?? ''
    const ev = enDict[key] ?? ''
    if (zv.trim() === '') issues.push(`${label}: empty zh.${key}`)
    if (ev.trim() === '') issues.push(`${label}: empty en.${key}`)
    if (CJK_RE.test(ev)) issues.push(`${label}: en.${key} contains CJK: ${ev}`)
    if (placeholdersOf(zv).join(',') !== placeholdersOf(ev).join(',')) {
      issues.push(`${label}: placeholder mismatch on "${key}"`)
    }
  }
  return issues
}

function keyCollisions(labelA: string, a: Record<string, string>, labelB: string, b: Record<string, string>): string[] {
  return Object.keys(a)
    .filter(key => Object.hasOwn(b, key))
    .map(key => `shadowed locale key "${key}" in both ${labelA} and ${labelB}`)
}

function withStyleDocument<T>(run: (doc: Document) => T): T {
  const rawJsdom: unknown = createRequire(import.meta.url)('jsdom')
  if (typeof rawJsdom !== 'object' || rawJsdom === null || !('JSDOM' in rawJsdom) || typeof rawJsdom.JSDOM !== 'function') {
    throw new Error('Failed to load jsdom module')
  }
  const instance: unknown = new (rawJsdom.JSDOM as new (html: string) => { window: { document: Document } })(
    '<!doctype html><html><head></head><body></body></html>',
  )
  const domDoc = typeof instance === 'object' && instance !== null && 'window' in instance
    && typeof instance.window === 'object' && instance.window !== null && 'document' in instance.window
    ? (instance.window.document as Document)
    : null
  if (domDoc === null) throw new Error('Failed to initialize jsdom document')
  const prevDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', { value: domDoc, configurable: true, writable: true })
  try {
    return run(domDoc)
  } finally {
    if (prevDescriptor !== undefined) Object.defineProperty(globalThis, 'document', prevDescriptor)
    else Reflect.deleteProperty(globalThis, 'document')
  }
}

function collectCssModules(dir: string): string[] {
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) out.push(...collectCssModules(abs))
    else if (ent.name.endsWith('.module.css')) out.push(abs)
  }
  return out.sort()
}

function unanchoredGlobalSelectors(cssText: string): string[] {
  const clean = cssText.replace(/\/\*[\s\S]*?\*\//g, ' ')
  const bad: string[] = []
  for (const rule of parseRules(clean)) {
    for (const sel of rule.selectors) {
      if (!sel.includes(':global(')) continue
      const withoutGlobal = sel.replace(/:global\([^)]*\)/g, '')
      const hasLocalClass = /\.[A-Za-z_][A-Za-z0-9_-]*/.test(withoutGlobal)
      const isScopedHostAttr = /:global\((?:html)?\[data-(?:platform|windows-titlebar|fullscreen)/.test(sel)
      if (!hasLocalClass && !isScopedHostAttr) bad.push(sel.trim())
    }
  }
  return bad
}

test('locale sub-dictionaries: direct parity, placeholders, zero en CJK, and zero spread shadowing', () => {
  assert.ok(Object.keys(zhFold).length >= 50, 'anti-empty guard: zhFold')
  assert.ok(Object.keys(zhCockpit).length >= 50, 'anti-empty guard: zhCockpit')
  const issues = [
    ...localePairIssues('fold', zhFold, enFold),
    ...localePairIssues('cockpit', zhCockpit, enCockpit),
    ...localePairIssues('v55', zhV55, enV55),
    ...localePairIssues('preset-fallback', agentPresetFallbackZh, agentPresetFallbackEn),
    ...keyCollisions('zhFold', zhFold, 'zhCockpit', zhCockpit),
    ...keyCollisions('enFold', enFold, 'enCockpit', enCockpit),
    ...keyCollisions('zhV55', zhV55, 'zhFold', zhFold),
  ]
  assert.deepEqual(issues, [], issues.join('\n'))

  // Negative controls for locale validator
  assert.ok(localePairIssues('neg', { a: '你好 {n}' }, {}).some(i => i.includes('missing en key')))
  assert.ok(localePairIssues('neg', { a: '你好' }, { a: 'Hello 你好' }).some(i => i.includes('contains CJK')))
  assert.ok(localePairIssues('neg', { a: '共 {n} 项' }, { a: 'Total {m}' }).some(i => i.includes('placeholder mismatch')))
  assert.ok(keyCollisions('a', { shared: '1' }, 'b', { shared: '2' }).length === 1)
})

test('runtime style patches: scoping, BUG-748 350px hero clamp, BUG-733 print rules, and refcount lifecycle', () => {
  withStyleDocument((doc) => {
    const disposeCockpit = installCockpitStylePatches()
    try {
      assert.equal(doc.documentElement.hasAttribute('data-dsh-deep-research'), true)
      const tags = [...doc.head.querySelectorAll('style[data-dsh-deep-research]')]
      assert.equal(tags.length, 7, 'expected 7 cockpit patch <style> tags')
      for (const tag of tags) {
        const css = tag.textContent ?? ''
        const name = tag.getAttribute('data-dsh-deep-research') ?? 'unnamed'
        assert.ok(css.trim() !== '', `${name} style tag must be non-empty`)
        for (const line of css.split('\n').map(l => l.trim()).filter(Boolean)) {
          assert.ok(line.startsWith(MARKER_PREFIX), `${name} rule must scope under ${MARKER_PREFIX}: ${line}`)
        }
        assert.equal(HASHED_CLASS_RE.test(css), false, `${name} must not depend on hashed CSS Module class names`)
      }

      const heroCss = doc.head.querySelector('style[data-dsh-deep-research="hero-top-align"]')?.textContent ?? ''
      assert.match(heroCss, /\[data-content-phase="hero"\]\{[^}]*justify-content:flex-start/)
      assert.match(heroCss, /\[data-content-phase="hero"\]\{[^}]*overflow-y:auto/)
      assert.match(heroCss, /\[data-slot="conversation\.hero\.frame"\]\{[^}]*max-width:100%/)
      assert.match(heroCss, /\[data-slot="conversation\.hero\.frame"\]\{[^}]*min-width:0/)

      for (const [group, selectors] of Object.entries(COCKPIT_HOST_OVERRIDE_SELECTORS)) {
        assert.ok(selectors.length >= 1, `COCKPIT_HOST_OVERRIDE_SELECTORS.${group} must be non-empty`)
        for (const sel of selectors) {
          assert.ok(sel.startsWith(MARKER_PREFIX), `${group} selector must start with ${MARKER_PREFIX}: ${sel}`)
          assert.equal(HASHED_CLASS_RE.test(sel), false, `${group} selector must avoid hashed CSS classes: ${sel}`)
        }
      }

      const disposePrint = installFinalPrintStyles()
      const printCss = doc.head.querySelector('style[data-dsh-deep-research="final-print"]')?.textContent ?? ''
      assert.match(printCss, /^@media print \{/)
      for (const anchor of [
        '[data-shell-bottom]',
        '[data-shell-overlay]',
        '[data-conversation-session]',
        '[data-testid="research-sidebar-shell"]',
        '[role="tablist"]',
        '[data-rightbar-col]',
        '[data-sidebar-right-panel]',
      ]) {
        assert.ok(printCss.includes(anchor), `final-print CSS missing anchor ${anchor}`)
      }
      assert.equal(HASHED_CLASS_RE.test(printCss), false, 'final-print must not use hashed CSS Module class names')
      assert.match(printCss, /\[data-rightbar-col\]\s*\{[^}]*width:\s*100%/)
      assert.match(printCss, /\[data-sidebar-right-panel\]\s*\{[^}]*overflow:\s*visible/)

      // Disposing print styles while cockpit patches remain mounted must preserve the html marker.
      disposePrint()
      assert.equal(doc.head.querySelector('style[data-dsh-deep-research="final-print"]'), null)
      assert.equal(doc.documentElement.hasAttribute('data-dsh-deep-research'), true)
    } finally {
      disposeCockpit()
    }
    assert.equal(doc.head.querySelectorAll('style[data-dsh-deep-research]').length, 0)
    assert.equal(doc.documentElement.hasAttribute('data-dsh-deep-research'), false)
  })
})

test('CSS Modules scoping: zero unanchored :global leaks and ResearchFinalTab @media print unfolds body', () => {
  const modules = collectCssModules(CLIENT_SRC)
  assert.ok(modules.length >= 20, `anti-empty guard: found ${modules.length} CSS Modules`)
  const leaks: string[] = []
  for (const file of modules) {
    const rel = relative(ROOT, file)
    for (const sel of unanchoredGlobalSelectors(readFileSync(file, 'utf8'))) {
      leaks.push(`${rel}: ${sel}`)
    }
  }
  assert.deepEqual(leaks, [], `unanchored :global() selectors found:\n${leaks.join('\n')}`)
  assert.deepEqual(unanchoredGlobalSelectors(':global(.leaked) { color: red; }'), [':global(.leaked)'])
  assert.deepEqual(unanchoredGlobalSelectors('.local :global(.scoped) { color: red; }'), [])

  const finalCss = readFileSync(join(CLIENT_SRC, 'research-final', 'ResearchFinalTab.module.css'), 'utf8')
  const printStart = finalCss.indexOf('@media print')
  assert.ok(printStart !== -1, 'ResearchFinalTab.module.css missing @media print block')
  const printBlock = finalCss.slice(printStart)
  for (const cls of ['.toolbar', '.studioToc', '.studioInspector']) {
    assert.ok(printBlock.includes(cls), `ResearchFinalTab @media print must hide ${cls}`)
  }
  assert.match(printBlock, /\.body\s*\{[^}]*overflow:\s*visible/)
  assert.match(printBlock, /\.studioShell[\s\S]*?overflow:\s*visible/)
})
