// session-fixture-corpus — `snapshots/` 下每份 Session 投影件都必须能被 DSH 真 parser 读通。
//
// 为什么存在（DSH 语料「测试基建」+ llm-replay/README「The fixture is a projection of one selected
// persisted Session generation」）：我们自己的 loader 与比较器是自写逐行 splitter，格式换代时它**照样绿**
// ——真正的契约在 `vendor/dsh` 的 `parseSessionLog`（走 sessionFormatCatalog 的校验与向前迁移）。
// 本件把两者钉在一起：升 pin 导致格式漂移 → 这里先红并点名路径，不必等到回放冒烟才猜。
//
// 归属规则（沿用 snapshots/README 的「顶层 snapshots/ 拥有 Session 驱动场景」）：
//   ① **语料**：`snapshots/**` 下每份 tracked `.jsonl` 必须是 DSH 投影件（parser 读通 + 文件名世代 = header 版本）；
//      仓外还有真投影件时登记进 CORPUS_EXTRA（逐条写消费方）。
//   ② **非语料**：其余 tracked `.jsonl` 逐条登记在 NON_CORPUS——种子 home（cwd 相对化）或手写事件流。
// 洞见同 DSH corpus：**拒绝必须逐条登记**——登记件消失、或出现未登记的 `.jsonl` 同样判红，否则清单自己腐烂。
//
// 负例留证 2026-11-30（实跑）：
//   ① 删 `snapshots/replay/research-face/session.v4.jsonl` 第 3 行 →
//     `parseSessionLog 拒收 —— line 3: released v2 row 1 has seq gap (expected 1, got 2)`；
//   ① 把该件 header `version` 改成 99 → `拒收 —— stored Session uses newer format v99; this build writes v4`；
//   ③ 新增未登记的 `tests/fixtures/zz-probe.jsonl`（`git add -N`）→ `这些 tracked .jsonl 既不在语料根、也未登记为种子/事件件：tests/fixtures/zz-probe.jsonl`。
// 三例还原后全绿（5/5）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseSessionLog } from '../../vendor/dsh/packages/test-support/llm-replay/src/index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/** 语料根：这些目录下每份 tracked `.jsonl` 都必须是 DSH 投影件。 */
const CORPUS_ROOTS = ['snapshots/']

/** 语料根之外的真投影件（逐条写消费方）。 */
const CORPUS_EXTRA = new Map([
  ['tests/fixtures/agent-eval/replay/retry-masking-session.v4.jsonl',
    'agent-eval 的 Retry-Masking 回放件：由 `@deepseek-ai/dsh-llm-replay` 的 deriveReplayScript 派生脚本，消费 = agent-eval 判据测试'],
  ['tests/fixtures/cutpoint-replay/critic-write-guard.v4.jsonl',
    'Cut-Point 夹具：Critic 越权 write 的坏工具调用切点；消费 = tests/vendor/cutpoint-replay.vendor.spec.ts'],
  ['tests/fixtures/cutpoint-replay/present-prereq.v4.jsonl',
    'Cut-Point 夹具：present 前置守卫的坏工具调用切点；消费 = tests/vendor/cutpoint-replay.vendor.spec.ts'],
])

