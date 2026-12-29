// pack-deps.test.ts — 发布物依赖闭包判据的纯函数矩阵（BUG-229 / 232 / 238 / 246 / 247）。
//
// 边界：真实 require/import 的抽取对象是构建产物（lib/），keyless 回归无 lib/ → 真产物判据住
// checks/smoke/pack.e2e.ts；本文件钉纯函数（包名归一、正/反向、版本范围、host allowlist）与 manifest 不动量。
//
// 负例留证 2026-11-17：BUG-229 / BUG-232 / BUG-238——把 `react` 从 peers 删掉（正向用例红）、
// 注入一个未声明 require（正向红）、留一个无消费方的 peer（反向红）、把 DSH 组 peer 改成 `^0.3.0`
// （范围红）；还原 → 绿。
// 负例留证 2026-11-18：BUG-246 / BUG-247——把 host peer 从 allowlist 删掉（反向红）、
// 把动态 import() 从抽取面去掉（动态抽取用例红）；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  APPROVED_EXPERIMENTAL_PEERS, clientInjectIssues, declaredNamesOf, dynamicImportsOf, experimentalImportNames,
  experimentalPackageIssues, externalImportsOf, forwardDepIssues, HOST_ROW_PEERS, hostRowIssues,
  manifestDependencyNames, packageNameOf, packDepsIssues, peerRangeIssues, requiresOf, runtimeExternalImportsOf,
  sourcePackDepsIssues, unusedPeerIssues,
} from '../../../checks/lib/repo/pack-deps.ts'

interface PackManifest {
  readonly engines: { readonly dsh: string }
  readonly peerDependencies: Record<string, string>
}

const PKG = JSON.parse(readFileSync(new URL('../../../packages/deep-research-pack/package.json', import.meta.url), 'utf8')) as PackManifest
const runtimeImportsOf = runtimeExternalImportsOf
const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)

test('包名归一：scoped / 子路径 / 相对 / node:（BUG-232 纯函数）', () => {
  assert.equal(packageNameOf('react'), 'react')
  assert.equal(packageNameOf('react/jsx-runtime'), 'react')
  assert.equal(packageNameOf('@deepseek-ai/dsh-tools/sub/path'), '@deepseek-ai/dsh-tools')
  assert.equal(packageNameOf('./chunk.js'), null)
  assert.equal(packageNameOf('node:crypto'), null)
  assert.equal(packageNameOf('@scope'), null)
})

test('抽取器：JS require / 动态 import() / d.ts external import / YAML 点名（BUG-232/247）', () => {
  const requires = requiresOf("const a = require('react')\nconst b = require('./chunk.js')\nconst c = require('@deepseek-ai/dsh-tools')")
  assert.deepEqual(requires.map(entry => entry.name), ['react', '@deepseek-ai/dsh-tools'])
  const dynamic = dynamicImportsOf("const a = await import('@deepseek-ai/dsh-tools')\nconst b = await import('./chunk.js')\n")
  assert.deepEqual(dynamic.map(entry => entry.name), ['@deepseek-ai/dsh-tools'], '动态 import() 必须进闭包（BUG-247）')
  const imports = externalImportsOf("import type { A } from '@deepseek-ai/cordis'\nimport { b } from './local.ts'\n")
  assert.deepEqual(imports.map(entry => entry.name), ['@deepseek-ai/cordis'])
  const yaml = "name: '@deepseek-ai/dsh-agent-preset'\n  # @deepseek-ai/ignored-comment\n  name: cordis\n  plugins: [x]\n"
  const names = declaredNamesOf(yaml)
  assert.deepEqual([...names].sort(compareStrings), ['@deepseek-ai/dsh-agent-preset', 'cordis'])
})

