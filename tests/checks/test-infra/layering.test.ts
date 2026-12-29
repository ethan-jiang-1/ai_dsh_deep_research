// 测试分层守卫 — 回归层（tests/）禁止真实模型/浏览器/网络/子进程/密钥依赖（layering 二代）。
// 定义：docs/testing.md §L0；语义移植自 ai_dsh_company tests/harness/layering.spec.ts 四件套
// （2026-10-09 探查实录与拍板 = _backlog/issues/2026-10-09-layering-v2.md）；解析器 =
// checks/lib/test-infra/keyless-imports.ts（company tools/lib/keyless-imports.mjs@59551f2 移植，
// typescript 作纯函数解析器——typescript@6.0.3 是本仓既有 root devDep；keyless 判据 =
// 运行时禁子进程/网络/凭据，npm 解析库不在判例内，company 同款实践）。
//
// 判法两层（为什么两层：regex 便宜但分不清字符串与执行；解析贵但只认真调用）：
//   ① 提及级 regex（child_process import / playwright / 密钥名 + credentials.yaml——
//      字符串常量与注释里的间接引用也咬，company 同款任意提及语义）；
//   ② 解析级（spawn/exec/fetch 族**调用表达式**——夹具字符串不误咬；
//      tests 本地 import 闭包的**传递引入**——import 进来会把 spawn 整条带进回归层，
//      文本扫描看不见，company 点名风险形态）。
// ③ 驱动面禁令 + ④ test 命令钉 + ⑤ 纪律有家句。
// 反证（2026-10-09 实录，先红后绿——记于卡与毕业 Note）：动态 import playwright → ①红；
// 密钥名间接引用 → ①红；夹具字符串内 fetch( → ②不咬（反向）；tests import smoke 驱动 →
// ③红 + 闭包传递红；lib 传递 spawnSync（port-reclaim）→ ③闭包红；test 命令改宽 → ④红。
// ⚠ 教训（首版实证）：本文件的注释不要以"可匹配形态"引用违规示例——示例代码逐字
//   进注释会被自己的正则命中（守卫红是对的，命中的是文档不是代码）。描述违规用散文。
// 负例留证 2026-10-09：BUG-010——回归测试经本地模块传递引入子进程调用而不触发顶层文本扫描；
//   红配方 = 在被 tests 引入的 checks/lib 模块里放一个子进程调用 → inspectKeylessGraph 闭包红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspectKeylessGraph, parseKeylessImports } from '../../../checks/lib/test-infra/keyless-imports.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TESTS = join(ROOT, 'tests')
const SELF = fileURLToPath(import.meta.url)
// 2026-10-20 用户指令：tests/ 按域分子目录（run/cockpit/pack/contracts），发现面 = 递归 glob；
// fixtures/ 与 _tmp/ 不在发现面内。
const walkTests = (dir: string, rel = ''): string[] => {
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'fixtures' || ent.name === '_tmp' || ent.name === 'node_modules') continue
    const r = rel === '' ? ent.name : `${rel}/${ent.name}`
    if (ent.isDirectory()) out.push(...walkTests(join(dir, ent.name), r))
    else if (/\.spec\.(?:mjs|ts|tsx)$/.test(ent.name) || (r.startsWith('checks/') && /\.test\.(?:mjs|ts)$/.test(ent.name))) out.push(r)
  }
  return out
}
const files = walkTests(TESTS)

