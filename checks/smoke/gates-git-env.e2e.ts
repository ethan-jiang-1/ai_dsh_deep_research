#!/usr/bin/env node
// gates-git-env.e2e.ts — verify 子进程 Git 环境两态的真 CLI 证据（BUG-793 / BUG-811）。
//
// 为什么住 smoke 道：真实边界 = 子进程 git + 真实 `verify.ts` 入口；默认回归禁子进程
// （layering ①/②）。本件 keyless：不连网、不碰凭据，只读仓对象并操作临时索引。
//
// 覆盖矩阵（exit 0=绿 / 1=断言红 / 2=未跑）：
//   ① `gitEnv('index')` 保留 GIT_INDEX_FILE、剥 GIT_DIR/GIT_WORK_TREE/GIT_NAMESPACE；
//   ② `gitEnv('worktree')` 四者全剥，且两者都不改源 env；
//   ③ 隔离 GIT_INDEX_FILE 中的未配对归档卡被 `staged-change-pairing` 点名（BUG-793）；
//   ④ 继承 GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE 时 `pin-agreement` 仍读本仓 submodule（BUG-811）。
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitEnv } from '../lib/repo/git-env.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const FAKE_CARD = '_backlog/_archived/fixed_bugs/BUG-999-fake.md'
const failures: string[] = []

function check(label: string, condition: boolean, detail = ''): void {
  if (!condition) failures.push(detail === '' ? label : `${label}：${detail}`)
}

// ① / ② 纯函数两态（同模块内联样例自证；不需要外源）
const base: NodeJS.ProcessEnv = {
  HOME: '/tmp/home',
  GIT_DIR: '/outer/.git',
  GIT_INDEX_FILE: '/tmp/partial-index',
  GIT_WORK_TREE: '/outer/worktree',
  GIT_NAMESPACE: 'outer-namespace',
}
const indexEnv = gitEnv('index', base)
check('index 面保留 GIT_INDEX_FILE', indexEnv.GIT_INDEX_FILE === '/tmp/partial-index', String(indexEnv.GIT_INDEX_FILE))
check('index 面剥 GIT_DIR', indexEnv.GIT_DIR === undefined, String(indexEnv.GIT_DIR))
check('index 面剥 GIT_WORK_TREE', indexEnv.GIT_WORK_TREE === undefined, String(indexEnv.GIT_WORK_TREE))
check('index 面剥 GIT_NAMESPACE', indexEnv.GIT_NAMESPACE === undefined, String(indexEnv.GIT_NAMESPACE))
const worktreeEnv = gitEnv('worktree', base)
for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_NAMESPACE']) {
  check(`worktree 面剥 ${key}`, worktreeEnv[key] === undefined, String(worktreeEnv[key]))
}
check('gitEnv 不修改源 env', base.GIT_INDEX_FILE === '/tmp/partial-index' && base.GIT_DIR === '/outer/.git')

let gitDir = ''
try {
  gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], { cwd: ROOT, encoding: 'utf8', env: scrubbedEnv() }).trim()
} catch (error) {
  console.error(`NOT-RUN gates-git-env：git 不可用或不在仓库内（${error instanceof Error ? error.message : String(error)}）`)
  process.exit(2)
}

const sandbox = mkdtempSync(join(tmpdir(), 'gates-git-env-'))
try {
  const isolatedIndex = join(sandbox, 'index')
  copyFileSync(join(gitDir, 'index'), isolatedIndex)

  // ③ BUG-793：隔离索引里放一张无 fix-evidence 的伪造归档卡，门禁必须读到它并报红。
  const blob = execFileSync('git', ['rev-parse', 'HEAD:README.md'], { cwd: ROOT, encoding: 'utf8', env: scrubbedEnv() }).trim()
  execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},${FAKE_CARD}`], {
    cwd: ROOT,
    env: scrubbedEnv({ GIT_INDEX_FILE: isolatedIndex }),
  })
  const staged = spawnSync(process.execPath, ['checks/verify/verify.ts', '--only=staged-change-pairing'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: scrubbedEnv({ GIT_INDEX_FILE: isolatedIndex }),
  })
  const stagedOut = `${staged.stdout}${staged.stderr}`
  check('BUG-793 隔离索引未配对卡必须 exit 1', staged.status === 1, `exit=${String(staged.status)}\n${stagedOut}`)
  check('BUG-793 必须点名 staged-change-pairing', /staged-change-pairing/.test(stagedOut), stagedOut)
  check('BUG-793 必须点名隔离索引里的卡', stagedOut.includes(FAKE_CARD), stagedOut)

  // ④ BUG-811：继承全套 GIT_* 时 pin-agreement 必须仍读本仓 submodule。
  const pin = spawnSync(process.execPath, ['checks/verify/verify.ts', '--only=pin-agreement'], {
    cwd: ROOT,
    encoding: 'utf8',
    env: scrubbedEnv({ GIT_DIR: gitDir, GIT_WORK_TREE: ROOT, GIT_INDEX_FILE: isolatedIndex }),
  })
  const pinOut = `${pin.stdout}${pin.stderr}`
  check('BUG-811 继承 GIT_* 时 pin-agreement 必须 exit 0', pin.status === 0, `exit=${String(pin.status)}\n${pinOut}`)
  check('BUG-811 必须输出 PASS pin-agreement', /PASS\s+pin-agreement/.test(pinOut), pinOut)
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`gates-git-env: ${failures.length} 条失败\n\n${failures.join('\n\n')}`)
  process.exit(1)
}
console.log('gates-git-env: 两态 env + 隔离索引配对 + GIT_DIR 下 pin-agreement 全绿')
