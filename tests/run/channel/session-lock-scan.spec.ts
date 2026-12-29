// session-lock-scan.spec.ts — 隔离 DSH_HOME `session.lock` 活持锁扫描与撞锁格式化单测（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  attachPortsToHolders,
  evaluateSessionLockScan,
  extractListeningPortsByPid,
  extractSessionLockHolders,
  extractTcpListeners,
  formatSessionLockConflict,
  parseLsofFieldOutput,
} from '../../../checks/lib/channel/session-lock-scan.ts'

const HOME = '/repo/runtime/harness-home'

test('parseLsofFieldOutput 与 extractSessionLockHolders 精确识别隔离 home 下的活锁（含空格路径、忽略他处/去重）', () => {
  const stdout = [
    'p4100',
    'cnode',
    'f18u',
    `n${HOME}/sessions/--users-bowhead-research-workspace--/session-sess-alpha/session.lock`,
    'f19u',
    `n${HOME}/sessions/--users-bowhead-research-workspace--/session-sess-alpha/session.lock`,
    'f20r',
    `n${HOME}/sessions/--users-bowhead-research-workspace--/session-sess-alpha/session.v4.jsonl`,
    'p4101',
    'cnode',
    'f12u',
    `n${HOME}/sessions/--my group--/sess-beta/session.lock`,
    'p9999',
    'cnode',
    'f10u',
    'n/Users/someone/.dsh/sessions/other-group/sess-foreign/session.lock',
  ].join('\n')

  const records = parseLsofFieldOutput(stdout)
  const holders = extractSessionLockHolders(records, HOME, { ignorePids: [4101] })
  assert.equal(holders.length, 1, '已去重且忽略个人 ~/.dsh 与 ignorePids')
  assert.deepEqual(holders[0], {
    pid: 4100,
    command: 'node',
    fd: '18u',
    group: '--users-bowhead-research-workspace--',
    sessionId: 'sess-alpha',
    lockPath: `${HOME}/sessions/--users-bowhead-research-workspace--/session-sess-alpha/session.lock`,
  })

  const allHolders = extractSessionLockHolders(records, HOME)
  assert.equal(allHolders.length, 2)
  const holder1 = allHolders[1]
  assert.ok(holder1 !== undefined)
  assert.equal(holder1.sessionId, 'sess-beta')
  assert.equal(holder1.group, '--my group--')
})

test('extractListeningPortsByPid + attachPortsToHolders + evaluateSessionLockScan 三态完整覆盖', () => {
  const listenStdout = [
    'p4100',
    'cnode',
    'f22u',
    'n127.0.0.1:3083',
    'TST=LISTEN',
    'f23u',
    'n127.0.0.1:3083->127.0.0.1:51000',
    'TST=ESTABLISHED',
    'p4100',
    'f24u',
    'n[::1]:3084',
    'TST=LISTEN',
  ].join('\n')

  const portsByPid = extractListeningPortsByPid(parseLsofFieldOutput(listenStdout))
  assert.deepEqual(portsByPid.get(4100), [3083, 3084])
  const listeners = extractTcpListeners(parseLsofFieldOutput(listenStdout))
  assert.equal(listeners.length, 2)
  assert.deepEqual(listeners.map(l => l.port), [3083, 3084])

  // 1) 冲突态（含预传 portsByPid 复用路径）
  const conflict = evaluateSessionLockScan({
    lsofSessionsResult: {
      status: 0,
      stdout: `p4100\ncnode\nf18u\nn${HOME}/sessions/g1/session-abc/session.lock\n`,
    },
    portsByPid,
    homeDirs: HOME,
  })
  assert.equal(conflict.status, 'conflict')
  const conflict0 = conflict.holders[0]
  assert.ok(conflict0 !== undefined)
  assert.deepEqual(conflict0.ports, [3083, 3084])
  const msg = formatSessionLockConflict(conflict.holders, {
    homeDir: HOME,
    stateDir: '/repo/runtime/smoke-workspace',
  })
  assert.match(msg, /pid=4100/)
  assert.match(msg, /ports=\[3083,3084\]/)
  assert.match(msg, /session=abc/)
  assert.match(msg, /kill -TERM 4100/)
  assert.match(msg, /切勿在线删除 session\.lock/)

  // 2) 磁盘残留已释放的 session.lock 文件，但 lsof 无打开 FD（status=1, stdout/stderr 均空）→ clear
  const cleared = evaluateSessionLockScan({
    lsofSessionsResult: { status: 1, stdout: '', stderr: '' },
    lsofListenResult: { status: 1, stdout: '', stderr: '' },
    homeDirs: HOME,
  })
  assert.deepEqual(cleared, { status: 'clear', holders: [], reason: null })

  // 3) macOS lsof status=1 但有 stderr 权限/stat 报错 → unverified，绝不 fail-open 成 clear
  const status1Err = evaluateSessionLockScan({
    lsofSessionsResult: { status: 1, stdout: '', stderr: 'lsof: WARNING: cannot stat /some/dir: Permission denied' },
    homeDirs: HOME,
  })
  assert.equal(status1Err.status, 'unverified')
  assert.match(status1Err.reason ?? '', /Permission denied/)

  // 4) lsof 缺失或 EPERM → unverified，绝不伪报 clear
  const unverified = evaluateSessionLockScan({
    lsofSessionsResult: { status: null, stdout: '', errorCode: 'EPERM' },
    homeDirs: HOME,
  })
  assert.equal(unverified.status, 'unverified')
  assert.match(unverified.reason ?? '', /EPERM/)

  // attachPortsToHolders 纯拷贝验证
  const enriched = attachPortsToHolders(conflict.holders, new Map())
  const enriched0 = enriched[0]
  assert.ok(enriched0 !== undefined)
  assert.deepEqual(enriched0.ports, [])
})

// 负例留证 2026-12-23：BUG-1134 — lsof 退出码 1 且 stderr 非空时（即使有部分 stdout）必须判 unverified。
test('BUG-1134 session-lock-scan：lsof 部分 stdout + 非空 stderr 时不得判 clear', () => {
  const res = evaluateSessionLockScan({
    homeDirs: ['/tmp/h'],
    lsofSessionsResult: { status: 1, stdout: 'p999\n', stderr: 'lsof: WARNING: cannot stat /proc/1' },
  })
  assert.equal(res.status, 'unverified', 'BUG-1134：lsof 部分失败带 stderr 不得 fail-open 为 clear')
})