/** 非语料件：种子 home（Session header 但 cwd 相对化）或手写事件流。 */
const NON_CORPUS = new Map([
  ['tests/fixtures/client-load-home/sessions/session-2473b678-4838-496f-b592-5d7600b8a87e/session.v4.jsonl',
    'seed · 驾驶舱 client-load 的 seed home：cwd 改写成仓内相对路径以便随仓移动；消费 = client-load.entry --seed'],
  ['tests/fixtures/client-load-home/sessions/session-82b7f4fb-e94c-4fd0-9105-0cdb86fcee05/session.v4.jsonl',
    'seed · 同上（第二个会话，openSessionById 的定位目标）'],
  ['tests/fixtures/showcase-home/sessions/session-showcase-hitl-0002/session.v4.jsonl',
    'seed · `pnpm demo` 示范 home 的 seed 会话：cwd 相对化；消费 = demo-showcase.mjs 起真 Web'],
  ['tests/fixtures/showcase-home/sessions/session-showcase-lead-0001/session.v4.jsonl',
    'seed · 同上（lead 首会话）'],
  ['tests/fixtures/verdict-audit/pilot-a/sessions/research-workspace/394f8a00-78f9-42bf-8911-58e9c786c8fd/session.v4.jsonl',
    'seed · verdict-audit pilot 夹具：会话树随夹具冻结、cwd 相对化；消费 = verdict-audit 判据测试'],
  ['tests/fixtures/node-gate/sessions/s-complete/session.jsonl', 'events · run 门夹具：手写事件流，消费 = node-gate 判据测试'],
  ['tests/fixtures/node-gate/sessions/s-hitl2-missing/session.jsonl', 'events · 同上（HITL2 缺席形态）'],
  ['tests/fixtures/node-gate/sessions/s-no-ask/session.jsonl', 'events · 同上（零 ask 形态）'],
  ['tests/fixtures/node-gate/sessions/s-plan-ok/session.jsonl', 'events · 同上（plan 合规形态）'],
  ['tests/fixtures/node-gate/sessions/s-plan-over/session.jsonl', 'events · 同上（plan 超限形态）'],
  ['tests/fixtures/node-gate/sessions/s-present-missing/session.jsonl', 'events · 同上（present 缺席形态）'],
  ['tests/fixtures/node-gate/sessions/s-relay/session.jsonl', 'events · 同上（relay 形态）'],
  ['tests/fixtures/node-gate/sessions/s-time-anchor/foreign-asker.jsonl', 'events · 时间锚夹具的非 owner 侧事件流'],
  ['tests/fixtures/node-gate/sessions/s-time-anchor/writer.jsonl', 'events · 时间锚夹具的 writer 侧事件流'],
  ['tests/fixtures/silent-zone/sessions/g/sess-red-broadcast/session.v4.jsonl', 'events · BUG-491 静默区判据夹具：红例（真实播报文本逐字）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-silent/session.v4.jsonl', 'events · 同上（静默绿例）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-user-reply/session.v4.jsonl', 'events · 同上（真人消息豁免例）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-hitl2-after/session.v4.jsonl', 'events · 同上（HITL2 边界例）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-precontract/session.v4.jsonl', 'events · 同上（断代例，真实 createdAt）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-no-anchor/session.v4.jsonl', 'events · 同上（零锚点无对象例）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-kickoff-span/session.v4.jsonl', 'events · 同上（假绿形态一：kickoff 横跨区起点）'],
  ['tests/fixtures/silent-zone/sessions/g/sess-guard-injection/session.v4.jsonl', 'events · 同上（假绿形态二：[guard: 机器注入）'],
  ['tests/fixtures/run-state/answered.jsonl', 'events · run 状态折叠夹具：已答复形态'],
  ['tests/fixtures/run-state/no-card.jsonl', 'events · run 状态折叠夹具：无卡形态'],
  ['tests/fixtures/run-state/pending.jsonl', 'events · run 状态折叠夹具：挂起形态'],
  ['tests/fixtures/run-state/teammate-pending.jsonl', 'events · run 状态折叠夹具：队友挂起形态'],
])

/**
 * 纯 fs 枚举盘上 `.jsonl`（只用 fs，不起子进程——`tests/` 是 keyless 层，layering 禁 spawn/exec）。
 * 比 `git ls-files` 更强的性质：未入库的新件同样会被看见，不会因为没 `git add` 逃过登记。
 */
function walkJsonl(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const rel = `${dir}/${entry.name}`
    if (entry.isDirectory()) walkJsonl(rel, out)
    else if (entry.name.endsWith('.jsonl')) out.push(rel)
  }
  return out
}

const trackedJsonl = () => [...walkJsonl('snapshots'), ...walkJsonl('tests/fixtures')].sort()

const inCorpusRoots = (file: string) => CORPUS_ROOTS.some(root => file.startsWith(root))

interface SessionHeaderInfo {
  type?: string
  version?: number
  cwd?: string
}

function headerOf(file: string): SessionHeaderInfo | null {
  const firstLine = readFileSync(join(ROOT, file), 'utf8').split('\n')[0]
  const first = (firstLine ?? '').trim()
  if (first === '') return null
  try {
    const parsed: unknown = JSON.parse(first)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    if (!('type' in parsed) || parsed.type !== 'session') return null
    return {
      type: parsed.type,
      ...('version' in parsed && typeof parsed.version === 'number' ? { version: parsed.version } : {}),
      ...('cwd' in parsed && typeof parsed.cwd === 'string' ? { cwd: parsed.cwd } : {}),
    }
  } catch {
    return null
  }
}

/** 语料 = 语料根下的全部 tracked `.jsonl` + CORPUS_EXTRA；其余必须登记在 NON_CORPUS。 */
function classify() {
  const corpus = trackedJsonl().filter(file => inCorpusRoots(file) || CORPUS_EXTRA.has(file))
  const others = trackedJsonl().filter(file => !corpus.includes(file))
  return { corpus, others }
}

