// run 通道驱动入口契约回归（用户指令 2026-10-19："驱动插件是最常用的命令，内化固定"）。
// 断言对象 = 仓库自控文件（keyless、纯 fs、零子进程、零网络——layering 守卫范围）。
//
// 为什么要有这条：启动通道的三步序（boot → 验浏览器面 → 交 URL）此前只活在 guides/run-ops.md 散文里，
// 每次启动都要现场拼命令（端口/token 从 web.log 掏、探针用哪面、什么算绿全靠记性）——"承诺了
// 动作却没有工具 = 动作不可复跑"（tools/channel/run-kickoff.ts 头注同款教训）。`tools/channel/run-driver.ts` 是
// 该序的可复跑入口；本测试钉住它的**行为形状**（verdict 契约、token 来源、URL 抽取、端口回退），
// 不重跑真浏览器（那是 entry 自身的活）。
//
// 负例留证 2026-11-21：BUG-327——在 run-driver 里内联 probeIdentityOf → 本件「不再内联」红；还原 → 绿。
// 立红记录：2026-10-19 首跑——run-driver.mjs 与 tools/README 索引行均缺席即红；实现后转绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
// 判据住 checks/lib/channel/run-channel.ts（壳 = tools/channel/run-driver.ts 含 spawn，测试不许进其 import
// 闭包——layering 守卫；2026-10-19 实测红后按分层修正）
import { guiUrlFromWebLog, probeFailureVerdict, runDriverVerdict, bootGraphFromHtml, expectedArtifactRev, artifactServedVerdict } from '../../../checks/lib/channel/run-channel.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8')

test('入口在位：tools/channel/run-driver.ts + tools/README 索引行（navigability 资产门同期）', () => {
  assert.ok(existsSync(join(ROOT, 'tools/channel/run-driver.ts')), 'tools/channel/run-driver.ts 缺席——启动驱动入口')
  assert.ok(read('tools/README.md').includes('run-driver.ts'), 'tools/README 未点名 run-driver.ts')
})

test('URL 抽取：只认最后一条横幅（web.log 每次 boot 截断写，退化形态 fail-loud）', () => {
  const real = '[llm-socket-isolation] 预载已生效 pid=56754\n'
    + 'dsh web: http://127.0.0.1:3084/?token=x3tG2xyRrPcMcE0Rgm9PTuaztBg1uAI-vGPXBirf3n8\n'
  assert.equal(guiUrlFromWebLog(real), 'http://127.0.0.1:3084/?token=x3tG2xyRrPcMcE0Rgm9PTuaztBg1uAI-vGPXBirf3n8')
  // 多横幅（人工 append 过）→ 取最后一条：旧 token 作废，用旧的必 401
  const two = real + 'dsh web: http://127.0.0.1:3099/?token=NEWER\n'
  assert.equal(guiUrlFromWebLog(two), 'http://127.0.0.1:3099/?token=NEWER')
  // 退化形态：空文件 / 无横幅 / 无 token → null（调用方据此 fail-loud，不猜端口）
  assert.equal(guiUrlFromWebLog(''), null)
  assert.equal(guiUrlFromWebLog('boot 中…\n'), null)
  assert.equal(guiUrlFromWebLog('dsh web: http://127.0.0.1:3084/\n'), null)
})

test('探针崩溃：仍落 verdict（exit 1 + probeError），不把 latest 留成旧绿', () => {
  const crashed = probeFailureVerdict({ error: 'cdp exit 1', drift: { clean: true } })
  assert.equal(crashed.exit, 1)
  assert.equal(crashed.probeError, 'cdp exit 1')
  assert.equal(crashed.level, 'RED')
  assert.ok(crashed.checks.some(c => !c.ok), '崩溃必须带失败检查，不能是空 verdict')
})