test('正向：发布物 require/import/动态 import ⊆ peers（BUG-229/232/247）', () => {
  const peers = { react: '^18.2.0' }
  assert.deepEqual(forwardDepIssues({ peers, requires: [{ spec: 'react/jsx-runtime' }] }), [])
  const issues = forwardDepIssues({
    peers,
    requires: [{ spec: 'react-dom' }],
    imports: [{ spec: '@deepseek-ai/cordis' }, { spec: '@deepseek-ai/dsh-tools' }],
  })
  assert.equal(issues.length, 3)
  assert.ok(issues.every(issue => issue.includes('不在 peerDependencies')))
})

test('反向：每个 peer 必须被用到、YAML 点名，或在显式 host-row allowlist（BUG-232/246）', () => {
  const peers = { react: '^18.2.0', 'left-pad': '^1.0.0', '@deepseek-ai/dsh-fake-tool': '1' }
  const issues = unusedPeerIssues({ peers, requires: [{ spec: 'react' }] })
  assert.equal(issues.length, 2)
  assert.ok(issues.every(issue => issue.includes('host-row allowlist')), '失败文案必须点名 allowlist 修正入口')
  assert.deepEqual(unusedPeerIssues({ peers, requires: [{ spec: 'react' }], declaredYaml: new Set(['left-pad']) })
    .map(issue => issue.match(/「([^」]+)」/)?.[1]), ['@deepseek-ai/dsh-fake-tool'], 'host peer 不再吃前缀豁免')
  assert.deepEqual(unusedPeerIssues({
    peers, requires: [{ spec: 'react' }], declaredYaml: new Set(['left-pad']),
    hostRowPeers: { '@deepseek-ai/dsh-fake-tool': '测试理由' },
  }), [])
})

