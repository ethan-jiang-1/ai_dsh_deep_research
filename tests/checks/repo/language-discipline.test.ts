// language-discipline.test.ts — 全仓语言宪法与「零新增 .mjs/.js/.cjs/.sh」停血守卫。
//
// 负例留证 2026-12-07：在临时虚构仓库中注入 4 类停血违例（新增未登记 .mjs / 新增 .js / 过渡清单滞留已删除
// 条目 / doctor.mjs 超过 10 行）必红；闭集例外 + 合法 doctor.mjs 转发壳必绿。
// 2026-12-08（ts-03）：两份只减不增过渡清单正式核销退役——复活任一清单即红（第 5 类违例）。
// 2026-12-08（审计收尾）：守卫从「扩展名」扩到「扩展名 ∪ 无后缀 shebang」——新增无后缀可执行脚本同样必红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  collectLanguageDisciplineViolations,
  DOCTOR_FORWARDER_PATH,
  PERMANENT_EXCEPTIONS,
  RETIRED_LEGACY_SCRIPTS_PATH,
  RETIRED_LEGACY_TESTS_PATH,
} from '../../../checks/lib/repo/language-discipline.ts'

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
  // 存量 TS 脚本：合法，不参与停血判据。
  write('checks/sample.ts')
  write('probes/analyze/sample.ts')
  write('tools/channel/sample.ts')
  return write
}

test('language-discipline：全仓非 TS 脚本严格落在永久闭集例外内（零过渡清单）', () => {
  const violations = collectLanguageDisciplineViolations(ROOT)
  assert.deepEqual(
    violations,
    [],
    `语言停血门禁发现未登记脚本或复活过渡清单：\n${violations.map(v => `  ${v}`).join('\n')}`,
  )
})

test('language-discipline 负控与正控自证：新增非 TS / 复活过渡清单 / 壳膨胀必红，闭集正控必绿', () => {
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
    // 负控 4：无后缀 shebang 脚本（扩展名之外的可执行形态）
    write('tools/hooks/post-merge', '#!/usr/bin/env sh\nexec true\n')
    // 负控 2：复活两份已核销退役的过渡清单
    write(RETIRED_LEGACY_TESTS_PATH, `${JSON.stringify({ files: ['tests/new-stray.mjs'] }, null, 2)}\n`)
    write(RETIRED_LEGACY_SCRIPTS_PATH, `${JSON.stringify({ files: ['checks/sample.mjs'] }, null, 2)}\n`)
    // 负控 3：doctor.mjs 转发壳超过 10 行且未导入 ../lib/doctor.js
    write(DOCTOR_FORWARDER_PATH, `${Array.from({ length: 12 }, (_, i) => `// line ${i}`).join('\n')}\n`)

    const bad = collectLanguageDisciplineViolations(scratch)
    assert.ok(bad.some(m => m.includes('tests/new-stray.mjs')), 'tests/ 新增 .mjs 必须红')
    assert.ok(bad.some(m => m.includes('tests/new-upper.MJS')), 'tests/ 新增大写 .MJS 必须红')
    assert.ok(bad.some(m => m.includes('packages/deep-research-pack/src/bad.js')), '新增 .js 必须红')
    assert.ok(bad.some(m => m.includes('tools/bad.cjs')), '新增 .cjs 必须红')
    assert.ok(bad.some(m => m.includes('tools/bad.sh')), '新增 .sh 必须红')
    assert.ok(bad.some(m => m.includes('tools/hooks/post-merge')), '无后缀 shebang 脚本必须红')
    assert.ok(bad.some(m => m.includes(RETIRED_LEGACY_TESTS_PATH)), '复活已退役测试清单必须红')
    assert.ok(bad.some(m => m.includes(RETIRED_LEGACY_SCRIPTS_PATH)), '复活已退役脚本清单必须红')
    assert.ok(bad.some(m => m.includes(DOCTOR_FORWARDER_PATH) && m.includes('上限 10 行')), 'doctor 壳超 10 行必须红')
    assert.ok(bad.some(m => m.includes(DOCTOR_FORWARDER_PATH) && m.includes('../lib/doctor.js')), 'doctor 壳缺转发引用必须红')
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