test('verdict 契约：exit 0=全绿 / 1=断言红 / 2=未跑；消息面出现即不绿', () => {
  const green = runDriverVerdict({
    probe: {
      booted: true,
      frameMounted: true,
      overlayCleared: true,
      statusPaneOpen: true,
      expectFaceHeld: true,
      consoleProblems: [],
      exceptions: [],
    },
    expectFace: '研究状态',
    drift: { clean: true },
  })
  assert.equal(green.exit, 0)
  assert.equal(green.checks.length, 6)
  const check0 = green.checks[0]
  assert.ok(check0 !== undefined)
  assert.equal(check0.id, 'channel-mirror', '镜像一致性是第一条硬检查（旧页面不能当当前代码的绿）')
  assert.equal(green.dataFace, 'unknown', '没取到 statusPaneText = 数据面未取证，不许当已绑定')
  const noExpect = runDriverVerdict({
    probe: { booted: true, frameMounted: true, overlayCleared: true, statusPaneOpen: true, consoleProblems: [], exceptions: [] },
    drift: { clean: true },
  })
  assert.equal(noExpect.exit, 0)
  assert.ok(!noExpect.checks.some(c => c.id === 'expect-face'), '未传 --expect-face 时不做重言式断言（检查项不出现，而不是默认绿）')

  // 数据面单列：新会话未绑定是正常态（默认仍绿），但 verdict 必须写明；--require-data 才升硬检查。
  const base = {
    booted: true,
    frameMounted: true,
    overlayCleared: true,
    statusPaneOpen: true,
    expectFaceHeld: true,
    consoleProblems: [],
    exceptions: [],
  }
  const unbound = runDriverVerdict({ probe: { ...base, statusPaneText: '本会话尚未绑定 run bundle' }, expectFace: '研究状态', drift: { clean: true } })
  assert.equal(unbound.exit, 0, '未绑定不拦新会话的 up')
  assert.equal(unbound.dataFace, 'unbound')
  assert.ok(unbound.reason.includes('未绑定'), '呈交原因要显式写数据面')
  const bound = runDriverVerdict({ probe: { ...base, statusPaneText: '流程轨道七步 证据 10 已交付' }, expectFace: '研究状态', drift: { clean: true } })
  assert.equal(bound.dataFace, 'bound')
  const requiredUnbound = runDriverVerdict({ probe: { ...base, statusPaneText: '本会话尚未绑定 run bundle' }, expectFace: '研究状态', drift: { clean: true }, requireData: true })
  assert.equal(requiredUnbound.exit, 1, '--require-data 时未绑定必须红')
  assert.ok(requiredUnbound.reason.includes('data-face'), '红因要点名 data-face')
  assert.equal(requiredUnbound.checks.length, 7)
  const requiredBound = runDriverVerdict({ probe: { ...base, statusPaneText: '流程轨道七步 证据 10' }, expectFace: '研究状态', drift: { clean: true }, requireData: true })
  assert.equal(requiredBound.exit, 0)
  assert.equal(requiredBound.dataFace, 'bound')
  const markerBound = runDriverVerdict({ probe: { ...base, statusPaneText: '', dataFaceMarker: 'bound' }, expectFace: '研究状态', drift: { clean: true }, requireData: true })
  assert.equal(markerBound.dataFace, 'bound')
  const markerError = runDriverVerdict({ probe: { ...base, statusPaneText: '证据 10 份', dataFaceMarker: 'error' }, expectFace: '研究状态', drift: { clean: true }, requireData: true })
  assert.equal(markerError.dataFace, 'unknown', '错误标记压过文本，不能靠“证据 10 份”假绿')
  assert.equal(markerError.exit, 1)
  const kickoffText = runDriverVerdict({ probe: { ...base, statusPaneText: '这场研究还没开始——立项对齐中，读到的是上一场 run 的上下文' }, expectFace: '研究状态', drift: { clean: true }, requireData: true })
  assert.equal(kickoffText.dataFace, 'unknown', 'kickoff 文案不含“未绑定”，旧负判会假绿')
  assert.equal(kickoffText.exit, 1)

  // 首屏遮罩没清场 → 红。"DOM 在位"不等于"人看得见"：探针的 JS 派发绕过 hit-testing，
  // 2026-10-27 实测 GREEN 同刻截图仍被 Preview Notice 盖住（见 cdp-probe 同名注释）。
  const overlayStuck = runDriverVerdict({
    probe: {
      booted: true,
      frameMounted: true,
      overlayPresent: true,
      overlayCleared: false,
      statusPaneOpen: true,
      expectFaceHeld: true,
      consoleProblems: [],
      exceptions: [],
    },
    expectFace: '研究状态',
    drift: { clean: true },
  })
  assert.equal(overlayStuck.exit, 1)
  assert.ok(overlayStuck.reason.includes('overlay-clear'), '红因要点名 overlay-clear')

  // 老 probe 不报 overlayCleared（null）→ 不许当绿：未跑 ≠ 通过
  const overlayUnknown = runDriverVerdict({
    probe: { booted: true, frameMounted: true, statusPaneOpen: true, expectFaceHeld: true, consoleProblems: [], exceptions: [] },
    expectFace: '研究状态', drift: { clean: true },
  })
  assert.equal(overlayUnknown.exit, 1)

  // expect-face 未命中 → 红（观察面页签缺席 = 插件没挂上）
  const noFace = runDriverVerdict({
    probe: { booted: true, frameMounted: true, statusPaneOpen: true, expectFaceHeld: false, consoleProblems: [], exceptions: [] },
    expectFace: '研究状态', drift: { clean: true },
  })
  assert.equal(noFace.exit, 1)

  // 页签打不开 → 红（statusPaneOpen=false 时 expectFaceHeld 可能为 null——不许当绿）
  const noPane = runDriverVerdict({
    probe: { booted: true, frameMounted: true, statusPaneOpen: false, expectFaceHeld: null, consoleProblems: [], exceptions: [] },
    expectFace: '研究状态', drift: { clean: true },
  })
  assert.equal(noPane.exit, 1)

  // console 错误 → 红（"boot 横幅只证宿主侧，观察面可能坏着"）
  const noisy = runDriverVerdict({
    probe: { booted: true, frameMounted: true, statusPaneOpen: true, expectFaceHeld: true, consoleProblems: ['x'], exceptions: [] },
    expectFace: '研究状态', drift: { clean: true },
  })
  assert.equal(noisy.exit, 1)

  // 镜像漂移 / 未取证 → 未跑，不是红也不是绿（2026-10-28 实测：通道 18:47 起、pack
  // client.js 02:50 重建，旧实现仍把旧页面判 GREEN——这是本条断言的具体事故形状）
  const drifted = runDriverVerdict({ probe: {}, expectFace: '研究状态', drift: { clean: false, detail: '漂移——lib/client.js 与镜像不一致' } })
  assert.equal(drifted.exit, 2)
  assert.equal(drifted.level, 'NOT-RUN')
  assert.ok(drifted.reason.includes('镜像'), '未跑原因要点名镜像')
  const unproven = runDriverVerdict({ probe: {}, expectFace: '研究状态', drift: undefined })
  assert.equal(unproven.exit, 2, '没取证镜像就不许给绿')
})

