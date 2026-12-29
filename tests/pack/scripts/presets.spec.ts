// presets 结构回归 — 与 checks/verify/verify.ts 的 preset-structure / pack-bundle-compat /
// row-deps 同源判据（keyless，进程内文件断言；不写门禁序号，序号随域重排会腐）。
// 0.1.7 preset 重设计：preset = `presets/<role>.patch.yml` 里的一条 `@deepseek-ai/dsh-agent-preset`
// 行（config 带 id/name/description/order/plugins）；角色技能仍在 `presets/<role>/skills/`。
//
// 负例留证 2026-10-09：BUG-008——adversarial-review SKILL 删狩猎节 / 白名单词「建议挖深」/
//   近形漂移点名「建议深挖」任一 →「critic adversarial-review」测红；还原 → 绿。
// 负例留证 2026-10-09：BUG-006——lead.patch.yml 删「HITL1 零例外」句或「推荐档」操作 →
//   「lead persona 钉 HITL1 零例外」测红；还原 → 绿。
// 负例留证 2026-10-09：BUG-005——lead.patch.yml 删「ask 调用硬约束」句 / 「wait: -1」点名 →
//   「lead persona 钉 ask 硬约束」测红；还原 → 绿。
// 负例留证 2026-11-10（改判）：删 HITL2 的 `timeout: -1` 句 / 把旧 `update_goal action=pause`
//   写回 → 本测红；还原 → 绿。旧「一律禁 -1」只保留 HITL1 内核，HITL2 由 timed schema 明许。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, researchRoles } from '../../../checks/lib/shared/roles.ts'
import { satisfiesVersion } from '../../../packages/deep-research-pack/src/lib/shared/version-range.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PRESETS = join(PACK, 'presets')
// 角色清单事实源 = 盘上 presets/*.patch.yml（基础整治 §3.2）；本测试文件不再持有副本清单
const ROLES = presetRoles(ROOT)
const RESEARCH_ROLES = researchRoles(ROOT)

interface PackPackageJson {
  readonly peerDependencies?: Readonly<Record<string, string>>
  readonly dsh?: Readonly<Record<string, unknown>>
  readonly engines?: { readonly dsh?: string }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readPackPackageJson(): PackPackageJson {
  const raw: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
  if (!isRecord(raw)) throw new Error('package.json must be an object')
  let peerDependencies: Record<string, string> | undefined
  if (isRecord(raw.peerDependencies)) {
    peerDependencies = {}
    for (const [k, v] of Object.entries(raw.peerDependencies)) {
      if (typeof v === 'string') peerDependencies[k] = v
    }
  }
  const dsh = isRecord(raw.dsh) ? raw.dsh : undefined
  const engines = isRecord(raw.engines) && typeof raw.engines.dsh === 'string'
    ? { dsh: raw.engines.dsh }
    : undefined
  return {
    ...(peerDependencies === undefined ? {} : { peerDependencies }),
    ...(dsh === undefined ? {} : { dsh }),
    ...(engines === undefined ? {} : { engines }),
  }
}

test('角色清单 = 盘上 presets/*.patch.yml（单一事实源），数量哨兵守角色契约', () => {
  // 访问器输出与直接 readdir 对账（防访问器自身漂移：改读别处/过滤丢失）
  const files = readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, ''))
  assert.deepEqual(ROLES, [...files].sort(), 'presetRoles() 枚举 ≠ 盘上 patch 文件——访问器漂移')
  for (const id of files) assert.match(id, /^[a-z0-9][a-z0-9-]*$/)
  // 数量哨兵：增删角色 = 改动角色契约（当前 5 个：4 研究 + 1 方法编辑），须同变更更新 docs/contracts/roles.md 并落架构 Note
  assert.equal(ROLES.length, 5, `角色数量 ${ROLES.length} ≠ 5（4 研究 + 1 方法编辑）——增删角色须同变更更新 docs/contracts/roles.md 并落架构 Note`)
})

test('每个角色 preset 行完整（0.1.7 形态：一条 dsh-agent-preset 行 + config.plugins）', () => {
  for (const r of ROLES) {
    const yml = readFileSync(join(PRESETS, `${r}.patch.yml`), 'utf8')
    assert.match(yml, new RegExp(`^\\s*- id: preset-${r}\\s*$`, 'm'), `${r}: 缺 preset-${r} 声明行`)
    assert.match(yml, /^\s+name:\s*'@deepseek-ai\/dsh-agent-preset'\s*$/m, `${r}: 声明行 name 不是 dsh-agent-preset`)
    for (const field of ['id:', 'name:', 'description:', 'order:', 'plugins:']) {
      assert.match(yml, new RegExp(`^\\s+${field}`, 'm'), `${r}: config 缺字段 ${field}`)
    }
    const dir = join(PRESETS, r)
    const skills = readdirSync(join(dir, 'skills'), { withFileTypes: true }).filter(d => d.isDirectory())
    assert.ok(skills.length >= 1, `${r}: 至少一个 skill`)
    for (const s of skills) {
      const fm = readFileSync(join(dir, 'skills', s.name, 'SKILL.md'), 'utf8').split('---')
      assert.ok(fm.length >= 3 && fm[1] !== undefined, `${r}/${s.name}: SKILL.md 有 frontmatter`)
      assert.match(fm[1], new RegExp(`^name:\\s*${s.name}\\s*$`, 'm'), `${r}/${s.name}: frontmatter name=目录名`)
      assert.match(fm[1], /^description:\s*\S.*$/m, `${r}/${s.name}: frontmatter description 必须非空`)
    }
  }
})

