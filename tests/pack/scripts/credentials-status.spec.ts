// credentials-status — preflight 的“研究就绪”不能把空凭据文件当有 key，也不能漏掉 DSH 支持的
// .env 来源。判据与 DSH credentials-local 的分层一致：存储文件 > 启动环境 > 项目 .env > home .env。
// 反证：去掉 refs 非空判断 / 只看文件存在 → 空文件用例红；只查 home → workspace .env 用例红。
import { test, onTestFinished } from 'vitest'
import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { credentialStatus } from '../../../packages/deep-research-pack/src/doctor/diagnostics.ts'
import {
  CREDENTIALS_FILENAME,
  credentialValueProblem,
  evaluateCredentialStatus,
  extractEnvValue,
  stripInlineHash,
} from '../../../packages/deep-research-pack/src/lib/shared/credentials-parse.ts'

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-credentials-'))
  onTestFinished(() => {
    try { chmodSync(join(root, 'dshhome', '.credentials.yaml'), 0o600) } catch {}
    rmSync(root, { recursive: true, force: true })
  })
  const dshHome = join(root, 'dshhome')
  const workspace = join(root, 'ws')
  mkdirSync(dshHome, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  return { root, dshHome, workspace }
}

const writeCreds = (fx: { root: string; dshHome: string; workspace: string }, text: string): string => {
  const path = join(fx.dshHome, '.credentials.yaml')
  writeFileSync(path, text)
  chmodSync(path, 0o600)
  return path
}

const base = (
  fx: { root: string; dshHome: string; workspace: string },
  overrides: { env?: Record<string, string | undefined>; dshHome?: string; workspace?: string | null; cwd?: string } = {},
) => ({
  env: overrides.env ?? {},
  dshHome: overrides.dshHome ?? fx.dshHome,
  workspace: overrides.workspace === undefined ? fx.workspace : overrides.workspace,
  cwd: overrides.cwd ?? fx.root,
})

test('credentialStatus：启动环境里的非空 key 即配置', () => {
  const fx = fixture()
  const status = credentialStatus(base(fx, { env: { DEEPSEEK_API_KEY: 'sk-live' } }))
  assert.equal(status.ok, true)
  assert.equal(status.source, 'env')
})

test('credentialStatus：空/无 refs 的凭据文件 → false，不冒充已配置', () => {
  const fx = fixture()
  writeCreds(fx, '')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
  assert.match(status.detail, /DEEPSEEK_API_KEY|无 key|空/)
})

test('credentialStatus：refs 下有非空 DEEPSEEK_API_KEY → true', () => {
  const fx = fixture()
  writeCreds(fx, [
    'version: 1',
    'refs:',
    '  DEEPSEEK_API_KEY: sk-stored',
    '  OPENAI_API_KEY: sk-other',
    'records: {}',
  ].join('\n'))
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, true)
  assert.equal(status.source, 'credentials')
})

test('credentialStatus：refs 下空值 → false', () => {
  const fx = fixture()
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY:\n')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
})

