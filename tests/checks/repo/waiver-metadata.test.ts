// waiver-metadata.test.ts — 存量豁免的 owner / 到期 / 审批元数据与账本覆盖对账。
//
// 负例留证 2026-12-24：审计发现 552 条重定向、类型逃逸基线与非 unknown 强转基线只有计数/理由，
// 没有 owner、到期日、审批人。本测试要求每个账本条目都能解析到一条元数据完整的策略；到期即红，
// 迫使到期前清理或续批，而不是让历史豁免永久隐身。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function readJson(rel: string): unknown {
  return JSON.parse(readFileSync(join(ROOT, rel), 'utf8'))
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  assert.ok(value !== null && typeof value === 'object' && !Array.isArray(value), `${label} 必须是对象`)
  return value as Record<string, unknown>
}

function keysOf(value: unknown, label: string): string[] {
  return Object.keys(asRecord(value, label))
}

test('waiver metadata：所有存量类型逃逸 / unknown 强转 / 重定向都有未过期的 owner + 审批人', () => {
  const metadata = asRecord(readJson('checks/waiver-metadata.json'), 'waiver-metadata')
  assert.equal(metadata.version, 1, 'waiver metadata version 必须为 1')
  const policies = asRecord(metadata.policies, 'waiver-metadata.policies')
  const policyIds = Object.keys(policies)
  assert.ok(policyIds.length > 0, '至少需要一条 waiver policy')
  for (const id of policyIds) {
    const policy = asRecord(policies[id], `policy ${id}`)
    for (const field of ['owner', 'expiresAt', 'approvedBy', 'reason']) {
      assert.equal(typeof policy[field], 'string', `policy ${id} 缺 ${field}`)
      assert.ok((policy[field] as string).trim() !== '', `policy ${id} 的 ${field} 不能为空`)
    }
    assert.match(policy.expiresAt as string, /^\d{4}-\d{2}-\d{2}$/, `policy ${id} 的 expiresAt 必须是 YYYY-MM-DD`)
    assert.ok(Date.parse(policy.expiresAt as string) > Date.now(), `policy ${id} 已过期：${String(policy.expiresAt)}`)
  }

  const typeBaseline = asRecord(readJson('checks/type-escape-baseline.json'), 'type-escape-baseline')
  const typeFiles = keysOf(typeBaseline.files, 'type-escape-baseline.files')
  const unknownBaseline = asRecord(readJson('checks/no-unknown-casts-baseline.json'), 'no-unknown-casts-baseline')
  const unknownFiles = Object.keys(unknownBaseline)
  const redirectLedger = asRecord(readJson('checks/test-path-redirects.json'), 'test-path-redirects')
  const redirects = redirectLedger.redirects
  assert.ok(Array.isArray(redirects), 'test-path-redirects.redirects 必须是数组')
  const redirectKeys = redirects.map((entry) => {
    const row = asRecord(entry, 'redirect entry')
    assert.equal(typeof row.from, 'string', 'redirect 缺 from')
    return row.from as string
  })

  const sections: Array<[string, readonly string[]]> = [
    ['typeEscapeFiles', typeFiles],
    ['unknownCastFiles', unknownFiles],
    ['redirects', redirectKeys],
  ]
  for (const [section, required] of sections) {
    const table = asRecord(metadata[section], `waiver-metadata.${section}`)
    const declared = new Set(Object.keys(table))
    const missing = required.filter(key => !declared.has(key))
    const extra = [...declared].filter(key => !required.includes(key))
    assert.deepEqual(missing, [], `${section} 缺 waiver metadata：${missing.slice(0, 8).join(', ')}`)
    assert.deepEqual(extra, [], `${section} 有多余 metadata：${extra.slice(0, 8).join(', ')}`)
    for (const key of required) {
      const policyId = table[key]
      assert.equal(typeof policyId, 'string', `${section}/${key} 必须引用 policy id`)
      assert.ok(Object.hasOwn(policies, policyId as string), `${section}/${key} 引用了未知 policy：${String(policyId)}`)
    }
  }
  assert.ok(typeFiles.length > 0, 'type-escape 基线不得为空（防空语料）')
  assert.ok(unknownFiles.length > 0, 'unknown 基线不得为空（防空语料）')
  assert.ok(redirectKeys.length > 0, '重定向账本不得为空（防空语料）')
})
