// doctor-cli.spec.ts — `dsh-deep-research-doctor` 工作区 / profile 名判据与 startup、vendor 同判（BUG-918 / 919 / 920）。
//
// 进程内直调纯判据（doctor-core / profile-read），不 import cli.ts（其闭包含 child_process，tests layering 禁入）；
// 工作区判据必须复用 startup 的 workspaceProblem，profile 名必须与 vendor resolveProfileDir 同构。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { doctorWorkspaceVerdict } from '../../../packages/deep-research-pack/src/doctor/doctor-core.ts'
import { validateProfileName } from '../../../packages/deep-research-pack/src/doctor/profile-read.ts'
import { installedLegacyTeamVersion } from '../../../packages/deep-research-pack/src/doctor/team-layer.ts'

const PACK_ROOT = join(process.cwd(), 'packages', 'deep-research-pack')

function verdictOf(input: {
  readonly workspaceArg: string | null
  readonly envWorkspace?: string | undefined
  readonly settingsWorkspace?: string | null
  readonly dshHome: string
  readonly packRoot?: string
}) {
  return doctorWorkspaceVerdict({
    workspaceArg: input.workspaceArg,
    envWorkspace: input.envWorkspace,
    settingsWorkspace: input.settingsWorkspace ?? null,
    osHome: homedir(),
    dshHome: input.dshHome,
    packRoot: input.packRoot ?? PACK_ROOT,
  })
}

// 负例留证 2026-12-21：BUG-918——doctor 工作区只 existsSync，startup workspaceProblem 会拒的
// HOME / DSH_HOME / packRoot / 非目录被报 ok。红配方：doctor 退回 existsSync → 本例红。
test('BUG-918 doctor 工作区判据复用 startup workspaceProblem：HOME / DSH_HOME / packRoot / 普通文件 → FAIL', () => {
  const base = mkdtempSync(join(tmpdir(), 'doctor-cli-ws-'))
  const dshHome = join(base, 'dsh-home')
  const plainFile = join(base, 'not-a-dir.txt')
  mkdirSync(dshHome, { recursive: true })
  writeFileSync(plainFile, 'x\n')
  try {
    const cases: Array<readonly [string, string, RegExp]> = [
      ['HOME', homedir(), /HOME/],
      ['DSH_HOME', dshHome, /DSH home/],
      ['普通文件', plainFile, /不是目录/],
      ['packRoot', PACK_ROOT, /插件安装副本/],
    ]
    for (const [label, workspace, needle] of cases) {
      const v = verdictOf({ workspaceArg: workspace, dshHome })
      assert.ok(v.problem !== null, `${label} 必须 FAIL：${JSON.stringify(v)}`)
      assert.match(v.problem, needle, `${label} 的失败原因须点名`)
    }

    // --workspace 与 env 同判：同一 HOME 走 env 也必须 FAIL。
    const envVerdict = verdictOf({ workspaceArg: null, envWorkspace: homedir(), dshHome })
    assert.ok(envVerdict.problem !== null, 'env 候选必须走同一 workspaceProblem 判据')
    assert.match(envVerdict.problem, /HOME/)

    // 负控：合法目录仍 ok。
    const okVerdict = verdictOf({ workspaceArg: base, dshHome })
    assert.equal(okVerdict.problem, null, `合法目录仍须 ok：${JSON.stringify(okVerdict)}`)
    assert.equal(okVerdict.path, base)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-919——validateProfileName 比 vendor resolveProfileDir 严/宽不一致
// （合法空格/中文名 exit 2，反向接受 node_modules）。红配方：退回 ASCII 正则 → 本例红。
test('BUG-919 doctor profile 名与 vendor resolveProfileDir 同判：合法名不 exit 2，路径穿越与 node_modules 仍拒', () => {
  for (const name of ['research 2', '研究', '_work', '-x', '.hidden']) {
    assert.equal(validateProfileName(name), true, `vendor 接受的 profile 名「${name}」不得被 doctor 拒绝`)
  }
  for (const name of ['', '.', '..', 'node_modules', 'a/b', 'a\\b']) {
    assert.equal(validateProfileName(name), false, `vendor 拒绝的 profile 名「${name}」必须被拒`)
  }
})

// 负例留证 2026-12-21：BUG-920——纯空白 DEEP_RESEARCH_WORKSPACE doctor 当已设置，startup trim 后回落 settings。
// 红配方：doctor 的 env 候选不 trim（退回原 `??` 链）→ 本例红。
test('BUG-920 纯空白 DEEP_RESEARCH_WORKSPACE 视为未设置：doctor 回落 settings 工作区（非空白 env 仍优先）', () => {
  const base = mkdtempSync(join(tmpdir(), 'doctor-cli-env-'))
  const dshHome = join(base, 'dsh-home')
  const settingsWs = join(base, 'ws-from-settings')
  const envWs = join(base, 'ws-from-env')
  mkdirSync(join(dshHome, 'deep-research'), { recursive: true })
  mkdirSync(settingsWs, { recursive: true })
  mkdirSync(envWs, { recursive: true })
  try {
    const blank = verdictOf({ workspaceArg: null, envWorkspace: '   ', settingsWorkspace: settingsWs, dshHome })
    assert.equal(blank.problem, null, `纯空白 env 必须视为未设置：${JSON.stringify(blank)}`)
    assert.equal(blank.workspace, settingsWs, '纯空白 env 应回落 settings 工作区')
    assert.equal(blank.path, settingsWs)

    // 负控：非空合法 env 仍优先。
    const explicit = verdictOf({ workspaceArg: null, envWorkspace: envWs, settingsWorkspace: settingsWs, dshHome })
    assert.equal(explicit.problem, null)
    assert.equal(explicit.workspace, envWs, '非空 env 仍须优先')
    assert.equal(explicit.path, envWs)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('doctor team-layer：检测 0.2.1 遗留实验团队包版本，缺失时返回 null', () => {
  const base = mkdtempSync(join(tmpdir(), 'doctor-team-layer-'))
  try {
    assert.equal(installedLegacyTeamVersion(base), null, '空 profile 目录不得误报残留')
    const legacyPkgDir = join(base, 'node_modules', '@deepseek-ai', 'dsh-experimental-agent-team-profile')
    mkdirSync(legacyPkgDir, { recursive: true })
    writeFileSync(join(legacyPkgDir, 'package.json'), JSON.stringify({ name: '@deepseek-ai/dsh-experimental-agent-team-profile', version: '0.2.1' }), 'utf8')
    assert.equal(installedLegacyTeamVersion(base), '0.2.1')
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})
