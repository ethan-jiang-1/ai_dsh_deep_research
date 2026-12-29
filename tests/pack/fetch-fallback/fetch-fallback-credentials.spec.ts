// fetch-fallback credentials — 回退腿凭据解析与 endpoint 构造的 keyless 回归（D31 / BUG-828 / BUG-829）。
// 被测 = src/fetch-fallback/credentials.ts：
//   - credentials 服务在场即权威（有值用服务，无值/空串绝不回落启动环境；仅无服务时读环境）；
//   - endpoint 构造复刻 vendor deepseek-auth 守卫（解析失败或含 userinfo → undefined）。
//
// 负例留证 2026-12-16：BUG-828——credentials 服务返回 undefined / '' 时回落 env → 「服务在场即权威」红；
//   BUG-829——endpoint 直接字符串拼接无 URL/userinfo 守卫 → V6/V7 红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { Config as FetchFallbackConfig } from '../../../packages/deep-research-pack/src/fetch-fallback/config.ts'
import { resolveCredential, resolveFetchEndpoint } from '../../../packages/deep-research-pack/src/fetch-fallback/credentials.ts'

const service = (value: string | undefined) => ({ resolve: async () => value === undefined ? undefined : { value } })

test('credentials 服务有值 → 用它（Models 页写入的 ref 优先）', async () => {
  assert.equal(await resolveCredential(service('from-service'), { REF: 'from-env' }, 'REF'), 'from-service')
})

test('BUG-828：credentials 服务在场且无值/空串 → 不回落启动环境变量（服务在场即权威）', async () => {
  assert.equal(await resolveCredential(service(''), { REF: 'from-env' }, 'REF'), undefined)
  assert.equal(await resolveCredential(service(undefined), { REF: 'from-env' }, 'REF'), undefined)
})

test('没有 credentials 服务 → 只读环境变量', async () => {
  assert.equal(await resolveCredential(undefined, { REF: 'from-env' }, 'REF'), 'from-env')
})

test('两处都没有 / 空串 → undefined（调用方据此不回退并如实报错）', async () => {
  assert.equal(await resolveCredential(undefined, {}, 'REF'), undefined)
  assert.equal(await resolveCredential(service(''), { REF: '' }, 'REF'), undefined)
  assert.equal(await resolveCredential(undefined, { OTHER: 'x' }, 'REF'), undefined)
})

test('Config 不提供字面量 apiKey（秘密只走 apiKeyEnv 引用，不进 profile patch）', () => {
  // 直接检查真实导出 Config schema（零源码正则）。
  const dict = FetchFallbackConfig.dict
  assert.ok(dict !== undefined && typeof dict === 'object', 'Config 必须是 schemastery object schema')
  assert.equal('apiKey' in dict, false, 'Config schema 仍暴露 apiKey 字面量字段')
  assert.ok('apiKeyEnv' in dict, 'apiKeyEnv 引用字段必须在场')
  assert.equal(dict.apiKeyEnv.meta?.role, 'credential-ref', 'apiKeyEnv 必须声明 credential-ref role')
  assert.equal(dict.apiKeyEnv.meta?.default, 'DEEPSEEK_API_KEY')
})

test('BUG-829：resolveFetchEndpoint 对齐 vendor baseURL 守卫（无效 URL/嵌 userinfo 拒绝，V1–V5 接受集不收窄）', () => {
  // V6/V7 拒：空串、仅 scheme 缺 host、不可解析、嵌 userinfo（user:pass / user / :pass）
  for (const bad of [
    '',
    'https://',
    'not-a-url',
    'http://user:pass@127.0.0.1:8080/',
    'https://token@api.deepseek.com/v1',
    'http://:secret@example.com/tools',
  ]) {
    assert.equal(resolveFetchEndpoint(bad), undefined, `${JSON.stringify(bad)} 必须被拒绝`)
  }
  // V1–V3 负控：正常尾斜杠变体与路径前缀
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/tools/'), 'https://api.deepseek.com/tools/fetch')
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/tools///'), 'https://api.deepseek.com/tools/fetch')
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/v1/tools'), 'https://api.deepseek.com/v1/tools/fetch')
  // V4/V5 vendor 同形接受集不收窄（注：query/fragment 由 BUG-1015 明确拒绝，见下条）
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/tools/fetch'), 'https://api.deepseek.com/tools/fetch/fetch')
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/tools?x=1'), undefined)
})

// 负例留证 2026-12-22：BUG-1015 — resolveFetchEndpoint 须严格限定 http/https 且拒绝 query/fragment/未 trim 空白。
test('BUG-1015 resolveFetchEndpoint：拒绝非 http(s) scheme、query、fragment 与前导空白', () => {
  for (const bad of [
    'file:///etc/passwd',
    'ftp://example.com/tools',
    'javascript:alert(1)',
    'data:text/plain,hi',
    'https://api.deepseek.com/v1/tools?foo=bar',
    'https://api.deepseek.com/v1/tools#frag',
    '  https://api.deepseek.com/v1/tools',
    'https://api.deepseek.com/v1/tools  ',
  ]) {
    assert.equal(resolveFetchEndpoint(bad), undefined, `${JSON.stringify(bad)} 必须返回 undefined`)
  }
  assert.equal(resolveFetchEndpoint('https://api.deepseek.com/v1/tools/'), 'https://api.deepseek.com/v1/tools/fetch')
})
