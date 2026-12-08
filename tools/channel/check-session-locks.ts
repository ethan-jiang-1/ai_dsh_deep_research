#!/usr/bin/env node
// tools/channel/check-session-locks.ts — 启动前隔离 DSH_HOME `session.lock` 活持锁预检（operate 助手）。
//
// 为什么存在：boot-run 起新 web 前，若有脱离 channel-start.lock 的残余进程仍持有
// `<DSH_HOME>/sessions/<group>/<session>/session.lock`，新服务能起但用户发消息会在浏览器撞出
// 「当前会话已被占用」。本脚本在起 web 前 fail-loud 报出持锁 PID/端口/sessionId 与人手
// 停止命令，绝不自动强杀，绝不触碰 `~/.dsh`。
//
// 退出码：0 = 无活锁（或 lsof 不可用，stderr 警告）；1 = 发现活锁冲突；2 = 参数/双 home 越界。
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { formatSessionLockConflict } from '../../checks/lib/channel/session-lock-scan.ts'
import { scanLiveSessionLocks } from '../../checks/lib/harness/session-lock-probe.ts'
import { cliArgsOf } from '../../checks/lib/shared/cli-entry.ts'

const argv = process.argv.slice(2)
if (argv.includes('--help')) {
  console.log('用法: node tools/channel/check-session-locks.ts --home <DSH_HOME> [--state <STATE_DIR>] [--json]')
  process.exit(0)
}

const KNOWN_FLAGS = new Set(['--home', '--state', '--json', '--help'])
for (const arg of argv) {
  if (!arg.startsWith('--')) continue
  const name = arg.includes('=') ? arg.slice(0, arg.indexOf('=')) : arg
  if (!KNOWN_FLAGS.has(name)) {
    console.error(`check-session-locks: 未知参数 ${arg}`)
    process.exit(2)
  }
}

const parsed = cliArgsOf(argv, { valueFlags: ['--home', '--state'] })
if (parsed.error !== null) {
  console.error(`check-session-locks: ${parsed.error}`)
  process.exit(2)
}
if (parsed.positionals.length > 0) {
  console.error(`check-session-locks: 存在多余位置参数 ${parsed.positionals.join(' ')}`)
  process.exit(2)
}

const rawHome = parsed.values.get('--home') ?? process.env.DSH_HOME ?? process.env.DSH_DEV_HOME ?? null
if (!rawHome) {
  console.error('check-session-locks: 必须显式传 --home <dir> 或设 DSH_HOME（绝不默认扫描 ~/.dsh）')
  process.exit(2)
}

const resolvedHome = resolve(rawHome)
const canonical = (p: string): string => {
  try { return realpathSync(p) } catch { return resolve(p) }
}
const userPersonalHome = canonical(join(homedir(), '.dsh'))
const canonicalTargetHome = canonical(resolvedHome)
if (canonicalTargetHome === userPersonalHome || canonicalTargetHome.startsWith(`${userPersonalHome}${sep}`)) {
  console.error(`check-session-locks: 拒绝扫描个人目录 ${userPersonalHome}（违反双 home 隔离铁律）`)
  process.exit(2)
}

const stateDir = parsed.values.get('--state') ?? process.env.DSH_RUN_STATE_DIR ?? ''
const jsonMode = argv.includes('--json')
const result = scanLiveSessionLocks(resolvedHome, { ignorePids: [process.pid] })

if (jsonMode) {
  console.log(JSON.stringify({ home: resolvedHome, ...result }, null, 2))
  process.exit(result.status === 'conflict' ? 1 : 0)
}

if (result.status === 'conflict') {
  console.error(formatSessionLockConflict(result.holders, { homeDir: resolvedHome, stateDir }))
  process.exit(1)
}
if (result.status === 'unverified') {
  console.error(`check-session-locks: 警告（未完成验证，继续）——${result.reason ?? 'unknown'}`)
}
process.exit(0)
