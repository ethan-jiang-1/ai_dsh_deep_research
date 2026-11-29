#!/usr/bin/env node
// client-load 冒烟（client 面完成定义，keyless 档——起真 web 无模型调用）：headless 浏览器
// 加载真 web 页面，断言观察面 client 插件真的挂上。
//
// 为什么必须有它（company postmortem 0003 同款教训）：preset.e2e 只打 RPC 面（roster /
// session/create），**client 入口的 apply 抛错**（如重复 $mount、槽名拼错）只有浏览器能抓——
// 这类失败不静默，会把整个 Web UI 砖在 BootPage 错误屏。keyed 槽的 key 拼错则相反：静默
// 永不渲染——所以本冒烟除"零失败"外还断言**功能可见性**（页签可点、渐进面与活动流真渲染）。
//
// 断言 13+ 条（前置条件 + 渐进面硬断言 + 活动流）：① 页面无 "Failed to load plugins"；② console
// 无 `failed to apply loader entry`；③ 「研究状态」页签可见、可点，点开后步骤条七步 / 证据计数 /
// ✅ 已交付 / 问题行渲染（首场 run 真数据）——它证明 app 渲染完成且本包 client 入口成功 apply +
// keyed 槽体挂对 key；另有活动流断言（人性化行在场、原始事件类型名零残留）；「研究配置」
// 页签组（D25/detail-ux：内置与库条目详情读态、内置无编辑入口负例、编辑草稿、删除二次
// 确认 + 抛弃型自测工作区的 12 形态例库对账——**零提示零发送**：keyless 档契约 = 无模型
// 调用，dev home 持凭据，任何 session/prompt 都会唤醒真模型 lead〔2026-10-13 事故实录〕；
// 发送链路载荷由 tests/library-fold 电池钉）。
//
// 相位地图（2026-10-21 相位化重构；相位函数定义序 = 执行序，原"第一遍 c 排在第二遍之后"
// 的命名/顺序错位已消灭——相位名按物理执行顺序编号）：
//   setup    前置：RPC 建工作区/探针会话 + 真浏览器就位 + 装配断言①-④ → setupProbeSession
//   pass-1   绑定会话渐进面（磁盘真值对账）→ pass1BoundFacePhase（本件）
//   pass-2   未绑定会话负样本 → pass2UnboundNegativePhase（本件）
//   pass-3   既有会话活动流 → pass3ActivityStreamPhase（本件）
//   pass-4   「研究配置」页签 → pass4ConfigTabPhase（client-load-config.support.mjs）
//   pass-5   终稿页签端到端 → pass5FinalDeliveryPhase（本件）
// 模块构成：本件 = boot/RPC/断言收集器 + 文件级共享 helper（awaitAppReady/openGuideCapsule/
//   openPane/paneTextOf/dialogTextOf——相位间共用，不再闭包在 try 内）+ pass-1/2/3/5；
//   侧栏会话定位（clickRowByText / openSessionById）= checks/lib/shared/web-ui-nav.mjs **唯一正本**
//   （data-row-key 主锚——2026-10-21 收拢，本件原私有 clickRowByText/openSessionByRowKey 退役）；
//   checks/smoke/client-load-config.support.mjs = pass-4
//   （「研究配置」摘要面——验证的是不同页签，拆独立模块；boot 入口与端口 3109 不变，
//   不新增 smoke 面、不动 route 表）；checks/smoke/client-load-reference.support.mjs = 磁盘参考
//   对象构建器（绑定/未绑定/交付候选选取合同）。
//
// 通道：源码域（--profile web --patch tools/record/research.overlay.yml，与 preset.e2e 真挂载档
// 同款——boot 起自本仓，行包名经根 node_modules 解析到 pack 源码树，浏览器经
// exports["./client"] 取已构建的 lib/client.js）。
// 前置：source tools/env.sh；pack 已构建（lib/client.js 在位——boot 前自检会拦）。
// 用法：node --import tsx/esm checks/smoke/client-load.entry.mjs [--port <free>] [--session <既有会话标题>] [--seed <dir|name>]
// 前置（B-min 起）：dev home 里有至少一个**绑定 run bundle 的带历史会话**（跑过一场 run 即有——
// 渐进面断言的磁盘认证源；未绑定会话负样本可选，snapshot-replay 冒烟产生）。
// `--seed <dir|name>`（2026-11-03，issue 2026-11-03-client-load-smoke-not-in-ci）：先把
// `tests/fixtures/client-load-home/` 的种子夹具 materialize 到 runtime/smoke-workspace/seed-home
// （gitignored；含会话组 + 种子工作区），再以它作 DSH_HOME 跑同一套断言——干净机器/CI 不需要
// 预置 dev home。不带 `--seed` 时行为不变（仍用 source tools/env.sh 指定的 DSH_HOME）。
//
// bundle 渐进面断言（2026-09-26 接通，根因链见 notes/archived/2026-09-26-bundle-face-wiring.md；
// 2026-09-28 起会话绑定——RFC right-pane-ux-debt：渐进面只跟本会话自己的 run）：
// 渐进面读**会话 journal 工具调用路径绑定的 bundle**（bundle-bind 谓词），D28 三操作桶
// 都认（位置只用于发现，状态从内容读）。断言的磁盘认证源 = 磁盘侧扫出的最新绑定会话（跑过 run
// 即有），其 bundle 的 evidence 计数/交付态/问题行以盘上真值对账——不再自造探针 bundle。
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { cpus, freemem, loadavg } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.mjs'
import { rolePickerIssues } from '../lib/harness/role-picker.mjs'
import { pickFreePort } from '../lib/harness/port-reclaim.mjs'
import { bootOnFreePort } from '../lib/shared/boot-port.mjs'
import { reclaimPort } from '../lib/harness/port-reclaim.mjs'
import { parsePort } from '../lib/shared/port.mjs'
import { authenticate, bootWeb, makeRpc } from '../lib/shared/web-harness.mjs'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.mjs'
import { SMOKE_LOCALE, launchChromium, loadChromium } from '../lib/harness/playwright.mjs'
import { clientHistoryWindow, projectKey, readSessionEvents, resolveSessionLog, researchWorkspaceGroup } from '../lib/shared/session-log.mjs'
import { deliveryFromReceipt } from '../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { availableMemoryMBFromMeminfo, availableMemoryMBFromVmStat, classifyHostHealth, HOST_HEALTH_HINT, isHostUnhealthyVerdict } from '../lib/harness/host-health.mjs'
import { acquireRunLock, releaseRunLock } from '../lib/harness/run-lock.mjs'
import { materializeSeedHome, resolveSeedFixture, seedFixtureSize } from './client-load-seed.support.mjs'
import { prepareClientLoadReference } from './client-load-reference.support.mjs'
import { pass3dDefaultsPhase, pass4ConfigTabPhase } from './client-load-config.support.mjs'
import { pass5FinalDeliveryPhase } from './client-load-final.support.mjs'
import { clickRowByText, dismissPreviewNotice, expandGroup, openSessionById, SIDEBAR_GROUP_CANDIDATES, TAB_TEXT, tabTitleIndex } from '../lib/shared/web-ui-nav.mjs'
import { deriveAnchors, foldHitlPending } from '../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { isActivePlanNode, planIndex } from '../../packages/deep-research-pack/src/lib/plan/plan-index.ts'
import { deriveBusinessBrief } from '../../packages/deep-research-pack/src/lib/run/brief-fold.ts'
import { foldActivityRows } from '../../packages/deep-research-pack/src/lib/events/activity-fold.ts'
import { streamFailureOf } from '../../packages/deep-research-pack/src/lib/events/stream-failure.ts'
import { latestFinalDelivery } from '../../packages/deep-research-pack/src/lib/run/final-target.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
}
const PORT_ARG = arg('port', null)
const parsedPort = PORT_ARG === null ? null : parsePort(PORT_ARG)
if (parsedPort !== null && !parsedPort.ok) { console.error(`client-load.entry: --port ${parsedPort.error}`); process.exit(2) }
const EXPLICIT_PORT = parsedPort === null ? null : parsedPort.port
let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT
if (PORT === null) { console.error('client-load.entry: 找不到空闲端口'); process.exit(2) }
// 既有会话默认 = 盘侧最新绑定会话（惰性解析——由下方参考模块选择；硬编码标题会
// 随会话积累腐烂，BUG-002 清扫轮实测假红）。--session 仍可显式指定。
const SESSION_TITLE_ARG = arg('session', null)
const BOOT_TIMEOUT_MS = 120_000
const RENDER_TIMEOUT_MS = 60_000

// ── 种子夹具（--seed）：materialize 到运行区 → 自建 DSH_HOME + 种子工作区 ──────────────
// 种子工作区 = runtime/smoke-workspace/seed/research-workspace（gitignored）。**不写仓内
// research-workspace**：dev home 的 bundle/method-library 是运行真值，seed 覆盖会毁数据。
const SEED_ARG = arg('seed', null)
const seed = SEED_ARG === null ? null : (() => {
  let fixture
  try {
    fixture = resolveSeedFixture(SEED_ARG, { root: ROOT })
  } catch (error) {
    console.error(`client-load.entry: ${error.message}`)
    process.exit(2)
  }
  const materialized = materializeSeedHome({
    fixtureDir: fixture.dir,
    homeDir: join(ROOT, 'runtime', 'smoke-workspace', 'seed-home'),
    workspaceRoot: join(ROOT, 'runtime', 'smoke-workspace', 'seed'),
    repoRoot: ROOT,
    projectKey,
  })
  const { files, bytes } = seedFixtureSize(fixture.dir)
  console.log(`client-load.entry: seed 夹具 ${fixture.dir}（${files} 文件 / ${(bytes / 1024).toFixed(1)} KB）→ home ${materialized.home} · 工作区 ${materialized.workspace} · 组 ${materialized.group}`)
  return materialized
})()

const home = seed !== null
  ? seed.home
  : (process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null)
if (home === null) {
  console.error('client-load.entry: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑（或用 --seed 自建 home）')
  process.exit(2)
}
// 磁盘参考根（fileFaceOf 拼 `<root>/research-workspace/drt_<slug>`）：dev = 仓根；seed = 种子工作区父目录。
const referenceRoot = seed !== null ? seed.root : ROOT
// workspace/create 的登记路径：dev = 仓内 research-workspace；seed = 种子工作区（会话 cwd 必须与它一致）。
const workspacePath = seed !== null ? seed.workspace : join(ROOT, 'research-workspace')

