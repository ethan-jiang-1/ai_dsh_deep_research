// sandbox-capability.spec.mjs — 嵌套沙箱判据（BUG-349）。反证：把 status!==0 判成 true →
// 「沙箱探测失败」例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { sandboxAvailability } from '../../../checks/lib/shared/sandbox-capability.mjs'

const check = (input: { platform: string; status: number | null; errorCode?: string }): boolean | null =>
  sandboxAvailability({ platform: input.platform, status: input.status, errorCode: input.errorCode })

test('darwin：探测成功 = 可用；EPERM/非零 = 不可用；非 darwin = 未知', () => {
  assert.equal(check({ platform: 'darwin', status: 0 }), true)
  assert.equal(check({ platform: 'darwin', status: 71 }), false)
  assert.equal(check({ platform: 'darwin', status: null, errorCode: 'EPERM' }), false)
  assert.equal(check({ platform: 'linux', status: 0 }), null)
})
