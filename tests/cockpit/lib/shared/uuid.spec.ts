// uuid.spec.mjs — 验证纯 HTTP 局域网下 safe RFC 9562 v4 UUID 生成器不依赖 `crypto.randomUUID()`。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mintUuid } from '../../../../packages/deep-research-pack/src/lib/shared/uuid.ts'

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

test('mintUuid：生成合法 RFC 9562 v4 UUID 且 100 次无碰撞', () => {
  const seen = new Set()
  for (let i = 0; i < 100; i += 1) {
    const id = mintUuid()
    assert.match(id, UUID_V4_RE, `第 ${i} 次生成非法 UUID: ${id}`)
    seen.add(id)
  }
  assert.equal(seen.size, 100)
})

test('mintUuid：在无 crypto.randomUUID 的纯 HTTP 非安全上下文仍正常生成', () => {
  const cryptoObj = globalThis.crypto
  const hadOwn = Object.prototype.hasOwnProperty.call(cryptoObj, 'randomUUID')
  const origDesc = hadOwn ? Object.getOwnPropertyDescriptor(cryptoObj, 'randomUUID') : undefined
  try {
    Object.defineProperty(cryptoObj, 'randomUUID', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    const id = mintUuid()
    assert.match(id, UUID_V4_RE)
  } finally {
    if (origDesc !== undefined) {
      Object.defineProperty(cryptoObj, 'randomUUID', origDesc)
    } else {
      const mutableCrypto: Partial<Pick<Crypto, 'randomUUID'>> = cryptoObj
      delete mutableCrypto.randomUUID
    }
  }
})