const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) {
  console.error(`client-load.entry: 机制基线源码不在位（${bin}）`)
  process.exit(2)
}
// boot 前自检（RFC vendor-build-guard）：client 面尤其依赖 lib/client.js 与 vendor client 产物。
{
  const va = assertVendorArtifacts(ROOT)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
  // 构建新鲜度（2026-11-03 七维卫生审计 D6）：`lib/client.js` 必须晚于 src/client 与 src/lib
  // 的全部源文件。否则 smoke 评的是旧产物——改了源码没 build，红/绿都不描述工作树
  // （本轮实跑踩过：src 已改、bundle 还是 00:35 的）。mtime 是保守代理：checkout 后
  // 源文件变新而无实质改动时宁可 exit 2（未跑 ≠ 通过），也不拿旧产物冒充证据。
  const PACK = join(ROOT, 'packages', 'deep-research-pack')
  const bundle = join(PACK, 'lib', 'client.js')
  if (!existsSync(bundle)) {
    console.error('boot 前自检红：pack 的 lib/client.js 不在——先构建：cd packages/deep-research-pack && pnpm build')
    process.exit(2)
  }
  const newest = (dir) => {
    let latest = 0
    const walk = (d) => {
      for (const ent of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, ent.name)
        if (ent.isDirectory()) walk(p)
        else if (/\.(ts|tsx)$/.test(ent.name)) {
          const m = statSync(p).mtimeMs
          if (m > latest) latest = m
        }
      }
    }
    walk(dir)
    return latest
  }
  const srcNewest = Math.max(newest(join(PACK, 'src', 'client')), newest(join(PACK, 'src', 'lib')))
  const builtAt = statSync(bundle).mtimeMs
  if (srcNewest > builtAt) {
    console.error(`boot 前自检红：lib/client.js（${new Date(builtAt).toISOString()}）旧于 src/client|src/lib（${new Date(srcNewest).toISOString()}）——先构建：cd packages/deep-research-pack && pnpm build`)
    process.exit(2)
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ── 运行锁：同一时刻只允许一个 client-load（原子建锁/陈旧接管 = lib/run-lock，BUG-073）──
const LOCK_DIR = join(ROOT, 'runtime', 'smoke-workspace', 'client-load.lock')

// ── RPC（造"会话建在 research-workspace"的条件——渐进面断言的前提）──
// RPC 正本 = lib/web-harness.makeRpc（原值逐字参数化：前缀 `cls-`、**无** AbortSignal 预算、
// 失败文案（全角冒号）与 200 字符截断）
const rpc = makeRpc({
  prefix: 'cls-',
  errorOf: (endpoint, body) => `${endpoint} 失败：${JSON.stringify(body?.result?.error ?? body).slice(0, 200)}`,
})

// boot 用补丁 = 源码域 overlay + agent-team host 行（**有团队正例环境**，2026-10-11 首验定案）：
// ⑦ 区 roster（agentTeam 投影）由 agent-team **host 插件**计算——research.overlay.yml 只带
// client 面（ui-agent-team），不带 host 行（A 定案：团队机制组合归 run 通道 profile 层）。
// 无此行则投影恒缺、members 恒空，"spawn ↔ roster 对账"正例断言永远咬合不上（首验实测红）；
// 补行后新 host 从盘上持久状态重算 roster 全量在场（同日二验实证）。行内容镜像 vendor
// agent-team-profile 层（rc.2 同款 config）——升 pin 随 bump-vendor-pin 重校。
// 追加位置 = overlay 末尾的 insert 列表（render-overlay 产物 insert 块到 EOF 收口）。
const TEAM_ROW = `
    - id: agent-team
      name: '@deepseek-ai/dsh-experimental-agent-team'
      config:
        maxMembers: 8
        maxTasks: 256
        maxPendingMessagesPerMember: 64
        maxMessageBytes: 65536
        disposalTimeoutMs: 5000

    - id: ui-agent-team
      name: '@deepseek-ai/dsh-experimental-client-ui-agent-team'
`
const teamPatchPath = join(ROOT, 'runtime', 'smoke-workspace', 'client-load-team.overlay.yml')
mkdirSync(dirname(teamPatchPath), { recursive: true })
writeFileSync(teamPatchPath, readFileSync(join(ROOT, 'tools', 'record', 'research.overlay.yml'), 'utf8') + TEAM_ROW, 'utf8')

/** boot web（源码域 overlay 通道 + agent-team host 行），等到启动横幅打印带 token 的 URL。
 *  启停与横幅等待正本 = lib/web-harness.bootWeb；本件的原值：非组长（detached: false）、`scrubbedEnv`、
 *  超时 BOOT_TIMEOUT_MS、尾部 800 字符。
 *
 *  端口生命周期（2026-10-28 修复）：非组长模式下 `child.kill()` 够不着 web 孙进程；此前 3109
 *  被上一次异常退出的监听者占住，下一次直接 EADDRINUSE（现场 = 01:49 的 `readdirSync is not
 *  defined` 异常跑完后端口仍监听）。本站点因此显式消费 port-reclaim：boot 前清陈旧监听
 *  （本脚本独占该端口，port-exclusive 门禁把守）、boot 失败兜底、收尾验证到静默。 */
async function boot(port) {
  const stale = await reclaimPort(port)
  if (stale !== null) {
    releaseRunLock(LOCK_DIR)
    console.error(`client-load.entry: 端口 ${port} 预收割失败：${stale}`)
    process.exit(2)
  }
  try {
    const booted = await bootWeb({
      bin, cwd: ROOT, profile: 'web', patchPath: teamPatchPath, port,
      env: scrubbedEnv({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800,
      detached: false, // 原值：本站点非组长（不整组收割；收尾用 child.kill + reclaimPort）
    })
    return { child: booted.child, token: booted.token }
  } catch (error) {
    const leak = await reclaimPort(port)
    if (leak !== null) console.error(`client-load.entry: ${leak}`)
    throw error
  }
}

const failures = []
const skipped = []
let lastStep = ''
// 失败项带 info（期望/实际），否则现场只有标签——2026-11-03 审计 D6-2：
// "研究配置页签：目标会话可开"这种标签，光看 label 无法知道是哪个选择器/哪段文本没中。
const step = (ok, label, info = '') => {
  lastStep = label
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${info ? `（${info}）` : ''}`)
  if (!ok) failures.push(info ? `${label}（${info}）` : label)
}

// ── 磁盘侧：扫绑定会话（渐进面真数据源）与未绑定会话（不显示别家数据的负样本）──
// 绑定谓词 = pack bundle-bind（journal 工具调用路径里的 drt_<slug>/）；带历史 = 有回合。
const sessionsRoot = join(home, 'sessions')
const sessionGroup = researchWorkspaceGroup(sessionsRoot, workspacePath)
let unboundSession = null
if (sessionGroup === undefined) {
  console.error(`client-load.entry: ${sessionsRoot} 下没有含 "research-workspace" 的会话组（DSH_HOME=${process.env.DSH_HOME ?? '未设置'}；解析出的 home=${home}）`
    + '——先 source tools/env.sh 并跑一场 run；若 DSH_HOME 指向别处，先 unset 或重新 source')
  process.exit(2)
}
const { boundSession: initialBoundSession, unboundCandidates, deliveredSessions, fileFaceOf } = prepareClientLoadReference({ root: referenceRoot, sessionsRoot, sessionGroup })
let boundSession = initialBoundSession

// vendor follow 开窗快照的盘侧复刻（对账同窗，勿折全量日志）：语义 = api/session-controller
// src/history.ts `paginate` + `DEFAULT_MAX_MESSAGES = 50`——从日志末尾倒序数 50 条 surface
// append 消息事件（user/message | assistant/message），第 50 条处（其 sourceEventSeqs 组
// 起点更早则取组起点；seq = 稠密零基下标）定为切点，页 = 切点到末尾的**全部**事件（非
// 消息事件一并含入）——窗口远大于「50 条事件」。pack client follow 未带 maxMessages →
// UI 活动流折的正是这窗（2026-10-13 实红：全量折算 25 行 vs 窗折算 16 行 = UI 实测）。
const clientHistoryWindowOf = clientHistoryWindow
const expectedFace = boundSession !== null ? fileFaceOf(boundSession.slug) : null

// 锚点断言的取态源标注（BUG-003 卡"牵出的失败类"收口）：步骤/done = deriveSteps（lib 同源）·
// 锚点 passed/pending = deriveAnchors（lib 同源）· 证据计数/交付态/问题行 = 盘侧文件事实 ·
// 渲染观察 = 页面 DOM——四类源各归各，不再有任何手抄镜像。
const anchorBound = boundSession !== null && expectedFace !== null

// 主机预检（2026-11-10）：低内存/高负载主机上 boot 的 dsh server 会中途死，浏览器只剩
// chrome-error；先判 NOT-RUN（exit 2），不把环境红跑成断言红。失败时还有同一判据的二次收口。
// 诊断逃生口：人工确认主机可用时可置 DSH_CLIENT_LOAD_ALLOW_UNHEALTHY=1 强制跑；失败仍按
// host-health 收口 NOT-RUN，不会产生假产品红。
// 可用内存按平台口径采集：macOS 的 os.freemem() 只算 free pages（BUG-060），必须读 vm_stat；
// Linux 读 /proc/meminfo 的 MemAvailable。采集失败 → null（classifyHostHealth 判不健康，fail-loud）。
function hostFreeMB() {
  try {
    if (process.platform === 'darwin') {
      return availableMemoryMBFromVmStat(execFileSync('vm_stat', { encoding: 'utf8' }))
    }
    if (process.platform === 'linux') {
      return availableMemoryMBFromMeminfo(readFileSync('/proc/meminfo', 'utf8'))
    }
  } catch {
    return null
  }
  return Math.round(freemem() / 1024 / 1024)
}

{
  const startupHost = { load1: Number(loadavg()[0].toFixed(2)), freeMB: hostFreeMB(), cpuCount: cpus().length }
  const startupHealth = classifyHostHealth(startupHost)
  const allowUnhealthy = process.env.DSH_CLIENT_LOAD_ALLOW_UNHEALTHY === '1'
  if (startupHealth.unhealthy && !allowUnhealthy) {
    console.error(`client-load.entry: NOT-RUN — 主机不健康（load ${startupHost.load1} / free ${startupHost.freeMB}MB / ${startupHost.cpuCount} CPU：${startupHealth.reasons.join('；')}）——先释放主机再跑；未跑 ≠ 通过\n${HOST_HEALTH_HINT}`)
    try {
      const latest = join(ROOT, 'runtime', 'smoke-workspace', 'client-load-latest.json')
      mkdirSync(dirname(latest), { recursive: true })
      writeFileSync(latest, JSON.stringify({ at: new Date().toISOString(), status: 'NOT-RUN', dir: null, failures: [], skipped: [], host: { ...startupHost, ...startupHealth } }, null, 2))
    } catch { /* 指针写失败不改变判据 */ }
    process.exit(2)
  }
  if (startupHealth.unhealthy && allowUnhealthy) {
    console.error(`client-load.entry: WARN — 主机不健康（load ${startupHost.load1} / free ${startupHost.freeMB}MB / ${startupHost.cpuCount} CPU：${startupHealth.reasons.join('；')}）；DSH_CLIENT_LOAD_ALLOW_UNHEALTHY=1 强制跑，失败时仍按 host-health 收口 NOT-RUN`)
  }
}

if (!acquireRunLock({
  lockDir: LOCK_DIR,
  onBusy: (pid) => {
    console.error(pid === null
      ? `client-load.entry: 无法接管陈旧锁 ${LOCK_DIR}——人工确认后删除再跑（未跑 ≠ 通过）`
      : `client-load.entry: 另一个实例在跑（pid ${pid}；锁 ${LOCK_DIR}）——共享 3109，等它结束再跑（未跑 ≠ 通过）`)
    process.exit(2)
  },
})) process.exit(2)
process.on('exit', () => releaseRunLock(LOCK_DIR))
let child
let token
try {
  const booted = await bootOnFreePort({
    explicitPort: EXPLICIT_PORT, pick: pickFreePort, boot,
    onRetry: ({ port, attempt, attempts }) => console.error(`client-load.entry: 端口 ${port} 被抢占，重选（${attempt}/${attempts}）`),
  })
  PORT = booted.port
  ;({ child, token } = booted.value)
} catch (error) {
  releaseRunLock(LOCK_DIR)
  throw error
}
let page
let browser = null
let consoleErrors = []
// HTTP 4xx/5xx 与请求失败带 URL/状态（D6-3）：console 的 "Failed to load resource: 404"
// 不带资源名，25 条同形错无法归因到插件还是上游静态资源。
let httpFailures = []
const noteHttpFailure = (entry) => {
  const key = `${entry.status} ${entry.url}`
  if (httpFailures.some((x) => `${x.status} ${x.url}` === key)) return
  if (httpFailures.length < 50) httpFailures.push(entry)
}
let artifactsSaved = null
let lastHostHealth = null
// 失败现场（审计 P0-4）：截图 + DOM + console + meta。agent 的"看见页面"最小证据；
// 成功不写，失败/异常写 timestamped 目录，路径打印到 stderr。
// 最新结果指针（2026-11-03 G-21）：失败现场目录按时间戳保留，但"最近一次到底是红是绿"
// 不能靠 ls -t 猜（旧红目录会一直在）。PASS 也落一份轻量 meta（不存截图，省磁盘）。
const LATEST = join(ROOT, 'runtime', 'smoke-workspace', 'client-load-latest.json')
const writeLatest = (status, dir = null) => {
  try {
    mkdirSync(dirname(LATEST), { recursive: true })
    writeFileSync(LATEST, JSON.stringify({
      at: new Date().toISOString(), status, dir,
      failures: failures.slice(0, 8), skipped: skipped.slice(0, 8),
    }, null, 2))
  } catch { /* 指针写失败不改变判据 */ }
}

const saveArtifacts = async (reason, extra = {}) => {
  if (page === null || page === undefined || artifactsSaved !== null) return artifactsSaved
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const dir = join(ROOT, 'runtime', 'smoke-workspace', `client-load-${stamp}`)
  try {
    mkdirSync(dir, { recursive: true })
    await page.screenshot({ path: join(dir, 'page.png'), fullPage: true }).catch(() => {})
    writeFileSync(join(dir, 'page.html'), await page.content().catch(() => ''))
    writeFileSync(join(dir, 'console.txt'), consoleErrors.join('\n'))
    // 断连计数（2026-10-28 Phase B）：一次红的归因常常卡在"这是产品红还是流抖动的红"。
    // 把浏览器侧的断连信号单独计数，agent 打开现场就能先分流（不改变任何判据）。
    const disconnects = consoleErrors.filter((t) => /WebSocket closed|Remote stream|net::ERR_NETWORK_IO_SUSPENDED/.test(t)).length
    // 主机快照（2026-10-28 归因）：一条红是"产品缺陷"还是"这台机器此刻不健康"，看现场就知道——
    // 实测过一次 load 32 / swap 99% 时 web 进程被 OOM 掉，报出来却是断言红。
    const host = { load1: Number(loadavg()[0].toFixed(2)), freeMB: hostFreeMB(), cpuCount: cpus().length }
    const health = classifyHostHealth(host)
    lastHostHealth = { ...host, ...health }
    writeFileSync(join(dir, 'meta.json'), JSON.stringify({
      reason, at: new Date().toISOString(), failures, skipped,
      // 归因切片（D6-2/3）：失败时的页面地址、最后一个断言、绑定会话/run、HTTP 失败清单。
      url: page.url(),
      lastStep,
      boundSession: boundSession?.sessionId ?? null,
      boundSlug: boundSession?.slug ?? null,
      httpFailures,
      extra, consoleErrors, disconnects, host: lastHostHealth,
    }, null, 2))
    artifactsSaved = dir
    writeLatest('FAIL', dir)
    console.error(`client-load.entry: 失败现场 ${dir}（page.png / page.html / console.txt / meta.json；`
      + `浏览器断连 ${disconnects} 次、主机 load ${host.load1} / free ${host.freeMB}MB、HTTP 失败 ${httpFailures.length} 条；`
      + `主机健康=${health.unhealthy ? `NO（${health.reasons.join('；')}）` : 'yes'}）`)
    return dir
  } catch (error) {
    console.error(`client-load.entry: 现场保存失败：${error.message}`)
    return null
  }
}

// ══ 文件级共享 helper（2026-10-21 相位化：原闭包在 try 内、缩深 7-8 层，提为文件级——
//    相位函数与 client-load-config.support.mjs 的 pass-4 共用；page 按 Playwright 鸭子类型传参）══

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/** 角色选择器：点开 seat 标签，读全部 preset 名，断言四个研究角色连续相邻 + Method Editor（D37）在场
 *  （W3-5 / BUG-292/295；C 渲染面归 snapshot C，不在此逐角色重开）。
 *  只对「首次点开零 preset」重试一次；拿到名字后的数量/连续性断言不重试。 */
async function assertRolePicker(page) {
  const readNames = async () => {
    const seat = page.locator('[class*="seatLabel"]').first()
    if (!(await seat.isVisible({ timeout: 20_000 }).catch(() => false))) return null
    await seat.click({ timeout: 8_000 }).catch(() => {})
    await wait(2_500)
    const names = await page.locator('[role="menuitem"], [role="option"], li').allInnerTexts()
      .then((all) => all.map((s) => s.split('\n')[0].trim()).filter((s) => s !== ''))
    await page.keyboard.press('Escape').catch(() => {})
    await wait(800)
    return names
  }
  let names = await readNames()
  if (names === null || names.length === 0) { await wait(3_000); names = await readNames() }
  if (names === null) return { ok: false, detail: '角色 seat 标签缺席（首屏未挂载）' }
  if (names.length === 0) return { ok: false, detail: '角色选择器点开后零 preset（弹层未渲染）' }
  const issues = rolePickerIssues(names)
  return { ok: issues.length === 0, detail: `${issues.join('；') || '四角色连续 + Method Editor'}；序列=[${names.join(' | ')}]` }
}
// 侧栏会话定位全套（clickRowByText / openSessionById / expandGroup / 候选分组名）=
// lib/web-ui-nav.mjs **唯一正本**（data-row-key 主锚，2026-10-21 收拢——本件原私有
// clickRowByText / openSessionByRowKey 与 hitl-answer  /  cdp-probe /
// client-hitl.entry 的私有版全部退役改调 lib；收拢裁决与实红家谱见 lib 头注）。
// 页面就绪序列（reload → New Session 首屏字样 → 稳定窗）——收口本文件六处同形重复；
// settleMs 逐调用点保持原值（各处的稳定窗是实测调的，不统一）。
// seed 模式追加一步：关掉干净 home 首启的**凭据 onboarding 模态**（见 dismissCredentialOnboarding）。
async function awaitAppReady(page, settleMs) {
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => /New Session|新会话/.test(document.body?.innerText ?? ''), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
  await wait(settleMs)
  if (seed !== null) await dismissCredentialOnboarding(page)
}
// 干净 home 首启的凭据 onboarding（vendor `ui-settings-account` 的 `AccountOnboarding` /
// `SignInDialog`：Get started / Add API Key / Sign in）。**为什么 seed 模式必须关**（2026-11-03
// 实测）：无模型凭据文件的 home 首屏必现该 `[role=dialog]`，它盖住主视图；行键的
// `.click()` 被遮罩拦截（Playwright actionability 超时），旧 openSessionById 把异常吞掉后仍
// 返回 found:true——主视图停在空会话，marker 全部未命中（就是 backlog 里"active=probe /
// bound=seed"的那个未决点）。dev home 有凭据 → 该模态不出现，故本函数只在 seed 分支调用。
// 关不掉 = 后续点击必被挡（不静默：打一行错误，断言会红在具体步骤上）。
let seedOnboardingNoted = false
async function dismissCredentialOnboarding(page, { appearMs = seedOnboardingNoted ? 4_000 : 15_000 } = {}) {
  const findDialog = async () => {
    const dialogs = page.locator('[role="dialog"]')
    const count = await dialogs.count().catch(() => 0)
    for (let i = 0; i < count; i++) {
      const dialog = dialogs.nth(i)
      const text = (await dialog.textContent().catch(() => '')) ?? ''
      if (/Get started|Add API Key|Sign in to your DeepSeek account|开始使用|开始设置|添加 API Key|登录 DeepSeek/.test(text)) return dialog
    }
    return null
  }
  let dialog = null
  for (let waited = 0; waited < appearMs; waited += 250) {
    dialog = await findDialog()
    if (dialog !== null) break
    await page.waitForTimeout(250)
  }
  if (dialog === null) return 'absent'
  for (const name of ['Close', '关闭']) {
    const close = dialog.getByRole('button', { name }).first()
    if (await close.isVisible().catch(() => false)) {
      await close.click({ force: true, timeout: 5_000 }).catch(() => {})
      break
    }
  }
  if (await findDialog() !== null) await page.keyboard.press('Escape').catch(() => {})
  for (let waited = 0; waited < 10_000; waited += 250) {
    if (await findDialog() === null) {
      if (!seedOnboardingNoted) {
        seedOnboardingNoted = true
        console.log('  note  seed home：凭据 onboarding 模态已关闭（干净机器首启态；dev home 有凭据时不出现）')
      }
      return 'dismissed'
    }
    await page.waitForTimeout(250)
  }
  console.error('client-load: seed 凭据 onboarding 模态关不掉——后续行键点击会被遮罩拦截')
  return 'stuck'
}
// 「研究配置」guide 胶囊打开序列：先试已停靠芯片（展开右栏后直接在场），不在则走 dock
// 「New tab」开 guide 页再试——两条路都试（company 配方核心）。时序参数逐调用点保持
// 原值（探测窗/重试窗/点击后稳定窗是各上下文实测调的，不统一）；返回 ok = 胶囊已点开。
async function openGuideCapsule(page, probeMs, retryMs, afterClickMs, pattern = TAB_TEXT.config) {
  const expand = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i })
  if (await expand.count() > 0) await expand.first().click({ timeout: 8_000 }).catch(() => {})
  await wait(1_500)
  let cap = page.getByRole('button', { name: pattern }).first()
  let ok = await cap.isVisible({ timeout: probeMs }).catch(() => false)
  if (!ok) {
    const addTab = page.getByRole('button', { name: /New tab|新标签页/i }).first()
    if (await addTab.count() > 0) {
      await addTab.click({ timeout: 5_000 }).catch(() => {})
      await wait(2_000)
      cap = page.getByRole('button', { name: pattern }).first()
      ok = await cap.isVisible({ timeout: retryMs }).catch(() => false)
    }
  }
  if (ok) {
    await cap.click({ timeout: 5_000 }).catch(() => {})
    await wait(afterClickMs)
  }
  return ok
}

async function openPane(page) {
  const expand = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i })
  if (await expand.count() > 0) await expand.first().click({ timeout: 8_000 }).catch(() => {})
  await wait(1_500)
  const capsule = page.getByRole('button', { name: TAB_TEXT.status }).first()
  const ok = await capsule.isVisible({ timeout: 12_000 }).catch(() => false)
  if (ok) { await capsule.click({ timeout: 5_000 }).catch(() => {}); await wait(4_000) }
  return ok
}
const paneTextOf = (page) => page.evaluate(() => document.body?.innerText ?? '')
// 页签正文起点：标题随 locale 变（中/英），正文内容不变。
const segFrom = (text, key) => { const i = tabTitleIndex(text, key); return text.slice(i < 0 ? 0 : i) }
// 当前主视图选中的会话行键（`aria-selected=true`）——行键是 sessionId 的权威投影；
// 标题/内容可能因同名会话而骗过断言（2026-10-21 实红：绑定 d47b… 无团队，页面停在 1392… 团队会话）。
const activeSessionRowKey = (page) => page.evaluate(() =>
  document.querySelector('[data-row-key^="session:"][aria-selected="true"]')?.getAttribute('data-row-key') ?? null)
// 弹窗内容读 textContent（不看滚动位置）：详情正文内滚后，innerText 只含可视区文本——
// 用它断言"块在场"会随滚动位置假红（2026-10-18 实测缺陷修复的配套）。
const dialogTextOf = (page) => page.locator('[role="dialog"]').first().textContent().catch(() => '')

// ══ 相位函数（定义序 = 执行序；共享状态 = 模块级 boundSession/unboundSession/page）══

/** setup：造渐进面断言的前提——注册研究工作区 + workspaceId 形态建探针会话（bundle 在该
 *  工作区根内）+ 真浏览器就位 + 装配断言①-④ + 探针会话改名。返回 { base, cookie }。 */
async function setupProbeSession() {
  const base = `http://127.0.0.1:${PORT}`
  const cookie = await authenticate(base, token)
  const ws = await rpc(base, cookie, 'workspace/create', { request: { path: workspacePath } })
  const workspaceId = ws?.workspace?.workspaceId ?? ws?.workspaceId
  step(typeof workspaceId === 'string', '研究工作区已注册（workspace/create 幂等）', String(workspaceId).slice(0, 8))
  const created = await rpc(base, cookie, 'session/create', { request: { workspaceId, agentPreset: 'lead' } })
  const probeSessionId = created?.sessionId ?? created?.id
  step(typeof probeSessionId === 'string', '探针会话已建在 research-workspace（workspaceId 形态）', String(probeSessionId).slice(8, 16))

  const chromium = await loadChromium(ROOT)
  browser = await launchChromium(chromium)
  // 浏览器 locale 显式钉 zh-CN（SMOKE_LOCALE）：产品文案随 locale，本冒烟的中文正文断言与
  // 金标准按产品中文口径；宿主 chrome（Open right sidebar / New tab）同步做双语定位，
  // 不依赖 Playwright 默认 en-US。
  page = await browser.newPage({ locale: SMOKE_LOCALE })
  consoleErrors = []
  const pageErrors = []
  httpFailures = []
  const urls = []
  page.on('pageerror', (err) => { pageErrors.push(String(err)) })
  page.on('response', (r) => {
    urls.push(r.url())
    if (r.status() >= 400) noteHttpFailure({ status: r.status(), url: r.url(), step: lastStep })
  })
  page.on('requestfailed', (req) => {
    noteHttpFailure({ status: 'failed', url: req.url(), error: req.failure()?.errorText ?? null, step: lastStep })
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text())
  })
  await page.goto(`http://127.0.0.1:${PORT}/?token=${token}`, { waitUntil: 'domcontentloaded' })

  // ① 先等 app 真渲染（首屏字样在场——此前 bodyText 抓太早，横幅晚于断言出现造成假绿，实测踩过），
  //    再断言零插件挂载失败横幅（apply 抛错会把 UI 砖在 BootPage）。
  await page.waitForFunction(() => /New Session|新会话/.test(document.body?.innerText ?? ''), null, { timeout: RENDER_TIMEOUT_MS }).catch(() => {})
  const bodyText = await page.evaluate(() => document.body?.innerText ?? '')
  step(!bodyText.includes('Failed to load plugins'), '页面无 "Failed to load plugins" 横幅')
  step(pageErrors.length === 0, '页面无未捕获 pageerror', pageErrors.slice(0, 2).join(' | ').slice(0, 200))

  // ② console 无 loader entry 失败
  await sleep(2_000)
  const loaderFailures = consoleErrors.filter((t) => t.includes('failed to apply loader entry'))
  step(loaderFailures.length === 0, 'console 无 "failed to apply loader entry"', loaderFailures.slice(0, 2).join(' | ').slice(0, 200))
  // ②b console 非资源文案的错误（React/运行时）也不许绿；资源 404 的文本单独由 HTTP 门判。
  const nonResourceConsole = consoleErrors.filter((t) => !t.includes('failed to apply loader entry') && !t.startsWith('Failed to load resource:'))
  step(nonResourceConsole.length === 0, 'console 无 loader/资源文案之外的错误', nonResourceConsole.slice(0, 2).join(' | ').slice(0, 200))
  // ②c HTTP 失败：seed 的 changes.summary 404 是已知缺省投影；其余 4xx/5xx/requestfailed 都红。
  const unexpectedHttp = httpFailures.filter((f) => !(seed !== null && f.status === 404 && String(f.url).includes('/api/changes.summary?')))
  step(unexpectedHttp.length === 0, 'HTTP 失败仅 seed 的 changes.summary 404（其余 = 红）', unexpectedHttp.slice(0, 3).map((f) => `${f.status} ${f.url}`).join(' | ').slice(0, 240))

  // ③ 模块表证据（Stage 1）：/plugins/ 批次请求必须包含本包 client bundle 且 200——
  //    证明 host 侧 client-modules 把我们的行编进了 boot 图、浏览器真的取到了模块。
  //    （页签经 dock「New tab → guide 条目」显形的 UI 流 = Stage 2 B-min 的断言面；
  //    本阶段探针结论留档：New tab 控件 = button[aria-label] 在 dock 区、guide 为
  //    sidebar.right.pane.tab 的 GUIDE_ID 槽体——见 RFC 实施记录。）
  const batchHit = urls.find((u) => u.includes('/plugins/??') && u.includes('dsh-deep-research-pack/client.js'))
  step(batchHit !== undefined, '/plugins/ 批次包含 dsh-deep-research-pack/client.js（模块表收录 + 浏览器取到）')

  // ④ B-min 真渲染流（company runCockpitFlow 配方 + 0.1.7 两处适配，实测打通）：
  //    a) 关测试须知模态（Continue——它的全屏 _mask_ 盖住一切控件，不关则后续点击全超时）；
  //    b) 打开既有会话（journal 有真数据；行文本被隐藏的同名 actions 菜单抢匹配——迭代取
  //       可见者，actionability 被拦则 force 落点）；
  //    c) 展开右栏（收起时叫 Open right sidebar；company 同款）；
  //    d) 点「研究状态」guide 胶囊（展开后直接在场，无需 New tab——company 配方核心；
  //       0.1.7 的 New tab 控件在折叠列内永远 visibility:hidden，不走它）；
  //    e) 页签体渲染 journal 流且 snapshot 历史 ≥1 事件。
  // 遮罩关闭正本 = web-ui-nav.dismissPreviewNotice（选择器策略与 cdp-probe 共用同一份常量）。
  // 'stuck' **必须红**（2026-10-27 教训：JS 派发点击绕过 hit-testing，遮罩在时后续断言照样过；
  // 2026-11-03 实测旧文案"只记提示"正是假绿的来源）。重试一次，仍可见才算 stuck。
  let overlay = await dismissPreviewNotice(page)
  if (overlay === 'stuck') { await wait(1_200); overlay = await dismissPreviewNotice(page) }
  step(overlay !== 'stuck', '首屏 Preview Notice 可关闭（人打开 URL 不撞遮罩）', `overlay=${overlay}`)
  await wait(1_500)
  // seed 模式：干净 home 的凭据 onboarding 模态（dev home 有凭据 → 不出现）。关在**第一次行键
  // 点击之前**——它盖住主视图，不关则点击全部被遮罩拦截（2026-11-03 seed spike 实红根因）。
  if (seed !== null) await dismissCredentialOnboarding(page)

  // ── 探针会话改名（两遍断言的前置：探针会话=research-workspace，验渐进面真数据；
  //    既有会话验活动流）──
  const PROBE_TITLE = '渐进面探针会话'
  await rpc(base, cookie, 'session/rename', { request: { sessionId: probeSessionId, title: PROBE_TITLE } })
  return { base, cookie }
}

/** pass-1：绑定会话（磁盘侧定位——渐进面真数据 = 本会话自己的 bundle，磁盘认证对账）。 */
async function pass1BoundFacePhase() {
  await awaitAppReady(page, 6_000)
  // W3-5：角色 picker 断言从 e2e-021rc2 迁入；先回首屏（New Session）再点 seat。
  const newSession = page.getByText(/New Session|新会话/).first()
  if (await newSession.isVisible({ timeout: 2_000 }).catch(() => false)) await newSession.click({ timeout: 5_000 }).catch(() => {})
  await wait(1_000)
  const rolePicker = await assertRolePicker(page)
  step(rolePicker.ok, '角色选择器：四个研究 preset 连续相邻 + Method Editor', rolePicker.detail)
  const boundOk = boundSession !== null && expectedFace !== null
  step(boundOk, '磁盘侧找到绑定 run 的带历史会话（渐进面真数据源）', boundOk ? `「${boundSession.title}」→ drt_${boundSession.slug}` : '缺——先跑一场 run（run 通道现用 workspaceId 形态建会话）')
  if (boundOk) {
    const nav = await openSessionById(page, boundSession.sessionId, boundSession.title)
    // 点击后复核（2026-11-03）：openSessionById 现在把"点了行但主视图没切"如实报成 opened:false
    // （旧实现吞掉遮罩拦截的 click 异常仍返回 found:true，断言按错会话判）。进行判定用它，
    // 失败原因（mask 拦截 / 未选中）直接进 step info，现场不再只剩 marker 未命中。
    const opened = nav.found === true && nav.opened !== false
    const openNote = nav.opened === false ? `未切换：${nav.reason ?? nav.via}` : ''
    if (!opened) console.error(`client-load: 行键点击后主视图未切换（${nav.reason ?? 'unknown'}；via=${nav.via}）`)
    // marker 来自 journal 的**原始 Markdown**（可能含链接/反引号），页面上是渲染后的文本——
    // 两侧都剥掉记号再比（2026-10-20 实测：原文 `[final.md](drt_…)` 在 UI 里只剩 `final.md`）。
    const normalizeText = (text) => text.replace(/[\s[\]()*`#>_]/g, '')
    const markerNeedle = boundSession.marker === null ? null : normalizeText(boundSession.marker).slice(0, 12)
    const paneHasMarker = async () => markerNeedle === null || normalizeText(await paneTextOf(page)).includes(markerNeedle)
    // 会话体渲染是**渐进**的（先到 header/tail，再水化中间消息）：干净 home 首次打开 507 事件
    // 的会话时，3s 读点常见"会话已切、末条 assistant 正文还没渲染"（2026-11-03 seed 实测：
    // 4s 未见 marker、12s 在场）。dev home 维持原 3s 读点；seed 放大到有界 20s 并等显式状态
    // （marker 在场）——不是放宽判据：耗尽仍不命中照红。
    let onTarget = opened && (await paneHasMarker())
    const markerBudgetMs = seed === null ? 3_000 : 20_000
    for (let waited = 0; !onTarget && waited < markerBudgetMs; waited += 1_000) {
      await wait(1_000)
      onTarget = opened && (await paneHasMarker())
    }
    step(opened && onTarget, '绑定会话在侧栏可开且主视图已切换（行键 + 身份 marker）',
      onTarget ? `marker=${JSON.stringify(markerNeedle)}`
        : `${openNote === '' ? '' : `${openNote}；`}marker 未命中：${JSON.stringify(markerNeedle)}`)
    if (opened) {
      await wait(4_000)
      const startCardCountOnActive = await page.locator('[data-testid="deep-research-start"]').count().catch(() => -1)
      step(startCardCountOnActive === 0, '已启动/历史会话不渲染首屏 StartCard（互补案例）', `count=${startCardCountOnActive}`)
      const capOk = await openPane(page)
      step(capOk, '「研究状态」guide 胶囊在场（tab 类型注册成功 + 右栏展开）')
      if (capOk) {
        await wait(6_000)
        const faceMarker = await page.evaluate(() => document.querySelector('[data-research-face]')?.getAttribute('data-research-face') ?? '')
        step(faceMarker === 'bound', '状态页数据面 marker = bound（正向绑定证据）', `marker=${faceMarker}`)
        const paneText = await paneTextOf(page)
        let seg = segFrom(paneText, 'status')
        // UI/盘侧时点竞态收口（2026-10-11 首验两红）：①UI bundle 面有 30s 刷新周期（slug
        // 变化即扫 + 定时），盘侧文件现扫可领先 UI 一拍；②lead journal 快照取自 boot 前，
        // 挂起/锚点期望拿旧态对 UI 实时态会假红（实测：快照 HITL2 挂起 vs UI 停靠点已过 2）。
        // 处置 = 两侧都现扫（journal 重读 + 文件现扫），不一致跨刷新周期复核一次，仍不一致
        // 才判红；后续断言用复核后的快照对。
        // ⑤ 行按**元素**读（整段文本会被聊天里的"已交付"污染——2026-10-20 实测假绿：
        // UI 明明"未绑定"、断言却因聊天正文里出现过"已交付"而判过）。
        const faceRowText = () => page.evaluate(() => {
          const span = [...document.querySelectorAll('span')].find((n) => /^证据 \d+ 份$/.test((n.textContent ?? '').trim()))
          return span?.parentElement?.innerText ?? ''
        })
        const parseUiFace = (segText, rowText) => ({
          evidence: Number((rowText.match(/证据 (\d+) 份/) ?? segText.match(/证据 (\d+) 份/) ?? [])[1] ?? Number.NaN),
          delivered: /已交付/.test(rowText),
          passed: Number((segText.match(/停靠点已过 (\d+) 个/) ?? [])[1] ?? Number.NaN),
        })
        let faceNow = null
        const diskSideNow = () => {
          const { readable, events } = readSessionEvents(boundSession.logPath)
          if (readable && events.length > 0) {
            boundSession = { ...boundSession, events, tailAskPending: foldHitlPending(events).pending }
          }
          faceNow = fileFaceOf(boundSession.slug) ?? expectedFace
          // 交付态 = present 见证（窗口内事件优先）+ 持久回执兜底（D51）：窗口可能不含旧 present，
          // delivered.json 是 ops 写的持久事实——UI 与期望值必须同源，否则锚点/摘要两侧分叉。
          const windowed = clientHistoryWindowOf(boundSession.events)
          const receipt = existsSync(join(faceNow.base ?? '', 'delivered.json'))
            ? JSON.parse(readFileSync(join(faceNow.base, 'delivered.json'), 'utf8'))
            : null
          const delivery = latestFinalDelivery(windowed) ?? deliveryFromReceipt(receipt, boundSession.slug)
          const delivered = delivery !== null
          // 锚点也按**客户端窗口**折（UI 的 journalEvents = 开场快照那一窗；全量 log 会假红）
          const anchors = deriveAnchors(windowed, { question: faceNow.hasQuestion, delivered })
          return {
            evidence: faceNow.evidenceCount, delivered, delivery,
            deliveredFile: faceNow.delivered, base: faceNow.base,
            passed: anchors.filter((a) => a.state === 'passed').length, anchors,
          }
        }
        let diskSide = diskSideNow()
        let uiFace = parseUiFace(seg, await faceRowText())
        // 不一致即再水化复核（有界两轮）：仅等待不够——被跟会话若在**别的 host** 上活跃推进
        // （run 通道 3083 起飞、本 smoke 自起 web 是被动跟读者），被动侧日志尾部追平可超过
        // 30s 刷新周期（2026-10-11 首验实测：HITL2 ask 落盘后 smoke 浏览器仍渲染旧尾部）；
        // reload 强制重 follow → host 重读 journal 发新快照。仍不一致才判红。
        for (let attempt = 0; attempt < 2
          && (uiFace.evidence !== diskSide.evidence || uiFace.delivered !== diskSide.delivered || uiFace.passed !== diskSide.passed); attempt++) {
          await wait(20_000)
          await awaitAppReady(page, 4_000)
          if (!(await clickRowByText(page, boundSession.title))) break
          await wait(4_000)
          if (!(await openPane(page))) break
          await wait(6_000)
          const paneAgain = await paneTextOf(page)
          seg = segFrom(paneAgain, 'status')
          uiFace = parseUiFace(seg, await faceRowText())
          diskSide = diskSideNow()
        }
        // 渐进面硬断言（会话绑定 + D28 三操作桶：证据计数/交付态/问题行与磁盘真值对账）
        // 摘要块就绪谓词（BUG-033，2026-10-17）：芯片（✅ 已交付 / 证据计数）与业务摘要块**不在同一帧**可用——
        // 摘要块滞后时落读会假红（合成水化延迟实测：读点命中 0/3、+1.5s 仍 0/3、+3.0s 才 3/3，而芯片
        // UI-✅/UI-face.delivered 一开始就在场）。处置 = **等显式状态**：有界轮询到摘要块（🎯 行）在场再判，
        // 并在块就绪后刷新**同一快照**（seg/uiFace）供后续断言使用。理由 = 浏览器渲染边界（checks/AGENTS
        // 的重试白名单）。⚠ 不是掩盖产品错态：产品侧数百 ms–数秒内自愈，等的是"自愈后的稳定态"；
        // 若摘要块**始终**不渲染，本等待耗尽后断言照红（有界 20×1s）。
        const heroReady = async () => (await page.locator('[data-testid="research-focus-hero"]').count().catch(() => 0)) > 0
        for (let i = 0; i < 20 && !(await heroReady()); i++) {
          await wait(1_000)
          const t = await paneTextOf(page)
          seg = segFrom(t, 'status')
          uiFace = parseUiFace(seg, await faceRowText())
        }
        await wait(300) // 摘要块在场后再让一帧（避免读到"块在、行未满"的边界帧）
        {
          const t = await paneTextOf(page)
          const settled = segFrom(t, 'status')
          if (await heroReady()) { seg = settled; uiFace = parseUiFace(seg, await faceRowText()) }
        }
        const focusPhase = await page.locator('[data-testid="research-focus-hero"]').first().getAttribute('data-focus-phase').catch(() => null)
        step(focusPhase !== null && focusPhase !== '', '阶段自适应态势焦点卡（Focus Hero）在场', `phase=${focusPhase ?? '缺席'}`)
        const rowMarkPhase = await page.locator('[data-research-row-phase]').first().getAttribute('data-research-row-phase').catch(() => null)
        step(rowMarkPhase !== null && rowMarkPhase !== '', '左栏会话行 Host researchRun 投影状态标在场（sidebar.session.row.leading）', `rowPhase=${rowMarkPhase ?? '缺席'}`)
        const stepsOk = ['立项', '组队', '侦察', '挖掘', '综合', '审查', '交付'].every((x) => seg.includes(x))
        step(stepsOk, '步骤条真数据（流程轨道七步 = 定义流程——本会话绑定的 bundle）')
        // 顶栏研究进度胶囊（M5：`conversation.session.header.actions`）在场且非空
        const headerPill = page.locator('[data-testid="research-header-pill"]').first()
        const headerPillVisible = await headerPill.isVisible().catch(() => false)
        const headerPillText = headerPillVisible ? (await headerPill.innerText().catch(() => '')).replace(/\s+/g, ' ').trim() : ''
        step(headerPillVisible && headerPillText !== '', '顶栏研究进度胶囊在场（session.header.actions）', headerPillText || '缺席')
        // 步态语法回归（2026-09-28 trial 实测反馈；M3 改为 StateDot + CSS Modules + 语义属性）：
        // StateDot 与语义 data-step-* 属性同态；current 唯一；done 颜色与 pending 可分；重入点虚线描边。
        const rail = await page.evaluate((lbls) => {
          const pills = [...document.querySelectorAll('[data-step-key]')]
          const cur = pills.filter((n) => n.getAttribute('data-step-state') === 'current')
          const pendingPill = pills.find((n) => n.getAttribute('data-step-state') === 'pending')
          const pendingColor = pendingPill === undefined ? null : getComputedStyle(pendingPill).color
          const doneDotAndColor = (lbl) => pills.some((n) => {
            if (n.getAttribute('data-step-state') !== 'done') return false
            const clone = n.cloneNode(true)
            clone.querySelectorAll('[aria-hidden="true"]').forEach((el) => el.remove())
            const text = (clone.textContent ?? '').replace(/\s+/g, ' ').trim()
            if (text !== lbl) return false
            const hasDot = n.querySelector('svg') !== null || n.querySelector('[data-state]') !== null
            const color = getComputedStyle(n).color
            return hasDot && (pendingColor === null || color !== pendingColor)
          })
          const ev = pills.find((n) => n.getAttribute('data-step-key') === 'evidence')
          return {
            cur: cur.length,
            greens: lbls.filter(doneDotAndColor),
            reentry: ev === undefined ? null : getComputedStyle(ev).outlineStyle,
          }
        }, ['立项', '组队', '侦察', '挖掘', '综合', '审查'])
        step(rail.cur === 1, '轨道 current 唯一（StateDot + data-step-state="current" 恰一枚）', `current ×${rail.cur}`)
        // done 期望 = 盘侧 deriveSteps 真值（BUG-001 轮修正：绑到的会话不一定是已交付 run，
        // 在飞 bundle 只做了一部分步骤——期望随磁盘走，不再隐含"六步全绿"）
        const expectedDone = faceNow.steps.filter((s) => s.state === 'done').length
        step(rail.greens.length === expectedDone, '轨道 done = 盘侧步态真值（✓ 绿字步数与 deriveSteps 对账）', `绿字 ${rail.greens.length} / 盘侧期望 ${expectedDone}：${rail.greens.join('、') || '无'}`)
        // 重入点描边与 ↻ 回边 = 交付审阅锚非 upcoming 的轨道面（BUG-003 合流：盘侧直调
        // deriveAnchors 与 UI 同一函数——mid-flow HITL1/契约外挂起不亮回边，HITL2 挂起亮）。
        const diskAnchors = diskSide.anchors
        const loopExpected = diskAnchors[1] !== undefined && diskAnchors[1].state !== 'upcoming'
        step(loopExpected ? rail.reentry === 'dashed' : (rail.reentry === null || rail.reentry === 'none'),
          '重入点描边（回边落点 = 挖掘；交付审阅非 upcoming 才扫边）', `outline=${rail.reentry ?? '无'}（loopOn=${loopExpected}）`)
        step(Number.isInteger(uiFace.evidence) && uiFace.evidence === faceNow.evidenceCount,
          '证据计数 = 磁盘真值（会话绑定 + 根/archive 两位置）', `UI ${uiFace.evidence} / 磁盘 ${faceNow.evidenceCount}`)
        const delivOk = uiFace.delivered === diskSide.delivered
        step(delivOk, '交付态 = present 见证（门②）而非 final.md 在场',
          diskSide.delivered ? `present → ✅ 已交付 · 读终稿（${diskSide.delivery.path}）`
            : `无 present → 只显示承诺行（final.md 在场=${diskSide.deliveredFile}）`)
        // 已交付态：焦点卡提供主 CTA「打开终稿」，三种改法统一收口在终稿页尾（状态页不再重复渲染）
        if (diskSide.delivered) {
          const heroOpenFinal = await page.locator('[data-testid="status-hero-open-final"]').first().isVisible().catch(() => false)
          const dupTriageCount = await page.locator('[data-research-face]').getByText(/还不满意？三种改法|Not satisfied\? Three ways to change it/).count().catch(() => 0)
          step(heroOpenFinal && dupTriageCount === 0,
            '已交付焦点卡主 CTA「读终稿」在场且状态页不再重复渲染三种改法（统一收口在终稿页尾）',
            `heroBtn=${heroOpenFinal} dupTriage=${dupTriageCount}`)
        }
        // 锚点入轨断言（RFC cockpit-flow-face）：轨道渲染 + 诚实线计数与盘侧文件事实对账
        const railOk = seg.includes('◆立项确认') && seg.includes('◆交付审阅')
        step(railOk, '流程轨道渲染（◆立项确认 + ◆交付审阅在场）')
        // ↻ 回边盘侧真值（BUG-003 合流）：默认折叠为克制触发行，展开后含 NODES 三分图例
        const rerunDetails = page.locator('[data-testid="track-rerun-legend"]').first()
        const rerunDetailsVisible = await rerunDetails.isVisible().catch(() => false)
        let rerunExpandedText = ''
        if (rerunDetailsVisible) {
          await rerunDetails.locator('summary').click({ timeout: 3_000 }).catch(() => {})
          await wait(150)
          rerunExpandedText = await rerunDetails.innerText().catch(() => '')
        }
        const rerunLabels = ['补研究 = 同 bundle 回挖掘、final/ vN+1', '表述修订 = 原位改、版本不变', '结构性重构 = 另起新 bundle']
        const rerunLabelsVisible = rerunLabels.every((label) => rerunExpandedText.includes(label))
        step(loopExpected === rerunDetailsVisible && (!loopExpected || (rerunExpandedText.includes('↻ rerun 图例（非执行记录）') && rerunLabelsVisible)),
          '↻ rerun 三分图例 = NODES 合同（默认收起零噪音，展开即见三分口径）',
          `loopOn=${loopExpected} visible=${rerunDetailsVisible} labelsVisible=${rerunLabelsVisible}（anchor-2=${String(diskAnchors[1]?.state)} tailAskPending=${boundSession.tailAskPending}）`)
        if (anchorBound && diskAnchors.some((a) => a.state === 'passed')) {
          // 停靠点诚实线（BUG-003 同族收口）：passed 计数 = diskAnchors（lib 同一函数）——
          // pending 覆盖 passed 的 re-open 语义（BUG-002）在此与 UI 天然一致；旧
          // hasQuestion+delivered 镜像不知道 re-open，是本族最后一块手抄镜像。
          const expectedPassed = diskAnchors.filter((a) => a.state === 'passed').length
          step(seg.includes(`停靠点已过 ${expectedPassed} 个`), '停靠点诚实线 = 盘侧真值（deriveAnchors 合流——passed 文件事实 + pending 覆盖语义同源）', `盘侧 passed=${expectedPassed}`)
        }
        const qOk = expectedFace.firstLine !== null && seg.includes(expectedFace.firstLine.slice(0, 12))
        step(qOk, '研究问题行 = question.md 首行', expectedFace.firstLine?.slice(0, 24) ?? '')
        // ⓪ 业务摘要层真值对账（issue 2026-10-11-executive-research-ux-delivery ③-a）：新摘要层
        // 此前**零浏览器断言**（2026-10-11 实测 client-load.entry 命中 0）。判据 = 盘侧直调
        // brief-fold.deriveBusinessBrief（UI 同一函数）按组件同源输入算期望值，再逐行断言渲染
        // 文本——期望来自磁盘事实而非组件自报，故能咬住"漏行 / 写死文案 / 只渲染部分五问"。
        // 与 UI 同窗：页签折的是 follow 开场快照那一窗，不是全量日志（2026-10-20 实测：
        // 绑到已交付的老会话时，全量 fold 的挂起/交付态与窗内不同 → 业务摘要期望假红）。
        const windowedEvents = clientHistoryWindowOf(boundSession.events)
        const hitlNow = foldHitlPending(windowedEvents)
        const pendingNow = diskAnchors.find((a) => a.state === 'pending')
        const expectedBrief = deriveBusinessBrief({
          kind: 'bound', // 本分支只在绑定会话上跑；未绑定态另有负例断言（③ 的 fail-soft 面）
          hitl: hitlNow.pending
            ? {
                kind: 'pending',
                target: pendingNow === undefined ? 'unknown' : pendingNow.key === 'anchor-1' ? 'hitl1' : pendingNow.key === 'anchor-2' ? 'hitl2' : 'unknown',
                questions: pendingNow?.questions ?? 0,
              }
            : { kind: 'idle' },
          question: faceNow.hasQuestion && faceNow.questionLine !== null
            ? { kind: 'ok', line: faceNow.questionLine }
            : { kind: 'absent' },
          review: faceNow.reviewFail === true
            ? { kind: 'fail' }
            : faceNow.reviewFail === false ? { kind: 'pass' } : { kind: 'absent' },
          currentStage: faceNow.steps.find((s) => s.state === 'current')?.label ?? null,
          findingsPresent: faceNow.steps.find((s) => s.key === 'findings')?.state === 'done',
          // delivered = present 见证（组件同源输入 = lib/final-target 的窗口折叠），不是 final.md
          // 在场——两者在综合完成到交付之间不同，混用会在这段窗口里假红/假绿。
          delivered: diskSide.delivered,
          versions: faceNow.versions,
          lastDecisionKind: null, // 当前数据面未读——组件同款如实缺省，不猜
          openItems: [],
        })
        const briefLines = [
          expectedBrief.stageLine,
          expectedBrief.knownLine,
          expectedBrief.actionLine,
          ...(expectedBrief.unknownLine === null ? [] : [expectedBrief.unknownLine]),
        ]
        const briefMissing = briefLines.filter((line) => !seg.includes(line))
        const goalOk = expectedBrief.goalKnown
          ? faceNow.questionLine !== null && seg.includes(faceNow.questionLine.slice(0, 12))
          : seg.includes('尚未确认')
        step(goalOk && briefMissing.length === 0,
          '业务摘要层 = 盘侧 brief-fold 真值（五问逐行对账）',
          briefMissing.length === 0
            ? `goal=${expectedBrief.goal.slice(0, 16)}… ｜ stage=${expectedBrief.stageLine}`
            : `缺行：${briefMissing.map((l) => l.slice(0, 16)).join(' ｜ ')} ｜ 会话=${boundSession.title} ｜ 期望stage=${expectedBrief.stageLine} ｜ UI=${seg.slice(0, 260).replace(/\s+/g, ' ')}`)
        // 队员动态折叠区（member-activity-stream，2026-10-10）：盘侧 spawn 名 ↔ agentTeam 投影
        // roster 对账（投影 = 队员会话 id 的唯一发现源，通道探明实证）；spawn 在场而区缺席 =
        // 投影或接线异常；绑定会话本身是队员（无 spawn、roster 住 lead）与无团队 → 区不渲染。
        const spawnNames = boundSession.events
          .filter((e) => e?.type === 'tool/call' && e?.data?.name === 'spawn_teammate')
          .map((e) => { try { return JSON.parse(e.data.arguments).name } catch { return null } })
          .filter((n) => typeof n === 'string' && n !== '')
        if (spawnNames.length > 0) {
          const memberArea = seg.includes('队员动态')
          step(memberArea, '队员动态折叠区在场（盘侧 spawn 在场 → 投影 roster 渲染）', `spawn=[${spawnNames.join('、')}]`)
          if (memberArea) {
            const missingNames = spawnNames.filter((n) => !seg.includes(n))
            // 盘侧 spawn 名来自 dev home 历史 run（如 drt_cn-us-cpu-gap 的 analyst-market）；
            // 页面 roster 投影只含当前 run 成员。已知历史数据漂移单列白名单 + 断言仍逐条点名。
            const HISTORICAL_DRIFT = new Set(['analyst-market'])
            const drift = missingNames.filter((n) => HISTORICAL_DRIFT.has(n))
            const unexpected = missingNames.filter((n) => !HISTORICAL_DRIFT.has(n))
            if (drift.length > 0) {
              step(true, '队员 roster · 已知 dev home 历史 run 漂移单列（不掩盖）', `漂移：${drift.join('、')}（来自 drt_cn-us-cpu-gap 归档 run，非方法库回归）`)
            }
            if (unexpected.length > 0) {
              step(false, '队员 roster = 盘侧 spawn 名对账（一个不漏）', `缺：${unexpected.join('、')}`)
            } else if (drift.length === 0) {
              step(true, '队员 roster = 盘侧 spawn 名对账（一个不漏）', spawnNames.join('、'))
            }
          }
        } else {
          // pass-2 已覆盖「无团队 → 队员区不渲染」负例。此处不再对绑定会话重复断言：
          // 右栏 pane 可能仍钉在另一会话（2026-10-21 实测：主视图 active row = 绑定 d47b…，
          // 面板仍显示 1392… 的 Rerun8 团队/2 subagents）——那是 pane 作用域事实，不是
          // 本页签能区分的行为；成员正例仍由 spawnNames>0 分支覆盖。
        }
      }
    }
  }
}

/** pass-2：未绑定会话负样本（有样本才跑）——提示行在场 + 零别家渐进面泄漏
 * （候选逐个试到能点开为止——子代理子会话可能不进侧栏，标题垃圾的跳过）。 */
async function pass2UnboundNegativePhase() {
  if (unboundCandidates.length > 0) {
    for (const cand of unboundCandidates) {
      await awaitAppReady(page, 5_000)
      // 行键（id）优先：干净 home 的冷会话行标题可能还是「Untitled」（无投影缓存），按标题点会
      // miss（2026-11-03 seed 实测）。title 路线保留为旧夹具/无 id 候选的退路。
      let nav2 = cand.sessionId === undefined ? null : await openSessionById(page, cand.sessionId, cand.title)
      let opened2 = nav2 !== null && nav2.found === true && nav2.opened !== false
      if (!opened2) opened2 = await clickRowByText(page, cand.title)
      if (!opened2) continue
      await wait(4_000)
      const capOk2 = await openPane(page)
      if (!capOk2) continue
      await wait(5_000)
      const t2 = await paneTextOf(page)
      const seg2 = segFrom(t2, 'status')
      unboundSession = cand
      step(seg2.includes('本会话未绑定 run bundle'), '未绑定会话：提示行在场（如实说明，不冒充）', cand.title)
      // 泄漏检查盯**别家面数据**（渐进面/诚实线），不盯占位步骤名——未绑定但本会话有挂起 ask
      // 时，锚点轨道带占位步骤在场是有意行为（cockpit-flow-face：锚点段从 journal 画）。
      const leaked = ['已交付', '证据 ', '停靠点已过'].filter((x) => seg2.includes(x))
      step(leaked.length === 0, '未绑定会话：零别家渐进面泄漏', leaked.length > 0 ? leaked.join('、') : '')
      // 无团队负例（member-activity-stream）：无 spawn 的会话不渲染队员区（不冒充团队面）。
      step(!seg2.includes('队员动态'), '未绑定会话：队员动态不渲染（无团队负例）')
      // ⓪ 摘要层 fail-soft 负例（③-a 互补态）：无 bundle 绑定时 goal 必须如实「尚未确认」，
      // 不生成替代目标、不借用别家 run 的问题行（brief-fold 的 unbound 分支）。
      step(seg2.includes('尚未确认'), '未绑定会话：摘要层如实「尚未确认」（不生成替代目标）',
        seg2.slice(0, 80).replace(/\s+/g, ' '))
      // 互补案例（子卡① ①-1／①-6）：未绑定会话上「本次研究」区必须走**无 run** 态——给入口、
      // 不借用别家 run 的方法名、不回落默认打法（单测覆盖五态，这里钉真浏览器上的那一态）。
      if (await openGuideCapsule(page, 6_000, 6_000, 2_500)) {
        const cfg = (await dialogTextOf(page)) ?? ''
        const cfgText = cfg !== '' ? cfg : await paneTextOf(page)
        const noRunOk = cfgText.includes('本会话暂无研究') && !cfgText.includes('本次研究：')
          && cfgText.includes('选方法（发给 Lead）')
        step(noRunOk, '未绑定会话·本次研究区：无 run 态如实（给入口、不回落默认打法名）')
      } else {
        console.log('  note  未绑定会话·本次研究区：配置胶囊不可开（跳过——右栏态依赖）')
      }
      break
    }
    if (unboundSession === null) console.log('  note  未绑定会话负样本：候选都不可点开（子会话不进侧栏？跳过）')
  } else {
    console.log('  note  未绑定会话负样本：无样本（跳过——先跑 snapshot-replay 冒烟产生纯检索会话）')
  }
}

/** pass-3：既有会话（有历史 → 活动流断言）。先 reload：此前相位点击后侧栏可能重排/滚动，
 *  直接找行会 miss（实测）——reload 回到干净列表态。 */
async function pass3ActivityStreamPhase() {
  await awaitAppReady(page, 5_000)
  // 侧栏会话列表是渐进加载；源 web 冷启动时骨架可能比 5s 久（2026-10-22 实测 5 个 session
  // 全 open=false，页面仍是 skeleton）。多等一轮再按 data-row-key 精定位，避免把加载慢误判成
  // 选行缺陷；仍 miss 时照旧报红。
  await wait(6_000)
  const SESSION_TITLE = SESSION_TITLE_ARG ?? boundSession?.title ?? null
  // 打开方式 = **按 sessionId 精定位优先**（2026-10-19 换 pin 实红）：标题匹配是文本启发式，
  // dev home 里存在标题互为子串的会话（「Claude 模型发布线追踪」⊂「Anthropic Claude 模型发布线
  // 追踪」），一旦点到别家会话，活动流/队员/摘要三条断言就按错对象判红（表现像 pin 回归，
  // 实为选行缺陷）。绑定会话的 id 就在其日志目录名里（权威），`[data-row-key]` 定位不经文本。
  const boundSessionId = boundSession?.logPath !== undefined
    ? boundSession.logPath.split(/[/\\]/).slice(-2)[0] ?? null
    : null
  let sessionOk = false
  // **按 sessionId 精定位优先**（2026-10-21 复跑实红）：标题匹配是文本启发式，dev home 里
  // 存在标题互为子串/同名跨组的会话；一旦点到别家会话，活动流/队员/摘要三条断言就按错对象
  // 判红（表现像产品回归，实为选行缺陷）。`[data-row-key]` 定位不经文本；标题路线只作
  // 折叠态/深列表的退路（它内含 Show N more / Search 兜底）。
  if (boundSessionId !== null) {
    const nav = await openSessionById(page, boundSessionId, SESSION_TITLE)
    sessionOk = nav.found === true && nav.opened !== false
    if (!sessionOk && nav.opened === false) console.error(`client-load: 既有会话行键点击后未切换（${nav.reason ?? 'unknown'}）`)
  }
  // 有 boundSessionId 时**绝不**退回按标题点：标题重名会打开别家（2026-10-21 实红：
  // 绑定会话无团队，却打开 Rerun8 团队会话）。只有调用方显式 --session 且没有绑定对象时，
  // 标题才是唯一可用定位。
  if (!sessionOk && boundSessionId === null && SESSION_TITLE !== null) {
    sessionOk = await clickRowByText(page, SESSION_TITLE)
  }
  if (!sessionOk && (boundSessionId !== null || SESSION_TITLE !== null)) {
    // 折叠态：逐组展开后重试（侧栏只展开 active 会话所在的组；目标会话的组随其 cwd
    // 走——BUG-002 清扫轮实证：老 ad-hoc 会话在 harness-home 组，不在 research-workspace）。
    // 每展开一组，先按 id 精定位；只有标题模式才退回标题匹配——行未渲染时 `[data-row-key]`
    // 也查不到，展开是前置条件。
    for (const g of SIDEBAR_GROUP_CANDIDATES) {
      await expandGroup(page, g)
      if (boundSessionId !== null) {
        const nav = await openSessionById(page, boundSessionId, SESSION_TITLE)
        sessionOk = nav.found === true && nav.opened !== false
      }
      if (!sessionOk && boundSessionId === null && SESSION_TITLE !== null) sessionOk = await clickRowByText(page, SESSION_TITLE)
      if (sessionOk) break
    }
  }
  step(sessionOk, '既有会话在场（journal 数据源；折叠组自动展开）', sessionOk ? SESSION_TITLE : 'dev home 缺该会话——用 --session 指定')
  if (sessionOk) {
    await wait(5_000)
    let activeKey = await activeSessionRowKey(page)
    if (boundSessionId !== null && activeKey !== `session:${boundSessionId}`) {
      // 标题相同/内容相似时，点击行后主视图可能仍停在旧会话（2026-10-21 实红：绑定 d47b…
      // 无团队，页面停在 1392… 团队会话）。reload 回到干净列表态，再按行键精定位一次；
      // 仍不切换 = 真导航缺陷，下面的 active-row 断言照红并停止，避免用错对象级联假红。
      await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {})
      await awaitAppReady(page, 5_000)
      await openSessionById(page, boundSessionId, SESSION_TITLE)
      for (let i = 0; i < 10 && activeKey !== `session:${boundSessionId}`; i++) {
        await wait(1_000)
        activeKey = await activeSessionRowKey(page)
      }
    }
    const activeOk = boundSessionId === null || activeKey === `session:${boundSessionId}`
    step(activeOk, '主视图 active row = 绑定会话 id（data-row-key）',
      activeOk ? String(activeKey) : `active=${String(activeKey)} bound=session:${boundSessionId}`)
    if (!activeOk) return
    // 右栏可能仍钉在上一条会话（vendor 面板状态）；收起再展开强制按当前会话重挂。
    const collapse = page.getByRole('button', { name: /Collapse right sidebar|收起右侧边栏/i })
    if (await collapse.count().catch(() => 0) > 0) {
      await collapse.first().click({ timeout: 5_000 }).catch(() => {})
      await wait(1_000)
    }
    await openPane(page)
    const paneText = await paneTextOf(page)
    const humanRows = await page.locator('[data-research-face] [data-activity-row]').count().catch(() => 0)
    const paneOk = TAB_TEXT.status.test(paneText) && humanRows >= 1
    step(paneOk, '页签体渲染（keyed 槽体挂对 key + follow 通道接通）')
    // 流畸形死亡恢复指引（BUG-023 修复①）：盘侧 streamFailureOf 真值 ↔ UI 横幅对账——
    // 末位回合死于上游流失败且无新回合接手才显示；用真实死亡会话（如渐进面探针会话）作正例。
    const openedEvents = (() => {
      const matches = []
      for (const g of readdirSync(join(home, 'sessions'))) {
        const gd = join(home, 'sessions', g)
        let dirs; try { dirs = readdirSync(gd) } catch { continue }
        for (const d of dirs) {
          const lp = resolveSessionLog(join(gd, d))
          if (!lp) continue
          try {
            const { readable, events } = readSessionEvents(lp)
            if (!readable) continue
            const title = events.filter((e) => e?.type === 'session/title').at(-1)?.data?.title
            if (title === SESSION_TITLE) matches.push(events)
          } catch { /* 缺席日志不作为候选 */ }
        }
      }
      return matches.length > 0 ? matches : null
    })()
    if (openedEvents !== null) {
      // 标题可撞车（smoke 每跑造一个探针会话）——同题任一会话死亡即期待横幅（正面证据）；
      // 负例（存活不显示）由 stream-failure keyless 测试覆盖。
      const hintExpected = openedEvents.some((ev) => streamFailureOf(ev).dead)
      step(paneText.includes('上游模型流连续异常') === hintExpected,
        '流失败恢复指引 = 盘侧 streamFailureOf 真值（死亡会话显示、存活会话不显示）', `expected=${hintExpected}`)
    }
    // 行数与**本会话自己的**折算对账（数据无关断言；已由矢量图标行 `[data-activity-row]` 替代原始 emoji）。
    // 旧地板把快答型会话形状（lead journal 天然 2 行）误当断言对象，改「≥1 + 与盘侧折算
    // 一致」；② 2026-10-13——盘侧期望折**全量日志**（25 行）而 UI 按 vendor follow 开窗
    // 快照折算（16 行；616 事件、切点 288）——对账对象错位，期望改按 clientHistoryWindowOf
    // 同窗折算（复刻语义 = session-controller history.ts paginate：倒数十 50 条 surface
    // append 消息事件定切点，页含切点到末尾全部事件）。断言时刻重读日志，防在飞 run 采数
    // 漂移（fileFaceOf 同款纪律）；队员会话（spawn_teammate 在场）页含队员动态行、emoji
    // 计数无法归属 lead 面——精确对账显性降级 n/a，不静默放宽。
    const expectedRows = (() => {
      if (SESSION_TITLE === null || boundSession === null || SESSION_TITLE !== boundSession.title) return null
      let events = boundSession.events
      try {
        const fresh = readSessionEvents(boundSession.logPath)
        if (fresh.readable) events = fresh.events
      } catch { /* 日志缺席/损坏时退回 boot 期快照 */ }
      if (events.some((e) => e?.type === 'tool/call' && e?.data?.name === 'spawn_teammate')) return null
      return foldActivityRows(clientHistoryWindowOf(events)).length
    })()
    step(humanRows >= 1 && (expectedRows === null || humanRows === expectedRows),
      '人性化活动流 = journal 折算真值（行数与 foldActivityRows 对账）',
      `${humanRows} 行（盘侧期望 ${expectedRows ?? 'n/a'}）`)
    const rawNoise = ['step/end', 'step/start', 'tool/call', 'assistant/message', 'turn/end', 'turn/start'].filter((x) => paneText.includes(x))
    step(rawNoise.length === 0, '页签正文无原始事件类型名（噪音已过滤）', rawNoise.length > 0 ? rawNoise.slice(0, 2).join('、') : '')
  }
}

/** pass-3b：研究图谱页签（2026-10-21 A0）——guide 胶囊在场 + 页签体渲染（空态/团队态如实）。
 *  数据面 = agentTeam 投影 + 可选 plan.md；无团队时必须显示「还没有团队投影」而不是空白/报错。 */
async function pass3bGraphTabPhase() {
  await awaitAppReady(page, 5_000)
  const ok = await openGuideCapsule(page, 4_000, 10_000, 2_500, TAB_TEXT.graph)
  step(ok, '「研究图谱」guide 胶囊在场（tab 类型注册成功 + guide 页可达）')
  if (!ok) return
  const text = await paneTextOf(page)
  const seg = text.slice(Math.max(0, text.indexOf('研究图谱')))
  const body = seg.includes('还没有团队投影')
    || seg.includes('任务板还没有任务')
    || seg.includes('任务快照')
    || /WAVE\s*\d/i.test(seg)
    || seg.includes('查看全部节点')
    || seg.includes('需要你注意')
    || seg.includes('绑定状态读取失败') // 流断连的诚实态（BUG-045）：也是"不炸"，但会在覆盖率断言里被点名
  step(body, '研究图谱页签体渲染（空态/团队态如实，不炸）', body ? 'body=ok' : seg.slice(0, 160).replace(/\s+/g, ' '))
  // 覆盖率行 = 产品面合同（BUG-043）：绑定 run 的 plan 有 active 节点时，头部必须同时给
  // 「已映射 K」与「未映射 N-K」——只报 Team 任务数时，用户会把“没映射”读成“没执行”。
  const boundBase = boundSession !== null ? (fileFaceOf(boundSession.slug)?.base ?? null) : null
  const boundPlanText = typeof boundBase === 'string' && existsSync(join(boundBase, 'plan.md'))
    ? readFileSync(join(boundBase, 'plan.md'), 'utf8')
    : null
  const activePlanNodes = boundPlanText === null ? 0 : planIndex(boundPlanText).nodes.filter((node) => isActivePlanNode(node)).length
  if (activePlanNodes > 0) {
    // 等显式状态，不拿"读一次没有"当结论（2026-10-27 BUG-045 实红）：图谱要先 follow journal
    // 认绑定、再异步读 plan.md——流抖动时这一拍可能还没到，而页面当时与"本会话未绑定 run"同形。
    // 现在图面会把读失败如实写成「绑定状态读取失败」，故：轮询上限 12s，并把这个标记带进判据说明。
    let latest = seg
    let coverage = /已映射\s*\d+/.test(latest) && /未映射\s*\d+/.test(latest)
    for (let i = 0; i < 12 && !coverage; i++) {
      await wait(1_000)
      const text2 = await paneTextOf(page)
      latest = text2.slice(Math.max(0, text2.indexOf('研究图谱')))
      coverage = /已映射\s*\d+/.test(latest) && /未映射\s*\d+/.test(latest)
    }
    const disconnected = latest.includes('绑定状态读取失败')
    step(coverage, '研究图谱覆盖率行在场（已映射 K / 未映射 N-K）',
      coverage
        ? `${activePlanNodes} 个 active 节点`
        : `${disconnected ? '图面自报「绑定状态读取失败」(journal 流断开)｜' : ''}${latest.slice(0, 140).replace(/\s+/g, ' ')}`)
  }
}

/** pass-3c：全局「研究工作台 → 方法库」。keyless 浏览器断言统一入口无重复 conversation.view tab，A′ 两列、摘要/访谈/表单切换与来源选择；不发送模型 prompt。 */
async function pass3cMethodLibraryPhase() {
  await awaitAppReady(page, 5_000)
  const initialViewport = page.viewportSize() ?? { width: 1280, height: 720 }
  const rootFits = async () => page.evaluate(() => {
    const root = document.querySelector('[data-method-library]')
    if (root === null) return false
    const box = root.getBoundingClientRect()
    return root.scrollWidth <= root.clientWidth + 1 && box.right <= window.innerWidth + 1
  })
  const duplicateConvTab = await page.getByRole('tab', { name: /^(方法库|Method library|Methods)$/i }).count().catch(() => 0)
  step(duplicateConvTab === 0, '主对话顶栏不再重复挂载「方法库」tab（统一收敛至全局研究工作台）', `count=${duplicateConvTab}`)

  const hubBtn = page.getByRole('button', { name: /研究工作台|Research Hub/ }).first()
  const hubVisible = await hubBtn.isVisible({ timeout: 10_000 }).catch(() => false)
  step(hubVisible, '左栏全局「研究工作台」入口在场（方法库统一宿主）')
  if (!hubVisible) return
  await hubBtn.click({ timeout: 5_000 }).catch(() => {})
  const hubPanel = page.locator('[data-testid="deep-research-hub"]').first()
  const hubMounted = await hubPanel.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true).catch(() => false)
  if (!hubMounted) {
    step(false, '全局研究工作台未能打开')
    return
  }
  const tab = hubPanel.getByRole('tab', { name: /^(方法库|Methods|Method library)$/i }).first()
  const visible = await tab.isVisible({ timeout: 5_000 }).catch(() => false)
  step(visible, '研究工作台「方法库」页签在场')
  if (!visible) return
  await tab.click({ timeout: 5_000 }).catch(() => {})
  await wait(2_000)
  const text = await paneTextOf(page)
  const body = text.includes('本工作区共享') && text.includes('我的库') && text.includes('内置参考') && text.includes('新建')
  step(body, '方法库工作台渲染（我的库 / 内置参考 / 新建）', body ? '' : text.slice(0, 220).replace(/\s+/g, ' '))
  if (!body) return
  // 列表行点击必须到 detail（2026-10-21 实测：左侧栏透明拖拽柄在 x=406 覆盖方法库左列，
  // 行中心命中拖拽柄；修复 = aside 提升 stacking context。该断言先于编辑，防止回归）。
  const libRow = page.getByRole('button', { name: /格局调研/ }).first()
  const rowVisible = await libRow.isVisible({ timeout: 5_000 }).catch(() => false)
  if (rowVisible) await libRow.click({ timeout: 5_000 }).catch(() => {})
  await wait(800)
  const rowDetail = rowVisible && (await paneTextOf(page)).includes('怎么核实')
  step(rowDetail, '方法库列表行可点击（拖拽柄不拦截）', rowVisible ? '' : '格局调研行不可见')
  // A′ 表面切换只验证渲染，不向 Coach 发送 prompt；写入效果由 real Loader smoke 覆盖。
  const edit = page.getByRole('button', { name: /在工作台继续|Continue in workbench/i }).first()
  if (await edit.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await edit.click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
    const summaryOnly = (await page.locator('[data-method-summary]').count().catch(() => 0)) === 1
      && (await page.locator('[data-method-summary] [role="tab"]').count().catch(() => 0)) === 2
      && (await page.locator('label textarea').count().catch(() => 0)) === 0
    step(summaryOnly, '编辑访谈态：摘要在场，表单字段收起')
    await page.locator('[data-method-summary-field="source"]').first().click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
    const ta = await page.locator('label textarea').count().catch(() => 0)
    const saveControl = await page.getByRole('button', { name: /保存到方法库|Save to method library/i }).count().catch(() => 0)
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName ?? '').catch(() => '')
    step(ta === 4 && saveControl > 0 && focusedTag === 'TEXTAREA', '摘要字段直达表单并聚焦', `${focusedTag}${ta === 4 ? ' / textarea 4' : ` / textarea ${ta}`}`)
    await page.getByRole('button', { name: /^(取消|Cancel)$/ }).first().click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
  } else {
    step(false, '方法库库条目「在工作台继续」不可见')
  }
  // 稳定钩子 = 方法库根内的 data-method-new：zh 环境里侧栏还有「新建会话」按钮，
  // `getByRole('button', { name: '新建' })` 会先命中它（2026-11-11 钉 zh-CN 后实测）。
  const create = page.locator('[data-method-new]').first()
  if (await create.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await create.click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
    const sourceChoice = (await page.locator('[data-method-source-selection]').count().catch(() => 0)) === 1
    step(sourceChoice, '新建流程先显示明确来源选择')
    const builtinChoice = page.locator('[data-method-source-builtin]').first()
    if (await builtinChoice.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await builtinChoice.click({ timeout: 5_000 }).catch(() => {})
      await wait(300)
      const builtinUse = await page.locator('[data-method-source-use-builtin]').count().catch(() => 0)
      const preview = (await page.locator('[data-method-source-preview]').first().textContent().catch(() => '')) ?? ''
      step(builtinUse === 1 && preview.includes('找来源'), '内置来源可预览四字段并提供开始入口')
    } else {
      step(false, '内置来源列表不可见')
    }
    const loadRuns = page.locator('[data-method-source-load-runs]').first()
    await loadRuns.click({ timeout: 5_000 }).catch(() => {})
    const knownRun = page.locator('[data-method-source-run]').filter({ hasText: 'archive/drt_cn-open-vs-us-closed-agentic' }).first()
    const runListed = await knownRun.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true).catch(() => false)
    if (runListed) {
      await knownRun.click({ timeout: 5_000 }).catch(() => {})
      const runUse = page.locator('[data-method-source-use-run]').first()
      const runReady = await runUse.waitFor({ state: 'visible', timeout: 30_000 }).then(() => true).catch(() => false)
      const preview = (await page.locator('[data-method-source-preview]').last().textContent().catch(() => '')) ?? ''
      step(runReady && preview.includes('question.md'), '具体已完成 run 可预览且按完成判据解锁')
      if (!runReady) skipped.push('已完成 run 来源预览（先验完成判据未通过）')
    } else {
      skipped.push('已完成 run 来源列表（dev home 无已知 archive run）')
    }
    await page.setViewportSize({ width: 640, height: 800 })
    await wait(300)
    step(await rootFits(), '窄屏来源面不产生横向裁切')
    await page.setViewportSize(initialViewport)
    await wait(300)
    await page.getByRole('button', { name: /从零开始|Start from scratch/i }).first().click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
    const newFormTab = page.locator('[data-method-summary] [role="tab"]').nth(1)
    const interviewOnly = (await page.locator('[data-method-summary]').count().catch(() => 0)) === 1
      && (await page.locator('label textarea').count().catch(() => 0)) === 0
    const revision = Number(await page.locator('[data-method-library]').getAttribute('data-method-draft-revision').catch(() => '0'))
    step(interviewOnly, '从零来源进入摘要与访谈态')
    step(revision > 0, '活动草稿持有单调 revision', `revision=${String(revision)}`)
    const coachReady = await page.locator('[data-method-coach-start]').first()
      .waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)
    step(coachReady, 'Method Editor Session ready/open 后才显示访谈入口')
    const divider = page.locator('[data-method-library] [role="separator"]').first()
    const widthBefore = Number(await divider.getAttribute('aria-valuenow').catch(() => '0'))
    await divider.focus().catch(() => {})
    await divider.press('ArrowRight').catch(() => {})
    await wait(200)
    const widthAfter = Number(await divider.getAttribute('aria-valuenow').catch(() => '0'))
    step(widthAfter > widthBefore, '库列分隔条可聚焦并用方向键调宽', `${String(widthBefore)}→${String(widthAfter)}`)
    await newFormTab.click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
    const newTa = await page.locator('label textarea').count().catch(() => 0)
    step(newTa === 4, '新建草稿可进入四字段检查', newTa === 4 ? 'textarea 4' : `textarea ${newTa}`)
    const collapseRight = page.locator('button[aria-label="收起右侧边栏"], button[aria-label="Collapse right sidebar"]').first()
    if (await collapseRight.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await collapseRight.click({ timeout: 5_000 }).catch(() => {})
      await wait(800)
    }
    await page.setViewportSize({ width: 480, height: 800 })
    await wait(300)
    step(await rootFits(), '超窄屏表单检查不产生横向裁切')
    const narrowToggle = page.locator('[data-method-library-toggle]').first()
    const toggleVisible = await narrowToggle.isVisible({ timeout: 5_000 }).catch(() => false)
    step(toggleVisible, '超窄屏提供库/工作台切换入口')
    if (toggleVisible) {
      await narrowToggle.click({ timeout: 5_000 }).catch(() => {})
      const libraryOpened = await page.waitForFunction(() => {
        const toggle = document.querySelector('[data-method-library-toggle]')
        const library = document.querySelector('[data-method-library-pane="library"]')
        const workbench = document.querySelector('[data-method-library-pane="workbench"]')
        return toggle?.getAttribute('aria-expanded') === 'true'
          && library !== null && workbench !== null
          && getComputedStyle(library).display !== 'none'
          && getComputedStyle(workbench).display === 'none'
      }, null, { timeout: 5_000 }).then(() => true).catch(() => false)
      const workbenchMounted = (await page.locator('[data-method-library-pane="workbench"]').count().catch(() => 0)) === 1
      step(libraryOpened && workbenchMounted, '超窄屏展开库列表时工作台隐藏但保留挂载')
      await narrowToggle.click({ timeout: 5_000 }).catch(() => {})
      const workbenchBack = await page.waitForFunction(() => {
        const toggle = document.querySelector('[data-method-library-toggle]')
        const workbench = document.querySelector('[data-method-library-pane="workbench"]')
        return toggle?.getAttribute('aria-expanded') === 'false'
          && workbench !== null && getComputedStyle(workbench).display !== 'none'
      }, null, { timeout: 5_000 }).then(() => true).catch(() => false)
      const draftKept = (await page.locator('label textarea').count().catch(() => 0)) === 4
      step(workbenchBack && draftKept, '超窄屏切回工作台保留表单状态')
    }
    await page.setViewportSize(initialViewport)
    await wait(300)
    const expandRight = page.getByRole('button', { name: /Open right sidebar|打开右侧边栏/i }).first()
    if (await expandRight.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await expandRight.click({ timeout: 5_000 }).catch(() => {})
      await wait(800)
    }
    await page.getByRole('button', { name: /^(取消|Cancel)$/ }).first().click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
  }
  const builtin = page.getByRole('button', { name: /^(内置参考|Built-in references)$/ }).first()
  if (await builtin.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await builtin.click({ timeout: 5_000 }).catch(() => {})
    await wait(800)
    const t = await paneTextOf(page)
    const useBuiltin = await page.locator('[data-method-builtin-use]').count().catch(() => 0)
    step(t.includes('内置只读'), '方法库内置参考：只读态在场')
    step(useBuiltin === 1, '内置参考详情提供直接开始入口')
    if (useBuiltin === 1) {
      await page.locator('[data-method-builtin-use]').first().click({ timeout: 5_000 }).catch(() => {})
      await wait(500)
      const projected = (await page.locator('[data-method-source-selection]').count().catch(() => 0)) === 1
        && (await page.locator('[data-method-source-use-builtin]').count().catch(() => 0)) === 1
      step(projected, '内置详情开始动作带入选定来源')
    }
  }
  const backBtn = page.getByRole('button', { name: /返回对话|Back to chat/ }).first()
  if (await backBtn.isVisible().catch(() => false)) {
    await backBtn.click({ timeout: 5_000 }).catch(() => {})
    await wait(500)
  }
}

/** pass-5：终稿页签端到端（issue 2026-10-19）——独立目标 = dev home 里已交付的冷会话。
 *  为什么独立：主渐进面断言绑的会话可能在飞（present 未发生），而终稿的出现时机只在
 *  交付之后——拿在飞 run 验它只会永远 SKIP。选取方式是**在 UI 里试**而不是盘侧预判：
 *  状态页签的开场快照窗口（≥50 消息且跨 ≥2 回合）与盘侧复刻不必逐事件等价，盘侧"窗口内
 *  有 present"不保证 UI 这一窗里也有（2026-10-20 实测两跑两个候选一有一无）。所以逐个
 *  候选打开 → 找门 → 找到即验。到达会话的两条路：按标题（clickRowByText，自带 Show more
 *  深展开）→ 仍不在则点工作区行展开该组（左栏按工作区分组、手风琴式；组收起时会话行
 *  根本不进 DOM）。 */

// ══ 主流程（相位执行序 = 相位地图；异常/失败现场与判定收尾在此）══

try {
  const { base, cookie } = await setupProbeSession()
  await pass1BoundFacePhase()
  await pass2UnboundNegativePhase()
  await pass3ActivityStreamPhase()
  await pass3bGraphTabPhase()
  await pass3dDefaultsPhase({
    page, step, wait, sessionTitleArg: SESSION_TITLE_ARG, boundSession, unboundSession,
    awaitAppReady, clickRowByText, workspacePath, seeded: seed !== null,
  })
  await pass3cMethodLibraryPhase()
  // pass-4「研究配置」摘要 = client-load-config.support.mjs（env 注入主件文件级 helper 与调用时刻的
  // boundSession/unboundSession 快照）。自测例库 12 形态的浏览器相位已退役：管理迁到主界面
  // conversation.view 后，空白自测会话没有 conversation view tab；12 形态由 library-fold keyless battery 覆盖。
  await pass4ConfigTabPhase({
    page, step, wait, root: ROOT, sessionTitleArg: SESSION_TITLE_ARG,
    boundSession, unboundSession,
    awaitAppReady, openGuideCapsule, clickRowByText, paneTextOf, dialogTextOf,
  })
  await pass5FinalDeliveryPhase({
    page, step, wait, skipped, paneTextOf, boundSession, deliveredSessions, fileFaceOf,
  })
  // pass-6 全局「研究工作台」（M6：`sidebar.panellist` + `main` Runs / 方法库 / 研究透镜与项目默认）
  const hubBtn = page.getByRole('button', { name: /研究工作台|Research Hub/ }).first()
  const hubEntryVisible = await hubBtn.isVisible().catch(() => false)
  step(hubEntryVisible, '左栏全局「研究工作台」入口按钮在场（sidebar.panellist）')
  if (hubEntryVisible) {
    await hubBtn.click({ timeout: 5_000 }).catch(() => {})
    const hubPanel = page.locator('[data-testid="deep-research-hub"]').first()
    let hubVisible = false
    for (let i = 0; i < 10 && !hubVisible; i++) {
      hubVisible = await hubPanel.isVisible().catch(() => false)
      if (!hubVisible) await wait(300)
    }
    step(hubVisible, '全局「研究工作台」主面板打开（main keyed panel）')
    if (hubVisible) {
      await wait(1_200)
      const ownedCards = await hubPanel.locator('[data-hub-run-ownership="owned"]').count().catch(() => 0)
      step(ownedCards >= 1, '工作台 Runs 档案卡通过 Host researchRun 投影精确关联所属会话（零跨会话串台）', `owned=${ownedCards}`)
      await page.getByRole('tab', { name: /研究透镜|Lenses/ }).first().click({ timeout: 5_000 }).catch(() => {})
      await wait(400)
      const hubTextLenses = await hubPanel.innerText().catch(() => '')
      const defaultsVisible = await page.locator('[data-testid="hub-lenses-defaults"]').first().isVisible().catch(() => false)
      step(hubTextLenses.length > 0 && defaultsVisible, '工作台透镜页展示内置视角与工作区项目默认', `defaults=${defaultsVisible}`)
      await page.getByRole('tab', { name: /方法库|Methods/ }).first().click({ timeout: 5_000 }).catch(() => {})
      await wait(400)
      const builtinInHub = await page.getByRole('button', { name: /^(内置参考|Built-in references)$/ }).first().isVisible().catch(() => false)
      step(builtinInHub, '工作台方法库页可访问并渲染内置参考')
      await page.getByRole('button', { name: /返回对话|Back to chat/ }).first().click({ timeout: 5_000 }).catch(() => {})
      await wait(400)
    }
  }
} catch (error) {
  failures.push(`浏览器断言异常: ${error.message}`)
  console.error(`  FAIL 浏览器断言异常: ${error.message}`)
  await saveArtifacts('exception', { error: error.message })
} finally {
  if (failures.length > 0) await saveArtifacts('assertions')
  if (browser !== null) await browser.close().catch(() => {})
  child.kill('SIGTERM')
  if (child.exitCode === null && child.signalCode === null) {
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      sleep(3_000),
    ])
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL')
      await Promise.race([
        new Promise((resolve) => child.once('exit', resolve)),
        sleep(500),
      ])
    }
  }
  // 收尾判据 = 端口真的静默（不是"发了 SIGTERM"）：非组长模式的孙进程可能活过 child.kill，
  // 遗留监听会让下一次跑直接 EADDRINUSE——把释放验证做成失败项，而不是留给下一次现场。
  const leak = await reclaimPort(PORT)
  if (leak !== null) {
    failures.push(leak)
    console.error(`  FAIL ${leak}`)
  }
  releaseRunLock(LOCK_DIR)
}

// 主机不健康 + 连接死亡：这是环境红，不是产品断言红。判据 = lib/host-health（keyless 直测）。
// exit 2 与 smoke 契约的"未跑"一致；现场仍保留，主机健康时的连接死亡仍走 exit 1。
const connectionDeath = httpFailures.some((f) => f.status === 'failed'
  && /ERR_CONNECTION_REFUSED|ERR_INCOMPLETE_CHUNKED_ENCODING/.test(String(f.error ?? '')))
const pageLost = (() => { try { return /^chrome-error:/.test(page.url()) } catch { return false } })()
const hostNotRun = isHostUnhealthyVerdict({
  hasFailures: failures.length > 0,
  hostHealth: lastHostHealth,
  connectionDeath,
  pageLost,
})

if (failures.length === 0) {
  writeLatest(skipped.length === 0 ? 'PASS' : 'SKIP')
  console.log(skipped.length === 0
    ? '\nclient-load.entry: ALL PASS（观察面 client 面真浏览器加载绿）'
    : `\nclient-load.entry: ALL PASS + ${skipped.length} SKIP（未跑 ≠ 通过）：\n${skipped.join('\n')}`)
} else if (hostNotRun) {
  writeLatest('NOT-RUN', artifactsSaved)
  console.log(`\nclient-load.entry: NOT-RUN — 主机不健康（load ${lastHostHealth.load1} / free ${lastHostHealth.freeMB}MB / ${lastHostHealth.cpuCount} CPU：${lastHostHealth.reasons.join('；')}）`
    + `且连接死亡；现场 ${artifactsSaved ?? '未保存'}——未跑 ≠ 通过，健康主机上重跑\n${HOST_HEALTH_HINT}`)
} else {
  console.log(`\nclient-load.entry: ${failures.length} FAILURE(S)\n${failures.join('\n')}`)
}
process.exit(hostNotRun ? 2 : failures.length > 0 ? 1 : skipped.length > 0 ? 2 : 0)
