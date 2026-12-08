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
import { credentialStatus } from '../../../packages/deep-research-pack/src/doctor/credentials-status.ts'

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
  writeFileSync(join(fx.dshHome, '.credentials.yaml'), '')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
  assert.match(status.detail, /DEEPSEEK_API_KEY|无 key|空/)
})

test('credentialStatus：refs 下有非空 DEEPSEEK_API_KEY → true', () => {
  const fx = fixture()
  writeFileSync(join(fx.dshHome, '.credentials.yaml'), [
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
  writeFileSync(join(fx.dshHome, '.credentials.yaml'), 'version: 1\nrefs:\n  DEEPSEEK_API_KEY:\n')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
})

test('credentialStatus：workspace/.env 与 home/.env 都是有效来源', () => {
  const fx = fixture()
  writeFileSync(join(fx.workspace, '.env'), 'DEEPSEEK_API_KEY=sk-workspace\n')
  const fromWorkspace = credentialStatus(base(fx))
  assert.equal(fromWorkspace.ok, true)
  assert.equal(fromWorkspace.source, 'workspace-env')

  rmSync(join(fx.workspace, '.env'))
  writeFileSync(join(fx.dshHome, '.env'), 'DEEPSEEK_API_KEY=sk-home\n')
  const fromHome = credentialStatus(base(fx))
  assert.equal(fromHome.ok, true)
  assert.equal(fromHome.source, 'home-env')
})

test('credentialStatus：只有别的 key/注释 → false', () => {
  const fx = fixture()
  writeFileSync(join(fx.dshHome, '.env'), '# DEEPSEEK_API_KEY=sk-commented\nOPENAI_API_KEY=sk-other\n')
  const status = credentialStatus(base(fx))
  assert.equal(status.ok, false)
})

test('EXP-065 credentialStatus：YAML/.env 行尾 # 注释不冒充有效非空密钥', () => {
  const fx = fixture()
  writeFileSync(join(fx.dshHome, '.credentials.yaml'), 'version: 1\nrefs:\n  DEEPSEEK_API_KEY:   # unset\n')
  assert.equal(credentialStatus(base(fx)).ok, false, 'YAML 空值 + # 注释不得判为有效 key')
  rmSync(join(fx.dshHome, '.credentials.yaml'))
  writeFileSync(join(fx.dshHome, '.env'), 'DEEPSEEK_API_KEY= # todo\n')
  assert.equal(credentialStatus(base(fx)).ok, false, '.env 空值 + # 注释不得判为有效 key')
})

test('credentialStatus：不可读凭据文件 → false，不抛栈', () => {
  const fx = fixture()
  writeFileSync(join(fx.dshHome, '.credentials.yaml'), 'DEEPSEEK_API_KEY: sk-x\n')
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
  const doctorPath = join(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/src/doctor/cli.ts')
  const source = readFileSync(doctorPath, 'utf8')
  const sf = ts.createSourceFile(doctorPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  let gatedCalls = 0
  let totalCalls = 0
  const walk = (node: ts.Node, insideInstallOnlyNegation: boolean) => {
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
  assert.ok(source.includes("argv.includes('--install-only')"), 'doctor.mjs 必须解析 --install-only')
  assert.equal(totalCalls, 1, 'doctor.mjs 应恰有一处 credentialStatus 调用')
  assert.equal(gatedCalls, 1, 'credentialStatus 必须受 if (!installOnly) 门控')
})