test('① Session 投影件语料：每份都必须被 DSH 真 parser 读通（升 pin 格式漂移先在这里红）', () => {
  const { corpus } = classify()
  assert.ok(corpus.length >= 5, `防空语料：只识别到 ${corpus.length} 份投影件（预期 ≥5；语料被删即红）`)
  const failures: string[] = []
  for (const file of corpus) {
    try {
      const events = parseSessionLog(readFileSync(join(ROOT, file), 'utf8'))
      assert.ok(Array.isArray(events), `${file}：parseSessionLog 未返回事件数组`)
    } catch (error) {
      failures.push(`${file}：parseSessionLog 拒收 —— ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  assert.deepEqual(
    failures, [],
    `这些投影件已不能被当前 vendor parser 读通（格式换代 / 夹具被手改）：\n${failures.join('\n')}\n`
    + '修法：按 snapshots/README 的重录纪律重录该场景（真模型档），不要改本测试或放宽 parser。',
  )
})

test('② 投影件世代：文件名 `.vN` 必须与 header `version` 一致', () => {
  const { corpus } = classify()
  const mismatched: string[] = []
  for (const file of corpus) {
    const header = headerOf(file)
    assert.ok(header !== null, `${file}：投影件缺 Session header，却被归入语料`)
    const base = file.split('/').at(-1) ?? file
    const match = /\.v(\d+)\.jsonl$/.exec(base)
    const fileGeneration = match === null ? 0 : Number(match[1])
    const headerGeneration = typeof header.version === 'number' ? header.version : 0
    if (fileGeneration !== headerGeneration) {
      mismatched.push(`${file}：文件名世代 v${fileGeneration} ≠ header v${headerGeneration}`)
    }
  }
  assert.deepEqual(mismatched, [], `世代不一致（DSH 世代规则：文件名与 header 必须一致）：\n${mismatched.join('\n')}`)
})

test('③ 非语料清单不许腐烂：每份 tracked `.jsonl` 恰属一个桶，且登记件必须真实存在', () => {
  const { corpus, others } = classify()
  const existing = new Set(trackedJsonl())

  const missing = [...NON_CORPUS.keys()].filter(file => !existing.has(file))
  assert.deepEqual(missing, [],
    `NON_CORPUS 点名了不存在的件（删件须同 diff 删登记，否则豁免清单会自己腐烂）：\n${missing.join('\n')}`)

  const unregistered = others.filter(file => !NON_CORPUS.has(file))
  assert.deepEqual(
    unregistered, [],
    `这些 tracked .jsonl 既不在语料根、也未登记为种子/事件件：\n${unregistered.join('\n')}\n`
    + '修法：真投影件放 `snapshots/`（或登记 CORPUS_EXTRA）；种子 home 或手写事件流在 NON_CORPUS 逐条写清消费方。',
  )

  const bothBuckets = [...CORPUS_EXTRA.keys()].filter(file => NON_CORPUS.has(file))
  assert.deepEqual(bothBuckets, [], `同一件被同时登记为语料与非语料：\n${bothBuckets.join('\n')}`)

  const staleExtra = [...CORPUS_EXTRA.keys()].filter(file => !existing.has(file))
  assert.deepEqual(staleExtra, [], `CORPUS_EXTRA 点名了不存在的件：\n${staleExtra.join('\n')}`)

  assert.equal(corpus.length + others.length, existing.size, '分桶不完整（有 tracked .jsonl 掉在地上）')
})

test('④ 豁免不许遮蔽语料根：`snapshots/` 下的件不得登记为非语料（逃生门必须在语料根之外）', () => {
  const insideRoots = [...NON_CORPUS.keys()].filter(file => inCorpusRoots(file))
  assert.deepEqual(
    insideRoots, [],
    `这些件在语料根内却登记成了非语料——等于把语料根的判据挖空：\n${insideRoots.join('\n')}\n`
    + '修法：语料根内的 .jsonl 必须是真投影件；不满足就搬到 tests/fixtures/ 并在那里登记。',
  )
  const corpusByRoot = trackedJsonl().filter(file => inCorpusRoots(file))
  assert.ok(corpusByRoot.length >= 5, `语料根只剩 ${corpusByRoot.length} 件（预期 ≥5）——语料正在被搬空`)
})

test('⑤ 种子件的口径：cwd 相对、且确实不是合法投影件（登记理由与事实一致）', () => {
  const { others } = classify()
  const seeds = others.filter(file => NON_CORPUS.get(file)?.startsWith('seed ·'))
  assert.ok(seeds.length >= 1, '防空语料：种子件至少一件')
  for (const file of seeds) {
    const header = headerOf(file)
    assert.ok(header !== null, `${file}：登记为 seed 却没有 Session header`)
    assert.equal(
      typeof header.cwd === 'string' && header.cwd.startsWith('/'), false,
      `${file}：登记为 seed（cwd 相对化），但 header.cwd 已是绝对路径——要么改为语料件，要么登记理由已失真`,
    )
  }
})