// 提及级豁免（合法文本消费者，逐件带理由；②解析级与③闭包图**不豁免**——豁免的只是
// "文本里出现密钥名"，执行面零豁免：真去读密钥环境变量/文件照样红）。
const MENTION_EXEMPT = {
  'deploy-bin.spec': '密钥名文本契约——钉部署脚本安全边界，判据本身含密钥名',
  'env-credentials.spec': '清洗谓词契约——判据本身含密钥名（字面量假值；不读真实环境/凭据，env 注入直测）',
  'smoke-contract.test': '真模型档 closed set 契约——.credentials.yaml 是判据本身',
  'model-workflow.test': '真模型 CI 通道契约——DEEPSEEK_API_KEY 是 workflow 文本判据，不读真实环境/凭据',
  'credentials-status.spec': '凭据分层契约——判据本身含密钥名/文件名；用临时目录，不读真实凭据',
  'test-surface.test': '覆盖边界登记——SMOKE_ONLY 的键就是 lib 模块名（playwright/web-harness 等），判据必须写出这些名字；本文件不 import 它们',
  'browser-cache.spec': '缓存目录名含 ms-playwright（平台缺省路径就是判据）；纯路径函数，不启动浏览器、不 spawn',
  'run-e2e.spec': '凭据来源契约——候选序判据本身含密钥文件名（.credentials.yaml）；纯路径函数，不读真实凭据、不 spawn',
  'e2e-sandbox.test': '沙箱契约——临时目录构造/校验凭据文件与 profile 复制（判据本身含凭据文件名）；不读真实凭据、不 spawn',
  'prevention-seam-parity.vendor.spec': 'vendor 凭据加载链 parity——临时 credential 文档的判据本身含密钥名；不读真实环境/凭据，不 spawn',
  'fetch-fallback-credentials.spec': 'Config.dict schema 默认 credential-ref 名契约（apiKeyEnv.meta.default）；不读真实环境/凭据，不 spawn',
  'protocol-pbt.spec': 'PBT 属性测试构造合成假 credential 文档验证 credentials-parse codec 拒绝；不读真实环境/凭据，不 spawn',
}

