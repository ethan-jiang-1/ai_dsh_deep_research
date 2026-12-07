// uuid.ts — 安全上下文无关的 RFC 9562 v4 UUID 生成器（对齐 DSH @deepseek-ai/dsh-util-crypto）。
//
// 纯 HTTP 局域网浏览上下文中 `crypto.randomUUID()` 为 undefined（仅安全上下文可用），
// 直接调用会在创建方法库草稿、发送 Lead/Coach 指令时当场 TypeError 崩溃。
// 这里统一走 `crypto.getRandomValues`（所有现代浏览器 HTTP/HTTPS 及 Node 均可用），零外部依赖。

const HEX: readonly string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'))

const readGlobalCrypto = (): Crypto | undefined => globalThis.crypto

function fillRandomBytes(bytes: Uint8Array<ArrayBuffer>): void {
  const webCrypto = readGlobalCrypto()
  if (webCrypto !== undefined && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes)
    return
  }
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
}

/** 生成符合 RFC 9562 第 4 版的随机 UUID，不依赖 `crypto.randomUUID()` 安全上下文限制。 */
export function mintUuid(): string {
  const bytes = new Uint8Array(new ArrayBuffer(16))
  fillRandomBytes(bytes)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  return `${HEX[bytes[0] ?? 0]}${HEX[bytes[1] ?? 0]}${HEX[bytes[2] ?? 0]}${HEX[bytes[3] ?? 0]}`
    + `-${HEX[bytes[4] ?? 0]}${HEX[bytes[5] ?? 0]}`
    + `-${HEX[bytes[6]]}${HEX[bytes[7] ?? 0]}`
    + `-${HEX[bytes[8]]}${HEX[bytes[9] ?? 0]}`
    + `-${HEX[bytes[10] ?? 0]}${HEX[bytes[11] ?? 0]}${HEX[bytes[12] ?? 0]}${HEX[bytes[13] ?? 0]}${HEX[bytes[14] ?? 0]}${HEX[bytes[15] ?? 0]}`
}