test('复用通道仍执行漂移门；drift-only 通过统一 wrapper 交给 owner', () => {
  const src = read('tools/channel/run-driver.ts')
  assert.ok(src.includes("'--drift-only'"), 'run-driver 复用通道时未调 drift-only——旧页面会被判成当前绿')
  assert.ok(src.includes('mirrorDrift()'), 'run-driver 缺镜像取证函数')
  const boot = read('tools/channel/boot-run.sh')
  const owner = read('tools/channel/start-channel.ts')
  assert.ok(owner.includes("'--drift-only'"), '统一 owner 缺 drift-only 模式')
  assert.ok(boot.includes('start-channel.ts'), '公开 wrapper 未委托统一 owner')
  assert.ok(!src.includes('composing'), 'verdict 仍有无人计算的 composing 参数（幻影检查）')
})

test('冷启动由统一 supervisor 委托，不绕过 ownership 或镜像漂移门', () => {
  const src = read('tools/channel/run-driver.ts')
  const owner = read('tools/channel/start-channel.ts')
  const body = read('tools/channel/boot-run-body.sh')
  const boot = read('tools/channel/boot-run.sh')
  assert.ok(src.includes('start-channel.ts'), 'run-driver 未经统一 supervisor 启动')
  assert.ok(owner.includes('boot-run-body.sh'), 'supervisor 未运行原启动 body')
  assert.ok(boot.includes('start-channel.ts'), 'direct wrapper 未经统一 supervisor 启动')
  assert.match(body, /runBootBody\(\)/, '启动 body 不再是可复用函数库')
  assert.ok(!/boot-run-body\.sh.*runBootBody/.test(src), 'run-driver 直接调用内部 body 绕过 supervisor')
})

test('启动预算按进展判活：父驱动与 supervisor 共用同一预算核，不再用单次 120s 总超时', () => {
  const driver = read('tools/channel/run-driver.ts')
  const owner = read('tools/channel/start-channel.ts')
  assert.ok(driver.includes('startupBudgetVerdict('), 'run-driver 未使用共享启动预算判据')
  assert.ok(driver.includes('startupTimeoutReason('), 'run-driver 超时文案未点名阶段/日志')
  assert.ok(owner.includes('startupBudgetVerdict('), 'start-channel 未使用共享启动预算判据')
  assert.ok(owner.includes('startupTimeoutReason('), 'start-channel 超时文案未点名阶段/日志')
  assert.ok(!driver.includes('120_000)'), 'run-driver 仍有单次 120s 总超时')
  assert.ok(!owner.includes('120_000'), 'start-channel 仍有单次 120s 总超时')
})