test('行依赖全部声明进 peerDependencies', () => {
  const pkg = readPackPackageJson()
  const peers = new Set(Object.keys(pkg.peerDependencies ?? {}))
  const files = [
    ...ROLES.map(r => join(PRESETS, `${r}.patch.yml`)),
    join(PACK, 'cordis.patch.yml'),
  ]
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/name:\s*['"](@deepseek-ai\/[^'"]+)['"]/g)) {
      assert.ok(m[1] !== undefined && peers.has(m[1]), `${f}: ${m[1]} 不在 peerDependencies`)
    }
  }
})

test('bundle patch：registry 替换行 + present insert 行在位；团队行（含 ui）与 web insert 行不进本包', () => {
  const yml = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
  // 替换行（0.1.7）：registry 的默认 preset 指研究主编（旧 agent-presets roots 形态已随重设计删除）
  assert.match(yml, /^- id: agent-preset-registry$/m)
  assert.match(yml, /name: '@deepseek-ai\/dsh-agent-preset-registry'/)
  assert.match(yml, /default: lead/)
  // insert 行：present 不进 host 根 bundle（BUG-860：host 平面会泄漏给全部 preset）；只在 lead preset 内声明。
  const insertBlock = yml.split(/^- insert:$/m).slice(1).join('\n')
  assert.doesNotMatch(insertBlock, /^\s*- id: tool-present$/m, 'host 平面不得 insert tool-present（会泄漏给非 Lead）')
  const leadPatch = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  assert.match(leadPatch, /^\s*- id: tool-present$/m, 'lead preset 必须自带 tool-present 授权行')
  // ui-agent-team 与 agent-team/tool-agent-team 自 0.2.2 起归 vendor dsh-base / dsh-web-app 原生内置。
  // 两边一起断言：本包不重复 insert，且 vendor 原生层仍在位——任务板与团队机制随宿主发行。
  assert.doesNotMatch(insertBlock, /^\s*- id: ui-agent-team$/m, 'ui-agent-team 不应由本包 insert（归 vendor web-app，重复插入）')
  const webApp = readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'bundle', 'web-app', 'cordis.patch.yml'), 'utf8')
  assert.match(webApp, /^\s*- id: ui-agent-team$/m, 'vendor web-app 未提供 ui-agent-team——本包删行后 UI 会缺失')
  // 回归守卫：web 四行的 **insert** 形态不得出现在本包 bundle（insert 会与 web-app surface 的
  // preset-scoping 打架；provider 选择走下面的 `- id: web` 替换行——D30）
  for (const row of ['tool-web', 'web-search', 'web-fetch', 'web']) {
    assert.doesNotMatch(insertBlock, new RegExp(`^\\s*- id: ${row}$`, 'm'), `web 行 ${row} 不应以 insert 形态进 bundle（base 出厂行）`)
  }
  // 回归守卫：团队机制行不得出现在本包 bundle（0.2.2 已由 vendor dsh-base 原生提供，重复 insert = 冲突）
  const dshBase = readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'bundle', 'base', 'cordis.patch.yml'), 'utf8')
  for (const row of ['agent-team', 'tool-agent-team']) {
    assert.doesNotMatch(insertBlock, new RegExp(`^\\s*- id: ${row}$`, 'm'), `团队行 ${row} 不应进 bundle（归 vendor dsh-base）`)
    assert.match(dshBase, new RegExp(`^\\s*- id: ${row}$`, 'm'), `vendor dsh-base 未提供 ${row}`)
  }
})

