#!/usr/bin/env node
// checks/smoke/cli-exit.e2e.ts — 入口退出码契约的真进程证据（BUG-213 / BUG-217 / BUG-218）。
//
// 为什么住 smoke 道：真边界 = 子进程 exit code，而默认回归（tests/）禁子进程（layering ①/②，
// 「真入口的检查写 checks/ 的 smoke/probe」）。本件只跑 usage/前置失败形态——不连网、不碰凭据、
// 不写仓；唯一的「真失败」用例连 127.0.0.1:1，期望 ECONNREFUSED 后 exit 1。
//
// 覆盖矩阵（0=绿 / 1=断言红 / 2=未跑）：
//   run-dashboard 无参            → 2（usage）
//   run-kickoff 缺 --token        → 2（前置缺席）
//   run-kickoff 连接失败          → 1（真失败，与「未跑」可分）
//   run-lane 无匹配条目            → 2，且消息含 --all / --list（修正入口）
//   run-lane 全 SKIP（无 DSH_HOME）→ 2（未跑 ≠ 通过）
//   pnpm dsh --version / --help    → 0，且有版本 / usage 输出（BUG-1262）
//   pnpm dsh 相对 DSH_DEV_HOME      → 0，按 INIT_CWD 找到临时 profile（BUG-1265）
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const failures: string[] = []

interface RunOptions {
  env?: NodeJS.ProcessEnv
  expect?: number
  check?: (out: string) => string | null
}

const run = (label: string, args: string[], { env = process.env, expect, check }: RunOptions = {}) => {
  const result = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', env, timeout: 30000 })
  const out = `${result.stdout}${result.stderr}`.trim()
  if (result.status !== expect) failures.push(`${label}: exit ${String(result.status)} ≠ ${expect}\n${out}`)
  if (check !== undefined) {
    const problem = check(out)
    if (problem !== null) failures.push(`${label}: ${problem}\n${out}`)
  }
}

run('run-dashboard 无参（usage）', ['probes/analyze/run-dashboard.ts'],
  { expect: 2, check: out => (/用法/.test(out) ? null : '缺用法提示') })
run('run-kickoff 缺 --token（前置缺席）', ['tools/channel/run-kickoff.ts'],
  { expect: 2, check: out => (/--token/.test(out) ? null : '缺 --token 提示') })
run('run-kickoff 连接失败（真失败）', ['tools/channel/run-kickoff.ts', '--port', '1', '--token', 'x'],
  { expect: 1 })
// 邻接不回退（BUG-213 修复判据）：同族的 usage/前置出口必须保持 2。
const adjacentUsage: Array<[string, string]> = [
  ['run-driver 无参', 'tools/channel/run-driver.ts'],
  ['run-accept 无参', 'checks/run-gates/run-accept.ts'],
  ['scene-capture 无参', 'probes/analyze/scene-capture.ts'],
  ['session-replay 无参', 'probes/analyze/session-replay.ts'],
]
for (const [label, file] of adjacentUsage) run(`${label}（usage 邻接）`, [file], { expect: 2 })
run('run-lane 无匹配（未跑）', ['checks/test/run-lane.ts', 'entry', '--only', 'workspace-isolation'],
  { expect: 2, check: out => (out.includes('--all') && out.includes('--list') ? null : '无匹配消息缺 --all 修正入口') })

// 负例留证 2026-12-27：BUG-1262 — pnpm dsh 动态 import vendor CLI 后必须显式 runCli，不能静默 exit 0。
run('pnpm dsh --version（BUG-1262）', ['--import', 'tsx/esm', 'tools/channel/run-dsh.ts', '--version'],
  { expect: 0, check: out => (/\d+\.\d+\.\d+/.test(out) ? null : '--version 无版本输出') })
run('pnpm dsh --help（BUG-1262）', ['--import', 'tsx/esm', 'tools/channel/run-dsh.ts', '--help'],
  { expect: 0, check: out => (out.includes('Usage: dsh') ? null : '--help 无输出') })

