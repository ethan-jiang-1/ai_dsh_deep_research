// test-index — 测试 ↔ 源码 owner/domain 索引的生成器（2026-11-15 test-source-mirror）。
// 索引是生成物（tests/INDEX.generated.md）：人类按主语检索走它，目录回答「谁在用」。
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { localImportPath, parseKeylessImports } from './keyless-imports.ts'
export const OWNERS = ['gates', 'analyze', 'channel', 'harness', 'probes', 'repo', 'shared', 'test-infra']
export const DOMAINS = ['run', 'plan', 'events', 'method-library', 'review', 'workspace', 'shared']
function testFilesOf(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) {
        if (['fixtures', '_tmp', 'node_modules'].includes(ent.name)) continue
        walk(p)
      } else if (/\.spec\.(?:mjs|ts|tsx)$/.test(ent.name) || /\.test\.(?:mjs|ts)$/.test(ent.name)) out.push(p)
    }
  }
  walk(join(root, 'tests'))
  walk(join(root, 'mcp', 'tests'))
  return out.sort()
}
function importersUnder(root: string, baseDir: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const file of testFilesOf(root)) {
    const { imports } = parseKeylessImports(readFileSync(file, 'utf8'), file)
    for (const { specifier } of imports) {
      const target = localImportPath(file, specifier)
      if (target === undefined) continue
      const rel = relative(baseDir, target).split('\\').join('/')
      if (rel.startsWith('..') || !/\.(mjs|cjs|ts|tsx)$/.test(rel)) continue
      const key = rel.replace(/\.(mjs|cjs|ts|tsx)$/, '')
      if (!out.has(key)) out.set(key, new Set())
      out.get(key)?.add(relative(root, file).split('\\').join('/'))
    }
  }
  return out
}
export function libModulesOf(root: string): Array<{ module: string, owner: string }> {
  const base = join(root, 'checks', 'lib')
  const out: Array<{ module: string, owner: string }> = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (/\.(?:mjs|cjs|ts)$/.test(ent.name)) {
        const rel = relative(base, p).split('\\').join('/')
        out.push({ module: rel.replace(/\.(?:mjs|cjs|ts)$/, ''), owner: rel.split('/')[0] ?? '' })
      }
    }
  }
  walk(base)
  return out.sort((a, b) => a.module.localeCompare(b.module))
}
export function packLibModulesOf(root: string): Array<{ module: string, domain: string }> {
  const base = join(root, 'packages', 'deep-research-pack', 'src', 'lib')
  const out: Array<{ module: string, domain: string }> = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (ent.name.endsWith('.ts')) {
        const rel = relative(base, p).split('\\').join('/')
        out.push({ module: rel.replace(/\.ts$/, ''), domain: rel.split('/')[0] ?? '' })
      }
    }
  }
  walk(base)
  return out.sort((a, b) => a.module.localeCompare(b.module))
}
export function packClientModulesOf(root: string): Array<{ module: string, area: string }> {
  const base = join(root, 'packages', 'deep-research-pack', 'src', 'client')
  const out: Array<{ module: string, area: string }> = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (/\.(ts|tsx)$/.test(ent.name)) {
        const rel = relative(base, p).split('\\').join('/')
        out.push({ module: rel.replace(/\.(ts|tsx)$/, ''), area: rel.includes('/') ? (rel.split('/')[0] ?? '(root)') : '(root)' })
      }
    }
  }
  walk(base)
  return out.sort((a, b) => a.module.localeCompare(b.module))
}
export function mcpModulesOf(root: string): Array<{ module: string }> {
  const base = join(root, 'mcp', 'src')
  const out: Array<{ module: string }> = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (ent.name.endsWith('.ts')) out.push({ module: relative(base, p).split('\\').join('/').replace(/\.ts$/, '') })
    }
  }
  walk(base)
  return out.sort((a, b) => a.module.localeCompare(b.module))
}
export function renderTestIndex(root: string): string {
  const libImporters = importersUnder(root, join(root, 'checks', 'lib'))
  const packImporters = importersUnder(root, join(root, 'packages', 'deep-research-pack', 'src', 'lib'))
  const lines = [
    '# tests/INDEX.generated.md — 测试 ↔ 源码 owner/domain 索引（生成物，勿手改）',
    '',
    '> 生成器 = `node tools/record/render-test-index.ts`；对账 = `tests/checks/test-infra/test-index.test.ts`。',
    '> 维度 = 模块 → owner/domain → 直接 import 它的测试；目录回答「谁在用」，本索引回答「这概念在哪」。',
    '',
    '## checks/lib（研发面）',
    '',
    '| owner | 模块 | 测试 |',
    '|---|---|---|',
  ]
  for (const { module, owner } of libModulesOf(root)) {
    const tests = [...(libImporters.get(module) ?? [])].sort()
    lines.push(`| ${owner} | \`checks/lib/${module}\` | ${tests.length === 0 ? '—' : tests.map(t => `\`${t}\``).join('<br>')} |`)
  }
  lines.push('', '## pack src/lib（产品面）', '', '| domain | 模块 | 测试 |', '|---|---|---|')
  for (const { module, domain } of packLibModulesOf(root)) {
    const tests = [...(packImporters.get(module) ?? [])].sort()
    lines.push(`| ${domain} | \`${module}\` | ${tests.length === 0 ? '—' : tests.map(t => `\`${t}\``).join('<br>')} |`)
  }
  const clientImporters = importersUnder(root, join(root, 'packages', 'deep-research-pack', 'src', 'client'))
  lines.push('', '## pack src/client（观察面）', '', '| 区 | 文件 | 测试 |', '|---|---|---|')
  for (const { module, area } of packClientModulesOf(root)) {
    const tests = [...(clientImporters.get(module) ?? [])].sort()
    lines.push(`| ${area} | \`${module}\` | ${tests.length === 0 ? '—' : tests.map(t => `\`${t}\``).join('<br>')} |`)
  }
  const mcpImporters = importersUnder(root, join(root, 'mcp', 'src'))
  lines.push('', '## mcp/src（服务面）', '', '| 模块 | 测试 |', '|---|---|')
  for (const { module } of mcpModulesOf(root)) {
    const tests = [...(mcpImporters.get(module) ?? [])].sort()
    lines.push(`| \`${module}\` | ${tests.length === 0 ? '—' : tests.map(t => `\`${t}\``).join('<br>')} |`)
  }
  lines.push('')
  return lines.join('\n')
}
