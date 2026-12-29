// install-copies — live install & release docs keep canonical order, zero @latest, and current pack version only.
//
// Why: merged with release-copies in R4 to avoid scanning the exact same install docs twice;
// checks BOTH command sequence (profile bootstrap -> pack -> team layer) and version/tarball freshness.
//
// Red recipe: move profile bootstrap after plugin add, use @latest, or inject stale version/tarball -> red.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const rawPack: unknown = JSON.parse(readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'package.json'), 'utf8'))
if (typeof rawPack !== 'object' || rawPack === null || !('version' in rawPack) || typeof rawPack.version !== 'string') {
  throw new Error('packages/deep-research-pack/package.json missing string version')
}
const version: string = rawPack.version

const installDocs = [
  'README.md',
  'packages/deep-research-pack/README.md',
  'packages/deep-research-pack/README.zh.md',
  'tools/release/product-manual.md',
  '_dist/安装手册.md',
]
const versionDocs = [
  ...installDocs,
  'docs/README.md',
  'docs/contracts/release.md',
]

const PROFILE = /--from-default-profile\s+web\s+--dump-default-config/
const PACK_ADD = /dsh plugin --profile deep-research add\s+(?:file:|"?dsh-deep-research-pack@)/
const LEGACY_TEAM_ADD = /dsh plugin --profile deep-research add\s+"?@deepseek-ai\/dsh-experimental-agent-team-profile@/
const LATEST_CMD = /^[ \t]*dsh plugin --profile deep-research add[^\n]*@latest/m

test('live install docs: profile bootstrap before pack add, zero legacy agent-team-profile add, zero @latest', () => {
  for (const rel of installDocs) {
    const text = readFileSync(join(ROOT, rel), 'utf8')
    const profile = text.search(PROFILE)
    const packIdx = text.search(PACK_ADD)
    assert.ok(profile >= 0, `${rel}: 缺 --from-default-profile web --dump-default-config`)
    assert.ok(packIdx > profile, `${rel}: pack add 不在 profile bootstrap 之后`)
    assert.doesNotMatch(text, LEGACY_TEAM_ADD, `${rel}: 0.2.2 已原生内置 Agent Teams，不得再教安装已退役的 agent-team-profile`)
    assert.doesNotMatch(text, LATEST_CMD, `${rel}: 出现 @latest 安装命令`)
  }
})

test('live install/release docs carry only current tarball & release-line version', () => {
  const line = version.split('.').slice(0, 2).join('\\.')
  // 负向后顾：剔除以引擎范围操作符起始的版本串（如 `<0.4.0-0` 的 0.4.0）——宿主范围不是本包版本号。
  const releaseRe = new RegExp(`(?<![<>=^])${line}\\.\\d+\\b`, 'g')
  for (const rel of versionDocs) {
    const text = readFileSync(join(ROOT, rel), 'utf8')
    for (const match of text.matchAll(/dsh-deep-research-pack-(\d+\.\d+\.\d+)\.tgz/g)) {
      assert.equal(match[1], version, `${rel} 指名 tarball ${match[1]}，当前 ${version}——重导出/改版时同步`)
    }
    for (const match of text.matchAll(releaseRe)) {
      assert.equal(match[0], version, `${rel} 出现旧版本 ${match[0]}，当前 ${version}——live 文档只写当前版本`)
    }
  }
})

test('root pnpm-workspace allowBuilds mirrors vendor build-script policy (cold install stays green)', () => {
  // pnpm-workspace 的 allowBuilds 是简单键→布尔的扁平块；不引外部 YAML 解析器（那会把本测试的
  // owner 从 repo 改成 test-infra，并让 tests/INDEX 消费边与资产账漂移）。
  const allowBuildsOf = (rel: string): Map<string, boolean> => {
    const out = new Map<string, boolean>()
    let inSection = false
    for (const line of readFileSync(join(ROOT, rel), 'utf8').split('\n')) {
      if (/^allowBuilds:\s*$/.test(line)) { inSection = true; continue }
      if (!inSection) continue
      if (/^\S/.test(line)) break
      const m = /^\s{2}(?:'([^']+)'|"([^"]+)"|([^:\s#]+)):\s*(true|false)\s*(?:#.*)?$/.exec(line)
      if (m !== null) out.set(m[1] ?? m[2] ?? m[3] ?? '', m[4] === 'true')
    }
    return out
  }
  const rootBuilds = allowBuildsOf('pnpm-workspace.yaml')
  const vendorBuilds = allowBuildsOf('vendor/dsh/pnpm-workspace.yaml')
  assert.ok(vendorBuilds.size > 0, 'vendor allowBuilds 映射为空——冷安装策略对照失去语料')
  for (const [name, value] of vendorBuilds) {
    assert.ok(rootBuilds.has(name), `根 pnpm-workspace.yaml allowBuilds 缺 vendor 镜像项 ${name}（${String(value)}）——冷安装会被 ERR_PNPM_IGNORED_BUILDS 拦`)
    assert.equal(rootBuilds.get(name), value, `根 pnpm-workspace.yaml allowBuilds[${name}] 与 vendor 不一致——必须同值镜像`)
  }
  for (const [name, value] of rootBuilds) {
    assert.ok(vendorBuilds.has(name), `根 pnpm-workspace.yaml allowBuilds 多出 vendor 没有的 ${name}（${String(value)}）——镜像表漂移`)
    assert.equal(vendorBuilds.get(name), value, `vendor allowBuilds[${name}] 与根不一致——必须同值镜像`)
  }
})
