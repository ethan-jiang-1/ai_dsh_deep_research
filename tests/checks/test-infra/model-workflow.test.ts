// 真模型档可触发通道契约（W3-7；D62 起改为「触发可见、required 之外」）。
//
// 2026-11-30（D62）翻案记录：本件原先断言「model-smoke 的 on: 恰为 workflow_dispatch」（BUG-163/182 的产物）。
// 翻案理由 = 模型可见面的「当前模型会不会照做」这一类证据此前完全依赖「有人记得手动跑」，等于 CI 里没有
// 该证据类。新契约保留 BUG-163 想防的东西（真模型档不进 required、fork 跳过、缺 key 硬失败），只放开触发：
//   · on: = workflow_dispatch + push(master) + pull_request(master)；**任何其它事件**（pull_request_target /
//     workflow_run / release / schedule）仍然禁止——白名单形态不变，只是白名单内容变了；
//   · 真模型档**不得**出现在 ci.yml 的聚合 needs 里（那才是「挡住合并」的门）；
//   · 缺 secret = preflight exit 1 硬失败，不 silent skip；fork PR = job 级 if 条件跳过（skipped ≠ 绿）。
// 负例留证 2026-11-30（本轮实跑）：往 `on:` 注入 `pull_request_target:` → 红
//   `model-smoke 的 on: 出现白名单外事件：pull_request_target`；把 `l4-lite` 加进 ci.yml 的
//   all-checks-passed.needs → 红 `ci.yml 聚合 needs 了真模型档`。还原 → 全绿。
// 负例留证 2026-11-14：BUG-163 / BUG-182——旧实现只禁 pull_request/push 两个词（黑名单形态，
//   `pull_request_target` 漏网）且另写一份 onKeysOf 把 `workflow_dispatch: {}` 判成空事件。
//   红配方（可复现）：把本文件的 eventKeys 换成手写「读 on: 下第一个 key」→ 空映射例红；
//   把 on: 校验改回黑名单 → 注入 `pull_request_target` 后本文件仍绿（假绿，即 BUG-163 原形）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { eventKeys, parseWorkflow } from '../../../checks/lib/test-infra/ci-workflow.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TEXT = readFileSync(join(ROOT, '.github', 'workflows', 'model-smoke.yml'), 'utf8')
const CI_TEXT = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8')

/** 允许的触发面（D62）：手动 + master push + master PR。其余一律白名单外。 */
const ALLOWED_EVENTS = ['workflow_dispatch', 'push', 'pull_request']

const getEventKeys = eventKeys

test('model-smoke：on: 只含 workflow_dispatch / push / pull_request（D62 白名单，其余事件一律禁止；BUG-163）', () => {
  const keys = getEventKeys(parseWorkflow(TEXT))
  const outside = keys.filter((key: string) => !ALLOWED_EVENTS.includes(key))
  assert.deepEqual(outside, [],
    `model-smoke 的 on: 出现白名单外事件：${outside.join(', ')}——`
    + 'pull_request_target（写权限 + 不可信代码）、workflow_run、release、schedule 一律不许')
  assert.ok(keys.includes('workflow_dispatch'), '必须保留手动触发（dev-only 证据与复跑入口）')
})

test('on: 键集合解析：额外事件（含 pull_request_target）与空映射 `{}` 都准确可见（BUG-182）', () => {
  const synthetic = `on:
  workflow_dispatch:
  pull_request_target:
`
  assert.deepEqual(getEventKeys(parseWorkflow(synthetic)), ['workflow_dispatch', 'pull_request_target'])
  assert.deepEqual(getEventKeys(parseWorkflow('on:\n  workflow_dispatch: {}\n')), ['workflow_dispatch'])
  assert.deepEqual(getEventKeys(parseWorkflow('on:\n  workflow_dispatch: { inputs: { target: { type: string } } }\n')), ['workflow_dispatch'])
})