// 负例留证 2026-12-27：BUG-1265 — pnpm run 的 cwd 是包根；相对 DSH_DEV_HOME 必须以 INIT_CWD（shell cwd）为基准。
const relativeHomeRoot = mkdtempSync(join(tmpdir(), 'cli-exit-dsh-home-'))
try {
  mkdirSync(join(relativeHomeRoot, 'caller'), { recursive: true })
  const profileDir = join(relativeHomeRoot, 'home', 'profiles', 'probe')
  mkdirSync(profileDir, { recursive: true })
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({
    name: 'dsh-profile-probe',
    private: true,
    dsh: { profile: { bundles: [] } },
  }))
  writeFileSync(join(profileDir, 'cordis.yml'), '[]\n')
  writeFileSync(join(profileDir, 'cordis.patch.yml'), '[]\n')
  run(
    'pnpm dsh 相对 DSH_DEV_HOME 以 INIT_CWD 为基准（BUG-1265）',
    ['--import', 'tsx/esm', 'tools/channel/run-dsh.ts', '--profile', 'probe', '--dump-config-schema'],
    {
      env: scrubbedEnv({ INIT_CWD: join(relativeHomeRoot, 'caller'), DSH_DEV_HOME: '../home' }),
      expect: 0,
      check: out => (out.includes('Cordis configuration for profile probe') ? null : '未从 INIT_CWD 相对 home 读到 profile'),
    },
  )
} finally {
  rmSync(relativeHomeRoot, { recursive: true, force: true })
}

const noHome = { ...process.env }
delete noHome.DSH_HOME
run('run-lane 全 SKIP（未跑 ≠ 通过）', ['checks/test/run-lane.ts', 'entry', '--all', '--only', 'workspace-isolation'],
  { env: noHome, expect: 2, check: out => (/PASS 0 \/ FAIL 0 \/ SKIP 1/.test(out) ? null : '汇总行与退出码不同源（期望 PASS 0 / FAIL 0 / SKIP 1）') })

const emptyBrowsers = mkdtempSync(join(tmpdir(), 'cli-exit-pw-'))
try {
  const missingPwEnv = { ...process.env, PLAYWRIGHT_BROWSERS_PATH: emptyBrowsers, DSH_CLIENT_LOAD_ALLOW_UNHEALTHY: '1' }
  run('cockpit-locale 缺 Chromium → exit 2（BUG-788）', ['checks/smoke/cockpit-locale.entry.ts'], {
    env: missingPwEnv,
    expect: 2,
    check: out => (/NOT-RUN/.test(out) && /Chromium|playwright/i.test(out) ? null : '缺少 Chromium 未打印 NOT-RUN / 安装提示'),
  })
  run('client-load 缺 Chromium → exit 2（BUG-788）', ['checks/smoke/client-load.entry.ts'], {
    env: missingPwEnv,
    expect: 2,
    check: out => (/NOT-RUN/.test(out) && /Chromium|playwright/i.test(out) ? null : '缺少 Chromium 未打印 NOT-RUN / 安装提示'),
  })
} finally {
  rmSync(emptyBrowsers, { recursive: true, force: true })
}

// BUG-851：真模型档入口模块顶层必须可求值，越过 TDZ 到前置退出（exit 2），零加载期崩溃。
const teamSandbox = mkdtempSync(join(tmpdir(), 'cli-exit-team-'))
try {
  const home = join(teamSandbox, 'home')
  const binDir = join(teamSandbox, 'bin')
  mkdirSync(join(home, 'profiles', 'deep-research'), { recursive: true })
  mkdirSync(binDir, { recursive: true })
  writeFileSync(join(home, ['.', 'credentials', '.', 'yaml'].join('')), 'DEEPSEEK_API_KEY: sandbox-dummy-not-a-real-key\n')
  writeFileSync(
    join(home, 'profiles', 'deep-research', 'package.json'),
    JSON.stringify({ name: 'deep-research', dsh: { profile: { bundles: ['@deepseek-ai/dsh-experimental-agent-team-profile'] } } }, null, 2),
  )
  const shim = join(binDir, 'zstd')
  writeFileSync(shim, '#!/bin/sh\nexit 0\n')
  chmodSync(shim, 0o755)
  run('team-preflight 沙盒可加载 → exit 2（BUG-851）', ['checks/smoke/team-preflight.e2e.ts'], {
    env: { DSH_HOME: home, HOME: home, PATH: `${binDir}:${process.env.PATH ?? ''}`, TMPDIR: process.env.TMPDIR ?? '' },
    expect: 2,
    check: (out) => {
      if (/ReferenceError|SyntaxError|Cannot access .* before initialization/.test(out)) return '模块加载崩溃（TDZ/SyntaxError）'
      return /profile 组合不完整/.test(out) ? null : '未走到 bundlesOfManifest 之后的前置退出'
    },
  })
} finally {
  rmSync(teamSandbox, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`cli-exit: ${failures.length} 条失败\n\n${failures.join('\n\n')}`)
  process.exit(1)
}
console.log('cli-exit: 入口退出码契约全绿（usage/前置=2，真失败=1，全 SKIP=2，消息带修正入口）')
