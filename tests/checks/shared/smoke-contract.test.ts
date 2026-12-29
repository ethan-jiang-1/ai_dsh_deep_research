// 真模型档 verdict 契约机械钉住（checks/AGENTS §冒烟脚本可靠性纪律；test-strategy 语料
// 防假绿机制采纳）。契约：exit 0 = 全绿 / 1 = 断言红 / 2 = 未跑（前置缺席）——未跑 ≠ 通过。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listProbeFiles } from '../../../checks/lib/shared/probe-index.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPTS = join(ROOT, 'checks')
const PROBES = join(ROOT, 'probes')
const REAL_MODEL = [
  'checks/smoke/l4-lite.e2e.ts',
  'checks/smoke/team-preflight.e2e.ts',
  'probes/behavior/entry-chain-probe.ts',
  'checks/smoke/client-hitl.entry.ts',
  'checks/smoke/cdp-ask.entry.ts',
  'probes/behavior/discipline-probe.ts',
  'probes/behavior/method-library-probe.ts',
  'probes/behavior/defaults-probe.ts',
  'probes/behavior/rerun-triage-probe.ts',
  'probes/behavior/wave-execution-probe.ts',
  'probes/behavior/critic-calibration-probe.ts',
  'probes/behavior/eval-ai.ts',
  'probes/behavior/producer-fidelity-probe.ts',
  'probes/behavior/mcp-sdk-e2e-probe.ts',
]
function listEntryRels() {
  const rels = []
  for (const ent of readdirSync(SCRIPTS, { withFileTypes: true })) {
    if (ent.name === 'lib' || ent.name === 'node_modules') continue
    if (ent.isDirectory()) {
      for (const sub of readdirSync(join(SCRIPTS, ent.name), { withFileTypes: true })) {
        if (sub.isFile() && sub.name.endsWith('.ts')) rels.push(`checks/${ent.name}/${sub.name}`)
      }
    } else if (ent.isFile() && ent.name.endsWith('.ts')) rels.push(`checks/${ent.name}`)
  }
  for (const rel of listProbeFiles(PROBES)) rels.push(`probes/${rel}`)
  assert.ok(rels.some(rel => rel.startsWith('checks/')), 'checks/ 扫到 0 个入口——分组结构变了而 closed set 未跟进')
  assert.ok(rels.some(rel => rel.startsWith('probes/')), 'probes/ 扫到 0 个入口——域结构变了而 closed set 未跟进')
  return rels.sort()
}
test('管道输出消费者必须 setEncoding("utf8")（多字节 chunk 边界不得撕裂）', () => {
  const EXTRA_PIPE_CONSUMERS = [
    'checks/lib/shared/web-banner.ts',
    'tools/record/record-role-fixture.ts',
  ]
  const offenders = []
  for (const rel of [...listEntryRels(), ...EXTRA_PIPE_CONSUMERS]) {
    const src = readFileSync(join(ROOT, rel), 'utf8')
    if (src.includes(".stdout.on('data'") && !src.includes(".stdout.setEncoding('utf8')")) offenders.push(rel)
  }
  assert.deepEqual(
    offenders,
    [],
    '这些入口消费子进程管道输出但未 setEncoding("utf8")——多字节字符跨 chunk 边界会撕成 U+FFFD，'
      + '用中文/非 ASCII 做 includes 判据即假红（先 setEncoding 再累加）',
  )
})
test('真模型档 closed set：要求凭据（requireCredentials / .credentials.yaml）的脚本恰为登记名单', () => {
  const requiring = listEntryRels().filter((f) => {
    const src = readFileSync(join(ROOT, f), 'utf8')
    return src.includes('requireCredentials(') || src.includes('.credentials.yaml')
  })
  assert.deepEqual(
    requiring,
    [...REAL_MODEL].sort(),
    '要求凭据的脚本集 ≠ 真模型档登记名单——档位词表漂移（新真模型档脚本同 diff 进本名单与 AGENTS §密钥；keyless 脚本不得引入凭据要求）',
  )
})
test('真模型档脚本：preflight exit(2) 在场（前置缺席 = 未跑，不降级为静默绿）', () => {
  for (const f of REAL_MODEL) {
    const src = readFileSync(join(ROOT, f), 'utf8')
    assert.match(src, /process\.exit\(2\)/, `${f} 缺 preflight exit(2)——前置缺席会静默继续或误报`)
  }
})
test('真模型档脚本：收尾 exit(断言红 1 / 全绿 0) 在场（失败必须非零退出）', () => {
  for (const f of REAL_MODEL) {
    const src = readFileSync(join(ROOT, f), 'utf8')
    assert.match(src, /process\.exit\([^()]*\?\s*0\s*:\s*1\s*\)/, `${f} 缺收尾 exit(绿0/红1) 判定——断言红可能以退出码 0 溜走`)
  }
})
test('preset.e2e：缺 DSH_HOME 走 exit 2（未跑，不是断言红）', () => {
  const src = readFileSync(join(SCRIPTS, 'smoke', 'preset.e2e.ts'), 'utf8')
  assert.match(src, /if \(!home\)[\s\S]{0,240}process\.exit\(2\)/, 'preset.e2e 缺 DSH_HOME 未明确 exit 2')
})
