// e-workspace.ts — 域 E · 工作区生成物：手册/模板/种子/overlay 与版本单源。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { ROOT, PACK, fail, isGateActive, note } from '../context.ts'
import { T0_HARD_MAX_CHARS, T0_TRIGGER_CHARS, T0_WARN_CHARS } from '../../lib/repo/content-budget.ts'
import { artifactFreshness, packInputRoots } from '../../lib/shared/artifact-freshness.ts'
import { collectReleaseAnchorInput, evaluateRelease } from '../../lib/repo/release-anchor.ts'
import { distManualBodyProblem } from '../../lib/repo/dist-manual-body.ts'
import { fieldOf, isRecord } from '../../lib/shared/unknown-readers.ts'

/** 本门禁读取的 package.json 面（发布边界 / 版本 / 制品条目对账）。 */
interface GatePackageManifest {
  version: string
  files?: string[]
  engines?: { dsh?: string; node?: string }
  dsh?: { bundle?: { patch?: string[] } }
  exports?: Record<string, unknown>
}

/** 读 JSON 文件并收口成记录（畸形 = fail-loud 抛出，不静默当成空清单）。 */
const readJsonRecord = (path: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(parsed)) throw new TypeError(`${path} 不是 JSON 对象`)
  return parsed
}

/** package.json → 发布边界视图（逐字段判类型；缺 version = null，由调用方判红）。 */
const packageManifestOf = (value: unknown): GatePackageManifest | null => {
  const version = fieldOf(value, 'version')
  if (typeof version !== 'string' || version === '') return null
  const filesRaw = fieldOf(value, 'files')
  const exportsRaw = fieldOf(value, 'exports')
  const enginesDsh = fieldOf(fieldOf(value, 'engines'), 'dsh')
  const enginesNode = fieldOf(fieldOf(value, 'engines'), 'node')
  const patchRaw = fieldOf(fieldOf(fieldOf(value, 'dsh'), 'bundle'), 'patch')
  const manifest: GatePackageManifest = {
    version,
    files: Array.isArray(filesRaw) ? filesRaw.filter((f): f is string => typeof f === 'string') : [],
  }
  if (isRecord(exportsRaw)) manifest.exports = exportsRaw
  if (typeof enginesDsh === 'string' || typeof enginesNode === 'string') {
    manifest.engines = {
      ...(typeof enginesDsh === 'string' ? { dsh: enginesDsh } : {}),
      ...(typeof enginesNode === 'string' ? { node: enginesNode } : {}),
    }
  }
  if (Array.isArray(patchRaw)) manifest.dsh = { bundle: { patch: patchRaw.filter((p): p is string => typeof p === 'string') } }
  return manifest
}

/** 读发布边界 pack package.json；不可读/缺 version = 本门禁先红，回退空版本让下游对账继续暴露差异。 */
const readPackManifest = (gate: string): GatePackageManifest => {
  const manifest = packageManifestOf(readJsonRecord(join(PACK, 'package.json')))
  if (manifest !== null) return manifest
  fail(gate, 'packages/deep-research-pack/package.json 不可读/缺 version 字段——发布边界不可判')
  return { version: '' }
}

