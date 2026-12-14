// mutation-core.test.ts — 策展变异目录的防空跑/防过时锚点校验核回归（Issue 3）。
// 坏输入：过期 find、重复 id、find/replace 等价、模糊锚点、缺测试文件 → 全部必须判红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  CURATED_MUTANTS,
  validateMutantCatalog,
  type CuratedMutant,
} from '../../../checks/lib/test-infra/mutation-core.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('真仓策展目录：32 个非等价变异体覆盖 10 个核心裁判/守卫文件，锚点全部唯一命中', () => {
  assert.ok(CURATED_MUTANTS.length >= 25, `防空语料：策展变异体过少（${CURATED_MUTANTS.length}）`)
  const files = new Set(CURATED_MUTANTS.map(m => m.file))
  assert.ok(files.size >= 8, `防空语料：覆盖文件过少（${files.size}）`)
  assert.deepEqual(validateMutantCatalog(ROOT), [])
  for (const mutant of CURATED_MUTANTS) {
    assert.ok(mutant.find.length > 0 && mutant.find !== mutant.replace, `${mutant.id}: find/replace 非法`)
    assert.ok(mutant.tests.length > 0, `${mutant.id}: 缺负责测试`)
  }
})

test('validateMutantCatalog 反证：过期锚点 / 重复 id / 等价替换 / 缺测试文件 / 模糊锚点均判红', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-core-red-'))
  try {
    mkdirSync(join(dir, 'src'), { recursive: true })
    mkdirSync(join(dir, 'tests'), { recursive: true })
    writeFileSync(join(dir, 'src', 'target.ts'), 'const anchor = 1\nconst repeated = 1\nconst repeated = 1\n')
    writeFileSync(join(dir, 'tests', 'target.spec.ts'), 'export {}\n')
    const base: CuratedMutant = {
      id: 'M-OK',
      file: 'src/target.ts',
      tests: ['tests/target.spec.ts'],
      find: 'const anchor = 1',
      replace: 'const anchor = 2',
      note: 'ok',
    }
    assert.deepEqual(validateMutantCatalog(dir, [base]), [])

    const stale = validateMutantCatalog(dir, [{ ...base, find: 'const missing = 1' }])
    assert.ok(stale.some(p => p.includes('唯一命中')), `过期锚点必须红：${stale.join('；')}`)

    const duplicateIds = validateMutantCatalog(dir, [base, { ...base, find: 'const repeated = 1', replace: 'const repeated = 2' }])
    assert.ok(duplicateIds.some(p => p.includes('id 重复')), `重复 id 必须红：${duplicateIds.join('；')}`)

    const equivalent = validateMutantCatalog(dir, [{ ...base, replace: base.find }])
    assert.ok(equivalent.some(p => p.includes('等价变异体')), `find==replace 必须红：${equivalent.join('；')}`)

    const missingTest = validateMutantCatalog(dir, [{ ...base, tests: ['tests/missing.spec.ts'] }])
    assert.ok(missingTest.some(p => p.includes('测试文件不存在')), `缺测试文件必须红：${missingTest.join('；')}`)

    const ambiguous = validateMutantCatalog(dir, [{ ...base, find: 'const repeated = 1', replace: 'const repeated = 2' }])
    assert.ok(ambiguous.some(p => p.includes('实得 2 次')), `模糊锚点必须红：${ambiguous.join('；')}`)

    const missingFile = validateMutantCatalog(dir, [{ ...base, file: 'src/missing.ts' }])
    assert.ok(missingFile.some(p => p.includes('目标文件不存在')), `缺目标文件必须红：${missingFile.join('；')}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
