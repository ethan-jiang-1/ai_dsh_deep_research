// 负例留证 2026-11-12：BUG-100（同名目录被当 final 版本文件）
// run source picker：清单读失败 ≠ 无 final；回执/版本只认 file（BUG-099/109/100 消费面）。
// 负例留证 2026-11-12：BUG-099——`finalFiles ?? []` 把 null 当空；BUG-109——delivered.json 只查 name。
// 还原法 = 删除 null 分支 / 回执判定去掉 type==='file'。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { loadRtl, makeTranslator } from '../../client-dom-helpers.ts'
import { zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { useRunSourcePicker } from '../../../../packages/deep-research-pack/src/client/method-library/useRunSourcePicker.ts'
import { latestFinalVersion } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-source.ts'

type PickerState = ReturnType<typeof useRunSourcePicker>
type DirEntryList = readonly { type: string; name: string }[]

const translateOf = (table: Record<string, string>): TranslateNS<'deepResearchPack'> => {
  const base = makeTranslator(table)
  return (key, params) => {
    if (!params) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const tZh = translateOf(zh)
const sid = (id: string): SessionId => id as SessionId

test('BUG-100/109 latestFinalVersion：同名目录不算版本文件', () => {
  assert.equal(latestFinalVersion([{ name: 'v2.md', type: 'directory' }, { name: 'v1.md', type: 'file' }]), 'v1.md')
  assert.equal(latestFinalVersion([{ name: 'v2.md', type: 'file' }]), 'v2.md')
})

test('loadRunNames：只列有交付回执的已完成 run，在飞 run 不进入“已完成研究”', async () => {
  const rtl = await loadRtl()
  let picker: PickerState | null = null
  const getPicker = (): PickerState => {
    assert.ok(picker !== null)
    return picker
  }
  function Harness() {
    picker = useRunSourcePicker({
      sessionId: sid('s-picker-completed'),
      t: tZh,
      listDir: async (_sid, path) => {
        if (path === '.') return [{ name: 'drt_active', type: 'directory' }, { name: 'drt_done', type: 'directory' }]
        if (path === 'archive') return []
        if (path === 'drt_active') return [{ name: 'final', type: 'directory' }]
        if (path === 'drt_done') return [{ name: 'delivered.json', type: 'file' }, { name: 'final', type: 'directory' }]
        return []
      },
      readPreview: async () => ({ kind: 'ok', text: '# Content\n', eof: true }),
      readLibrary: async () => ({ kind: 'ok', text: '# Question\n' }),
    })
    return null
  }
  rtl.render(createElement(Harness))
  try {
    rtl.act(() => { getPicker().loadRunNames() })
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    assert.equal(getPicker().runState, 'ready')
    assert.deepEqual(getPicker().runNames, ['drt_done'])
  } finally {
    rtl.cleanup()
  }
})

test('BUG-099/109 行为：listDir 返回 null 走读取失败；同名目录不冒充 delivered.json/acceptance.md', async () => {
  const rtl = await loadRtl()
  let picker: PickerState | null = null
  const getPicker = (): PickerState => {
    assert.ok(picker !== null)
    return picker
  }
  let dirMode: 'null' | 'dir-only' | 'final-null' = 'null'
  function Harness() {
    picker = useRunSourcePicker({
      sessionId: sid('s-picker-bug099'),
      t: tZh,
      listDir: async (_sid, path) => {
        if (dirMode === 'null') return null
        if (dirMode === 'final-null') return path.endsWith('/final') ? null : [{ name: 'final', type: 'directory' }]
        if (path === '.') return [{ name: 'drt_fake', type: 'directory' }]
        if (path === 'drt_fake') {
          return [
            { name: 'delivered.json', type: 'directory' },
            { name: 'acceptance.md', type: 'directory' },
            { name: 'final', type: 'directory' },
          ]
        }
        if (path === 'drt_fake/final') return [{ name: 'v1.md', type: 'file' }]
        return []
      },
      readPreview: async () => ({ kind: 'ok', text: '# Content\n', eof: true }),
      readLibrary: async () => ({ kind: 'ok', text: '# Question\n' }),
    })
    return null
  }
  rtl.render(createElement(Harness))
  try {
    rtl.act(() => { getPicker().loadRunNames() })
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    assert.equal(getPicker().runState, 'error', 'BUG-099：listDir 返回 null 必须落 error，不得伪装成空列表')

    dirMode = 'final-null'
    rtl.act(() => { getPicker().selectRunSource('drt_fake') })
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    assert.equal(getPicker().selectedRunSource?.eligible, false, 'BUG-099：final/ 列目录失败不得当合法候选')
    assert.equal(getPicker().selectedRunSource?.status, tZh('sourceReadFailure'))

    dirMode = 'dir-only'
    rtl.act(() => { getPicker().selectRunSource('drt_fake') })
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    assert.equal(getPicker().selectedRunSource?.eligible, false, 'BUG-109：delivered.json/acceptance.md 同名目录不得算已完成回执')
    assert.equal(getPicker().selectedRunSource?.status, tZh('runNotCompleted'))
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-23：BUG-398——reset 只 abort 不清 controller ref：旧读取 resolve 后
// `sourceReadControllerRef.current !== controller` 守卫放行，把 idle/清空态覆写成 cancelled。
// 红配方：resetRunPicker 只 abort 不置 null（或删掉 catch 里的代际守卫）→ 本例红。
test('BUG-398 reset 后在途读取结算不得回写状态：loadRunNames 与 selectRunSource 都保持复位态', async () => {
  const rtl = await loadRtl()
  let picker: PickerState | null = null
  const getPicker = (): PickerState => {
    assert.ok(picker !== null)
    return picker
  }
  const resolvers: Array<(files: DirEntryList | null) => void> = []
  function Harness() {
    picker = useRunSourcePicker({
      sessionId: sid('s1'),
      t: tZh,
      listDir: () => new Promise<DirEntryList | null>((resolve) => { resolvers.push(resolve) }),
      readPreview: async () => ({ kind: 'absent' }),
      readLibrary: async () => ({ kind: 'absent' }),
    })
    return null
  }
  rtl.render(createElement(Harness))
  try {
    rtl.act(() => { getPicker().loadRunNames() })
    rtl.act(() => { getPicker().reset() })
    await rtl.act(async () => {
      for (const resolve of resolvers.splice(0)) resolve([])
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    assert.equal(getPicker().runState, 'idle', 'reset 后在途列表读取不得覆写为 cancelled')
    assert.deepEqual(getPicker().runNames, [])

    rtl.act(() => { getPicker().selectRunSource('drt_a') })
    rtl.act(() => { getPicker().reset() })
    await rtl.act(async () => {
      for (const resolve of resolvers.splice(0)) resolve([])
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    assert.equal(getPicker().selectedRunSource, null, 'reset 后在途预览读取不得回写 cancelled 候选')
    assert.equal(getPicker().selectedRunLoading, false)
  } finally {
    rtl.cleanup()
  }
})

// 负例留证 2026-11-23：BUG-398——reject 分支同样不得越代回写；正常路径仍须落 ready（负控）。
test('BUG-398 负控：未 reset 时列表读取正常落 ready；reject 只落 error 一次', async () => {
  const rtl = await loadRtl()
  let picker: PickerState | null = null
  const getPicker = (): PickerState => {
    assert.ok(picker !== null)
    return picker
  }
  let calls = 0
  let rejectSecond: ((reason?: unknown) => void) | null = null
  function Harness() {
    picker = useRunSourcePicker({
      sessionId: sid('s1'),
      t: tZh,
      // 第一次立即空列表（落 ready）；第二次挂起，由用例显式 reject（落 error）。
      listDir: () => {
        calls += 1
        if (calls <= 2) return Promise.resolve([])
        return new Promise<DirEntryList | null>((_resolve, reject) => { rejectSecond = reject })
      },
      readPreview: async () => ({ kind: 'absent' }),
      readLibrary: async () => ({ kind: 'absent' }),
    })
    return null
  }
  rtl.render(createElement(Harness))
  try {
    rtl.act(() => { getPicker().loadRunNames() })
    await rtl.act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    assert.equal(getPicker().runState, 'ready')
    rtl.act(() => { getPicker().loadRunNames() })
    await rtl.act(async () => {
      rejectSecond?.(new Error('boom'))
      await new Promise(resolve => setTimeout(resolve, 20))
    })
    assert.equal(getPicker().runState, 'error')
  } finally {
    rtl.cleanup()
  }
})