// 2026-10-20 审计 P0-1：README / 00-index / project-map / guides/run-ops.md 各写第一条启动动作，
// 其中三处仍指 boot-run（前台起、不验浏览器面、不打印呈交块），与 00-index 的 run-driver
// 首动作分裂。这里钉"首动作一致"：不是禁止 boot-run（它是底层），而是禁止它出现在
// "用户问怎么启动"的第一条动作位上。
test('启动首动作一致：安装行 = 手册（CLI 建 profile + tarball 装包）；开发行 = run-driver', () => {
  const lineOf = (rel: string, needle: string): string => {
    const line = read(rel).split('\n').find(l => l.includes(needle))
    assert.ok(line !== undefined, `${rel} 找不到含「${needle}」的行——首动作位缺席`)
    return line
  }
  // 安装用户：命令唯一 owner = 手册；README/00-index/project-map 只指手册 + 默认入口。开发通道：run-driver。
  assert.ok(lineOf('tools/release/product-manual.md', '--from-default-profile web').includes('dsh --profile deep-research'), '手册安装首动作不是 DSH profile 初始化')
  assert.ok(lineOf('README.md', '_dist/安装手册.md').includes('_dist/安装手册.md'), 'README 没有把安装步骤指向手册')
  // 开发入口（run-driver）住在 CONTRIBUTING；README 只留一行路由。
  assert.ok(lineOf('CONTRIBUTING.md', 'tools/channel/run-driver.ts up').includes('run-driver.ts up'), 'CONTRIBUTING 开发入口缺席')
  const installRow = lineOf('docs/README.md', '（安装用户）')
  assert.ok(installRow.includes('安装手册'), '00-index 安装行没有把手册写成命令 owner')
  assert.ok(installRow.includes('file:'), '00-index 安装行没有把 tarball 写成当前装包入口')
  assert.ok(lineOf('docs/README.md', '启动一下').includes('run-driver.ts up'), '00-index 开发行首动作不是 run-driver')
  const installMap = lineOf('docs/guides/run-ops.md', '| **启动安装形态（安装用户）** |')
  assert.ok(installMap.includes('安装手册'), 'project-map 安装行没有把手册写成命令 owner')
  assert.ok(installMap.includes('file:'), 'project-map 安装行没有把 tarball 写成当前装包入口')
  assert.ok(lineOf('docs/guides/run-ops.md', '| 启动一次研究（开发通道） |').includes('run-driver.ts up'), 'project-map 开发行首动作不是 run-driver')
  assert.ok(lineOf('docs/guides/run-ops.md', '- 启动：').includes('run-driver.ts up'), 'guides/run-ops.md 开发首动作不是 run-driver')
  // guides/run-ops.md §0 的"启动"行不得再以 boot-run 打头（否则同一页先说 boot-run、后说 run-driver）
  const guide = read('docs/guides/run-ops.md')
  const runStart = guide.indexOf('## 0. 开跑')
  const section = guide.slice(runStart, guide.indexOf('\n## 1.', runStart))
  assert.ok(!/\n- 启动：`bash tools\/channel\/boot-run\.sh`/.test(section),
    'guides/run-ops.md §0 仍把 boot-run 写成启动首动作——应先 run-driver，boot-run 只作底层说明')
})

test('代理起通道：入口链写明 workspace-write、禁止 danger-full-access 误升权', () => {
  const skill = read('.agents/skills/running-a-research-run/SKILL.md')
  assert.match(skill, /workspace-write/, 'running-a-research-run 未写明代理起通道用 workspace-write')
  assert.match(skill, /danger-full-access/, 'running-a-research-run 未写明禁止 danger-full-access 误升权')
  const agents = read('AGENTS.md')
  assert.match(agents, /danger-full-access/, 'AGENTS.md 未写明禁止 danger-full-access 起通道')
  const guide = read('docs/guides/run-ops.md')
  const runStart = guide.indexOf('## 0. 开跑')
  const section = guide.slice(runStart, guide.indexOf('\n## 0.05', runStart))
  assert.match(section, /workspace-write/, 'run-ops §0 未写明代理起通道用 workspace-write')
  assert.match(section, /danger-full-access/, 'run-ops §0 未写明禁止 danger-full-access 误升权')
})

test('BUG-327：run-driver 只经共享构造器建 probe 键，不再内联身份', () => {
  const source = read('tools/channel/run-driver.ts')
  assert.ok(!source.includes('probeIdentityOf('), 'run-driver 又内联了 probeIdentityOf——读写键可能再次不对称')
  assert.ok(source.includes('probeCacheKeyOf('), 'run-driver 未使用共享的 probeCacheKeyOf')
})

