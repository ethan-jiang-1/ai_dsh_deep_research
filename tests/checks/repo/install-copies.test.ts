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
