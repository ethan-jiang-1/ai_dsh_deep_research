// overlay-freshness.test.ts — 源码域 research.overlay.yml 纯 fs 渲染与新鲜度预检回归（S1）。
import { afterAll, test } from 'vitest'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OVERLAY_REL_PATH, checkOverlayFreshness, renderResearchOverlay } from '../../../checks/lib/shared/overlay-freshness.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const tmpDirs: string[] = []
afterAll(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
})

test('overlay-freshness：渲染结果与盘上 research.overlay.yml 逐字节一致', () => {
  const res = checkOverlayFreshness(ROOT)
  assert.equal(res.ok, true, `预期新鲜，实得：${res.reason ?? 'unknown'}`)
  assert.equal(renderResearchOverlay(ROOT), readFileSync(join(ROOT, OVERLAY_REL_PATH), 'utf8'))
})

test('overlay-freshness：缺席、空文件与单字节漂移均 fail-closed', () => {
  const root = mkdtempSync(join(tmpdir(), 'overlay-fresh-'))
  tmpDirs.push(root)
  const packSrc = join(ROOT, 'packages', 'deep-research-pack')
  const packDst = join(root, 'packages', 'deep-research-pack')
  mkdirSync(packDst, { recursive: true })
  cpSync(join(packSrc, 'presets'), join(packDst, 'presets'), { recursive: true })
  cpSync(join(packSrc, 'workers'), join(packDst, 'workers'), { recursive: true })
  cpSync(join(packSrc, 'cordis.patch.yml'), join(packDst, 'cordis.patch.yml'))

  const missing = checkOverlayFreshness(root)
  assert.equal(missing.ok, false)
  assert.match(missing.reason ?? '', /缺席/)

  const outPath = join(root, OVERLAY_REL_PATH)
  mkdirSync(dirname(outPath), { recursive: true })
  writeFileSync(outPath, '   \n')
  const empty = checkOverlayFreshness(root)
  assert.equal(empty.ok, false)
  assert.match(empty.reason ?? '', /防空语料/)

  const rendered = renderResearchOverlay(root)
  writeFileSync(outPath, rendered.replace('default: lead', 'default: stale'))
  const stale = checkOverlayFreshness(root)
  assert.equal(stale.ok, false)
  assert.match(stale.reason ?? '', /不一致/)

  writeFileSync(outPath, rendered)
  assert.equal(checkOverlayFreshness(root).ok, true)
})
