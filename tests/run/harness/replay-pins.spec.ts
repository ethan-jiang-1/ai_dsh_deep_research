// replay-pins 回归 — 请求面 pin 的形态（`{{tools}}`/`{{system}}` + 可读侧车）与**已入库基线的同代性**。
// 为什么写死这些：pin 把工具表与 persona 正文搬出 JSONL，比对面因此多了一步"还原"。这一步一旦
// 静默少还原一块（侧车陈旧、声明漏了 reason、文件被编辑器补了换行），B 层会比一个比原来小的面
// 而照样绿——本文件把"形状/同代/无孤儿"钉成机械面，红证见各用例注释。
// 反证留证 2026-11-30（本文件首次落地时实跑，四条都先红后绿）：
//   ① scout fixture 某行塞一个空格（语义不变、字节变）→「fixture 不是 pin 的规范派生」红；
//   ② 把 analyst 的 `tool-schemas.expected.json` 换成 compact JSON → 「与 fixture 不同代」红；
//   ③ 给 lead 的 `system-prompt.expected.txt` 去掉尾换行 → parseSystemPin 红（解不出正文边界）；
//   ④ 从 manifest 删掉 lead 的 `pins.tools` → restoreEvents 红（`{{tools}}` 无对应 pin）。
// 边界的诚实说明：**侧车内容本身**（删一个工具、改一段描述）本文件抓不到——fixture 里只剩令牌，
// 没有第二份原文可比。那一层由 B 层对着**真 replay 的实得请求**做逐字全等（侧车与 live 不符即红），
// 以及"改工具描述 → 侧车 diff 可审"这条人审纪律承担；本文件负责的是形状、同代与无孤儿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PIN_FILES, SYSTEM_TOKEN, TOOLS_TOKEN, parseEvents, parseSystemPin, parseToolsPin,
  pinEvents, pinLog, restoreEvents, serializeEvents, serializeSystemPin, serializeToolsPin,
} from '../../../checks/lib/shared/replay-pins.ts'
import { loadReplayScene } from '../../../checks/lib/harness/replay-scene.ts'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'

const ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const SCENE = join(ROOT, 'snapshots', 'replay', 'research-face')

interface ToolEntry {
  name?: string
  description?: string
}

interface PinReplayEvent {
  type: string
  seq?: number
  data?: {
    turn?: number
    step?: number
    reason?: string
    header?: { config?: { provider?: string; model?: string }; tools?: ToolEntry[] | string }
    message?: { role?: string; source?: { kind?: string }; content?: Array<{ type: string; text?: string }> }
    content?: Array<{ type: string; text?: string }>
  }
}

interface PinSceneCase {
  preset: string
  fixture: string
  pins: NonNullable<Parameters<typeof restoreEvents>[1]>
}

const toEvents = (list: object[]): PinReplayEvent[] => list as PinReplayEvent[]
const loadScene = loadReplayScene as (
  sceneDir: string,
  roles: string[],
  opts?: { only?: string },
) => { cases: PinSceneCase[] }
const parsePinEvents = parseEvents as (logText: string) => PinReplayEvent[]

const header = (tools: ToolEntry[] | string, reason = 'initial'): PinReplayEvent => ({ type: 'request/header', seq: 3, data: { header: { config: { provider: 'p', model: 'm' }, tools }, reason } })
const systemMessage = (text: string | readonly string[]): PinReplayEvent => {
  const blocks: readonly string[] = typeof text === 'string' ? [text] : text
  return {
    type: 'system/message',
    seq: 1,
    data: {
      turn: 1,
      step: 1,
      message: {
        role: 'system',
        source: { kind: 'system-prompt' },
        content: blocks.map(item => ({ type: 'text', text: item })),
      },
    },
  }
}
const TOOLS: ToolEntry[] = [{ name: 'read', description: 'read a file' }, { name: 'write', description: 'write a file' }]

test('pinEvents 抽令牌 + 全文；restoreEvents 还原回逐字同一份事件', () => {
  const original = [systemMessage('You are Lead.\nSecond line.'), { type: 'user/message', data: { content: [{ type: 'text', text: TOOLS_TOKEN }] } }, header(TOOLS)]
  const { events, pins } = pinEvents(original)
  const pinnedEvents = toEvents(events)
  assert.equal(pinnedEvents[0]?.data?.message?.content?.[0]?.text, SYSTEM_TOKEN)
  assert.equal(pinnedEvents[2]?.data?.header?.tools, TOOLS_TOKEN)
  // user/message 里出现的令牌字样不是 pin 面（模型可见文本可以合法包含它）——pin 只动两个登记面。
  assert.equal(pinnedEvents[1]?.data?.content?.[0]?.text, TOOLS_TOKEN)
  assert.deepEqual(pins, { system: ['You are Lead.\nSecond line.'], tools: { initial: TOOLS } })
  assert.deepEqual(restoreEvents(events, pins), original)
})