// 负例留证 2026-12-20：BUG-882——旧测试把 $DSH_HOME/.env 判为不在加载链，但 vendor app-boot 的
// launch-environment 明确加载 provoking-directory `.env` 之后为 user-env 层；修复后应报 user-env。
test('credentialStatus：启动目录 .env 与 $DSH_HOME/.env 都是加载链；workspace/.env 不在', () => {
  const fx = fixture()
  writeFileSync(join(fx.workspace, '.env'), 'DEEPSEEK_API_KEY=sk-workspace\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'workspace/.env 不得冒充运行凭据')

  writeFileSync(join(fx.dshHome, '.env'), 'DEEPSEEK_API_KEY=sk-home\n')
  const fromHome = credentialStatus(base(fx))
  assert.equal(fromHome.ok, true, '$DSH_HOME/.env 是 vendor user-env 层')
  assert.equal(fromHome.source, 'user-env')

  writeFileSync(join(fx.root, '.env'), 'DEEPSEEK_API_KEY=sk-cwd\n')
  const fromCwd = credentialStatus(base(fx))
  assert.equal(fromCwd.ok, true)
  assert.equal(fromCwd.source, 'cwd-env', 'cwd/.env 高于 $DSH_HOME/.env')
})

test('credentialStatus：只有别的 key/注释 → false', () => {
  const fx = fixture()
  writeFileSync(join(fx.dshHome, '.env'), '# DEEPSEEK_API_KEY=sk-commented\nOPENAI_API_KEY=sk-other\n')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
})

test('EXP-065 credentialStatus：YAML/.env 行尾 # 注释不冒充有效非空密钥', () => {
  const fx = fixture()
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY:   # unset\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'YAML 空值 + # 注释不得判为有效 key')
  rmSync(join(fx.dshHome, '.credentials.yaml'))
  writeFileSync(join(fx.dshHome, '.env'), 'DEEPSEEK_API_KEY= # todo\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '.env 空值 + # 注释不得判为有效 key')
})

test('credentialStatus：不可读凭据文件 → false，不抛栈', () => {
  const fx = fixture()
  writeCreds(fx, 'DEEPSEEK_API_KEY: sk-x\n')
  chmodSync(join(fx.dshHome, '.credentials.yaml'), 0o000)
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
  assert.match(status.detail, /不可读|EACCES|无法读取/)
})

// 负例留证 2026-10-05：BUG-011——安装验收与研究就绪检查混用同一判据，无凭据 home 下 L2 keyless 必红；
// 拆出 `--install-only` 跳过 credentialStatus 调用，默认仍判缺凭据。红配方：doctor.mjs 无条件调 credentialStatus → AST 守卫红。
test('doctor.mjs：--install-only 显式门控 credentialStatus，默认无凭据仍报 false（BUG-011）', () => {
  const fx = fixture()
  assert.equal(credentialStatus(base(fx)).ok, false)
  const doctorPath = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/src/doctor/internal/cli.ts')
  const source = readFileSync(doctorPath, 'utf8')
  const sf = ts.createSourceFile(doctorPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let gatedCalls = 0
  let totalCalls = 0
  let parsesInstallOnlyFlag = false
  const walk = (node: ts.Node, insideInstallOnlyNegation: boolean) => {
    if (ts.isCallExpression(node)
      && ts.isPropertyAccessExpression(node.expression)
      && ts.isIdentifier(node.expression.expression)
      && node.expression.expression.text === 'argv'
      && node.expression.name.text === 'includes'
      && node.arguments.length >= 1) {
      const arg0 = node.arguments[0]
      if (arg0 !== undefined && ts.isStringLiteralLike(arg0) && arg0.text === '--install-only') {
        parsesInstallOnlyFlag = true
      }
    }
    if (ts.isIfStatement(node)
      && ts.isPrefixUnaryExpression(node.expression)
      && node.expression.operator === ts.SyntaxKind.ExclamationToken
      && ts.isIdentifier(node.expression.operand)
      && node.expression.operand.text === 'installOnly') {
      walk(node.thenStatement, true)
      if (node.elseStatement) walk(node.elseStatement, false)
      return
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'credentialStatus') {
      totalCalls += 1
      if (insideInstallOnlyNegation) gatedCalls += 1
    }
    ts.forEachChild(node, (child) =>{  walk(child, insideInstallOnlyNegation) })
  }
  walk(sf, false)
  assert.equal(parsesInstallOnlyFlag, true, 'doctor.mjs 必须通过 argv.includes("--install-only") 解析 --install-only')
  assert.equal(totalCalls, 1, 'doctor.mjs 应恰有一处 credentialStatus 调用')
  assert.equal(gatedCalls, 1, 'credentialStatus 必须受 if (!installOnly) 门控')
})

// 负例留证 2026-12-13：BUG-809——YAML 引号内纯空白不 trim、无结构 `^\s*KEY` 让 `disabled:` 嵌套键冒充、
// 以及 workspace/.env 被判 ok。红配方：恢复旧 yamlValue/envValue 与 workspace-env 分支 → 本例转绿。
test('BUG-809：空白键、非 refs 嵌套键、workspace/.env 都不得报凭据就绪', () => {
  const fx = fixture()
  writeCreds(fx, 'disabled:\n  DEEPSEEK_API_KEY: "   "\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '非 refs 嵌套键不得冒充')

  writeCreds(fx, 'refs:\n  DEEPSEEK_API_KEY: "   "\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '引号内纯空白必须 trim 后判空')

  rmSync(join(fx.dshHome, '.credentials.yaml'))
  writeFileSync(join(fx.workspace, '.env'), 'DEEPSEEK_API_KEY="   "\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '空白 workspace/.env 不得报绿')

  writeFileSync(join(fx.workspace, '.env'), 'DEEPSEEK_API_KEY=sk-workspace\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'workspace/.env 不在 DSH 凭据链')
})

// 负例留证 2026-12-20：BUG-882——doctor 只看 yamlValue 任意位置会误把 version:1 顶层
// DEEPSEEK_API_KEY 当有效（vendor 只读 refs，顶层是 ignoredKeys）；也不认 version/崩启形态。
test('BUG-882：version:1 顶层 key 不算凭据；version:2 崩启文档即使有 env 也 false', () => {
  const fx = fixture()
  writeCreds(fx, 'version: 1\nDEEPSEEK_API_KEY: sk-top-level\nrecords: {}\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'version:1 顶层 DEEPSEEK_API_KEY 被 vendor 忽略')

  writeCreds(fx, 'version: 2\nrefs:\n  DEEPSEEK_API_KEY: sk-v2\n')
  assert.equal(credentialStatus(base(fx, { env: { DEEPSEEK_API_KEY: 'sk-env' } })).ok, false,
    'version:2 会让 credentials-local boot 失败，env 不能把 doctor 假绿')
  assert.match(credentialStatus(base(fx)).detail, /version|无效/)
})

// 负例留证 2026-12-20：BUG-882——vendor credentials-local 要求 POSIX 凭据文件无 group/other 权限位。
test('BUG-882：凭据文件 0644 权限过宽 → doctor false 并点名 chmod 600', () => {
  const fx = fixture()
  const path = writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-stored\n')
  chmodSync(path, 0o644)
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
  assert.match(status.detail, /权限|chmod 600|644/)
})

// 负例留证 2026-12-21：BUG-904——doctor 手写凭据解析器把 vendor 会拒绝的 YAML 判绿：
// 重复键（uniqueKeys）、refs 非字符串标量、带额外 map 的平面布局（migrator 拒绝）。
test('BUG-904 doctor 凭据判据与 vendor 同判：重复键 / 非字符串标量 / 不可迁移的平面布局 → invalid', () => {
  const fx = fixture()
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-a\n  DEEPSEEK_API_KEY: sk-b\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '重复键必须 invalid')
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: 123\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'refs 非字符串标量必须 invalid')
  writeCreds(fx, 'DEEPSEEK_API_KEY: sk-ok\nother: {a: 1}\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '平面布局带额外 map 不可迁移必须 invalid')
  writeCreds(fx, 'DEEPSEEK_API_KEY: sk-ok\n')
  assert.equal(credentialStatus(base(fx)).ok, true, '负控：合法平面布局仍 ok')
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-ok\n')
  assert.equal(credentialStatus(base(fx)).ok, true, '负控：合法 version:1 仍 ok')
})

// 负例留证 2026-12-22：BUG-1021 — credentials-status 对齐 vendor credentials-local 的 5 类严格校验。
test('BUG-1021 doctor credentialStatus：拒绝字符串 version、行内注释数字、嵌套子键、空值与非法 POSIX 键名', () => {
  const fx = fixture()
  writeCreds(fx, 'version: "1"\nrefs:\n  DEEPSEEK_API_KEY: sk-ok\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'version: "1" 字符串必须拒')

  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: 123 # comment\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '行内注释前的数字标量必须拒')

  writeCreds(fx, 'version: 1\nrefs:\n  OTHER:\n    DEEPSEEK_API_KEY: sk-nested\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '深层嵌套 refs 键不得被当顶层 DEEPSEEK_API_KEY')

  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: ""\n')
  assert.equal(credentialStatus(base(fx, { env: { DEEPSEEK_API_KEY: 'sk-env' } })).ok, false, '空串凭据值即使有 env 亦须报错')

  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-ok\n  BAD-KEY: ""\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '同文件非法键名/空值必须拒')

  // 负控
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-ok # trailing comment\n')
  assert.equal(credentialStatus(base(fx)).ok, true)
})

// 负例留证 2026-12-23：BUG-1089 — BOM 版 version:1、flow map refs 与尾随转义反斜杠须与 vendor 同判。
test('BUG-1089 credentials-status：支持 BOM version:1、YAML flow map refs 与转义反斜杠尾引号', () => {
  const fx = fixture()
  writeCreds(fx, '\uFEFFversion: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-bom-ok"\n')
  assert.equal(credentialStatus(base(fx)).ok, true, 'BOM 版 version:1 必须通过')

  writeCreds(fx, 'version: 1\nrefs: { DEEPSEEK_API_KEY: "sk-flow-ok" }\n')
  assert.equal(credentialStatus(base(fx)).ok, true, 'flow map refs 必须识别')

  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-trail\\\\" # comment\n')
  const trail = credentialStatus(base(fx))
  assert.equal(trail.ok, true, '双反斜杠闭引号后注释不得破坏引号跟踪')
})

// 负例留证 2026-12-23：BUG-1173 — 引号内逗号、尾随垃圾与多行 flow map 凭据解析边界。
test('BUG-1173: credentialStatus parses quoted commas, rejects trailing garbage and invalid multiline flow maps', () => {
  const fx = fixture()
  writeCreds(fx, 'version: 1\nrefs: { DEEPSEEK_API_KEY: "sk-abc,def" }\n')
  assert.equal(credentialStatus({ dshHome: fx.dshHome, env: {} }).ok, true)
  writeCreds(fx, 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-ok" trailing-garbage\n')
  assert.equal(credentialStatus({ dshHome: fx.dshHome, env: {} }).ok, false)
  writeCreds(fx, 'version: 1\nrefs: {\n  DEEPSEEK_API_KEY: "sk-ok"\n}\n')
  assert.equal(credentialStatus({ dshHome: fx.dshHome, env: { DEEPSEEK_API_KEY: 'sk-env' } }).ok, false)
})

test('credentials-parse：stripInlineHash 与 extractEnvValue（引号、转义与行内注释归一）', () => {
  assert.equal(CREDENTIALS_FILENAME, '.credentials.yaml')
  assert.equal(stripInlineHash('"abc#123\\"def" # trailing'), '"abc#123\\"def"')
  assert.equal(stripInlineHash("'a''b#c' # trailing"), "'a''b#c'")
  assert.equal(extractEnvValue('# DEEPSEEK_API_KEY=ignored\nexport DEEPSEEK_API_KEY="sk-demo" # comment\n', 'DEEPSEEK_API_KEY'), 'sk-demo')
  assert.equal(extractEnvValue('DEEPSEEK_API_KEY=   # unset\n', 'DEEPSEEK_API_KEY'), null)
})

test('credentials-parse：credentialValueProblem（version:1 / flow map / 重复键 / 非字符串标量 / 尾随字符 fail-closed）', () => {
  assert.deepEqual(credentialValueProblem('version: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-ok"\n', 'DEEPSEEK_API_KEY'), { value: 'sk-ok' })
  assert.deepEqual(credentialValueProblem('version: 1\nrefs: { DEEPSEEK_API_KEY: "sk-flow" }\n', 'DEEPSEEK_API_KEY'), { value: 'sk-flow' })
  assert.ok(credentialValueProblem('version: "1"\nrefs:\n  DEEPSEEK_API_KEY: "sk"\n', 'DEEPSEEK_API_KEY').invalid !== undefined)
  assert.ok(credentialValueProblem('version: 1\nrefs:\n  DEEPSEEK_API_KEY: 123\n', 'DEEPSEEK_API_KEY').invalid !== undefined)
  assert.ok(credentialValueProblem('version: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk" junk\n', 'DEEPSEEK_API_KEY').invalid !== undefined)
  assert.ok(
    credentialValueProblem('version: 1\nrefs:\n  DEEPSEEK_API_KEY: "a"\n  DEEPSEEK_API_KEY: "b"\n', 'DEEPSEEK_API_KEY').invalid !== undefined,
  )
  assert.deepEqual(credentialValueProblem('DEEPSEEK_API_KEY: sk-flat\n', 'DEEPSEEK_API_KEY'), { value: 'sk-flat' })
})

test('credentials-parse：evaluateCredentialStatus 纯状态机优先级与 fail-closed', () => {
  const credPath = '/tmp/home/.credentials.yaml'
  const badMode = evaluateCredentialStatus({
    credentialsPath: credPath,
    credentialsFile: { exists: true, mode: 0o100644, text: 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-ok\n' },
    envValue: 'sk-env',
    platform: 'darwin',
    envFiles: [],
  })
  assert.equal(badMode.ok, false)
  assert.match(badMode.detail, /chmod 600/)

  const invalidYaml = evaluateCredentialStatus({
    credentialsPath: credPath,
    credentialsFile: { exists: true, mode: 0o100600, text: 'version: 2\nrefs:\n  DEEPSEEK_API_KEY: sk-ok\n' },
    envValue: 'sk-env',
    platform: 'darwin',
    envFiles: [],
  })
  assert.equal(invalidYaml.ok, false)
  assert.match(invalidYaml.detail, /version=2/)

  const fromEnv = evaluateCredentialStatus({
    credentialsPath: credPath,
    credentialsFile: { exists: false },
    envValue: 'sk-env',
    platform: 'darwin',
    envFiles: [{ path: '/tmp/cwd/.env', source: 'cwd-env', text: 'DEEPSEEK_API_KEY=sk-cwd\n' }],
  })
  assert.equal(fromEnv.ok, true)
  assert.equal(fromEnv.source, 'env')

  const fromCwdEnv = evaluateCredentialStatus({
    credentialsPath: credPath,
    credentialsFile: { exists: false },
    platform: 'darwin',
    envFiles: [
      { path: '/tmp/cwd/.env', source: 'cwd-env', text: 'DEEPSEEK_API_KEY=sk-cwd\n' },
      { path: '/tmp/home/.env', source: 'user-env', text: 'DEEPSEEK_API_KEY=sk-user\n' },
    ],
  })
  assert.equal(fromCwdEnv.ok, true)
  assert.equal(fromCwdEnv.source, 'cwd-env')
})
