// lockfile-sync.test.ts — 直接依赖（含 peer）与 pnpm-lock importer 的本地对账。
//
// 为什么存在：2026-12-14 的 0.4.17 提交把三个 compaction peer 加进包清单，却没有同步 pnpm-lock；
// 本地 node_modules 的普通 pnpm install 把它掩盖，远端所有 job 在 setup-vendor 的 frozen-lockfile
// 处以 ERR_PNPM_OUTDATED_LOCKFILE 整片失败。这个契约测试在 keyless 回归里提前拦住同类漂移：
// 每个直接依赖必须在 lockfile 的对应 importer 中有条目（specifier 精确性由 CI frozen-lockfile 裁决；
// workspace override 会合法改写 lockfile 的 specifier，不能在这里做等式）。
//
// 负例留证 2026-12-14：用 `git apply -R` 去掉三条 compaction peer 的 importer 条目后，
// `node_modules/.bin/vitest run tests/checks/repo/lockfile-sync.test.ts` 退出 1，原样点名：
//   packages/deep-research-pack: peerDependencies.@deepseek-ai/dsh-command-compact
//     未写入 pnpm-lock.yaml importer——先 pnpm install --lockfile-only
//   packages/deep-research-pack: peerDependencies.@deepseek-ai/dsh-compaction-basic
//     未写入 pnpm-lock.yaml importer——先 pnpm install --lockfile-only
//   packages/deep-research-pack: peerDependencies.@deepseek-ai/dsh-compaction-tool-result-pruner
//     未写入 pnpm-lock.yaml importer——先 pnpm install --lockfile-only
// 恢复后退出 0；远端同一缺口在 setup-vendor 处时报 ERR_PNPM_OUTDATED_LOCKFILE。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..')

interface DirectDeps {
  readonly dependencies?: Record<string, string>
  readonly devDependencies?: Record<string, string>
  readonly optionalDependencies?: Record<string, string>
  readonly peerDependencies?: Record<string, string>
}

interface Importer {
  readonly dependencies?: Record<string, unknown>
  readonly devDependencies?: Record<string, unknown>
  readonly optionalDependencies?: Record<string, unknown>
}

interface Lockfile {
  readonly importers?: Record<string, Importer>
}

const LOCK = parse(readFileSync(join(ROOT, 'pnpm-lock.yaml'), 'utf8')) as Lockfile
const GROUPS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const

const packageDirs = ['.', ...readdirSync(join(ROOT, 'packages'), { withFileTypes: true })
  .filter(entry => entry.isDirectory())
  .map(entry => `packages/${entry.name}`)]

function directDepsOf(relDir: string): DirectDeps {
  return JSON.parse(readFileSync(join(ROOT, relDir, 'package.json'), 'utf8')) as DirectDeps
}

test('pnpm-lock importers cover every declared direct dependency', () => {
  const problems: string[] = []
  for (const relDir of packageDirs) {
    const importer = LOCK.importers?.[relDir]
    if (importer === undefined) {
      problems.push(`${relDir}: pnpm-lock.yaml 缺 importer——先 pnpm install --lockfile-only`)
      continue
    }
    const direct = directDepsOf(relDir)
    const lockNames = new Set([
      ...Object.keys(importer.dependencies ?? {}),
      ...Object.keys(importer.devDependencies ?? {}),
      ...Object.keys(importer.optionalDependencies ?? {}),
    ])
    for (const group of GROUPS) {
      for (const name of Object.keys(direct[group] ?? {})) {
        if (!lockNames.has(name)) {
          problems.push(`${relDir}: ${group}.${name} 未写入 pnpm-lock.yaml importer——先 pnpm install --lockfile-only`)
        }
      }
    }
  }
  assert.deepEqual(problems, [], `pnpm-lock.yaml 与直接依赖清单失配：\n${problems.join('\n')}`)
})

// 负例留证 2026-12-23：BUG-1146 — vendor-links lockfile 正则覆盖 pnpm v9 单引号 scoped key。
test('BUG-1146: vendor-links lockfile regex catches pnpm v9 single-quoted scoped keys', () => {
  const dVendorSrc = readFileSync(join(ROOT, 'checks/verify/gates/d-vendor.ts'), 'utf8')
  const reMatch = /new RegExp\(`([^`]*@deepseek-ai[^`]*)`/.exec(dVendorSrc)
  assert.notEqual(reMatch, null)
  const pattern = (reMatch?.[1] ?? '').replace('${name}', 'cordis').replaceAll('\\\\', '\\')
  const fakeLock = "\n  '@deepseek-ai/cordis@9.9.9':\n    resolution: {integrity: sha512-x}\n"
  assert.equal(new RegExp(pattern, 'm').test(fakeLock), true)
  assert.equal(new RegExp(pattern, 'm').test('\n  @deepseek-ai/cordis@9.9.9:\n'), true)
})