test('bundle patch 固定检索底座：web 替换行 = deepseek-search-api 搜索 + 回退 fetch（D30/D31）', () => {
  const yml = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
  const replaceBlock = yml.split(/^- insert:$/m)[0]
  assert.ok(replaceBlock !== undefined)
  const insertBlock = yml.split(/^- insert:$/m).slice(1).join('\n')
  // 两个字段必须同时在场：Loader 的 replace 行 config 整体替换；只写 searchProvider 会让
  // fetch 面对 http + deepseek-fetch-api 两个可用 provider → WEB_PROVIDER_AMBIGUOUS。
  assert.match(
    replaceBlock,
    /^- id: web\n\s*config:\n\s*searchProvider: deepseek-search-api\n\s*fetchProvider: deepseek-fallback-fetch$/m,
    'web 替换行缺失或未同时重述 searchProvider/fetchProvider（D30/D31：搜索 = Search API，fetch = 回退 provider）',
  )
  // 行不带 name：按 id 定向替换，避免新增 peerDependency（同 llm-deepseek 行形态；row-deps 门禁）
  const row = (replaceBlock.split(/^- id: web$/m)[1] ?? '').split(/^- id: /m)[0]
  assert.ok(row !== undefined)
  assert.doesNotMatch(row, /^\s*name:/m, 'web 替换行不应带 name（按 id 定向，避免新增 peerDependency）')
  // 回退 provider 行必须注册（selection 钉它的 id；行缺失 = CONFIGURED_MISSING，fetch 全断）。
  assert.match(insertBlock, /^\s*- id: research-fetch-fallback$/m, 'insert 行缺失: research-fetch-fallback（D31 回退 provider）')
  assert.match(insertBlock, /name:\s*['"]?dsh-deep-research-pack\/fetch-fallback['"]?/, '回退 provider 行的入口必须指向本包 ./fetch-fallback 子导出')
  // 负例留证 2026-10-27：加替换行前跑本测 → RED「web 替换行缺失…」；加行后 → GREEN。
  //   删 fetchProvider 行 / 改回 deepseek-official → 同一断言红（判别力，不是恒真）。
})

test('执行/研究角色 preset 的 tool-web 行带 base config；Lead 禁挂 tool-web、Critic 去偏向化（R1）', () => {
  const leadYml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  assert.doesNotMatch(leadYml, /- id: tool-web|@deepseek-ai\/dsh-tool-web/, 'Lead 禁止挂载再口头禁用的 tool-web')
  const criticYml = readFileSync(join(PRESETS, 'critic.patch.yml'), 'utf8')
  assert.doesNotMatch(criticYml, /宁可误报也不放过|宁可错杀也不放过|宁可误报/, 'Critic persona 禁止"宁可误报也不放过"式 Judge 偏向政策')
  for (const r of RESEARCH_ROLES.filter(role => role !== 'lead')) {
    const yml = readFileSync(join(PRESETS, `${r}.patch.yml`), 'utf8')
    const toolWebPattern = new RegExp(
      String.raw`- id: tool-web\n\s*name: '@deepseek-ai\/dsh-tool-web'`
      + String.raw`\n\s*config:\n\s*fetch: true\n\s*searchTimeoutMs: 60000\n\s*fetchTimeoutMs: 45000`,
    )
    const m = yml.match(toolWebPattern)
    assert.ok(m, `${r}: tool-web 行缺 base config（fetch: true / searchTimeoutMs: 60000 / fetchTimeoutMs: 45000——回退两腿预算 28s 必须落在工具预算内）`)
  }
})

test('delegating preset subagent = maxDepth 2 + allowedAgentPresets；无 stale backgroundMode', () => {
  const ymlOf = (r: string) => readFileSync(join(PRESETS, `${r}.patch.yml`), 'utf8')
  const rootRole = /^\s+default:\s*([a-z0-9-]+)\s*$/m.exec(readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8'))?.[1]
  assert.ok(rootRole !== undefined, 'bundle 未声明 preset registry default')
  // 方法编辑是页内共创角色，不作 subagent 候选（child 不能弹原生问卡）。
  const allowedRoles = RESEARCH_ROLES.filter(role => role !== rootRole)
  const delegating = ROLES.filter(r => /^\s*- id: tool-subagent$/m.test(ymlOf(r)))
  assert.ok(delegating.length > 0, '至少一个角色声明 tool-subagent')
  for (const r of delegating) {
    const yml = ymlOf(r)
    assert.match(yml, /- id: tool-subagent\n[\s\S]*?maxDepth: 2/, `${r}: tool-subagent 缺 maxDepth: 2`)
    const allowed = yml.slice(yml.indexOf('allowedAgentPresets:'))
    // BUG-1007：仅 rootRole（主理人）可派发独立审查角色 critic；子角色禁止派发 critic。
    const expectedAllowed = r === rootRole ? allowedRoles : allowedRoles.filter(role => role !== 'critic')
    for (const role of expectedAllowed) {
      assert.match(allowed, new RegExp(`(?:^|\\n)\\s*- ${role}\\s*(?:\\n|$)`), `${r}: allowedAgentPresets 缺 ${role}`)
    }
    if (r !== rootRole) {
      assert.doesNotMatch(allowed, /(?:^|\n)\s*- critic\s*(?:\n|$)/, `${r}: allowedAgentPresets 不得包含 critic（BUG-1007）`)
    }
    assert.doesNotMatch(yml, /backgroundMode/, `${r}: stale backgroundMode 仍在（当前 pin 不支持，静默无效）`)
  }
  for (const r of ROLES.filter(role => !delegating.includes(role))) {
    assert.doesNotMatch(ymlOf(r), /^\s*- id: tool-subagent$/m, `${r} 不应有 subagent（聚焦独行）`)
  }
})

test('研究角色不挂 workflow；research-wave worker 唯一挂 engine+tool（D47）', () => {
  const ymlOf = (r: string) => readFileSync(join(PRESETS, `${r}.patch.yml`), 'utf8')
  for (const role of ROLES) {
    assert.doesNotMatch(ymlOf(role), /workflow-ptc|tool-workflow/, `${role} 不应挂 workflow（D47：只有 research-wave worker 承载）`)
  }
  const wave = readFileSync(join(PACK, 'workers', 'research-wave.patch.yml'), 'utf8')
  assert.match(wave, /- id: workflow-delegation\n\s+name: cordis:group\n\s+group: true\n\s+isolate:\n\s+workflowEngine: true/, 'research-wave 缺 workflow group/isolate')
  assert.match(wave, /- id: workflow-ptc\n\s+name: '@deepseek-ai\/dsh-workflow-ptc'\n\s+config:\n\s+provider: spawn\n\s+maxConcurrentAgents: 4\n\s+maxTotalAgents: 8/, 'research-wave 的 workflow engine 配置不完整')
  assert.match(wave, /- id: tool-workflow\n\s+name: '@deepseek-ai\/dsh-tool-workflow'\n\s+config:\n\s+enableRunInBackground: false/, 'research-wave 的 tool-workflow 未关闭后台')
  const worker = readFileSync(join(PACK, 'workers', 'research-worker.patch.yml'), 'utf8')
  assert.doesNotMatch(worker, /workflow-ptc|tool-workflow/, 'research-worker 不应挂 workflow（叶子）')
})

test('清单只带 DSH 读的 dsh.* 键：bundle 与 client，无自造兼容矩阵', () => {
  const pkg = readPackPackageJson()
  assert.deepEqual(Object.keys(pkg.dsh ?? {}).sort(), ['bundle', 'client'],
    'dsh.* 只允许 DSH 消费的 bundle 与 client；版本合同只在 engines.dsh')
})

test('engines.dsh 覆盖已测基线（0.3.0-rc.4 至 0.3.0 在范围内；0.2.x 与 0.4.0 不在）', () => {
  const pkg = readPackPackageJson()
  const engineRange = pkg.engines?.dsh ?? ''
  assert.match(engineRange, /^>=0\.3\.0-rc\.4 <0\.4\.0-0$/,
    'engines.dsh 必须钉在 0.3.0-rc.4 至 0.3.0 版本带上')
  for (const baseline of ['0.3.0-rc.4', '0.3.0']) {
    assert.ok(satisfiesVersion(baseline, engineRange), `已测基线 ${baseline} 不在 engines.dsh 范围内`)
  }
  for (const out of ['0.2.2-rc.5', '0.2.2', '0.2.3', '0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.4.0']) {
    assert.equal(satisfiesVersion(out, engineRange), false, `未支持版本 ${out} 不得被声明支持`)
  }
})

test('critic adversarial-review 下放过程草稿（D1）；leads 状态白名单由 Scout 工具与 lead-mapping 承担', () => {
  const criticSkill = readFileSync(join(PRESETS, 'critic', 'skills', 'adversarial-review', 'SKILL.md'), 'utf8')
  const scoutSkill = readFileSync(join(PRESETS, 'scout', 'skills', 'lead-mapping', 'SKILL.md'), 'utf8')
  assert.match(criticSkill, /非阻塞草稿不入 Critic 门禁/, 'D1：Critic 须明确过程草稿不阻塞 PASS')
  assert.match(criticSkill, /`leads\.md`/, 'D1：须点名 leads.md 不阻塞 Critic')
  assert.match(scoutSkill, /leads_commit_index/, 'Scout 技能须经 leads_commit_index 提交')
  assert.match(scoutSkill, /建议挖深.*已排除/, 'Scout 技能须钉死白名单状态词')
})


// 负例留证 2026-11-12：BUG-071——非 lead 研究角色不自行组队，作为队友统一回报 agent: "lead"
// （0.2.2 升级后由 Host Lead-only Team + persona 协同守卫）；还原法 = 删非 lead persona 的回报/禁组队边界句。
test('BUG-071 非 lead 研究角色：不自行组队，作为队友统一通过 send_message({ agent: "lead" }) 回报主编', () => {
  for (const role of RESEARCH_ROLES.filter(item => item !== 'lead')) {
    const yml = readFileSync(join(PRESETS, `${role}.patch.yml`), 'utf8')
    assert.match(yml, /agent:\s*"lead"/, `${role}: 缺向 lead 回报契约`)
    assert.match(yml, /若处于独立根会话则不调用任务板工具|不要调用 `wait_agent`/, `${role}: 缺独立根会话不调用任务板工具边界句`)
  }
  assert.doesNotMatch(readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8'), /若处于独立根会话则不调用任务板工具/, 'lead 是 Team 主编，不应禁任务板')
})

test('lead persona 钉 HITL1 零例外（BUG-006 契约：快路径自我豁免不可见即违法）', () => {
  const yml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  // 契约文本两个必备面：零例外句在场 + 指明"题面自含答案"也必须问（取推荐档即时拍板）
  assert.match(yml, /HITL1 零例外/, 'persona 缺 HITL1 零例外句——快路径仍可自我豁免')
  assert.match(yml, /推荐档/, '零例外句未写明题面自含答案时的操作（取推荐档）')
})

test('lead persona 钉 ask 硬约束：HITL1 timed、HITL2 结构化 id 与 timeout:-1（wait 错参由运行时守卫硬拦）', () => {
  const yml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  // 2026-11-10 改判 + 2026-12-26 M1.2a/M1.3：wait/wait_seconds 已迁入 guards 运行期硬拦，
  // persona 钉住 HITL2 显式 id: "hitl2_delivery" 与 timeout: -1 及 goal 非 pause 语义。
  assert.match(yml, /ask 调用硬约束（HITL1 与 HITL2 分开）/, 'persona 缺分档 ask 硬约束句')
  assert.match(yml, /HITL2 必须显式 `id: "hitl2_delivery"` 与 `timeout: -1`/, 'HITL2 未钉 id 与 timeout:-1')
  // 机制矛盾必须在 persona 里说清：模型不能 pause（无人工回合）/ 不能 resume durable paused。
  assert.match(yml, /GOAL_TOOL_RESUME_PAUSED/, '未点名模型不能 resume durable paused goal')
  assert.doesNotMatch(yml, /update_goal action=pause/, '旧 pause 护栏仍在——pause 需要人工回合，会造成假指令')
  assert.doesNotMatch(yml, /拿到答案后 resume/, '旧 resume 承诺仍在——模型不能 resume durable paused goal')
})

test('HITL1 两段卡：计划确认卡钉在模型可见面与合同面（persona + research-brief + 手册 + 模板）', () => {
  const yml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  const skill = readFileSync(join(PRESETS, 'lead/skills/research-brief/SKILL.md'), 'utf8')
  const manual = readFileSync(join(ROOT, 'packages/deep-research-pack/content/manual.md'), 'utf8')
  const template = readFileSync(join(ROOT, 'packages/deep-research-pack/content/templates/run/question.md'), 'utf8')
  // persona（行为最强钉）：第二段在场 + quick_factual 豁免 + 推荐项形态 + 拍板落 §Decisions
  assert.match(yml, /计划确认卡/, 'persona 缺计划确认卡——第二段可被静默跳过')
  assert.match(yml, /quick_factual 免发/, 'persona 未写 quick_factual 豁免——快答场景会被强塞第二段卡')
  assert.match(yml, /按计划开跑\(Recommended\)/, '计划确认卡推荐项形态漂移（推荐置首硬格式）')
  assert.match(yml, /§Decisions（append-only、尾部追加）后开工/, '拍板未钉回写记账（§Decisions 尾部追加）')
  // research-brief（操作面正本）：流程步 + 一轮制
  assert.match(skill, /计划确认卡/, 'research-brief 缺计划确认步')
  assert.match(skill, /一轮制/, 'research-brief 缺一轮制（修订不再二次呈卡）')
  // 计划卡字数口径（D3b 去掉手工"呈卡前先数字数"HOW，保留 ≤200 字口径与 id="research_type" 契约）。
  assert.match(skill, /全部字符/, 'research-brief 缺字数口径句（口径 = ask 的 question 字段全部字符）')
  assert.match(skill, /id:\s*"research_type"/, 'research-brief 缺 HITL1 首问结构化 id="research_type"')
  // 手册（跨角色合同）：两段卡语义 + 豁免 + 细则下放指针
  assert.match(manual, /HITL1 = 两段卡/, '手册缺两段卡合同')
  assert.match(manual, /quick_factual 豁免/, '手册缺 quick_factual 豁免')
  // 模板（schema 实例）：Snapshot 确认行
  assert.match(template, /计划确认:/, 'question.md 模板缺计划确认字段（Snapshot 节）')
})

test('HITL1 业务决策简报：字段钉在模板与采集规则（模板 + research-brief + persona 第四问触发）', () => {
  const yml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  const skill = readFileSync(join(PRESETS, 'lead/skills/research-brief/SKILL.md'), 'utf8')
  const template = readFileSync(join(ROOT, 'packages/deep-research-pack/content/templates/run/question.md'), 'utf8')
  // 模板（schema 实例）：Snapshot 业务决策简报行——五字段 + open 显式形态
  assert.match(template, /业务决策简报/, 'question.md 模板缺业务决策简报字段（HITL1 Alignment Snapshot）')
  for (const field of ['决策对象', '待决定事项', '比较选项', '期限', '成功标准与约束']) {
    assert.match(template, new RegExp(field), `业务决策简报缺字段：${field}`)
  }
  assert.match(template, /尚未确认/, '业务决策简报缺 open 显式形态（缺项标尚未确认，禁止脑补）')
  // research-brief（操作面正本）：信息充分性触发 + 已提供不重复问 + 范围判据
  assert.match(skill, /业务决策简报/, 'research-brief 缺业务决策简报采集规则')
  assert.match(skill, /会改变研究范围/, '采集缺范围触发判据（缺项仅在会改变研究范围时随第四问追问）')
  assert.match(skill, /不重复问/, '采集缺「已提供不重复问」纪律')
  // persona（行为最强钉）：第四问触发句涵盖业务决策澄清
  assert.match(yml, /业务决策/, 'persona 第四问触发未涵盖业务决策澄清——简报字段可被静默跳过')
  // 合同不扩张：无自由文本协议、无固定第四问（业务简报只走信息充分性触发）
  assert.doesNotMatch(skill, /\[ACCEPTED\]/, 'research-brief 出现 [ACCEPTED] 自由文本协议——违反 hitl-feedback-protocol 否决记录')
  assert.doesNotMatch(yml, /\[ACCEPTED\]/, 'persona 出现 [ACCEPTED] 自由文本协议——违反 hitl-feedback-protocol 否决记录')
  assert.match(skill, /不设固定第四问/, '业务决策简报缺「不设固定第四问」声明——信息充分性触发可能漂移为固定问')
})

test('HITL1 归档预检问并入第一段卡：skill 钉面（2026-10-11 run 实证 lead 自发行为，合同补授权）', () => {
  const skill = readFileSync(join(PRESETS, 'lead/skills/research-brief/SKILL.md'), 'utf8')
  assert.match(skill, /归档预检问可并入第一段卡/, '预检问并入卡未获合同授权——实证自发行为缺钉面')
  assert.match(skill, /不单独再打断/, '预检并入缺「不单独打断」语义（与两点交互减打断目标一致）')
})

test('报告首屏决策摘要：模板节名与生成/审查合同钉（模板 + synthesis + adversarial-review）', () => {
  const template = readFileSync(join(ROOT, 'packages/deep-research-pack/content/templates/run/final.md'), 'utf8')
  const synthesis = readFileSync(join(PRESETS, 'lead/skills/synthesis/SKILL.md'), 'utf8')
  const review = readFileSync(join(PRESETS, 'critic/skills/adversarial-review/SKILL.md'), 'utf8')
  // 模板（schema 实例）：首屏六段 + 待定形态 + 快速事实缩略注记 + 来源链形态
  for (const section of ['决策摘要', '备选与取舍', '关键依据', '最强反证', '目前不能判断', '下一步']) {
    assert.match(template, new RegExp(`## ${section}`), `final.md 模板缺首屏节：${section}`)
  }
  assert.match(template, /待定/, '「下一步」缺待定形态（未获用户指定的负责人/期限不编造）')
  assert.match(template, /quick_factual 型 run/, '缺快速事实缩略注记（首屏不逼成商业建议——互补态）')
  assert.match(template, /来源: evidence\//, '模板缺来源链形态')
  // synthesis（生成正本）：首屏纪律
  assert.match(synthesis, /决策摘要/, 'synthesis 缺决策摘要首屏纪律')
  assert.match(synthesis, /目前不能判断/, 'synthesis 缺不足如实呈现纪律')
  assert.match(synthesis, /唯一推荐/, 'synthesis 缺「证据不足不硬给唯一推荐」纪律')
  assert.match(synthesis, /待定/, 'synthesis 缺待定形态（不编造负责人/期限）')
  // adversarial-review（审查正本）：首屏狩猎线
  assert.match(review, /决策摘要/, 'adversarial-review 缺首屏决策摘要核查线')
  assert.match(review, /目前不能判断/, 'adversarial-review 缺「未知写成确定」核查点')
  // 合同不扩张：自由文本协议禁词（hitl-feedback-protocol 否决同款）
  assert.doesNotMatch(template + synthesis + review, /\[ACCEPTED\]/, '报告合同面出现自由文本协议禁词')
})

test('读者版终稿：reader-final skill + persona + 手册钉面（review PASS 后、HITL2 前）', () => {
  const skill = readFileSync(join(PRESETS, 'lead/skills/reader-final/SKILL.md'), 'utf8')
  const yml = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  const manual = readFileSync(join(ROOT, 'packages/deep-research-pack/content/manual.md'), 'utf8')
  // skill（生成正本）：触发 + 两产物 + 六节 + 自检 + 交付顺序
  assert.match(skill, /review\.md.*PASS|readiness: PASS/, 'reader-final 缺 PASS 后触发的显性条件')
  assert.match(skill, /final\/readable\.md/, 'reader-final 缺工作件路径')
  assert.match(skill, /final\/readable-vN\.md/, 'reader-final 缺交付件路径')
  for (const section of ['结论', '为什么', '这对你意味着什么', '什么会改变这个结论', '目前不能判断', '依据与延伸']) {
    assert.match(skill, new RegExp(`## ${section}`), `reader-final 缺六节：${section}`)
  }
  assert.match(skill, /不新增.*事实|不新增搜索/, 'reader-final 缺「不新增事实/搜索」约束')
  assert.match(skill, /reader 第一|读者版第一/, 'reader-final 缺 present 顺序（reader 第一）')
  assert.match(skill, /5 分钟|五分钟/, 'reader-final 缺 5 分钟读者自检')
  // persona（行为最强钉）：PASS 后加载 + 调 bundle_freeze_delivery 冻结并按 presentFiles 交付
  assert.match(yml, /reader-final/, 'persona 未点名 reader-final skill')
  assert.match(yml, /final\/readable\.md/, 'persona 缺工作件路径')
  assert.match(yml, /bundle_freeze_delivery/, 'persona 缺 bundle_freeze_delivery 冻结工具调用')
  assert.match(yml, /presentFiles/, 'persona 缺按 presentFiles 调 present')
  // 手册（跨角色/恢复合同）：writer/交付/完成判据
  assert.match(manual, /final\/readable\.md/, '手册缺读者版工作件')
  assert.match(manual, /final\/readable-vN\.md/, '手册缺读者版交付件')
  assert.match(manual, /门C/, '手册缺门C 读者版合同')
})

test('claim 级复核：critic claim-verdict 契约 + lead 派工纪律（覆盖不可回退成报告级 prose）', () => {
  const critic = readFileSync(join(PRESETS, 'critic.patch.yml'), 'utf8')
  assert.match(critic, /claim-verdict/, 'critic persona 未点名 claim-verdict——claim 模式会退回报告级审查')
  const skill = readFileSync(join(PRESETS, 'critic', 'skills', 'claim-verdict', 'SKILL.md'), 'utf8')
  for (const token of ['supported', 'partially_supported', 'unsupported', 'unverifiable', 'rechecked_urls', '单值']) {
    assert.ok(skill.includes(token), `claim-verdict skill 缺 ${token}`)
  }
  const lead = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  for (const token of ['review/claims.json', 'review/verdicts-r<N>.json', 'claim-verdict', 'UNVERIFIED']) {
    assert.match(lead, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), `lead persona 缺 ${token}`)
  }
  assert.match(lead, /3–5 条/, 'lead persona 缺分批纪律（3–5 条/child）')
  // 手册（跨角色/恢复合同）：工件目录 + 交付判据
  const manual = readFileSync(join(PACK, 'content', 'manual.md'), 'utf8')
  assert.match(manual, /review\/claims\.json/, '手册目录约定缺 claim 表')
  assert.match(manual, /verdict-audit/, '手册完成判据缺 verdict-audit 覆盖门')
})

test('0.2.2 具名 subagent + Agent Teams 合同：team-assembly + persona + architecture.md 对齐', () => {
  const team = readFileSync(join(PRESETS, 'lead', 'skills', 'team-assembly', 'SKILL.md'), 'utf8')
  const lead = readFileSync(join(PRESETS, 'lead.patch.yml'), 'utf8')
  const design = readFileSync(join(ROOT, 'docs', 'architecture.md'), 'utf8')
  // team-assembly：具名 subagent + send_message 唤醒 + 全 run 8 槽 + 角色边界
  assert.match(team, /agent_preset/, 'team-assembly 缺具名 subagent(agent_preset=...) 主通道句')
  assert.match(team, /send_message\(\{ agent, message \}\)/, 'team-assembly 缺显式 send_message 唤醒纪律')
  assert.match(team, /全 run 8 槽预算/, 'team-assembly 缺全 run 8 槽公式')
  assert.match(team, /角色边界（队友不是 Lead）/, 'team-assembly 缺角色边界块')
  // persona：模型每次请求都看得到的最强钉
  assert.match(lead, /subagent\(\{ name, description, prompt, agent_preset \}\)/, 'lead persona 缺 0.2.2 具名 subagent 合同')
  assert.match(lead, /各自原生运行对应角色组合与技能/, 'lead persona 缺队友独立 preset 组合合同')
  // architecture.md：记录 0.2.2 原生具名 subagent + 独立 preset 组合与 Lead-only Team 自动开启
  assert.match(design, /具名 `subagent`/, 'architecture.md 缺 0.2.2 具名 subagent 主通道说明')
  assert.match(design, /独立组合|独立预设组合/, 'architecture.md 缺队友原生运行独立 preset 组合说明')
})

test('provenance hash 合同：owner = ops/Lead，不派给 analyst，不用 workflow 当计算器', () => {
  const manual = readFileSync(join(PACK, 'content', 'manual.md'), 'utf8')
  const analyst = readFileSync(join(PRESETS, 'analyst', 'skills', 'evidence-extraction', 'SKILL.md'), 'utf8')
  const team = readFileSync(join(PRESETS, 'lead', 'skills', 'team-assembly', 'SKILL.md'), 'utf8')
  assert.match(manual, /hash 的 owner 是 ops\/Lead，不是 analyst/, '手册缺 hash owner 合同')
  assert.match(manual, /不得要求它用\s+`python3 hashlib`/, '手册未禁止要求 analyst 用 python3 hashlib')
  assert.match(manual, /缺 hash 是 UNATTESTED，不是伪造/, '手册未定义缺 hash 的审计语义')
  assert.match(analyst, /## provenance \/ hash 边界/, 'analyst skill 缺 provenance/hash 边界节')
  assert.match(analyst, /你不计算 `sha256`/, 'analyst skill 未明确不计算 sha256')
  assert.match(team, /provenance hash 不派给角色/, 'team-assembly 缺 provenance hash 派发禁令')
  assert.match(team, /不要把 `workflow` 当计算器/, 'team-assembly 未禁止用 workflow 当计算器')
})

// 负例留证 2026-11-13：BUG-143——method-editor 根不开启 Team 且禁调用 Team/委派工具与写 drt_/run；BUG-137——语言并入项目默认选项。
// 还原法 = 删除 method-editor 的禁 Team/drt_ 边界句 / research-brief 的选项 label 禁令。
test('BUG-143 method-editor persona：非组队通道，不写 drt_/run', () => {
  const yml = readFileSync(join(PRESETS, 'method-editor.patch.yml'), 'utf8')
  assert.match(yml, /组队\/任务板不是你的通道/)
  assert.match(yml, /不要调用 `team_task_\*`/)
  assert.match(yml, /不要写 `drt_\*\/run\.md` 或启动 run/)
})

test('BUG-137 research-brief：HITL1 选项 label 不得把语言并进项目默认', () => {
  const skill = readFileSync(join(PRESETS, 'lead', 'skills', 'research-brief', 'SKILL.md'), 'utf8')
  assert.match(skill, /带「项目默认\/库默认」的\*\*选项名\/分句不得出现语言词\*\*/)
})

// 负例留证 2026-11-28：BUG-469——长 run 漂移（verdicts 跨批口算错、列表 API 替代单页 web_fetch、
// critic 未核 final 末两节/findings 格式与 verdicts 独立点数、reader-final 未核已闭合 CRITICAL 收口）。
// 红配方：删除四份 skill 对应的硬规则句 → 本例红。
test('BUG-469 技能硬护栏：verdicts 逐条点数 + 列表 API 不替单页 fetch + critic 末节/findings 核查 + reader-final 闭合收口对账', () => {
  const synthesis = readFileSync(join(PRESETS, 'lead', 'skills', 'synthesis', 'SKILL.md'), 'utf8')
  const readerFinal = readFileSync(join(PRESETS, 'lead', 'skills', 'reader-final', 'SKILL.md'), 'utf8')
  const criticReview = readFileSync(join(PRESETS, 'critic', 'skills', 'adversarial-review', 'SKILL.md'), 'utf8')
  const evidence = readFileSync(join(PRESETS, 'analyst', 'skills', 'evidence-extraction', 'SKILL.md'), 'utf8')

  assert.match(synthesis, /review_record_verdicts.*verdicts-r<N>\.json/, 'synthesis 必须经 review_record_verdicts 汇录 verdicts-r<N>.json')
  assert.match(synthesis, /精确四值计数/, 'synthesis 必须依托工具返回精确四值计数而非口算')
  assert.match(evidence, /批量列表 API/, 'evidence-extraction 必须禁止用批量列表 API 响应替代单页 source_url 的 web_fetch')
  assert.match(criticReview, /独立逐条点数/, 'adversarial-review 必须要求 critic 独立逐条点数 verdicts 数组')
  assert.match(criticReview, /## 下一版优先项/, 'adversarial-review 必须核查 final.md 末两节')
  assert.match(criticReview, /非阻塞草稿不入 Critic 门禁/, 'D1：findings.md 等过程草稿不再阻塞 Critic PASS')
  assert.match(synthesis, /findings_commit_index/, 'synthesis 须经 findings_commit_index 校验控制索引')
  assert.match(synthesis, /grep/, 'D3b：synthesis 须要求重送 R2 前先跑 grep 自检')
  assert.match(readerFinal, /门 C 硬检/, 'D3b：reader-final 须说明数字超集与 CRITICAL 词复发已交门 C 硬检')
})