test('pinLog 只重写被 pin 的两类行，其余行逐字保留（diff 才收敛在这两类 + 侧车）', () => {
  const odd = '{ "type": "tool/call" ,  "data": {"name": "web_search"} }'
  const log = [JSON.stringify(systemMessage('persona')), odd, JSON.stringify(header(TOOLS))].join('\n') + '\n'
  const { log: pinned, pins } = pinLog(log)
  const lines = pinned.split('\n')
  assert.equal(lines[1], odd, '未被 pin 的行必须原样搬运（不做重新序列化）')
  const line0 = lines[0]
  const line2 = lines[2]
  assert.ok(line0 !== undefined && line2 !== undefined)
  assert.match(line0, new RegExp(`"text":"${SYSTEM_TOKEN.replace(/[{}/]/g, '\\$&')}"`))
  assert.match(line2, new RegExp(`"tools":"${TOOLS_TOKEN.replace(/[{}/]/g, '\\$&')}"`))
  assert.deepEqual(pins.system, ['persona'])
  assert.deepEqual(pins.tools.initial, TOOLS)
})

test('pinEvents 拒绝半令牌化 / 无 reason / 多条不同 persona / 无工具表（单行道，不猜一半）', () => {
  assert.throws(() => pinEvents([systemMessage('p'), header(TOOLS_TOKEN)]), /只吃未令牌化的原始录制/)
  assert.throws(() => pinEvents([systemMessage('p'), { type: 'request/header', data: { header: { tools: TOOLS } } }]), /缺 data\.reason/)
  assert.throws(() => pinEvents([systemMessage('a'), systemMessage('b'), header(TOOLS)]), /只支持单条/)
  assert.throws(() => pinEvents([header(TOOLS)]), /没有 system-prompt/)
  assert.throws(() => pinEvents([systemMessage('p')]), /没有携带工具表的 request\/header/)
  assert.throws(() => pinEvents([systemMessage('p'), header(TOOLS, 'initial'), header([{ name: 'other' }], 'initial')]), /两份不同的工具表/)
})