export function runE() {
// ── content-shape（D40：研究内容在包内，不在工作区）──
// 手册 = content/manual.md（src/content 以 runtime context 注入）；模板 = content/templates/run/ 八件；
// 包内不再有 workspace/ 种子、seed.json 或 scaffold；files 白名单必须含 content/**。
  if (isGateActive('content-shape')) {
    const gate = 'content-shape'
  const manualPath = join(PACK, 'content', 'manual.md')
  if (!existsSync(manualPath)) fail(gate, 'packages/deep-research-pack/content/manual.md 缺席——研究手册必须随包')
  else {
      const manual = readFileSync(manualPath, 'utf8')
    if (manual.trim() === '') fail(gate, 'content/manual.md 为空')
    // 常驻面预算（2026-11-11 两级）：12,288 = 失控硬顶（历史值 11,227 + ~9% 余量）；
    // 10,000 = 首刀后的下放触发，由 tests/pack/contract/content-disclosure.spec.ts 把守。两个数只住
    // checks/lib/repo/content-budget.ts。超硬顶先下放/压缩，不直接抬顶（抬顶须同变更登记理由）。
    // 准入规则（2026-11-10，claim-verdict 落地时定）：manual 只收**每个角色不加载任何 skill 也必须
    // 知道**的不变量与索引；**程序住 skill、结构住 template**。撞顶时处置序 = 下放 > 压缩 > 升顶；
    // 实例 = plan.md 的 W 语法搬模板+research-planning skill、claim 细则搬 claim-verdict skill。
    if (manual.length > T0_HARD_MAX_CHARS)
        fail(gate, `content/manual.md ${manual.length} 字符 > ${T0_HARD_MAX_CHARS} 硬顶——模型可见常驻面先下放/压缩，不扩顶`)
    else if (manual.length > T0_WARN_CHARS)
        note(gate, `content/manual.md ${manual.length}/${T0_TRIGGER_CHARS} 字符（下放触发余量仅 ${Math.max(0, T0_TRIGGER_CHARS - manual.length)}）——建议尽快将细则下放至 content/generic/`)
    const vars = [...manual.matchAll(/{{([^}]+)}}/g)].map(m => m[1])
    const unexpected = vars.filter(v => v !== 'research_pack_root')
    if (unexpected.length > 0) fail(gate, `content/manual.md 出现未注册插值 {{${unexpected[0]}}}——只有 research_pack_root 由 src/content 注册`)
  }
    for (const t of ['run.md', 'question.md', 'topics.md', 'plan.md', 'leads.md', 'evidence-entry.md', 'findings.md', 'final.md']) {
      if (!existsSync(join(PACK, 'content', 'templates', 'run', t))) fail(gate, `content/templates/run/ 缺模板 ${t}`)
  }
    if (existsSync(join(PACK, 'workspace'))) fail(gate, 'packages/deep-research-pack/workspace/ 在场——D40 后内容只在 content/，不再有工作区种子')
  const pkg: GatePackageManifest = readPackManifest(gate)
  if ((pkg.files ?? []).some(f => f.startsWith('workspace/'))) fail(gate, 'package.json files 仍含 workspace/**——种子已退役')
  if (!(pkg.files ?? []).some(f => f.startsWith('content/'))) fail(gate, 'package.json files 缺 content/**——手册/模板不会随包发布')
}

  // ── dev-runtime-clean（tools/ 只住源码驱动；运行态必须住 runtime/ 或研究工作区）──
  // 为什么：tools/ 是源码驱动目录，运行态住 runtime/（harness-home / smoke-workspace）或研究工作区。
  // 2026-10-25 数据边界审计实测 tools/harness-home/ 里躺着 run bundle；.gitignore 能挡 git，挡不住
  // cp -r/打包目录。本门禁把“tools/ 无运行态”变成机械事实（不扫 tracked，直接看盘）。
  if (isGateActive('dev-runtime-clean')) {
    const gate = 'dev-runtime-clean'
  const dev = join(ROOT, 'tools')
  const forbidden: string[] = []
  // 防空语料（2026-12-09）：根存在性守卫挡不住「职责子目录被删/改名」或「目录在、内容被搬空」——
  // 那时 walk 走 0 个文件、forbidden 为空，门禁会以「无运行态」静默变绿（扫描面悄悄收窄 = 门禁失效）。
  // 判据 = 职责子目录闭集逐一在场且非空（比一个总文件数下限更可测、也更不容易随目录增删腐烂）。
  const EXPECTED_TOOL_DIRS = ['build', 'channel', 'clean', 'hooks', 'record', 'release', 'test'] as const
  let visited = 0
  const walk = (dir: string, rel = ''): void => {
      for (const ent of readdirSync(dir, { withFileTypes: true })) {
        if (ent.name === 'node_modules' || ent.name === '.git') continue
      const p = join(dir, ent.name)
      const r = rel === '' ? ent.name : `${rel}/${ent.name}`
      if (ent.isDirectory()) {
          if (ent.name === 'harness-home' || ent.name === 'sessions' || ent.name.startsWith('drt_')) forbidden.push(`tools/${r}`)
        walk(p, r)
      } else {
          visited++
        if (ent.name === '.credentials' + '.yaml') forbidden.push(`tools/${r}`)
      }
    }
    };
    if (!existsSync(dev)) fail(gate, 'tools/ 缺席——源码驱动目录不在位')
  else walk(dev)
  if (forbidden.length > 0)
      fail(gate, `tools/ 下出现运行态：${forbidden.slice(0, 5).join('、')}${forbidden.length > 5 ? '…' : ''}——运行态住 runtime/ 或研究工作区（迁移/清理后再提交；见 contracts/git-boundary.md）`)
  else {
      const countFiles = (dir: string): number => readdirSync(dir, { withFileTypes: true })
        .reduce((sum, ent) => sum + (ent.isDirectory() ? countFiles(join(dir, ent.name)) : 1), 0)
      const shrunk = EXPECTED_TOOL_DIRS
        .map(name => [name, existsSync(join(dev, name)) ? countFiles(join(dev, name)) : -1] as const)
        .filter(([, files]) => files <= 0)
    if (shrunk.length > 0) {
        fail(gate, `防空语料：职责子目录闭集被收窄——${shrunk.map(([name, files]) => `tools/${name}/（${files === -1 ? '缺席' : '0 个文件'}）`).join('、')}；空扫描不许算「无运行态」`)
    } else note(gate, `tools/ 无运行态（${visited} 个文件已扫：harness-home / drt_* / sessions / 凭据）`)
  }
}

  // ── overlay-fresh（源码域 overlay 是**生成物**——由 tools/record/render-overlay.ts 从 pack
  //    渲染；改 pack 后不重渲染即红。0.1.7 preset 重设计后 overlay 必须携带 preset 行，两处手写
  //    必然漂移，故改成生成 + 新鲜度门禁（vendor 的"生成 + freshness"形态；本仓首个 tracked
  //    生成物，登记在 discipline-map 源 7）。）──
  if (isGateActive('overlay-fresh')) {
    const gate = 'overlay-fresh'
  const overlayPath = join(ROOT, 'tools', 'record', 'research.overlay.yml')
  // 防空语料（2026-12-09）：旧版全押子进程退出码——生成物与渲染结果同时为空时 `--check` 也会 exit 0，
  // 门禁以「新鲜」静默变绿。先判语料在场且非空，再让渲染器说话。
  if (!existsSync(overlayPath)) {
      fail(gate, 'tools/record/research.overlay.yml 缺席——生成物必须在库（跑 `node tools/record/render-overlay.ts`）')
  } else if (readFileSync(overlayPath, 'utf8').trim() === '') {
      fail(gate, '防空语料：tools/record/research.overlay.yml 为空——空生成物 / 空渲染结果同时在场时 `--check` 会假绿，先重生成')
  } else {
      const r = spawnSync(process.execPath, ['tools/record/render-overlay.ts', '--check'], { cwd: ROOT, encoding: 'utf8' })
    if (r.status !== 0) {
        const first = `${r.stderr}${r.stdout}`.trim().split('\n').filter(Boolean)[0]
      fail(gate, first ?? 'tools/record/research.overlay.yml 与 pack 渲染结果不一致——跑 `node tools/record/render-overlay.ts` 重生成')
    }
  }
  }

  // ── release-version（发布版本单一源：root/pack 镜像 + mcp 源码包同号；git tag 已指历史 commit 即红；脏树版本 bump 放行（dirty 例外）；export-dist 同源前置拦）──
  // 病根：仓库出现过 root 0.1.0 / pack 0.1.1 / tag 0.1.2 三套版本，或已打 tag 后仍用旧号重写 _dist。
  // 规则正本 = docs/contracts/release.md：发布版本 = pack version；root 必须镜像；
  // CI 不假定 tag 在场，无 `.git` 或未拉取该 tag 时安全放行（只拦已指历史 commit 的旧 tag 复用，不阻断升版）。
  if (isGateActive('release-version')) {
    const gate = 'release-version'
  const readVersion = (rel: string): string | null => {
      let parsed: unknown
      try { parsed = JSON.parse(readFileSync(join(ROOT, rel), 'utf8')) }
      catch (e) {
        const code = e !== null && typeof e === 'object' && 'code' in e && typeof e.code === 'string' && e.code !== '' ? e.code : null
        const detail = code ?? (e instanceof Error ? e.message : String(e))
        fail(gate, `${rel} 不可读/不是合法 JSON（${detail}）——发布版本源不可判`)
        return null
      }
      const pkg = packageManifestOf(parsed)
      if (pkg === null) {
        fail(gate, `${rel} 不是 JSON 对象或缺 version 字段——发布版本源不可判`)
        return null
      }
      return pkg.version
    };
    const rootVersion = readVersion('package.json')
  const packVersion = readVersion('packages/deep-research-pack/package.json')
  const mcpVersion = readVersion('mcp/package.json')
  if (rootVersion !== null && packVersion !== null) {
      const problems = evaluateRelease({
        ...collectReleaseAnchorInput({
          rootVersion,
          packVersion,
          runGit: args => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }),
        }),
        checkHeadTag: false,
      })
    for (const p of problems) fail(gate, `[${p.code}] ${p.message}`)
  }
  if (packVersion !== null && mcpVersion !== null && mcpVersion !== packVersion) {
      fail(gate, `mcp/package.json version ${mcpVersion} ≠ pack version ${packVersion}——mcp 源码包必须镜像同一版本号（当前不进入发布链，仍保持版本同源）`)
  }
  }

  // ── dist-manual-version（dist 导出合同：_dist/安装手册.md 表头版本/tarball 与正文一致性，原 dist-manual-fresh 已并入）──
  //    生成器 = tools/release/export-dist.ts，版本 bump 或改手册源须同 diff 重导出；导出目的地 = _dist/（tarball gitignored）。──
  if (isGateActive('dist-manual-version')) {
    const gate = 'dist-manual-version'
  const manualPath = join(ROOT, '_dist', '安装手册.md')
  const sourcePath = join(ROOT, 'tools', 'release', 'product-manual.md')
  if (!existsSync(manualPath)) {
      fail(gate, '_dist/安装手册.md 缺席——tracked 生成物必须在库（跑 `node tools/release/export-dist.ts` 导出）')
  } else {
      const manual = readFileSync(manualPath, 'utf8')
    const pack: GatePackageManifest = readPackManifest(gate)
    const packVersion = pack.version
    const head = manual.split('\n').slice(0, 10).join('\n')
    const m = head.match(/\|\s*版本\s*\|\s*(\S+)\s*\|/)
    if (!m) {
        fail(gate, '_dist/安装手册.md: 表头 10 行内无「| 版本 | … |」行——手册是 tools/release/export-dist.ts 的生成物，勿手写；跑 `node tools/release/export-dist.ts` 重生成')
    } else if (m[1] !== packVersion) {
        fail(gate, `_dist/安装手册.md: 表头版本 ${m[1]} ≠ pack package.json 的 ${packVersion}——版本 bump 必须同 diff 重导出（跑 \`node tools/release/export-dist.ts\` 后提交）`)
    }
      const t = head.match(/\|\s*安装包\s*\|\s*`([^`]+)`/)
    if (!t || t[1] !== `dsh-deep-research-pack-${packVersion}.tgz`) {
        fail(gate, `_dist/安装手册.md: 表头未指名当前 tarball dsh-deep-research-pack-${packVersion}.tgz——手册与旁边的产物漂移，重导出`)
    }
      const source = existsSync(sourcePath) ? readFileSync(sourcePath, 'utf8') : null
      const bodyProblem = distManualBodyProblem(source, manual, {
        version: packVersion,
        tarballName: `dsh-deep-research-pack-${packVersion}.tgz`,
        dshEngine: pack.engines?.dsh ?? '',
        nodeEngine: pack.engines?.node ?? '',
      })
      if (bodyProblem !== null) fail(gate, bodyProblem)
    }
  }

  // ── dist-tarball（发布制品与 tracked 手册/源包同源及构建指纹新鲜度，原 dist-freshness 已并入；tarball gitignored，缺席时明确 note）──
  // 依据：2026-11-11 / 2026-11-15 接手诊断。存在 _dist/dsh-deep-research-pack-<version>.tgz 时：
  //   ① 手册 sha256 = 制品 sha256；② 制品 package.json version = pack version；
  //   ③ dsh.bundle.patch 与 lib exports、templates 在包内；④ pack lib/ 在场时通过 build-manifest 对齐 artifactFreshness。
  // 缺席（clean clone / 源码 handoff）→ note，不静默；发布前跑 export-dist。
  if (isGateActive('dist-tarball')) {
    const gate = 'dist-tarball'
  const pack: GatePackageManifest = readPackManifest(gate)
  const tarball = join(ROOT, '_dist', `dsh-deep-research-pack-${pack.version}.tgz`)
  const manifestPath = join(ROOT, '_dist', 'build-manifest.json')
  if (!existsSync(tarball)) {
      note(gate, `_dist/dsh-deep-research-pack-${pack.version}.tgz 缺席（clean clone / 源码 handoff）——制品 sha/内容与源指纹检查跳过；发布/移交前跑 node tools/release/export-dist.ts`)
  } else {
      const manualPath = join(ROOT, '_dist', '安装手册.md')
    if (!existsSync(manualPath)) {
        fail(gate, '_dist/安装手册.md 缺席——跑 node tools/release/export-dist.ts')
    } else {
        const manual = readFileSync(manualPath, 'utf8')
      const m = manual.match(/\|\s*sha256\s*\|\s*`([0-9a-f]{64})`\s*\|/)
      const actual = createHash('sha256').update(readFileSync(tarball)).digest('hex')
      if (!m) fail(gate, '_dist/安装手册.md 表头缺 sha256 行——手册是生成物，跑 node tools/release/export-dist.ts')
      else if (m[1] !== actual) fail(gate, `_dist/安装手册.md 的 sha256 ${m[1]} ≠ 制品 ${actual}——手册与 tarball 漂移，重导出`)
    }
      const listed = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
    if (listed.status !== 0) {
        fail(gate, `_dist/dsh-deep-research-pack-${pack.version}.tgz 不可读（tar exit ${listed.status}）——重导出`)
    } else {
        const entries = new Set(listed.stdout.split('\n').filter(Boolean))
      const packedPkg = spawnSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' })
      let packedVersion: string | null = null
      try {
        const packedRaw: unknown = JSON.parse(packedPkg.stdout)
        const packedVersionField = fieldOf(packedRaw, 'version')
        packedVersion = typeof packedVersionField === 'string' ? packedVersionField : null
      } catch { /* 下面统一报红 */ }
        if (packedVersion !== pack.version) {
          fail(gate, `tarball 内 package.json version = ${String(packedVersion)} ≠ pack ${pack.version}——重导出`)
      }
        const targets = (pack.dsh?.bundle?.patch ?? []).map(p => `package/${p.replace(/^\.\//, '')}`)
      const libEntries = Object.values(pack.exports ?? {})
          .map(value => (typeof value === 'object' && value !== null ? ('default' in value ? value.default : undefined) : value))
          .filter((value): value is string => typeof value === 'string' && value.startsWith('./lib/'))
          .map(value => `package/${value.slice(2)}`)
      if (libEntries.length === 0) fail(gate, 'exports 解析不出任何 ./lib/ 入口——制品入口检查失去语料（防空）')
      const templatesDir = join(PACK, 'content', 'templates', 'run')
      const templates = existsSync(templatesDir)
          ? readdirSync(templatesDir, { withFileTypes: true }).filter(e => e.isFile()).map(e => `package/content/templates/run/${e.name}`)
          : []
      if (templates.length === 0) fail(gate, '源 content/templates/run/ 为空——制品内容检查失去语料（防空）')
      const missing = [...targets, ...libEntries, ...templates].filter(p => !entries.has(p))
      if (missing.length > 0) fail(gate, `tarball 缺源包条目：${missing.slice(0, 6).join('、')}${missing.length > 6 ? '…' : ''}——重导出（制品与 HEAD 源漂移）`)
    }
      if (!existsSync(join(PACK, 'lib'))) {
        note(gate, `_dist/dsh-deep-research-pack-${pack.version}.tgz 在场但 pack lib/ 缺席（接收方/未构建形态）——源指纹以发送方 release-check --handoff 为准，接收方用 --receiver 对账`)
    } else if (!existsSync(manifestPath)) {
        fail(gate, `_dist/dsh-deep-research-pack-${pack.version}.tgz 与 pack lib/ 在场，但缺 _dist/build-manifest.json——无法证明制品↔源同源；跑 node tools/release/export-dist.ts 重导出`)
    } else {
        const freshness = artifactFreshness(tarball, packInputRoots(PACK), { manifestPath })
      if (!freshness.fresh) {
          fail(gate, `_dist/dsh-deep-research-pack-${pack.version}.tgz 不是由当前 pack 源生成（${freshness.mode}: ${freshness.reason}）——发送方跑 node tools/release/export-dist.ts 重建；接收方对账用 node checks/release/release-check.ts --receiver`)
      }
      }
    }
  }

// ══ 域 F · 仓规与开发环境（symlink/敏感物/门禁自反/入口链/端口/提交纪律） ══
}
