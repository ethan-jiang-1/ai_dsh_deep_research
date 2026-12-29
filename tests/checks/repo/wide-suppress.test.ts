// wide-suppress.test.ts — 静态抑制扫描核的负例/正例矩阵测试与真仓对照。
// 负例构造使用字符串拼接避免测试源码本身含词法注释。
// 负例留证 2026-12-09：抑制理由强制——把真仓 7 处任一 `-- <理由>` 删掉 → `pnpm verify --only=no-wide-suppress`
// 点名红；实例化红证 = 本文件「named next-line without reason / with short reason / named line without reason」三例。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scanWideSuppressions } from '../../../checks/lib/repo/wide-suppress.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

test('wide-suppress: 对真仓真实源文件中的具名抑制放行，临时文件注入宽抑制必命中', () => {
  const realClient = readFileSync(join(ROOT, 'packages/deep-research-pack/src/client/method-library/internal/MethodLibraryView.tsx'), 'utf8')
  assert.deepEqual(scanWideSuppressions(realClient), [], '真实 TSX 中的具名 react-hooks next-line 抑制应放行')

  const tmp = mkdtempSync(join(tmpdir(), 'wide-suppress-'))
  try {
    const badPath = join(tmp, 'sample.ts')
    writeFileSync(badPath, '/* oxlint-disable */\nexport const x = 1;\n', 'utf8')
    const hits = scanWideSuppressions(readFileSync(badPath, 'utf8'))
    assert.equal(hits.length, 1)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('wide-suppress: 拦截文件级 lint 禁用、@ts-nocheck、@ts-ignore 与裸 next-line 禁用', () => {
  const cases: ReadonlyArray<[string, string, string]> = [
    ['block eslint-disable', '/* eslint-disable */\nconst x = 1;\n', 'eslint-disable'],
    ['block oxlint-disable with rules', '/* oxlint-disable no-shadow */\nconst x = 1;\n', 'oxlint-disable'],
    ['line ts-nocheck', '// @ts-nocheck\nexport const x = 1;\n', '@ts-nocheck'],
    ['line ts-ignore', '// @ts-ignore\nexport const x: number = \'bad\';\n', '@ts-ignore'],
    ['multiline ts-nocheck', `/${'*\n * @ts-' + 'nocheck\n *'}/\n`, '@ts-nocheck'],
    ['bare next-line without rules', '// oxlint-disable-next-line -- just silence everything\nconst x = 1;\n', '未指定具体规则名'],
    // 理由强制（2026-12-09）：具名还不够——抑制必须写明「为什么这里能合法」。
    ['named next-line without reason', '// oxlint-disable-next-line react-hooks/exhaustive-deps\nconst x = 1;\n', '缺「-- <理由>」'],
    ['named next-line with short reason', '// oxlint-disable-next-line no-new-func -- legacy\nconst x = 1;\n', '缺「-- <理由>」'],
    ['named line without reason', 'const x = 1; // oxlint-disable-line typescript/no-explicit-any\n', '缺「-- <理由>」'],
  ]

  for (const [label, src, want] of cases) {
    const hits = scanWideSuppressions(src)
    assert.equal(hits.length, 1, `${label}: 应恰命中 1 条，实得 ${JSON.stringify(hits)}`)
    const firstHit = hits[0]
    assert.ok(firstHit !== undefined)
    assert.ok(firstHit.reason.includes(want), `${label}: 报因应包含 ${want}，实得 ${firstHit.reason}`)
  }
})

test('wide-suppress: 放行具名规则 + 带理由的 next-line/line 抑制，以及字符串/模板/正则字面量与 @ts-expect-error', () => {
  const clean = [
    'const s1 = "/* eslint-disable */";',
    'const s2 = `prefix ${1 + 2} // @ts-nocheck`;',
    'const re = /https:\\/\\/example\\.com\\/@ts-ignore/;',
    '// oxlint-disable-next-line react-hooks/exhaustive-deps -- refs are stable',
    '// eslint-disable-next-line no-new-func -- 唯一受控的 Function 构造点，参数全来自本文件常量',
    '// @ts-expect-error intentional narrow boundary test',
    'const tail = 1; // regular comment mentioning eslint-disable in prose does not start directive',
  ].join('\n')

  const hits = scanWideSuppressions(clean)
  assert.deepEqual(hits, [])
})
