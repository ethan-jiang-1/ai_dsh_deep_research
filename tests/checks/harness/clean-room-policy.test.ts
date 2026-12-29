// clean-room-policy.test.ts — 干净室三判据的纯函数矩阵（BUG-233 / 234 / 235）。
//
// 边界：安装矩阵本身（mkdtemp/plugin add/起 web）要子进程，归 smoke；本文件钉「仓外 home /
// 版本在合同内 / 解析不落仓根」三条纯判据，让 push 车道也能看见策略回归。
// 负例留证 2026-11-17：BUG-233 / BUG-234 / BUG-235——把 home 放回仓内（isOutsideRepo 用例红）、
// 把 dsh 换成 0.3.0（版本用例红）、把解析结果指到仓内（泄漏用例红）；还原 → 绿。
// 负例留证 2026-11-18：BUG-240 / BUG-241——把 moduleLeakOf 的解析基改回 home 根（profile 用例红）、
// 把探测集换回 3 个硬编码名（新增 peer 用例红）；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  dshVersionOfOutput, engineVersionIssues, isOutsideRepo, moduleLeakOf, peerNamesOf, repoLeaksOf,
} from '../../../checks/lib/harness/clean-room-policy.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

interface ModuleLeakArgs {
  home: string
  profile: string
  root: string
  names: string[]
}

const isUnknownArray = (value: unknown): value is readonly unknown[] => Array.isArray(value)

const moduleLeakLines = (args: ModuleLeakArgs): string[] => {
  const leaks: unknown = moduleLeakOf(args)
  if (!isUnknownArray(leaks)) assert.fail(`expected string array from moduleLeakOf, got ${typeof leaks}`)
  return leaks.map((item) => {
    if (typeof item !== 'string') assert.fail(`expected string leak entry, got ${typeof item}`)
    return item
  })
}

test('干净室纯判据：仓外 home / 版本合同 / 解析祖先（BUG-233 / BUG-234 / BUG-235）', () => {
  assert.equal(isOutsideRepo('/repo', '/tmp/dsh-home'), true)
  assert.equal(isOutsideRepo('/repo', '/repo/runtime/harness-home'), false)
  assert.equal(isOutsideRepo('/repo', '/repo'), false)
  assert.equal(isOutsideRepo('/repo', '/repo/../tmp/x'), true)
})

test('dsh --version 解析：多行取最后 semver，缺失返回 null（BUG-235）', () => {
  assert.equal(dshVersionOfOutput('0.2.1-rc.5'), '0.2.1-rc.5')
  assert.equal(dshVersionOfOutput('warning\n0.2.1-rc.5\n'), '0.2.1-rc.5')
  assert.equal(dshVersionOfOutput('no version here'), null)
})

test('版本合同：∈ engines.dsh 绿；合同外/缺合同/缺版本都红（BUG-235）', () => {
  assert.deepEqual(engineVersionIssues('0.2.1-rc.5', '>=0.2.1-rc.2 <=0.2.1-rc.5'), [])
  assert.ok(engineVersionIssues('0.3.0', '>=0.2.1-rc.2 <=0.2.1-rc.5').some(p => p.includes('∉ engines.dsh')))
  assert.ok(engineVersionIssues('0.2.1-rc.5', '').some(p => p.includes('engines.dsh 缺席')))
  assert.ok(engineVersionIssues(null, '>=0.2.1-rc.2 <=0.2.1-rc.5').some(p => p.includes('不可用')))
})

test('解析祖先：落仓根 = 泄漏；仓外/未解析 = 干净（BUG-233）', () => {
  assert.deepEqual(repoLeaksOf('/repo', ['/repo/node_modules/react/index.js']), ['/repo/node_modules/react/index.js'])
  assert.deepEqual(repoLeaksOf('/repo', ['/tmp/home/node_modules/react/index.js']), [])
  assert.deepEqual(repoLeaksOf('/repo', []), [])
})

