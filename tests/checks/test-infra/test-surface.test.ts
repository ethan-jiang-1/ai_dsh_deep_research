// 覆盖边界（Wave 0 2026-12-28 升级为传递静态可达性；退役冗余 pack src/lib 直引锁与 client-surface.test.ts）。
//
// 为什么需要：`checks/lib`、`packages/deep-research-pack/src/**` 与 `mcp/src/**` 的生产模块需要机械的
// 死模块/漏测对账，同时不阻挠深模块内部拆分或通过公开入口测试：
//   ① 每个 `checks/lib/*.{ts,mjs,cjs}` 要么从 `tests/**` 经本地 import 传递静态可达，
//      要么登记在 `SMOKE_ONLY` 并给出理由；
//   ② `SMOKE_ONLY` 与 `REACHABILITY_SMOKE_ONLY` 的键必须在盘上存在（退役模块不删登记 = 红）；
//   ③ 防空语料：模块数与测试数都不能少到让断言空转；
//   ④ `packages/deep-research-pack/src/**` 与 `mcp/src/**` 同样按传递静态可达性与严格白名单双向对账。
//
// 判据边界（诚实记账）：本测试只证「是否传递静态可达」，**不证测试断言质量**。
//
// 负例留证 2026-10-28：删掉 SMOKE_ONLY 里的 hitl-card-driver → 红，报因逐项列出未覆盖模块；还原 → 绿。
// 负例留证 2026-11-16：BUG-196——临时新增无测试 `checks/lib/shared/zz-probe.cjs` → 红并点名，删除 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localImportPath, parseKeylessImports } from '../../../checks/lib/test-infra/keyless-imports.ts'
import { libModulesOf } from '../../../checks/lib/test-infra/test-index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const LIB = join(ROOT, 'checks', 'lib')

/** 只能由 smoke/probe 或 vm 沙箱行为测试覆盖的模块（keyless 回归禁真实浏览器/子进程/端口，见 layering 五件套）。 */
const SMOKE_ONLY: Record<string, string> = {
  'harness/json-ratchet-index': '真实 Git 索引与替代索引需子进程；行为证据 = checks/smoke/json-ratchet-index.e2e.ts；纯棘轮由 no-raw-json-parse.test.ts 直测',
  'gates/run-gate-cli': 'run-gate 三壳（evidence-audit / node-gate / silent-zone-audit）共用前置：DSH_HOME dev-home 判定、run bundle 枚举失败与用法报错——只在真进程档有对象，keyless 回归禁 spawn；行为证据 = 三个 run-gate 入口的真跑与各自 smoke',
  'harness/port-reclaim': '端口收割：需要真监听端口与系统进程，回归禁；身份纯判据 port-reclaim-policy 有直测',
  'harness/smoke-checks': 'smoke verdict 累加器（`createSmokeChecks`：PASS/FAIL 行 + failures 名册 + finish 收尾/退出码）：只在 smoke 主壳内被消费，纯壳无独立判据；行为证据 = doctor / lifecycle / product-boot / handoff / pack / run-accept / workspace-isolation 七支冒烟的真跑',
  'harness/process-tree': '读取当前进程父子表需 spawn ps，keyless 回归禁子进程；纯归属判断 pidInProcessTree 由 run-lock.spec 直测，入口消费 = snapshot-replay.entry',
  'harness/session-lock-probe': 'session.lock 与 TCP 监听扫描器：调用 lsof 子进程，回归禁；纯解析与冲突判据 session-lock-scan 有直测',
  'harness/clean-room': '干净室安装矩阵：mkdtemp home + 钉版 dsh + tarball 安装 + 起 web——全是子进程/真宿主，keyless 回归禁；纯判据（engineIssues/moduleLeakOf）只在真入口跑，规则由 229/232/238 的纯函数测试承担',
  'shared/cdp-driver': 'Playwright/CDP 驱动：只被 smoke/probe 以真浏览器消费，keyless 回归禁浏览器',
  'shared/web-harness': '真 web 启动与 RPC 握手：只在 smoke 档跑，回归禁 spawn/网络',
  'shared/zstd-read': 'zstd CLI 解压：keyless 回归禁 spawn，{ok:false} 分支无直测（消费方测试注入 readLog，不触达解压本身）；失败面证据 = 一次性实测 + 消费方的降级处理',
  'harness/exploratory-session': '真浏览器探索会话壳：启动 DSH web 子进程与真 Chromium，keyless 回归禁；overlay 组装与 finally 清理生命周期由 harness/exploratory-overlay 直测',
  'repo/git-env': 'verify 子进程 git 环境两态纯判据：真实错误只在子进程 git + 隔离索引边界可见（keyless 回归禁 spawn）；行为证据 = checks/smoke/gates.e2e.ts 的真 CLI 两场景（runGitEnvChecks）',
  'harness/replay-network-offline': '回放离线闸 preload：静态 import 会武装真实进程，故不直引；node:vm 加载并注入假 dns/net 的行为测试见 tests/run/harness/replay-network-offline.spec.ts（四种 DNS 形态直测），子进程集成 = snapshot-replay.entry',
  'harness/scripted-messages-mock': '本地脚本化 Anthropic Messages SSE HTTP 服务端（监听 127.0.0.1:0）：keyless 回归禁网络监听（layering 五件套）；行为证据 = sdk-preset-hitl-pilot-probe 与 MCP sdk-wire 契约冒烟的真 DSH 进程端到端跑通',
}