// ── BUG-435：漂移恢复快路径（client 产物原子同步 + 热载就绪判据）─────────────────
// 负例留证 2026-11-26：BUG-435——修复前 up 复用分支遇漂移直接 exit 2，报错文本承诺的"逐文件 cp 同步"
// 无实现（boot-run-body.sh 无 --sync-mirror）；channel-start.e2e 新案例首跑红（unknown mode exit 2）。
// 还原法 = 删 run-driver 的 syncMirror 调用 / body 的 sync 模式。

test('bootGraphFromHtml：解析 globalThis["__DSH_BOOT__"] 注入；缺/坏 → null', () => {
  const graph = { rev: 'abc', entries: [{ id: 'dsh-deep-research-pack', url: 'plugins/??dsh-deep-research-pack/client.js&rev=r1', rev: 'r1' }] }
  const html = `<html><head><script>globalThis["__DSH_BOOT__"] = ${JSON.stringify(graph)}</script></head><body></body></html>`
  assert.deepEqual(bootGraphFromHtml(html), graph)
  // vendor 把 < 转义成 \u003c（injections.ts renderRow）——仍是合法 JSON
  const escaped = '<script>globalThis["__DSH_BOOT__"] = {"rev":"\\u003c/script>","entries":[]}</script>'
  assert.deepEqual(bootGraphFromHtml(escaped), { rev: '</script>', entries: [] })
  assert.equal(bootGraphFromHtml('<html><body>no boot</body></html>'), null)
  assert.equal(bootGraphFromHtml('<script>globalThis["__DSH_BOOT__"] = {broken</script>'), null)
})

test('expectedArtifactRev：与 vendor artifactRevision 同公式（stat 三元组 sha1 framedHash）', () => {
  // 金向量按 vendor 公式独立计算（client/modules/src/index.ts artifactRevision + framedHash）。
  assert.equal(expectedArtifactRev({ mtimeMs: 1764000000000.5, ctimeMs: 1764000000001.25, size: 782074 }), '921697d9dc42')
  const base = { mtimeMs: 100, ctimeMs: 200, size: 300 }
  const rev = expectedArtifactRev(base)
  assert.match(rev, /^[0-9a-f]{12}$/)
  assert.notEqual(expectedArtifactRev({ ...base, mtimeMs: 101 }), rev, 'mtime 变 → rev 变')
  assert.notEqual(expectedArtifactRev({ ...base, ctimeMs: 201 }), rev, 'ctime 变 → rev 变（原子 rename 必改 ctime）')
  assert.notEqual(expectedArtifactRev({ ...base, size: 301 }), rev, 'size 变 → rev 变')
  // vendor 漂移锁：公式源头还在（换 pin 时此断言先红，提醒重核）
  const vendor = read('vendor/dsh/packages/client/modules/src/index.ts')
  assert.ok(vendor.includes("framedHash('plugin-artifact', [String(baseline.mtimeMs), String(baseline.ctimeMs), String(baseline.size)])"),
    'vendor artifactRevision 公式变了——expectedArtifactRev 须重核')
})

test('artifactServedVerdict：boot graph 里 pack 条目 rev = 期望 rev 才算热载就绪', () => {
  const graph = { entries: [{ id: 'dsh-deep-research-pack', rev: 'newrev123456' }] }
  const ok = artifactServedVerdict({ graph, packId: 'dsh-deep-research-pack', expectedRev: 'newrev123456' })
  assert.equal(ok.ok, true)
  const stale = artifactServedVerdict({ graph, packId: 'dsh-deep-research-pack', expectedRev: 'otherrev000000' })
  assert.equal(stale.ok, false)
  assert.ok(stale.detail.includes('newrev123456'), '未就绪详情要带当前 rev 供诊断')
  const absent = artifactServedVerdict({ graph: { entries: [] }, packId: 'dsh-deep-research-pack', expectedRev: 'newrev123456' })
  assert.equal(absent.ok, false)
  assert.equal(artifactServedVerdict({ graph: null, packId: 'dsh-deep-research-pack', expectedRev: 'x' }).ok, false)
})

test('BUG-435 接线：up 复用遇漂移先 --sync-mirror；sync 模式不取启动锁（服务持锁期间可并发）', () => {
  const src = read('tools/channel/run-driver.ts')
  assert.ok(src.includes("'--sync-mirror'"), 'up 复用分支未调 sync-mirror——纯 client 漂移仍逼人整包重建')
  const body = read('tools/channel/boot-run-body.sh')
  assert.ok(body.includes('--sync-mirror'), 'body 缺 sync 模式')
  assert.match(body, /sync_mirror\(\)/, 'body 缺 sync_mirror 实现')
  const owner = read('tools/channel/start-channel.ts')
  assert.ok(owner.includes("'--sync-mirror'"), 'supervisor 未注册 sync 模式')
  assert.ok(owner.includes("mode !== '--drift-only' && mode !== '--sync-mirror'"),
    'sync 必须像 drift-only 一样跳过启动锁——服务生命期持有 home 锁，取锁的 sync 永远进不来')
  // 文档合同：guides/run-ops.md §0 必须写出快路径（报错文本承诺的路径要在操作指南里有名字）
  const guide = read('docs/guides/run-ops.md')
  assert.ok(guide.includes('--sync-mirror'), 'guides/run-ops.md 未登记 --sync-mirror')
})