test('① 回归层禁物：任意提及级（子进程 import / 浏览器 / 密钥名）', () => {
  const forbidden = [
    { pattern: /from ['"]node:child_process['"]/, why: '起进程 = 真服务/真浏览器 → 独立 smoke 档' },
    { pattern: /\bplaywright\b/i, why: '真浏览器 → client-load.entry 档' },
    { pattern: /DEEPSEEK_API_KEY|credentials\.yaml/, why: '回归必须 keyless' },
  ]
  const offenders = []
  for (const f of files) {
    if (resolve(join(TESTS, f)) === SELF) continue // 本文件必然点名禁物
    const stem = (f.split('/').at(-1) ?? '').replace(/\.(?:mjs|ts|tsx)$/, '')
    if (Object.hasOwn(MENTION_EXEMPT, stem)) continue // 合法文本消费者（见上表）；执行面归②③
    const src = readFileSync(join(TESTS, f), 'utf8')
    for (const { pattern, why } of forbidden) {
      if (pattern.test(src)) offenders.push(`${f} → ${why}`)
    }
  }
  assert.deepEqual(offenders, [], '回归层要秒级 keyless：真入口的检查写 checks/ 的 smoke/probe（子进程归 smoke 道），密钥名文本契约走 MENTION_EXEMPT 登记')
})

test('② 回归层禁物：解析级调用表达式（spawn/exec/fetch——夹具字符串不咬）', () => {
  const offenders = []
  for (const f of files) {
    if (resolve(join(TESTS, f)) === SELF) continue
    const parsed = parseKeylessImports(readFileSync(join(TESTS, f), 'utf8'), f)
    for (const err of parsed.syntaxErrors) offenders.push(`${f}: 语法不可解析——fail-loud（${err}）`)
    for (const name of parsed.forbiddenCalls) offenders.push(`${f} → 运行时调用 ${name}`)
  }
  assert.deepEqual(offenders, [], 'spawn/exec/fetch 族只认解析后的调用位置——字符串夹具与注释不算执行')
})

test('③ import 图：tests 禁 import 驱动面 + 本地闭包零禁物（传递引入可见，BUG-010）', () => {
  // 双道：regex 驱动面禁令（报因明确——smoke/probe/dist/verify/probes 设计上就要起进程/浏览器/
  // 真模型相邻）+ 闭包图（本质守卫：跟随本地字面量 import 含再导出与动态字面量，禁物
  // 零容忍——run-gates/analyze 的纯件靠它持续背书，混住驱动目录不再是豁免口）。
  const importers = []
  for (const f of files) {
    if (resolve(join(TESTS, f)) === SELF) continue
    const src = readFileSync(join(TESTS, f), 'utf8')
    if (/(?:from|import)\s*\(?['"](?:[^'"]*checks\/(?:smoke|probe|dist|verify)\/|(?:\.\.\/)+probes\/)/.test(src))
      importers.push(`${f} → checks/(smoke|probe|dist|verify) 或 probes/ 是驱动面——tests 的本地 import 走 checks/lib/（run-gates/analyze 纯件由闭包图背书）`)
  }
  assert.deepEqual(importers, [], '驱动面不得被 tests/ import（import 进来会把 spawn/fetch 整条带进回归层）')

  // 闭包图：从全部 test 文件出发跟随本地 import，违禁模块/运行时调用零容忍
  // （真实活暴露面实录：verify-gates 曾 import gates.e2e、node-gate/evidence-audit
  //  顶层 spawnSync——判据核心已迁 lib，本图守"不再回来"）。
  const entries = files.map(f => join(TESTS, f))
  const report = inspectKeylessGraph(entries, { libRoot: ROOT })
  const offenders = report.violations.map(({ file, reason, chain }: { file: string; reason: string; chain: string[] }) =>
    `${relative(ROOT, file)} → ${reason} [${chain.map((p: string) => relative(ROOT, p)).join(' → ')}]`)
  assert.deepEqual(offenders, [], 'tests 的本地 import 闭包必须零禁物（child_process/http/net 内置 + spawn/exec/fetch 运行时调用——传递引入也算）')
})

function readPackageScripts(): {
  readonly test?: unknown
  readonly 'test:spec'?: unknown
  readonly 'test:checks'?: unknown
  readonly 'test:vendor'?: unknown
  readonly 'test:coverage'?: unknown
} {
  const pkg: unknown = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  if (typeof pkg !== 'object' || pkg === null || !('scripts' in pkg)) return {}
  const scripts = pkg.scripts
  if (typeof scripts !== 'object' || scripts === null) return {}
  return {
    test: 'test' in scripts ? scripts.test : undefined,
    'test:spec': 'test:spec' in scripts ? scripts['test:spec'] : undefined,
    'test:checks': 'test:checks' in scripts ? scripts['test:checks'] : undefined,
    'test:vendor': 'test:vendor' in scripts ? scripts['test:vendor'] : undefined,
    'test:coverage': 'test:coverage' in scripts ? scripts['test:coverage'] : undefined,
  }
}

test('④ test 命令钉：spec/checks/vendor/mcp 四项目单进程聚合 + 独立项目入口，改宽/改坏即红', () => {
  const scripts = readPackageScripts()
  assert.equal(scripts.test, 'vitest run --project spec --project checks --project vendor --project mcp', 'pnpm test 必须单进程聚合 spec + checks + vendor + mcp——慢车道（e2e/entry）不进默认回归')
  assert.equal(scripts['test:spec'], 'vitest run --project spec', 'pnpm test:spec 必须走 Vitest spec 项目')
  assert.equal(scripts['test:checks'], 'vitest run --project checks', 'pnpm test:checks 必须走 Vitest checks 项目')
  assert.equal(scripts['test:vendor'], 'vitest run --project vendor', 'pnpm test:vendor 必须走 Vitest vendor 项目')
})

test('④b test:coverage 与 Vitest V8 覆盖面一致（只改一条即红）', () => {
  const scripts = readPackageScripts()
  const coverageCmd = scripts['test:coverage']
  assert.equal(coverageCmd, 'vitest run --project spec --coverage', 'test:coverage 必须走 Vitest spec + --coverage')
  const vitestCfg = readFileSync(join(ROOT, 'vitest.config.ts'), 'utf8')
  assert.ok(vitestCfg.includes("provider: 'v8'"), 'vitest.config.ts 必须配置 provider: v8')
})

test('⑤ 纪律有家：tests/AGENTS 的分层句在场（散文会被忘，这里变成断言）', () => {
  const ag = readFileSync(join(ROOT, 'tests', 'AGENTS.md'), 'utf8')
  assert.ok(ag.includes('真模型/浏览器/网络/子进程检查走独立 smoke'), 'tests/AGENTS 缺分层句——纪律的家丢了')
  assert.ok(ag.includes('默认回归无凭据可跑'), 'tests/AGENTS 缺 keyless 句')
})
