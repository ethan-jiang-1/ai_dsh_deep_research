// language-discipline.test.mjs — 全仓语言宪法与「零新增 .mjs/.js/.cjs/.sh」停血守卫。
//
// 负例留证 2026-12-07：在临时虚构仓库中注入 4 类停血违例（新增未登记 .mjs / 新增 .js / 过渡清单滞留已删除
// 条目 / doctor.mjs 超过 10 行）必红；闭集例外 + 匹配 legacy 清单 + 合法 doctor.mjs 转发壳必绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectLanguageDisciplineViolations,
  DOCTOR_FORWARDER_PATH,
  LEGACY_SCRIPTS_PATH,
  PERMANENT_EXCEPTIONS,
  RETIRED_LEGACY_TESTS_PATH,
} from '../../../checks/lib/repo/language-discipline.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

function seedValidRepo(scratch: string) {
  const write = (rel: string, content = '// ok\n') => {
    const abs = join(scratch, rel)
    mkdirSync(dirname(abs), { recursive: true })
    writeFileSync(abs, content, 'utf8')
  }
  for (const rel of PERMANENT_EXCEPTIONS) {
    write(
      rel,
      rel === DOCTOR_FORWARDER_PATH
        ? '#!/usr/bin/env node\nimport { runDoctorCli } from \'../lib/doctor.js\';\nawait runDoctorCli();\n'
        : '#!/usr/bin/env sh\n',
    )
  }
  const sampleScripts = ['checks/sample.mjs']
  for (const rel of sampleScripts) write(rel)
  write(LEGACY_SCRIPTS_PATH, `${JSON.stringify({ files: sampleScripts }, null, 2)}\n`)
  return write
}

test('language-discipline：仓内全量脚本严格落在永久闭集与只减不增停血清单内', () => {
  const violations = collectLanguageDisciplineViolations(ROOT)
  assert.deepEqual(
    violations,
    [],
    `语言停血门禁发现未登记或过期条目：\n${violations.map(v => `  ${v}`).join('\n')}`,
  )
})

test('language-discipline 负控与正控自证：新增非 TS / 复活 tests 过渡清单 / 滞留过期 / 壳膨胀必红，闭集正控必绿', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'language-discipline-'))
  try {
    const write = seedValidRepo(scratch)
    assert.deepEqual(collectLanguageDisciplineViolations(scratch), [], '合法正控根目录必须零违例')

    // 负控 1：新增未登记 .mjs / .MJS（大小写）/ .js / .cjs / .sh（tests/** 零豁免）
    write('tests/new-stray.mjs')
    write('tests/new-upper.MJS')
    write('packages/deep-research-pack/src/bad.js')
    write('tools/bad.cjs')
    write('tools/bad.sh')
    // 负控 2：复活已退役的 language-legacy-tests.json；legacy-scripts 保留过期条目
    write(RETIRED_LEGACY_TESTS_PATH, `${JSON.stringify({ files: ['tests/new-stray.mjs'] }, null, 2)}\n`)
    write(LEGACY_SCRIPTS_PATH, `${JSON.stringify({ files: ['checks/ghost.mjs', 'checks/sample.mjs'] }, null, 2)}\n`)
    // 负控 3：doctor.mjs 转发壳超过 10 行且未导入 ../lib/doctor.js
    write(DOCTOR_FORWARDER_PATH, `${Array.from({ length: 12 }, (_, i) => `// line ${i}`).join('\n')}\n`)

    const bad = collectLanguageDisciplineViolations(scratch)
    assert.ok(bad.some(m => m.includes('tests/new-stray.mjs')), 'tests/ 新增 .mjs 必须红')
    assert.ok(bad.some(m => m.includes('tests/new-upper.MJS')), 'tests/ 新增大写 .MJS 必须红')
    assert.ok(bad.some(m => m.includes('packages/deep-research-pack/src/bad.js')), '新增 .js 必须红')
    assert.ok(bad.some(m => m.includes('tools/bad.cjs')), '新增 .cjs 必须红')
    assert.ok(bad.some(m => m.includes('tools/bad.sh')), '新增 .sh 必须红')
    assert.ok(bad.some(m => m.includes(RETIRED_LEGACY_TESTS_PATH)), '复活已退役测试清单必须红')
    assert.ok(bad.some(m => m.includes('checks/ghost.mjs')), '过期脚本清单条目必须红')
    assert.ok(bad.some(m => m.includes(DOCTOR_FORWARDER_PATH) && m.includes('上限 10 行')), 'doctor 壳超 10 行必须红')
    assert.ok(bad.some(m => m.includes(DOCTOR_FORWARDER_PATH) && m.includes('../lib/doctor.js')), 'doctor 壳缺转发引用必须红')
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