test('model-smoke：分支限定在 master，且 fork PR 在 job 级条件跳过（skip 可见，不是绿）', () => {
  assert.match(TEXT, /^ {2}push:\n {4}branches: \[master\]$/m, 'push 必须限定 master（不许任意分支触发真模型）')
  assert.match(TEXT, /^ {2}pull_request:\n {4}branches: \[master\]$/m, 'pull_request 必须限定 master')
  assert.match(TEXT, / {2}push:\n {4}branches: \[master\]\n {4}paths:\n/m, 'push 必须配置 paths 过滤以跳过纯文档提交')
  assert.match(TEXT, / {2}pull_request:\n {4}branches: \[master\]\n {4}paths:\n/m, 'pull_request 必须配置 paths 过滤')
  assert.match(TEXT, /cancel-in-progress:\s*\$\{\{\s*github\.event_name == 'pull_request'\s*\}\}/,
    'model-smoke 只允许取消 PR 排队（不得取消 master push）')
  assert.match(TEXT, /uses:\s*\.\/\.github\/actions\/setup-vendor\b/, 'model-smoke 必须复用 setup-vendor 缓存')
  assert.match(TEXT, /head\.repo\.fork == false/,
    'fork PR 必须在 job 级按 head.repo.fork 条件跳过——没有授权 secret 的事件不许跑')
})

test('model-smoke：缺 secret = preflight 硬失败（不许 silent skip / 全跳过伪装成绿）', () => {
  assert.match(TEXT, /DEEPSEEK_API_KEY:\s*\$\{\{\s*secrets\.DEEPSEEK_API_KEY\s*\}\}/, '必须从 secret 注入 key')
  assert.match(TEXT, /Preflight \(key must be present\)/, '必须有显式 preflight 步骤')
  assert.match(TEXT, /exit 1/, 'preflight 缺 key 必须 exit 1（硬失败），不是 exit 0 或 continue-on-error')
  assert.doesNotMatch(TEXT, /continue-on-error|allowFailure|--install-only/, '真模型档不得降级/跳过')
  assert.match(TEXT, /checks\/smoke\/l4-lite\.e2e\.ts/, '必须跑 l4-lite.e2e')
})

test('model-smoke：Critic 校准 L4 job 跑 3 轮 pass^k，且同样受 fork/preflight 约束', () => {
  const jobs = new Map(parseWorkflow(TEXT).jobs.map(job => [job.id, job]))
  const job = jobs.get('critic-calibration')
  assert.ok(job, '缺 critic-calibration L4 job')
  assert.equal(job.conditional, true, 'Critic 校准必须按 fork PR 条件跳过（skipped ≠ 绿）')
  assert.match(TEXT, /if: github\.event_name != 'pull_request' \|\| github\.event\.pull_request\.head\.repo\.fork == false/,
    'Critic 校准必须按 head.repo.fork 条件跳过')
  const steps = job.steps.map(step => `${step.name ?? ''}\n${step.run ?? ''}`).join('\n')
  assert.match(steps, /Preflight \(key must be present\)/, 'Critic 校准必须有缺 key 硬失败 preflight')
  assert.match(steps, /DEEPSEEK_API_KEY/, 'Critic 校准必须从 secret 注入 key')
  assert.match(steps, /critic-calibration-probe\.ts --runs 3\b/, 'Critic 校准必须用 3 轮独立试验计算 pass^k')
  assert.match(steps, /--rubric-inversion/, 'Critic 校准必须跑反转 Rubric，抓顺从/位置偏置')
  assert.match(steps, /KIMI_CN_API_KEY/, 'Critic 校准必须跑异厂商盲评，并要求异源 key')
  assert.match(steps, /--judge-provider pi-ai/, 'Critic 校准必须覆盖 pi-ai 异源 route')
  assert.match(steps, /critic-calibration-cross-vendor-eval\.json/, 'Critic 校准必须留异源可机读结果')
  assert.match(steps, /--json runtime\/smoke-workspace\/critic-calibration-eval\.json/, 'Critic 校准必须留机器可读结果')
})

test('model-smoke 不进 required：ci.yml 的聚合 job 不得 needs 它（挡住合并的只能是 keyless）', () => {
  const needsLine = /^ {4}needs: (.+)$/m.exec(CI_TEXT)
  assert.ok(needsLine !== null && needsLine[1] !== undefined, 'ci.yml 的 all-checks-passed 缺 needs 行')
  assert.doesNotMatch(needsLine[1], /model-smoke|l4-lite/,
    `ci.yml 聚合 needs 了真模型档：${needsLine[1]}——真模型档慢且花钱，不许挡合并（D62）`)
})