/** lib 模块全集只在 test-index 的 libModulesOf 一处定义（收 .mjs + .cjs）；本测试复用它，
 *  避免「覆盖合同」与「索引」对同一棵树给出两个集合（BUG-196 的根因半边）。 */
function isModuleEntry(item: unknown): item is { readonly module: string } {
  return typeof item === 'object' && item !== null && 'module' in item && typeof item.module === 'string'
}

function libModules(): string[] {
  const raw: unknown = libModulesOf(ROOT)
  if (!Array.isArray(raw)) throw new Error('expected libModulesOf array')
  return raw.filter(isModuleEntry).map(entry => entry.module)
}

function testFiles(): string[] {
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) {
        if (ent.name === 'fixtures' || ent.name === '_tmp' || ent.name === 'node_modules') continue
        walk(p)
      } else if (/\.spec\.(?:mjs|ts|tsx)$/.test(ent.name) || /\.test\.(?:mjs|ts)$/.test(ent.name)) out.push(p)
    }
  }
  walk(join(ROOT, 'tests'))
  return out
}

function resolveWithJsFallback(target: string | undefined, exts: readonly string[]): string | undefined {
  if (target === undefined) return undefined
  if (!existsSync(target) && target.endsWith('.js')) {
    const stem = target.slice(0, -3)
    for (const ext of exts) {
      const alt = `${stem}${ext}`
      if (existsSync(alt)) return alt
    }
  }
  return existsSync(target) ? target : undefined
}

/**
 * 被测试**传递静态可达**的 checks/lib 模块集合（BFS over `parseKeylessImports` + `localImportPath`）。
 * 从 tests/** 出发沿本地 import 边展开，允许经由深模块公开入口或支撑库覆盖内部模块。
 */
function coveredByTests(files: string[]): Set<string> {
  const covered = new Set<string>()
  const visited = new Set<string>()
  const queue = [...files]
  while (queue.length > 0) {
    const file = queue.pop()
    if (file === undefined || visited.has(file) || !existsSync(file)) continue
    visited.add(file)
    const { imports } = parseKeylessImports(readFileSync(file, 'utf8'), file)
    for (const { specifier } of imports) {
      const resolved = resolveWithJsFallback(localImportPath(file, specifier), ['.ts', '.tsx', '.mjs', '.cjs'])
      if (resolved === undefined) continue
      const rel = relative(LIB, resolved).split('\\').join('/')
      if (!rel.startsWith('..') && /\.(?:mjs|cjs|ts)$/.test(rel)) {
        covered.add(rel.replace(/\.(?:mjs|cjs|ts)$/, ''))
        if (!visited.has(resolved)) queue.push(resolved)
        continue
      }
      const relTests = relative(join(ROOT, 'tests'), resolved).split('\\').join('/')
      if (!relTests.startsWith('..') && /\.(?:mjs|cjs|ts|tsx)$/.test(relTests) && !visited.has(resolved)) {
        queue.push(resolved)
      }
    }
  }
  return covered
}

test('覆盖边界：每个 checks/lib 模块有传递测试可达，或登记为 SMOKE_ONLY 并给出理由（BUG-196）', () => {
  const modules = libModules()
  const files = testFiles()
  assert.ok(modules.length >= 15, `防空语料：checks/lib 模块过少（${modules.length}）`)
  assert.ok(files.length >= 50, `防空语料：测试文件过少（${files.length}）`)
  const covered = coveredByTests(files)
  const uncovered = modules.filter(name => !covered.has(name))
  const registered = Object.keys(SMOKE_ONLY).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  assert.deepEqual([...uncovered].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), registered,
    `覆盖缺口与 SMOKE_ONLY 不一致——未覆盖：${uncovered.join(', ') || '（无）'}；登记：${registered.join(', ')}`
    + '；新 lib 模块要么被测试传递覆盖，要么在 SMOKE_ONLY 登记理由（keyless 回归禁浏览器/子进程时）')
  // 登记项必须仍在盘上（退役模块不删登记 = 红；.mjs/.cjs 两种扩展名都算）
  for (const name of registered) {
    assert.ok(existsSync(join(LIB, `${name}.ts`)) || existsSync(join(LIB, `${name}.mjs`)) || existsSync(join(LIB, `${name}.cjs`)),
      `SMOKE_ONLY 里的 ${name} 已不存在（.ts/.mjs/.cjs 均缺席）——退役时删登记`)
    const reason = SMOKE_ONLY[name]
    assert.ok(typeof reason === 'string' && reason.length >= 10, `${name} 的 SMOKE_ONLY 理由太短（要有"为什么只能 smoke"）`)
  }
})

