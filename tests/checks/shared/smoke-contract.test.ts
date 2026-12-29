// 真模型档 verdict 契约机械钉住（checks/AGENTS §冒烟脚本可靠性纪律；test-strategy 语料
// 防假绿机制采纳）。契约：exit 0 = 全绿 / 1 = 断言红 / 2 = 未跑（前置缺席）——未跑 ≠ 通过。
// 登记的真模型档脚本行为由形状断言钉住，防将来漂移；实际成员以 REAL_MODEL 闭集为准。
// 登记制 closed set（命名即层）：真模型档 = 要凭据的档位，名单就是本文件的 REAL_MODEL——
// 任何入口脚本引用 `requireCredentials(`（凭据要求标记；旧形态 `.credentials.yaml` 仍认）而未登记 = 档位词表漂移即红；
// 反向（登记脚本摘掉凭据要求）同样红。语料事实：`withModelKey` 是条件透传（key 在才传），
// keyless 冒烟也合法调用，故判据用凭据**要求**而非透传。
// 覆盖面 = `checks/` 各组入口 + 根 `probes/`；探针迁根后不再属于 checks/，但 closed set 语义不变。
// 反证：①给 keyless 脚本注入 .credentials.yaml 引用 → closed set 红；②删登记脚本的
// exit(2)/收尾判定 → 对应断言红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listProbeFiles } from '../../../checks/lib/shared/probe-index.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const SCRIPTS = join(ROOT, 'checks')
const PROBES = join(ROOT, 'probes')
// 路径 = 仓根相对（checks/smoke/…、probes/…），让两类入口同一名单对账。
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

// 收集 checks/ 各组入口（每组一层；lib/ 除外）+ probes/ 各域入口（递归），
// 仓根相对路径；任一区收窄为空集时判红（防空语料）。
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

// 2026-11-16：多字节 chunk 边界假红的类级守卫（Linux CI 实测 gates.e2e 多案例随机红）。
// 机制：管道 chunk 按字节切，`String(chunk)` / 直接拼接前不 setEncoding('utf8') 会把汉字撕成
// U+FFFD，随后用中文 expect / includes 判据即「门禁报了红但非本案例报因」的假红；管道缓冲
// Linux 64 KiB / macOS 16 KiB，边界落点不同 → 同一提交两平台结果不同（暖树绿掩盖 Linux 红）。
// 反证：删任一消费者的 setEncoding → 本测试点名该文件红；还原 → 绿。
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

// 2026-10-20 审计 P1-5：preset.e2e 缺 DSH_HOME 时曾把前置缺席判成断言红（exit 1），
// 而 guides/dev-loop.md / AGENTS / adding-a-research-role 都写"未 source 自拒 exit 2"。
// 这条只钉形状：前置分支必须明确 exit 2（未跑），不能落到预检失败/真会话红。
test('preset.e2e：缺 DSH_HOME 走 exit 2（未跑，不是断言红）', () => {
  const src = readFileSync(join(SCRIPTS, 'smoke', 'preset.e2e.ts'), 'utf8')
  assert.match(src, /if \(!home\)[\s\S]{0,240}process\.exit\(2\)/, 'preset.e2e 缺 DSH_HOME 未明确 exit 2')
})
