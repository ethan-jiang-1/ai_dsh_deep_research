// module-entrypoint-graph.test.ts — 深模块 internal/ 私有边界与零环守卫（零新依赖 TS AST）。
// 负例留证 2026-12-28：在临时仓库构造合法深模块（Pass）后注入三类违例
//（外部越界 / 测试直插 internal / 模块内循环依赖）分别命中三规则（Fail），移除后恢复全绿（Pass），
// 并确认符号链接 fail-loud 抛错。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collectModuleEntrypointViolations } from '../../../checks/lib/repo/module-entrypoint-graph.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

test('当前仓库所有声明 internal/ 的深模块满足入口边界与零环约束', () => {
  const violations = collectModuleEntrypointViolations(ROOT)
  assert.deepEqual(
    violations,
    [],
    `发现深模块入口边界或环依赖违例：\n${violations.map(v => `  [${v.rule}] ${v.file}:${v.line} -> ${v.target}`).join('\n')}`,
  )
})

test('Pass -> Fail -> Pass：三类深模块违例与 symlink fail-loud 自证', () => {
  const scratch = mkdtempSync(join(tmpdir(), 'module-entrypoint-graph-'))
  try {
    const write = (rel: string, content: string): void => {
      const abs = join(scratch, rel)
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, content, 'utf8')
    }
    write('packages/deep-research-pack/src/lib/sample/internal/impl.ts', 'export const answer = 42\n')
    write('packages/deep-research-pack/src/lib/sample/internal/index.ts', 'export { answer } from "./impl.js"\n')
    write(
      'packages/deep-research-pack/src/lib/sample/index.ts',
      'import { answer } from "./internal/impl.js"\nexport const getAnswer = () => answer\n',
    )
    write(
      'packages/deep-research-pack/src/other/caller.ts',
      'import { getAnswer } from "../lib/sample/index.js"\nexport const out = getAnswer()\n',
    )
    write(
      'tests/pack/sample.spec.ts',
      'import { getAnswer } from "../../packages/deep-research-pack/src/lib/sample/index.ts"\nexport const v = getAnswer()\n',
    )
    // 跳过目录（fixtures）内的 symlink 不应炸扫描
    mkdirSync(join(scratch, 'tests/fixtures'), { recursive: true })
    symlinkSync(
      join(scratch, 'packages/deep-research-pack/src/lib/sample/internal/impl.ts'),
      join(scratch, 'tests/fixtures/ignored-link.ts'),
    )

    // Pass（干净基线）
    assert.deepEqual(collectModuleEntrypointViolations(scratch), [])

    // 外部非扫描目录中的 symlink 指向 internal/，从 other/ 导入须被 realpath 识破
    mkdirSync(join(scratch, 'external'), { recursive: true })
    symlinkSync(
      join(scratch, 'packages/deep-research-pack/src/lib/sample/internal/impl.ts'),
      join(scratch, 'external/alias.ts'),
    )

    // Fail（注入多类违例：直导、export *、目录导入、?raw、反弹路径、测试穿透、双节点环、自环、外部 symlink 绕过）
    const injectedFiles: Array<[string, string]> = [
      [
        'packages/deep-research-pack/src/other/bad-caller.ts',
        'import { answer } from "../lib/sample/internal/impl.js"\nexport const bad = answer\n',
      ],
      [
        'packages/deep-research-pack/src/other/bad-reexport.ts',
        'export * from "../lib/sample/internal/impl.js"\n',
      ],
      [
        'packages/deep-research-pack/src/other/bad-dir.ts',
        'import { answer } from "../lib/sample/internal"\nexport const bad = answer\n',
      ],
      [
        'packages/deep-research-pack/src/other/bad-query.ts',
        'import { answer } from "../lib/sample/internal/impl.js?raw"\nexport const bad = answer\n',
      ],
      [
        'packages/deep-research-pack/src/other/bad-bounce.ts',
        'import { answer } from "../other/../lib/sample/internal/impl.js"\nexport const bad = answer\n',
      ],
      [
        'packages/deep-research-pack/src/other/bad-symlink.ts',
        'import { answer } from "../../../../external/alias.js"\nexport const bad = answer\n',
      ],
      [
        'tests/pack/bad-deep.spec.ts',
        'import { answer } from "../../packages/deep-research-pack/src/lib/sample/internal/impl.ts"\nexport const bad = answer\n',
      ],
      [
        'packages/deep-research-pack/src/lib/sample/internal/a.ts',
        'import { b } from "./b.js"\nexport const a = b + 1\n',
      ],
      [
        'packages/deep-research-pack/src/lib/sample/internal/b.ts',
        'import { a } from "./a.js"\nexport const b = a + 1\n',
      ],
      [
        'packages/deep-research-pack/src/lib/sample/internal/self.ts',
        'import { self } from "./self.js"\nexport const x = self\n',
      ],
    ]
    for (const [rel, content] of injectedFiles) write(rel, content)

    const bad = collectModuleEntrypointViolations(scratch)
    for (const suffix of [
      'other/bad-caller.ts',
      'other/bad-reexport.ts',
      'other/bad-dir.ts',
      'other/bad-query.ts',
      'other/bad-bounce.ts',
      'other/bad-symlink.ts',
    ]) {
      assert.ok(bad.some(v => v.rule === 'entrypoint-boundary-outside' && v.file.endsWith(suffix)), `missing outside violation for ${suffix}`)
    }
    assert.ok(bad.some(v => v.rule === 'tests-through-entrypoints' && v.file.endsWith('tests/pack/bad-deep.spec.ts')))
    assert.ok(bad.some(v => v.rule === 'no-circular-deep-module' && v.reason.includes('internal/a.ts ->') && v.reason.includes('internal/b.ts')))
    assert.ok(bad.some(v => v.rule === 'no-circular-deep-module' && v.reason.includes('internal/self.ts ->') && v.target.endsWith('internal/self.ts')))

    // Pass（还原后全绿）
    for (const [rel] of injectedFiles) rmSync(join(scratch, rel))
    rmSync(join(scratch, 'external/alias.ts'))
    assert.deepEqual(collectModuleEntrypointViolations(scratch), [])

    // symlink fail-loud（扫描目录内 symlink）
    const innerLink = join(scratch, 'packages/deep-research-pack/src/lib/sample/internal/link.ts')
    symlinkSync(
      join(scratch, 'packages/deep-research-pack/src/lib/sample/internal/impl.ts'),
      innerLink,
    )
    assert.throws(() => collectModuleEntrypointViolations(scratch), /符号链接/)
    rmSync(innerLink)

    // symlink fail-loud（srcRel 根目录本身为 symlink）
    const linkedSrcRel = 'linked-src'
    symlinkSync(join(scratch, 'packages/deep-research-pack/src'), join(scratch, linkedSrcRel))
    assert.throws(() => collectModuleEntrypointViolations(scratch, { srcRel: linkedSrcRel }), /符号链接/)
    rmSync(join(scratch, linkedSrcRel))

    // 扩域覆盖：mcp/src/internal/ + 非相对 */internal/* + 非 internal 文件环 + checks/lib 目录环
    write('mcp/src/internal/secret.ts', 'export const secret = 1\n')
    write('mcp/src/index.ts', "export { secret } from './internal/secret.ts'\n")
    write('checks/lib/alpha/a.ts', 'export const a = 1\n')
    write('checks/lib/beta/b.ts', "import { a } from '../alpha/a.ts'\nexport const b = a\n")
    assert.deepEqual(collectModuleEntrypointViolations(scratch), [])

    const expandedInjected: Array<[string, string]> = [
      ['checks/lib/beta/bad-mcp.ts', "import { secret } from '../../../mcp/src/internal/secret.ts'\nexport const x = secret\n"],
      ['tests/pack/bad-nonrel.spec.ts', "import 'dsh-deep-research-pack/lib/sample/internal/impl.js'\n"],
      ['tests/pack/bad-mcp-nonrel.spec.ts', "import 'dsh-deep-research-mcp/internal/secret.js'\n"],
      ['packages/deep-research-pack/src/other/cyc1.ts', "import { c2 } from './cyc2.js'\nexport const c1 = c2\n"],
      ['packages/deep-research-pack/src/other/cyc2.ts', "import { c1 } from './cyc1.js'\nexport const c2 = c1\n"],
      ['checks/lib/alpha/back.ts', "import { b } from '../beta/b.ts'\nexport const back = b\n"],
    ]
    for (const [rel, content] of expandedInjected) write(rel, content)
    const expandedBad = collectModuleEntrypointViolations(scratch)
    assert.ok(expandedBad.some(v => v.rule === 'entrypoint-boundary-outside' && v.file.endsWith('beta/bad-mcp.ts')))
    assert.ok(expandedBad.some(v => v.rule === 'tests-through-entrypoints' && v.file.endsWith('bad-nonrel.spec.ts')))
    assert.ok(expandedBad.some(v => v.rule === 'tests-through-entrypoints' && v.file.endsWith('bad-mcp-nonrel.spec.ts')))
    assert.ok(expandedBad.some(v => v.rule === 'no-circular-module' && v.reason.includes('cyc1.ts')))
    assert.ok(expandedBad.some(v => v.rule === 'no-circular-directory' && v.reason.includes('alpha') && v.reason.includes('beta')))

    for (const [rel] of expandedInjected) rmSync(join(scratch, rel))
    assert.deepEqual(collectModuleEntrypointViolations(scratch), [])
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
})