test('汇总闭包：动态 import() 进入 packDepsIssues（BUG-247 端到端）', () => {
  const issues = packDepsIssues({
    pkg: { engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' }, peerDependencies: {} },
    jsTexts: ["const m = await import('left-pad')"],
  })
  assert.ok(issues.some(issue => issue.includes('left-pad')), '动态 import() 未声明 peer 必须被汇总判出')
})

test('packDepsIssues 不把打包进产物的 JSDoc 类型注释当成运行时依赖', () => {
  const issues = packDepsIssues({
    pkg: { engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' }, peerDependencies: {} },
    jsTexts: [
      "/**\n * @typedef {import('mdast').Nodes} Nodes\n * @typedef {import('unist').Node} Node\n */\nexport const ok = 1\n",
    ],
    dtsTexts: [],
  })
  assert.equal(
    issues.some(issue => issue.includes('mdast') || issue.includes('unist')),
    false,
    '注释里的 import() 不是运行时依赖，不得要求 peerDependencies',
  )
})

test('host-row allowlist 自身可腐烂：键必须是 peer 且理由非空（BUG-246）', () => {
  const checkHostRowIssues = hostRowIssues as (
    pkg: { peerDependencies?: Record<string, string> },
    hostRowPeers?: Record<string, string>,
  ) => string[]
  const pkg = { peerDependencies: { '@deepseek-ai/dsh-tools': '1' } }
  assert.deepEqual(checkHostRowIssues(pkg, { '@deepseek-ai/dsh-tools': '理由' }), [])
  const goneIssue = checkHostRowIssues(pkg, { '@deepseek-ai/dsh-gone': '理由' })[0]
  assert.ok(goneIssue !== undefined && goneIssue.includes('已不是 peerDependency'))
  const blankIssue = checkHostRowIssues(pkg, { '@deepseek-ai/dsh-tools': ' ' })[0]
  assert.ok(blankIssue !== undefined && blankIssue.includes('缺理由'))
  assert.deepEqual(checkHostRowIssues(PKG), [], '真实 allowlist 的每个键都必须仍是 peer 且有理由')
  for (const name of Object.keys(HOST_ROW_PEERS)) {
    assert.ok(Object.hasOwn(PKG.peerDependencies, name), `allowlist 键 ${name} 已不是 peer`)
  }
})

test('版本：DSH-tag 组 peer 必须与 engines.dsh 同一范围（BUG-238）', () => {
  const ok = { engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' }, peerDependencies: { '@deepseek-ai/dsh-tools': '>=0.2.1-rc.2 <=0.2.1-rc.5', '@deepseek-ai/cordis': '^4.0.5' } }
  assert.deepEqual(peerRangeIssues(ok), [])
  const bad = { engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' }, peerDependencies: { '@deepseek-ai/dsh-tools': '^0.3.0' } }
  assert.ok(peerRangeIssues(bad).some(issue => issue.includes('≠ engines.dsh')))
  assert.deepEqual(peerRangeIssues({ engines: {}, peerDependencies: {} }), ['pkg.engines.dsh 缺席——版本合同没有可对账的正本'])
})

test('真实 manifest：React peer 在场、DSH-tag 范围 = engines.dsh（BUG-229/238）', () => {
  for (const name of ['react', 'react-dom']) {
    assert.ok(Object.hasOwn(PKG.peerDependencies, name), `${name} 必须在 peerDependencies（client bundle 运行时 require）`)
  }
  assert.deepEqual(peerRangeIssues(PKG), [], 'DSH-tag peer 范围必须等于 engines.dsh')
  assert.equal(PKG.engines.dsh, '>=0.3.0-rc.4 <0.4.0-0')
})

// 负例留证 2026-12-05：BUG-610——`packDepsIssues` 仅对 `dtsTexts` 调 `externalImportsOf`，
// 对 `"type": "module"` 的 `jsTexts` 只扫 `require` 与动态 `import()`；未声明静态 ESM import 逃逸且合法 ESM 依赖被误判死 peer。
// 红配方：把 `jsTexts` 从 `externalImportsOf` 移回仅 `dtsTexts` → 本例红。
test('静态 ESM import 进入 packDepsIssues：未声明依赖判红、合法 ESM peer 不误报死 peer（BUG-610）', () => {
  const issues = packDepsIssues({
    pkg: {
      engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' },
      peerDependencies: { '@deepseek-ai/schemastery': '^3.18.5' },
    },
    jsTexts: [
      "import z from '@deepseek-ai/schemastery';\nimport { secret } from 'unlisted-esm-runtime-dep';\nexport { x } from 'unlisted-reexport-dep';\nconst prose = \"do not import from 'fake-prose-pkg'\";\n",
    ],
    dtsTexts: [],
  })
  assert.ok(issues.some(issue => issue.includes('unlisted-esm-runtime-dep')), `静态 ESM import 未声明 peer 必须判出: ${JSON.stringify(issues)}`)
  assert.ok(issues.some(issue => issue.includes('unlisted-reexport-dep')), `静态 ESM re-export 未声明 peer 必须判出: ${JSON.stringify(issues)}`)
  assert.equal(issues.some(issue => issue.includes('@deepseek-ai/schemastery')), false, `被 jsTexts 静态 import 的 peer 不得误报死 peer: ${JSON.stringify(issues)}`)
  assert.equal(issues.some(issue => issue.includes('fake-prose-pkg')), false, `字符串字面量内的 from '…' 不得误判依赖: ${JSON.stringify(issues)}`)
})

test('源码层依赖闭包：区分 import type 与运行时 import，拦截 client 漏声明 dsh.client.inject 与 peer', () => {
  const src = [
    "// import { fake } from '@deepseek-ai/from-comment'",
    "import type { Foo } from '@deepseek-ai/dsh-type-only'",
    "import { type Bar, type Baz } from '@deepseek-ai/dsh-inline-type-only'",
    "import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'",
    "import { useState } from 'react'",
  ].join('\n')
  const runtime = runtimeImportsOf(src)
  assert.deepEqual(runtime.map(r => r.name), ['@deepseek-ai/dsh-client-ui-slots', 'react'])

  const missingPkg = {
    engines: { dsh: '>=0.2.1-rc.2 <=0.2.1-rc.5' },
    peerDependencies: { react: '^18.2.0' },
    dsh: { client: { inject: [] } },
  }
  const injectIssues = clientInjectIssues({ pkg: missingPkg, clientImports: runtime })
  assert.equal(injectIssues.length, 2, `漏声明 inject 与 peer 应双报红：${JSON.stringify(injectIssues)}`)
  const srcIssues = sourcePackDepsIssues({ pkg: missingPkg, srcTexts: [], clientSrcTexts: [src] })
  assert.ok(srcIssues.some(i => i.includes('dsh.client.inject')), JSON.stringify(srcIssues))
  assert.ok(srcIssues.some(i => i.includes('peerDependencies')), JSON.stringify(srcIssues))
})

test('runtimeExternalImportsOf 边界：export type 不跨语句吞下一行 import/export；忽略字符串字面量；识别 import().then 链', () => {
  // 1. export type Foo = ... 紧跟运行时 import
  const case1 = [
    'export type Foo = { a: string }',
    "import { bar } from '@deepseek-ai/dsh-client-ui-slots'",
  ].join('\n')
  assert.deepEqual(runtimeImportsOf(case1).map(r => r.name), ['@deepseek-ai/dsh-client-ui-slots'])

  // 2. export type Bar = ... 紧跟运行时 re-export
  const case2 = [
    'export type Bar = string',
    "export { baz } from '@deepseek-ai/unlisted-reexport'",
  ].join('\n')
  assert.deepEqual(runtimeImportsOf(case2).map(r => r.name), ['@deepseek-ai/unlisted-reexport'])

  // 3. export const 后字符串字面量含 from 'evil-pkg' 不得误报
  const case3 = [
    'export const x = 1',
    "const s = \"hello from 'evil-pkg'\"",
    "const t = `import { y } from 'evil-tpl-pkg'`",
  ].join('\n')
  assert.deepEqual(runtimeImportsOf(case3), [])

  // 4. 运行时 import('pkg').then(...) 必须捕获，而 TS 类型位置 import('pkg').Type 跳过
  const case4 = [
    "type ReqId = import('@deepseek-ai/dsh-api-remotes/client').SessionRequestId",
    "const load = () => import('@deepseek-ai/unlisted-dynamic').then((m) => m.default)",
  ].join('\n')
  assert.deepEqual(runtimeImportsOf(case4).map(r => r.name), ['@deepseek-ai/unlisted-dynamic'])
})

const SESSION_QUERY = '@deepseek-ai/dsh-tool-session-query'
const experimentalCorpus = (...extra: string[]): string[] => [
  SESSION_QUERY,
  ...Array.from({ length: 19 }, (_, i) => `@deepseek-ai/dsh-experimental-filler-${i}`),
  ...extra,
]
const sessionHit = { file: 'packages/deep-research-pack/package.json', name: SESSION_QUERY }

test('实验包抽取：注释与字符串零误报；子路径 / require / 动态 import 归到包名', () => {
  const src = [
    "// import '@deepseek-ai/dsh-cua'",
    'export const LEGACY_TEAM_LAYER = \'@deepseek-ai/dsh-experimental-agent-team-profile\'',
    "const note = '@deepseek-ai/dsh-tool-ralph'",
    "import '@deepseek-ai/dsh-cua/side'",
    "const hook = require('@deepseek-ai/dsh-webhook')",
    "const load = () => import('@deepseek-ai/dsh-tool-ralph/sub')",
    "import type {} from '@deepseek-ai/dsh-session-query'",
  ].join('\n')
  assert.deepEqual(experimentalImportNames(src), [
    '@deepseek-ai/dsh-cua',
    '@deepseek-ai/dsh-webhook',
    '@deepseek-ai/dsh-tool-ralph',
  ])
})

test('实验包 YAML / manifest：行注释与 description、scripts 不进命中；依赖键与 inject 进', () => {
  const yaml = [
    "# name: '@deepseek-ai/dsh-cua'",
    '  - id: tool-ralph',
    "    name: '@deepseek-ai/dsh-tool-ralph'",
    '    group: true  # 行内注释 @deepseek-ai/dsh-cua 不算声明',
  ].join('\n')
  assert.deepEqual([...declaredNamesOf(yaml)], ['@deepseek-ai/dsh-tool-ralph'])
  const names = manifestDependencyNames({
    description: 'mentions @deepseek-ai/dsh-webhook',
    scripts: { test: "node -e \"require('@deepseek-ai/dsh-tool-ralph')\"" },
    dependencies: { '@deepseek-ai/dsh-cua/side': '1.0.0' },
    dsh: { client: { inject: ['@deepseek-ai/dsh-tool-ralph'] } },
  })
  assert.deepEqual(names, ['@deepseek-ai/dsh-cua', '@deepseek-ai/dsh-tool-ralph'])
})

test('实验包资格：空语料、坏 package.json、豁免腐烂、未审批泄漏都红；已采纳且在用则绿', () => {
  assert.equal(Object.keys(APPROVED_EXPERIMENTAL_PEERS).join(','), SESSION_QUERY)
  assert.ok(APPROVED_EXPERIMENTAL_PEERS[SESSION_QUERY].trim() !== '')

  const empty = experimentalPackageIssues({ experimentalNames: [], hits: [sessionHit] })
  assert.ok(empty.some(issue => issue.includes('事实源过小')), JSON.stringify(empty))
  assert.ok(empty.some(issue => issue.includes('已不在 vendor 实验目录')), JSON.stringify(empty))

  const broken = experimentalPackageIssues({
    experimentalNames: experimentalCorpus(),
    hits: [sessionHit],
    unreadable: ['vendor/dsh/packages/experimental/dsh-cua/package.json'],
  })
  assert.deepEqual(broken, ['实验包 package.json 不可读或无合法 name：vendor/dsh/packages/experimental/dsh-cua/package.json'])

  const unused = experimentalPackageIssues({
    experimentalNames: experimentalCorpus(),
    hits: [{ file: 'packages/deep-research-pack/package.json', name: 'react' }],
  })
  assert.ok(unused.some(issue => issue.includes('已不被发行包引用')), JSON.stringify(unused))

  const graduated = experimentalPackageIssues({
    experimentalNames: experimentalCorpus().filter(name => name !== SESSION_QUERY).concat('@deepseek-ai/dsh-experimental-filler-extra'),
    hits: [sessionHit],
  })
  assert.ok(graduated.some(issue => issue.includes('已不在 vendor 实验目录')), JSON.stringify(graduated))

  const blankReason = experimentalPackageIssues({
    experimentalNames: experimentalCorpus('@deepseek-ai/dsh-cua'),
    hits: [sessionHit, { file: 'a.ts', name: '@deepseek-ai/dsh-cua' }],
    approved: { [SESSION_QUERY]: '   ', '@deepseek-ai/dsh-cua': '' },
  })
  assert.ok(blankReason.filter(issue => issue.includes('缺理由')).length === 2, JSON.stringify(blankReason))

  const leaked = experimentalPackageIssues({
    experimentalNames: experimentalCorpus('@deepseek-ai/dsh-cua', '@deepseek-ai/dsh-tool-ralph'),
    hits: [
      sessionHit,
      { file: 'packages/deep-research-pack/src/index.ts', name: '@deepseek-ai/dsh-cua' },
      { file: 'packages/deep-research-pack/presets/lead.patch.yml', name: '@deepseek-ai/dsh-tool-ralph' },
      { file: 'packages/deep-research-pack/src/index.ts', name: '@deepseek-ai/dsh-cua' },
    ],
  })
  assert.deepEqual(leaked, [
    '未审批实验包「@deepseek-ai/dsh-cua」出现在 packages/deep-research-pack/src/index.ts',
    '未审批实验包「@deepseek-ai/dsh-tool-ralph」出现在 packages/deep-research-pack/presets/lead.patch.yml',
  ])

  const clean = experimentalPackageIssues({
    experimentalNames: experimentalCorpus(),
    hits: [
      sessionHit,
      { file: 'packages/deep-research-pack/presets/lead.patch.yml', name: SESSION_QUERY },
      { file: 'packages/deep-research-pack/src/index.ts', name: '@deepseek-ai/dsh-session-query' },
    ],
  })
  assert.deepEqual(clean, [])
})