/**
 * 传递可达性仅允许登记纯 CLI / 进程边界壳（keyless 回归禁 spawn/网络）；
 * 新增未测生产文件必须补直测或显式在此登记理由（严格双向精确相等，覆盖后须立即删登记）。
 */
const REACHABILITY_SMOKE_ONLY: Record<string, string> = {
  'packages/deep-research-pack/src/doctor/cli.ts': 'doctor CLI 可执行入口：闭包含子进程检测，纯判据已由 doctor-core/profile-read/team-layer 直测',
  'packages/deep-research-pack/src/fetch-fallback/index.ts': 'DSH web fetch 降级插件入口：运行时依赖 fetch/网络与 Cordis 宿主挂载，证据由 fetch-fallback.e2e 承担',
}

function collectTsFiles(absDir: string, out: string[] = []): string[] {
  if (!existsSync(absDir)) return out
  for (const ent of readdirSync(absDir, { withFileTypes: true })) {
    const p = join(absDir, ent.name)
    if (ent.isDirectory()) collectTsFiles(p, out)
    else if (/\.tsx?$/.test(ent.name) && !ent.name.endsWith('.d.ts')) out.push(p)
  }
  return out
}

function resolveWorkspaceOrLocalImport(fromFile: string, specifier: string): string | undefined {
  let target = localImportPath(fromFile, specifier)
  if (target === undefined) {
    if (specifier === 'dsh-deep-research-pack') target = join(ROOT, 'packages', 'deep-research-pack', 'src', 'index.ts')
    else if (specifier === 'dsh-deep-research-pack/hitl') target = join(ROOT, 'packages', 'deep-research-pack', 'src', 'lib', 'events', 'hitl-fold.ts')
  }
  return resolveWithJsFallback(target, ['.ts', '.tsx'])
}

test('传递静态可达性：pack src/** 与 mcp/src/** 全部生产文件须被 tests/** 或 mcp/tests/** 可达（严格白名单）', () => {
  const prodFiles = [
    ...collectTsFiles(join(ROOT, 'packages', 'deep-research-pack', 'src')),
    ...collectTsFiles(join(ROOT, 'mcp', 'src')),
  ].sort()
  assert.ok(prodFiles.length >= 100, `防空语料：生产文件过少（${prodFiles.length}）`)

  const seeds = [
    ...collectTsFiles(join(ROOT, 'tests')),
    ...collectTsFiles(join(ROOT, 'mcp', 'tests')),
  ]
  assert.ok(seeds.length >= 100, `防空语料：测试种子过少（${seeds.length}）`)

  const visited = new Set<string>()
  const queue = [...seeds]
  while (queue.length > 0) {
    const cur = queue.pop()
    if (cur === undefined || visited.has(cur) || !existsSync(cur)) continue
    visited.add(cur)
    const { imports } = parseKeylessImports(readFileSync(cur, 'utf8'), cur)
    for (const { specifier } of imports) {
      const target = resolveWorkspaceOrLocalImport(cur, specifier)
      if (target !== undefined && !visited.has(target)) queue.push(target)
    }
  }

  const unreachable = prodFiles
    .filter(abs => !visited.has(abs))
    .map(abs => relative(ROOT, abs).split('\\').join('/'))
    .sort()
  const allowlisted = Object.keys(REACHABILITY_SMOKE_ONLY).sort()
  assert.deepEqual(
    unreachable,
    allowlisted,
    `pack/src 或 mcp/src 传递可达缺口与 REACHABILITY_SMOKE_ONLY 不一致——未达：${unreachable.join(', ') || '（无）'}；白名单：${allowlisted.join(', ')}`,
  )
  for (const rel of allowlisted) {
    assert.ok(existsSync(join(ROOT, rel)), `REACHABILITY_SMOKE_ONLY 条目已不存在：${rel}`)
    const reason = REACHABILITY_SMOKE_ONLY[rel] ?? ''
    assert.ok(reason.length >= 15, `${rel} 的白名单理由过短`)
  }
})
