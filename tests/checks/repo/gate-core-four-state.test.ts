// gate-core-four-state.test.ts — verify 门禁纯判据核的「四态负控矩阵」（缺输入 / 空语料 / 锚点丢失 / 自述篡改）。
//
// 负例留证 2026-12-21：移除 pack-surface.ts 的 PROTECTED_HOST_ROWS 检查或 rootReadmeText===null 检查、
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluatePackSurface, type PackSurfaceInput } from '../../../checks/lib/repo/pack-surface.ts'
import {
  DIST_MANUAL_BODY_MARKER,
  distManualBodyProblem,
} from '../../../checks/lib/repo/dist-manual-body.ts'
import { rootLayoutProblems } from '../../../checks/lib/repo/root-layout.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
function realPackSurface(): PackSurfaceInput {
  return {
    patchText: readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'cordis.patch.yml'), 'utf8'),
    specText: readFileSync(join(ROOT, 'tests', 'vendor', 'bundle-composition.vendor.spec.ts'), 'utf8'),
    docText: readFileSync(join(ROOT, 'docs', 'contracts', 'client-ui.md'), 'utf8'),
    readmeEnText: readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'README.md'), 'utf8'),
    readmeZhText: readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'README.zh.md'), 'utf8'),
    rootReadmeText: readFileSync(join(ROOT, 'README.md'), 'utf8'),
  }
}
test('four-state matrix · pack-surface：真仓正控 + 缺输入 / 空语料 / 丢锚点 / 自述篡改必红', () => {
  const real = realPackSurface()
  assert.deepEqual(evaluatePackSurface(real), [], '真仓出厂面四方对账必须全绿')
  const allNull = evaluatePackSurface({
    patchText: null,
    specText: null,
    docText: null,
    readmeEnText: null,
    readmeZhText: null,
    rootReadmeText: null,
  })
  assert.equal(allNull.length, 5, '5 份必需输入缺席必须逐一报红')
  const noRootReadme = evaluatePackSurface({ ...real, rootReadmeText: null })
  assert.ok(noRootReadme.some(p => p.includes('README.md 缺席')), 'ui-plugin-manager 已禁用时 rootReadmeText=null 必须 fail-loud')
  const emptyPatch = evaluatePackSurface({ ...real, patchText: '' })
  assert.ok(emptyPatch.some(p => p.includes('防空语料')))
  const emptySpec = evaluatePackSurface({ ...real, specText: '' })
  assert.ok(emptySpec.some(p => p.includes('防空语料')))
  const noAnchorDoc = evaluatePackSurface({ ...real, docText: (real.docText ?? '').replace('### 2.0', '### 2.X') })
  assert.ok(noAnchorDoc.some(p => p.includes('### 2.0')))
  const killedHost = evaluatePackSurface({
    ...real,
    patchText: `${real.patchText ?? ''}\n- id: tool-goal\n  disabled: true\n`,
  })
  assert.ok(killedHost.some(p => p.includes('受保护的 Host')))
  const driftedSpec = evaluatePackSurface({
    ...real,
    specText: (real.specText ?? '').replace("'ui-plugin-manager'", "'ghost-phantom-id'"),
  })
  assert.ok(driftedSpec.some(p => p.includes('SURFACE_HIDDEN')))
  const staleReadme = evaluatePackSurface({
    ...real,
    rootReadmeText: '装好的标志：Plugins 页 → Installed plugins\n',
  })
  assert.ok(staleReadme.some(p => p.includes('Installed plugins')))
})
test('four-state matrix · dist-manual-body：真仓正控 + 缺输入 / 空语料 / 丢锚点 / 自述篡改必红', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8')) as {
    readonly version: string
    readonly engines?: { readonly dsh?: string; readonly node?: string }
  }
  const values = {
    version: pkg.version,
    tarballName: `dsh-deep-research-pack-${pkg.version}.tgz`,
    dshEngine: pkg.engines?.dsh ?? '',
    nodeEngine: pkg.engines?.node ?? '',
  }
  const realSource = readFileSync(join(ROOT, 'tools', 'release', 'product-manual.md'), 'utf8')
  const realManual = readFileSync(join(ROOT, '_dist', '安装手册.md'), 'utf8')
  assert.equal(distManualBodyProblem(realSource, realManual, values), null)
  assert.notEqual(distManualBodyProblem(null, realManual, values), null, '缺源手册必须红')
  assert.notEqual(distManualBodyProblem('', '', values), null, '空语料必须红')
  assert.notEqual(distManualBodyProblem(realSource.replace(DIST_MANUAL_BODY_MARKER, '## 1.'), realManual.replace(DIST_MANUAL_BODY_MARKER, '## 1.'), values), null, '双侧丢锚点必须红')
  assert.notEqual(distManualBodyProblem(realSource, `${realManual}\ntampered\n`, values), null, '正文漂移必须红')
})
test('four-state matrix · root-layout：真仓登记簿正控 + null / 空语料 / 缺 Note 锚点 / 未登记根条目必红', () => {
  const registry = JSON.parse(readFileSync(join(ROOT, 'checks', 'root-layout.json'), 'utf8')) as {
    readonly entries: ReadonlyArray<{ readonly path: string }>
  }
  const tracked = registry.entries.map(entry => `${entry.path}/placeholder`)
  const readNote = (rel: string): string => {
    try { return readFileSync(join(ROOT, rel), 'utf8') } catch { return '' }
  }
  assert.ok(rootLayoutProblems({ tracked: [], registry: null, readNote }).some(p => p.includes('防空语料')))
  assert.ok(rootLayoutProblems({ tracked, registry: null, readNote }).some(p => p.includes('必须是对象')))
  assert.ok(rootLayoutProblems({ tracked, registry: { ...registry, entries: [] }, readNote }).some(p => p.includes('防空语料')))
  const noNoteMention = rootLayoutProblems({
    tracked: [...tracked, 'rogue-dir/x.ts'],
    registry,
    readNote: () => 'no backtick mention',
  })
  assert.ok(noNoteMention.some(p => p.includes('rogue-dir')), '未登记根条目必须红')
  assert.ok(noNoteMention.some(p => p.includes('未用反引号点名')), 'Note 缺反引号锚点必须红')
})