// 负例留证 2026-12-05：BUG-637——run-driver.mjs 接收 --allow-stale-profile 却在 startOwnedChannel /
// mirrorDrift / syncMirror 子进程 env 构造时丢掉 DSH_ALLOW_STALE_PROFILE=1（非默认 profile 启动 exit 2 拒停）。
// 红配方：去掉 driverSubprocessEnv 或在 run-driver.mjs 子进程 env 构造处漏传 allowStaleProfile → 本例红。
test('BUG-637 driverSubprocessEnv & run-driver 接线：透传 DSH_ALLOW_STALE_PROFILE / profile / home / state', async () => {
  const mod = await import('../../../checks/lib/channel/run-channel.ts')
  assert.equal(typeof mod.driverSubprocessEnv, 'function', 'run-channel 须导出 driverSubprocessEnv')
  const withStale = mod.driverSubprocessEnv({
    baseEnv: { PATH: '/usr/bin' },
    devHome: '/tmp/h',
    stateDir: '/tmp/s',
    profile: 'custom',
    allowStaleProfile: true,
    workspace: '/tmp/w',
    port: '3198',
  })
  assert.equal(withStale.DSH_ALLOW_STALE_PROFILE, '1')
  assert.equal(withStale.DSH_RUN_PROFILE, 'custom')
  assert.equal(withStale.DSH_DEV_HOME, '/tmp/h')
  assert.equal(withStale.DSH_RUN_STATE_DIR, '/tmp/s')
  assert.equal(withStale.DSH_RUN_WORKSPACE, '/tmp/w')
  assert.equal(withStale.DSH_RUN_PORT, '3198')
  const withoutStale = mod.driverSubprocessEnv({
    baseEnv: { PATH: '/usr/bin' },
    devHome: '/tmp/h',
    stateDir: '/tmp/s',
    profile: 'deep-research',
    allowStaleProfile: false,
  })
  assert.equal(withoutStale.DSH_ALLOW_STALE_PROFILE, undefined)

  const src = read('tools/channel/run-driver.ts')
  assert.ok(src.includes('driverSubprocessEnv('), 'run-driver.mjs 必须通过 driverSubprocessEnv 统一构造子进程 env')
  const calls = src.match(/driverSubprocessEnv\(/g) ?? []
  assert.ok(calls.length >= 3, `startOwnedChannel / mirrorDrift / syncMirror 三处均须调用 driverSubprocessEnv（实见 ${calls.length} 次）`)
})

test('DSH 0.2.2 --inspector opt-in：默认关闭，开启时透传 DSH_DEV_INSPECTOR=1、隔离缓存键并挂载三合一观测栈', async () => {
  const { driverSubprocessEnv } = await import('../../../checks/lib/channel/run-channel.ts')
  const { probeCacheKeyOf } = await import('../../../checks/lib/channel/channel-cache.ts')
  const offEnv = driverSubprocessEnv({ baseEnv: { PATH: '/usr/bin' }, inspector: false })
  assert.equal(offEnv.DSH_DEV_INSPECTOR, undefined, '默认不启用 inspector')
  const onEnv = driverSubprocessEnv({ baseEnv: { PATH: '/usr/bin' }, inspector: true })
  assert.equal(onEnv.DSH_DEV_INSPECTOR, '1', '--inspector 必须透传 DSH_DEV_INSPECTOR=1')

  const kOff = probeCacheKeyOf({ packFingerprint: 'p', runtime: 'r', devShell: 'd', probeSource: 's', profile: 'deep-research', inspector: '' })
  const kOn = probeCacheKeyOf({ packFingerprint: 'p', runtime: 'r', devShell: 'd', probeSource: 's', profile: 'deep-research', inspector: '1' })
  assert.notEqual(kOff, kOn, '--inspector 必须与普通模式隔离探针缓存键')

  const body = read('tools/channel/boot-run-body.sh')
  assert.match(body, /DSH_DEV_INSPECTOR:-0/, 'boot-run-body.sh 必须默认关闭 inspector')
  assert.ok(body.includes('@deepseek-ai/dsh-experimental-inspector'), 'overlay 须挂载 experimental-inspector')
  assert.ok(body.includes('@deepseek-ai/dsh-experimental-session-inspector'), 'overlay 须挂载 session-inspector')
  assert.ok(body.includes('@deepseek-ai/dsh-experimental-client-ui-stats'), 'overlay 须挂载 client-ui-stats')
  assert.ok(body.indexOf('channel-meta.json') !== -1 && body.indexOf('channel-meta.json') < body.indexOf('boot-run: boot web'), 'channel-meta.json 必须在起 web 之前落盘')
})

test('channel-meta 复用：缺/坏/互斥/模式双向不一致都拒绝，同参才允许写 probe-cache', async () => {
  const { channelReuseDecision, devLaunchFlagsOf, mayWriteProbeCache } = await import('../../../checks/lib/channel/channel-reuse.ts')
  const requested = {
    profile: 'deep-research',
    workspace: '/repo/research-workspace',
    inspector: false,
    mcp: true,
    diag: true,
    livePort: 3083,
  }
  const meta = (over: Record<string, unknown> = {}): string => JSON.stringify({
    schemaVersion: 1,
    profile: 'deep-research',
    port: 3083,
    workspace: '/repo/research-workspace',
    inspector: false,
    mcp: true,
    diag: true,
    startedAt: '2026-12-12T00:00:00.000Z',
    ...over,
  })
  const missing = channelReuseDecision(null, requested)
  assert.equal(missing.kind, 'legacy-missing')
  assert.equal(mayWriteProbeCache(missing), false)
  assert.equal(channelReuseDecision(undefined, requested).kind, 'legacy-missing')
  assert.equal(channelReuseDecision('', requested).kind, 'corrupt')
  assert.equal(channelReuseDecision('{', requested).kind, 'corrupt')
  assert.equal(channelReuseDecision(meta({ schemaVersion: 2 }), requested).kind, 'corrupt')
  assert.equal(channelReuseDecision(meta({ inspector: 'false' }), requested).kind, 'corrupt')
  assert.equal(channelReuseDecision(meta({ startedAt: '' }), requested).kind, 'corrupt')
  assert.equal(channelReuseDecision(meta({ port: 3099 }), requested).kind, 'mismatch')
  const inspectorOnLive = channelReuseDecision(meta({ inspector: true }), requested)
  assert.equal(inspectorOnLive.kind, 'mismatch')
  assert.equal(mayWriteProbeCache(inspectorOnLive), false)
  const plainOnInspector = channelReuseDecision(meta(), { ...requested, inspector: true })
  assert.equal(plainOnInspector.kind, 'mismatch')
  assert.equal(mayWriteProbeCache(plainOnInspector), false)
  assert.equal(channelReuseDecision(meta({ mcp: false }), requested).kind, 'mismatch')
  assert.equal(channelReuseDecision(meta({ diag: false }), requested).kind, 'mismatch')
  assert.equal(channelReuseDecision(meta({ profile: 'other' }), requested).kind, 'mismatch')
  assert.equal(channelReuseDecision(meta({ workspace: '/elsewhere' }), requested).kind, 'mismatch')
  const same = channelReuseDecision(meta(), requested)
  assert.equal(same.kind, 'compatible')
  assert.equal(mayWriteProbeCache(same), true)
  assert.equal(mayWriteProbeCache(channelReuseDecision(null, requested)), false, '缺 meta 即使请求是默认开关也不许写缓存')

  assert.deepEqual(devLaunchFlagsOf({}), { mcp: true, diag: true, inspector: false })
  assert.equal(devLaunchFlagsOf({ DSH_DEV_INSPECTOR: '1' }).inspector, true)
  assert.equal(devLaunchFlagsOf({}, true).inspector, true)
  assert.equal(devLaunchFlagsOf({ MCP_PLAYWRIGHT: '0' }).mcp, false)
  assert.equal(devLaunchFlagsOf({ MCP_PLAYWRIGHT: 'true' }).mcp, false, '只有字面量 1 为开')
  assert.equal(devLaunchFlagsOf({ DSH_DEV_DIAG: '0' }).diag, false)
  // 空串 = 未设置（bash 的 ${VAR:-default} 同义）；两边不同义会每次 up 都判不一致并重建
  assert.deepEqual(devLaunchFlagsOf({ MCP_PLAYWRIGHT: '', DSH_DEV_DIAG: '', DSH_DEV_INSPECTOR: '' }), { mcp: true, diag: true, inspector: false })

  const driver = read('tools/channel/run-driver.ts')
  assert.ok(driver.includes('channelReuseDecision('), 'run-driver 复用前必须调用 channelReuseDecision')
  assert.ok(driver.includes('submitted && allowProbeCache'), '模式不一致时不得写 probe-cache.json')
  assert.ok(driver.includes('!forceProbe && trustProbeCache && drift?.clean === true'), '模式不一致重建后不得命中旧 probe-cache')
  assert.ok(driver.includes('trustProbeCache = false'), '拒绝静默复用并重建时必须丢掉旧缓存信任')
})

// 负例留证 2026-12-20：BUG-866——rebuildChannelFromDrift 的 rmSync(profileDir) 把用户层提前删掉，
// boot-run-body 判 fresh-install 跳过 USER_PATCH_BACKUP；修复后不删目录，改用 DSH_RUN_REBUILD=1
// 环境让 boot-run-body 走「备份 → 重建 → 恢复」，失败分支也不丢备份。
test('BUG-866：自愈重建不再 rmSync(profileDir)，而是给子进程 DSH_RUN_REBUILD=1 走备份重建', async () => {
  const { driverSubprocessEnv } = await import('../../../checks/lib/channel/run-channel.ts')
  const on = driverSubprocessEnv({ baseEnv: { PATH: '/usr/bin' }, rebuild: true })
  assert.equal(on.DSH_RUN_REBUILD, '1')
  assert.equal(driverSubprocessEnv({ baseEnv: { PATH: '/usr/bin' } }).DSH_RUN_REBUILD, undefined)
  const src = read('tools/channel/run-driver.ts')
  assert.doesNotMatch(src, /rmSync\s*\(\s*profileDir\b/, 'rebuildChannelFromDrift 不得提前 rmSync(profileDir)')
  assert.match(src, /startOwnedChannel\(\{[^\n]*\brebuild:\s*true\b/, '自愈重建的 startOwnedChannel 必须带 rebuild:true')
})

// 负例留证 2026-12-20：BUG-871——stopChannelForRebuild 对 lsof 找到的端口全部监听者发 SIGTERM/SIGKILL，
// 不核归属：无关本地服务占同一端口会被误杀。修复后只剩 owner(run-driver.pid) 的子孙 pid，foreign 拒绝。
test('BUG-871 run-driver：pid 归属沿 ppid 链核 owner；foreign listener 不杀', async () => {
  const { pidDescendsFrom } = await import('../../../checks/lib/channel/run-channel.ts')
  const tree = new Map<number, number>([[30, 20], [20, 10], [10, 1], [40, 1]])
  const parentOf = (pid: number): number | null => tree.get(pid) ?? null
  assert.equal(pidDescendsFrom(30, 10, parentOf), true, '孙 pid 属于 owner')
  assert.equal(pidDescendsFrom(20, 20, parentOf), true, 'owner 自身（若监听）算')
  assert.equal(pidDescendsFrom(40, 10, parentOf), false, '另一棵进程树的 pid 不得误杀')
  assert.equal(pidDescendsFrom(99, 10, parentOf), false, '未知父 pid 不猜')
  assert.equal(pidDescendsFrom(30, null, parentOf), false, '无 owner pid 时一律不认')
  const src = read('tools/channel/run-driver.ts')
  assert.match(src, /readFileSync\(pidFile, 'utf8'\)/, 'stop 归属必须读 run-driver.pid')
  assert.match(src, /pidDescendsFrom\(Number\(pid\), ownerPid, parentPidOf\)/, '必须用 ppid 归属谓词筛监听者')
  assert.match(src, /不属于本通道 owner/, 'foreign listener 必须拒绝误杀并报错')
})

test('ps EPERM 回退：lsof -FpR 的 R<ppid> 解析（不猜未知父 pid）', async () => {
  const { parentPidFromLsofOutput } = await import('../../../checks/lib/channel/run-channel.ts')
  assert.equal(parentPidFromLsofOutput('p44504\nR11822\nfcwd\n'), 11822, '解析 lsof -FpR 的 PPID 字段')
  assert.equal(parentPidFromLsofOutput('p44504\n'), null, '无 R 字段 = 未知')
  assert.equal(parentPidFromLsofOutput(''), null)
})

// 负例留证 2026-12-25：BUG-1232 — run-driver probe 先判 channelState().alive 再做 mirrorDrift/probe。
test('BUG-1232: run-driver probe checks channelState().alive before mirrorDrift/probe', () => {
  const src = read('tools/channel/run-driver.ts')
  const start = src.indexOf("if (sub === 'probe')")
  const end = src.indexOf("if (isCli && sub !== 'up')")
  assert.ok(start >= 0)
  const block = src.slice(start, end)
  assert.match(block, /if \(!s\.alive\)/)
  assert.ok(block.indexOf('!s.alive') < block.indexOf('mirrorDrift()'))
})
