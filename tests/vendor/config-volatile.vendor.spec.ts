// config-volatile — 本包的 Settings 面（P3）：`enabled` 是唯一的 volatile 字段。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { volatileForm } from '../../vendor/dsh/packages/settings/settings/src/schema.ts'
import { Config } from '../../packages/deep-research-pack/src/fetch-fallback/config.ts'
test('设置页只暴露一个开关：enabled（volatile），其余字段不进表单', () => {
  const form = volatileForm(Config)
  assert.ok(form !== undefined, '没有 volatile 字段——Settings 页不会有本包的可编辑项')
  assert.deepEqual(Object.keys(form.dict ?? {}), ['enabled'], `volatile 字段集合变了：${JSON.stringify(Object.keys(form.dict ?? {}))}`)
})