test('侧车序列化 = 人审形态：tools 2 空格缩进 + 尾换行；system 正文 + 恰一个尾换行', () => {
  const toolsText = serializeToolsPin({ initial: TOOLS })
  assert.match(toolsText, /^\{\n {2}"initial": \[\n {4}\{\n {6}"name": "read",/)
  assert.ok(toolsText.endsWith('}\n'))
  assert.deepEqual(parseToolsPin(toolsText), { initial: TOOLS })
  const systemText = serializeSystemPin(['line1\nline2'])
  assert.equal(systemText, 'line1\nline2\n')
  assert.deepEqual(parseSystemPin(systemText), ['line1\nline2'])
  // 正文自带尾换行 = 文件里两个（无损：解析只吃恰一个）
  assert.deepEqual(parseSystemPin(serializeSystemPin(['line1\n'])), ['line1\n'])
  assert.throws(() => parseSystemPin('no trailing newline'), /trailing newline/)
  assert.throws(() => parseToolsPin('{"initial": []}'), /nonempty tool array/)
  assert.throws(() => parseToolsPin('{"initial": [{"description": "no name"}]}'), /with a name/)
  assert.throws(() => parseToolsPin('[]'), /nonempty object/)
})

test('system-prompt 多 text 块：pinEvents 逐块令牌化、sidecar 块序保真、restore 回原形态', () => {
  const original = [systemMessage(['You are an AI agent powered by DeepSeek Harness.', '你是 Lead。\n\n第二段']), header(TOOLS)]
  const { events, pins } = pinEvents(original)
  const pinned = toEvents(events)
  assert.deepEqual(pinned[0]?.data?.message?.content?.map(block => block.text), [SYSTEM_TOKEN, SYSTEM_TOKEN])
  assert.deepEqual(pins.system, ['You are an AI agent powered by DeepSeek Harness.', '你是 Lead。\n\n第二段'])
  const sidecar = serializeSystemPin(pins.system)
  assert.match(sidecar, /\n<!-- system\/message block 2 -->\n\n/)
  assert.deepEqual(parseSystemPin(sidecar), pins.system)
  assert.deepEqual(restoreEvents(events, pins), original)
  assert.throws(() => serializeSystemPin(['a', 'b <!-- system/message block 2 --> c']), /block-marker/)
  assert.throws(
    () => restoreEvents(events, { system: ['only one block'], tools: pins.tools }),
    /令牌块数 2 与 .* 块数 1 不一致/,
  )
})

test('restoreEvents 拒绝令牌无 pin / pin 声明了却没人用 / 非数组工具表（少比一块必须响）', () => {
  const { events, pins } = pinEvents([systemMessage('p'), header(TOOLS)])
  assert.throws(() => restoreEvents(events, null), /缺 system pin/)
  assert.throws(() => restoreEvents(events, { system: ['p'], tools: {} }), /没有该 reason 的 tools pin/)
  // 陈旧侧车：声明了但日志里没有令牌 = 这一块实际没进比对面
  const plain = [systemMessage('p'), header(TOOLS)]
  assert.throws(() => restoreEvents(plain, pins), /侧车陈旧/)
  assert.throws(() => restoreEvents([{ type: 'request/header', data: { header: { tools: 42 } } }], null), /既不是数组也不是/)
  // 两侧都缺席 = 原样通过（pin 是可选形态，不是新前提）
  assert.deepEqual(restoreEvents(plain, null), plain)
  assert.deepEqual(restoreEvents(events, pins), plain)
})

test('restoreEvents 不把 pin 数组借给调用方（改事件不污染后续还原）', () => {
  const tool0 = TOOLS[0]
  assert.ok(tool0 !== undefined)
  const original = tool0.description
  const { events, pins } = pinEvents([systemMessage('p'), header(TOOLS)])
  const first = toEvents(restoreEvents(events, pins))
  const firstHdr = first.find(event => event.type === 'request/header')
  assert.ok(
    firstHdr?.data?.header !== undefined
      && Array.isArray(firstHdr.data.header.tools)
      && firstHdr.data.header.tools[0] !== undefined,
  )
  firstHdr.data.header.tools[0].description = 'in-place mutation'
  const second = toEvents(restoreEvents(events, pins))
  const secondHdr = second.find(event => event.type === 'request/header')
  assert.ok(
    secondHdr?.data?.header !== undefined
      && Array.isArray(secondHdr.data.header.tools)
      && secondHdr.data.header.tools[0] !== undefined,
  )
  assert.equal(secondHdr.data.header.tools[0].description, original,
    '第二次还原读到了被调用方改过的工具描述——pin 存储被借用')
  const initialTools = pins.tools.initial
  const firstInitial = initialTools?.[0]
  assert.ok(typeof firstInitial === 'object' && firstInitial !== null && 'description' in firstInitial)
  assert.equal(firstInitial.description, original, 'pin 存储本身被就地改写')
})

test('已入库基线：fixture 与侧车互为对方的规范派生（形状同代、无孤儿侧车）', () => {
  const scene = loadScene(SCENE, presetRoles(ROOT))
  const cases: PinSceneCase[] = scene.cases
  assert.equal(cases.length, 5, 'research-face 的 five-role 面（防空语料）')
  const declared = new Set<string>()
  for (const c of cases) {
    const fixtureText = readFileSync(c.fixture, 'utf8')
    assert.ok(c.pins !== null, `${c.preset}: 未声明 pins——工具表会以内联形态入库（diff 不可审）`)
    const restored = restoreEvents(parsePinEvents(fixtureText), c.pins)
    // 从还原后的事件重新派生：必须与盘上 fixture + 侧车**逐字节**相同。这一条同时钉住
    // 「fixture 是 pin 的规范形态」（没有手改过的行/半令牌化）与「侧车正是该 fixture 的派生
    // （不是另一代的残留）」——任一侧被单独改写，两边就对不上。
    const repinned = pinLog(serializeEvents(restored))
    assert.equal(repinned.log, fixtureText, `${c.preset}: fixture 不是 pin 的规范派生（手改了行或半令牌化）`)
    const dir = c.fixture.slice(0, c.fixture.lastIndexOf('/'))
    const toolsPath = join(dir, PIN_FILES.tools)
    const systemPath = join(dir, PIN_FILES.system)
    assert.equal(readFileSync(toolsPath, 'utf8'), serializeToolsPin(repinned.pins.tools), `${c.preset}: ${PIN_FILES.tools} 与 fixture 不同代`)
    assert.equal(readFileSync(systemPath, 'utf8'), serializeSystemPin(repinned.pins.system), `${c.preset}: ${PIN_FILES.system} 与 fixture 不同代`)
    declared.add(toolsPath)
    declared.add(systemPath)
    // 工具表不再内联：单行 header 从 20 KB 级降到百字节级，diff 才会落到侧车那一行。
    for (const event of parsePinEvents(fixtureText)) {
      if (event.type !== 'request/header') continue
      assert.equal(event.data?.header?.tools, TOOLS_TOKEN, `${c.preset}: header 仍内联工具表`)
    }
  }
  // 孤儿侧车（声明不到的文件）会让"声明 = 唯一入口"失效：scene 树里所有侧车都必须被某个 case 声明。
  const orphan: string[] = []
  for (const dir of [SCENE, ...cases.map((c: PinSceneCase) => c.fixture.slice(0, c.fixture.lastIndexOf('/')))]) {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (name === PIN_FILES.tools || name === PIN_FILES.system) {
        if (!declared.has(path)) orphan.push(path.replace(`${ROOT}/`, ''))
      }
    }
  }
  assert.deepEqual(orphan, [], '孤儿侧车：文件在盘上但没有任何 case 声明它')
})
