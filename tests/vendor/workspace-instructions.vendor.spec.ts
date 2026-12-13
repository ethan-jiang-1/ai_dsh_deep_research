// workspace-instructions.vendor.spec.ts — 第 0 层工作区 `<cwd>/AGENTS.md` 的真实机制实测（Goal B / D1 实证）。
//
// 为什么存在：此前「第 0 层工作区 AGENTS.md 生效且只看 cwd 一层」仅靠手读 vendor 源码推理，
// 没有任何测试用真 `@deepseek-ai/dsh-agent-instructions` 验证本包全部 preset/worker 的配置在场，
// 以及真实 `findProjectRoot` + `loadBaselineInstructions` 是否真的把 `<cwd>/AGENTS.md` 注入模型上下文、
// 隔离 `.git` 父目录并执行 22,528 字节裁剪边界。
//
// 负例留证（2026-12-13）：把 `lead.patch.yml` 的 `projectRootMarkers: []` 改成 `['.git']` →
//   Test 2 中 parent/.git/AGENTS.md 的 PARENT_LEAK_SENTINEL 会渗入 `rendered.text` 且断言红；还原 → 绿。
import { afterAll, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Config as AgentInstructionsConfig } from '../../vendor/dsh/packages/context/agent-instructions/src/config.ts'
import { findProjectRoot, loadBaselineInstructions } from '../../vendor/dsh/packages/context/agent-instructions/src/files.ts'
import { loadPreset, loadWorker, presetRoles, rowById, workerPresets } from '../pack/preset-helpers.ts'

const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dr-ws-instr-'))
  dirs.push(dir)
  return dir
}

function readAgentInstructionsConfig(rows: ReturnType<typeof loadPreset>['rows'], label: string): {
  projectRootMarkers: string[]
  maxBytes: number
} {
  const row = rowById(rows, 'agent-instructions')
  assert.ok(row !== undefined, `${label}: 缺 agent-instructions 行`)
  assert.equal(row.name, '@deepseek-ai/dsh-agent-instructions', `${label}: agent-instructions 包名错误`)
  const raw = row.config
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    assert.fail(`${label}: agent-instructions config 必须是对象`)
  }
  const rawMarkers = 'projectRootMarkers' in raw ? raw.projectRootMarkers : undefined
  const rawMaxBytes = 'maxBytes' in raw ? raw.maxBytes : undefined
  if (!Array.isArray(rawMarkers) || !rawMarkers.every((item): item is string => typeof item === 'string')) {
    assert.fail(`${label}: projectRootMarkers 必须是字符串数组`)
  }
  if (typeof rawMaxBytes !== 'number') {
    assert.fail(`${label}: maxBytes 必须是数字`)
  }
  const parsed = AgentInstructionsConfig({
    projectRootMarkers: rawMarkers,
    maxBytes: rawMaxBytes,
  })
  assert.deepEqual(parsed.projectRootMarkers, [], `${label}: projectRootMarkers 必须为 []（只读会话 cwd 一层）`)
  assert.equal(parsed.maxBytes, 22528, `${label}: maxBytes 必须为 22528`)
  return {
    projectRootMarkers: parsed.projectRootMarkers,
    maxBytes: parsed.maxBytes,
  }
}

test('第 0 层配置契约：全部角色 preset 与 worker 均挂载 agent-instructions（projectRootMarkers=[] / maxBytes=22528）', () => {
  const roles = presetRoles()
  const workers = workerPresets()
  assert.ok(roles.length >= 5, `防空语料：角色过少（${roles.length}）`)
  assert.ok(workers.length >= 2, `防空语料：worker 过少（${workers.length}）`)
  for (const role of roles) {
    readAgentInstructionsConfig(loadPreset(role).rows, `presets/${role}`)
  }
  for (const worker of workers) {
    readAgentInstructionsConfig(loadWorker(worker).rows, `workers/${worker}`)
  }
})

test('第 0 层实测：真实 agent-instructions 仅注入 <cwd>/AGENTS.md，不向上穿透 .git 祖先', async () => {
  const { projectRootMarkers, maxBytes } = readAgentInstructionsConfig(loadPreset('lead').rows, 'presets/lead')
  const root = makeTempDir()
  const emptyDshHome = join(root, '.empty-dsh-home')
  const emptyAgentsHome = join(root, '.empty-agents-home')
  const parent = join(root, 'repo')
  const ws = join(parent, 'research-ws')
  mkdirSync(join(parent, '.git'), { recursive: true })
  mkdirSync(ws, { recursive: true })
  writeFileSync(join(parent, 'AGENTS.md'), 'PARENT_LEAK_SENTINEL: do-not-inject\n', 'utf8')
  writeFileSync(join(ws, 'AGENTS.md'), 'DOMAIN_RULE_SENTINEL: pharma-regulatory\n', 'utf8')

  const discoveredRoot = await findProjectRoot(ws, projectRootMarkers)
  assert.equal(discoveredRoot, ws, 'projectRootMarkers=[] 时 projectRoot 必须等于会话 cwd')

  const rendered = await loadBaselineInstructions({
    cwd: ws,
    dshHome: emptyDshHome,
    agentsHome: emptyAgentsHome,
    projectRootMarkers,
    maxBytes,
  })
  assert.ok(rendered !== undefined, '工作区存在 AGENTS.md 时必须渲染出 baseline <system-reminder>')
  assert.match(rendered.text, /^<system-reminder>/)
  assert.match(rendered.text, /DOMAIN_RULE_SENTINEL: pharma-regulatory/)
  assert.doesNotMatch(rendered.text, /PARENT_LEAK_SENTINEL/, '不得向上穿透父级 .git 仓库的 AGENTS.md')
  assert.deepEqual(rendered.truncated, [])
  assert.deepEqual(rendered.omitted, [])
})

test('第 0 层边界：超 22,528 字节触发截断上报；无 AGENTS.md 工作区不注入空块', async () => {
  const { projectRootMarkers, maxBytes } = readAgentInstructionsConfig(loadPreset('lead').rows, 'presets/lead')
  const root = makeTempDir()
  const emptyDshHome = join(root, '.empty-dsh-home')
  const emptyAgentsHome = join(root, '.empty-agents-home')

  const wsBig = join(root, 'ws-big')
  mkdirSync(wsBig, { recursive: true })
  writeFileSync(join(wsBig, 'AGENTS.md'), 'RULE_LINE_A '.repeat(2500), 'utf8')
  const bigRendered = await loadBaselineInstructions({
    cwd: wsBig,
    dshHome: emptyDshHome,
    agentsHome: emptyAgentsHome,
    projectRootMarkers,
    maxBytes,
  })
  assert.ok(bigRendered !== undefined)
  assert.equal(bigRendered.truncated.length, 1, '超 maxBytes 必须记录截断条目（触发升级第 1 层边界）')
  assert.ok(Buffer.byteLength(bigRendered.text, 'utf8') <= maxBytes, '渲染文本不得超出 maxBytes 上限')

  const wsEmpty = join(root, 'ws-empty')
  mkdirSync(wsEmpty, { recursive: true })
  const emptyRendered = await loadBaselineInstructions({
    cwd: wsEmpty,
    dshHome: emptyDshHome,
    agentsHome: emptyAgentsHome,
    projectRootMarkers,
    maxBytes,
  })
  assert.equal(emptyRendered, undefined, '工作区无 AGENTS.md 时不得凭空注入')
})
