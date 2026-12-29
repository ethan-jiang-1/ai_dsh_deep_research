// persona↔fold 判型签名契约（审计 P3 件③；BUG-002 回归形态）。
// 直接 import askKindOf，将 lead.patch.yml 真实携带的 HITL 签名与问题选项喂给运行期判型函数（零 readFileSync(pack/src)）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { askKindOf } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PERSONA = join(ROOT, 'packages/deep-research-pack/presets/lead.patch.yml')
const persona = readFileSync(PERSONA, 'utf8')

test('persona↔fold 签名契约：lead persona 的 HITL1/HITL2 关键短语可被真实 askKindOf 正确判型', () => {
  assert.equal(persona.includes('研究类型'), true, 'lead persona 缺 HITL1 判型词「研究类型」')
  assert.equal(persona.includes('定稿（按现稿交付）'), true, 'lead persona 缺 HITL2 判型词「定稿（按现稿交付）」')
  assert.equal(
    askKindOf({ questions: [{ header: '研究类型', options: [{ label: '快速事实' }] }] }),
    'hitl1',
    'askKindOf 必须将 lead persona 的 HITL1 header 判为 hitl1',
  )
  assert.equal(
    askKindOf({ questions: [{ header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }] }),
    'hitl2',
    'askKindOf 必须将 lead persona 的 HITL2 选项判为 hitl2',
  )
  assert.equal(
    askKindOf({ questions: [{ header: '中途确认', options: [{ label: '继续' }] }] }),
    'unknown',
    '无 HITL1/HITL2 签名的中途提问必须判为 unknown',
  )
})