test('解析基 = profile/installed：profile 内仓内 symlink 必红，home 根泄漏不被误判（BUG-240）', () => {
  const root = ROOT
  const home = mkdtempSync(join(tmpdir(), 'cr-home-'))
  try {
    const profile = 'p'
    const profileDir = join(home, 'profiles', profile)
    mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
    // profile 内的仓内 symlink：旧实现从 home 根解析看不到它（子目录），新实现必须命中。
    symlinkSync(join(root, 'node_modules', 'react'), join(profileDir, 'node_modules', 'react'))
    assert.equal(moduleLeakLines({ home, profile, root, names: ['react'] }).length, 1,
      'profile 内的仓内 symlink 必须被报出（解析基 = home/profiles/<profile>）')
    // profile 不存在 = 未装完，红
    const missingLeak = moduleLeakLines({ home, profile: 'missing', root, names: ['react'] })[0]
    assert.ok(missingLeak !== undefined && missingLeak.includes('profile 目录不存在'))
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('探测集从 peerDependencies 全量派生：新增 peer 自动进入判据（BUG-241）', () => {
  const pkg = { peerDependencies: { '@deepseek-ai/dsh-client-ui-session': '1', react: '^18.2.0' } }
  assert.deepEqual(peerNamesOf(pkg), ['@deepseek-ai/dsh-client-ui-session', 'react'])
  assert.deepEqual(peerNamesOf({}), [])
  // 旧硬编码名单（react/react-dom/@deepseek-ai/dsh-client-ui-primitives）不覆盖新增 peer：
  // 用同一 profile symlink 演示「抽样名单会漏」——全量名单才命中。
  const root = ROOT
  const home = mkdtempSync(join(tmpdir(), 'cr-peers-'))
  try {
    const profileDir = join(home, 'profiles', 'p', 'node_modules', '@deepseek-ai')
    mkdirSync(profileDir, { recursive: true })
    // 目标用仓内真实存在的包：泄漏判据是路径，不是包的真实身份。
    symlinkSync(join(root, 'node_modules', 'react'), join(profileDir, 'dsh-client-ui-session'))
    assert.deepEqual(moduleLeakLines({ home, profile: 'p', root, names: ['react', 'react-dom'] }), [],
      '抽样名单漏掉新增 peer（旧实现的空转形态）')
    assert.equal(moduleLeakLines({ home, profile: 'p', root, names: peerNamesOf(pkg) }).length, 1,
      '全量 peer 名单必须命中 profile 里的仓内 symlink')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})

test('EXP-068 repoLeaksOf：root 经由 symlink 时仍准确识别仓内依赖泄漏', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-leak-sym-'))
  const realRoot = join(base, 'real')
  const linkRoot = join(base, 'link')
  mkdirSync(join(realRoot, 'node_modules', 'pkg'), { recursive: true })
  writeFileSync(join(realRoot, 'node_modules', 'pkg', 'index.js'), '')
  symlinkSync(realRoot, linkRoot)
  try {
    const target = join(realRoot, 'node_modules', 'pkg', 'index.js')
    assert.deepEqual(repoLeaksOf(linkRoot, [target]), [target], 'symlink 根路径不得绕过 repoLeaksOf')
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-05：BUG-636——stopWeb(child) 仅判断 child === null，cold-start 启动失败传入 undefined 时抛 TypeError 并泄漏清理。
// 红配方：clean-room-policy/clean-room 的 stopWeb 退回 child === null → 本例红。
test('BUG-636 stopWeb：undefined / null / 已退出子进程均安全返回 true 且不抛错', async () => {
  const mod = await import('../../../checks/lib/harness/clean-room-policy.ts')
  assert.equal(typeof mod.stopWeb, 'function', 'clean-room-policy 须导出可供 harness 复用及单测直达的 stopWeb')
  assert.equal(await mod.stopWeb(undefined), true)
  assert.equal(await mod.stopWeb(null), true)
  // 已退出分支：stopWeb 首行只读 child.exitCode 判「已退出」即返回。回归层禁起真子进程
  // （tests/checks/test-infra/layering ①：不得 import node:child_process），故按该分支的真实
  // 依赖面收窄函数签名，用结构替身钉边界——替身只暴露 exitCode，多读一个字段即红。
  const stopExitedChild = mod.stopWeb as (child: { exitCode: number | null } | null | undefined) => Promise<boolean>
  assert.equal(await stopExitedChild({ exitCode: 0 }), true)
})

// 负例留证 2026-12-23：BUG-1095 — ..drafts 不误判外部、clean-room shell 安全传参（resolveContainedPath 断言归 provenance.spec.ts）。
test('BUG-1095 clean-room：..drafts 不误判、pinnedDshBin 不直接双引号插值', async () => {
  const { readFileSync } = await import('node:fs')
  assert.equal(isOutsideRepo('/repo/app', '/repo/app/..drafts/report.md'), false, '..drafts 位于 repo 内不得误判为外部')
  const cleanRoomSrc = readFileSync(join(process.cwd(), 'checks/lib/harness/clean-room.ts'), 'utf8')
  assert.doesNotMatch(cleanRoomSrc, /TSX_TSCONFIG_PATH="\$\{root\}/, 'clean-room.ts 不得把 root 未转义拼入 bash 双引号')
})
