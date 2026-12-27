// b-pack.ts — 域 B · pack 与驾驶舱：preset/bundle 形状、client 半声明、keyed 字面量、构成正本登记。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'
import ts from 'typescript'
import { satisfiesVersion } from '../../../packages/deep-research-pack/src/lib/shared/version-range.ts'
import { displayMetaTargetsOf, packSpecifiersOf, readmeUserSectionIssues, type PackManifest } from '../../lib/repo/shipped-surface.ts'
import { cockpitRegistryProblems } from '../../lib/repo/docs-reference.ts'
import { ROOT, PACK, PRESETS, VENDOR_TAG, fail, isGateActive, walk, walkMany, trackedFiles } from '../context.ts'
import { SKILL_MAX_CODEPOINTS, codepointLength } from '../../lib/repo/content-budget.ts'
import { runPackDeps } from './b-pack-deps.ts'
import { fieldOf, isRecord, textOfStrict } from '../../lib/shared/unknown-readers.ts'

/** 读 JSON 文件并收口成记录（畸形 = fail-loud 抛出，不静默当成空清单）。 */
const readJsonRecord = (path: string): Record<string, unknown> => {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(parsed)) throw new TypeError(`${path} 不是 JSON 对象`)
  return parsed
}

/** package.json → 发布面清单子集（只投影 PackManifest 关心的字段，逐字段判类型）。 */
const packManifestOf = (pkg: Record<string, unknown>): PackManifest => {
  const filesRaw = fieldOf(pkg, 'files')
  const exportsRaw = fieldOf(pkg, 'exports')
  const manifest: PackManifest = {}
  if (Array.isArray(filesRaw)) manifest.files = filesRaw.filter((f): f is string => typeof f === 'string')
  if (isRecord(exportsRaw)) manifest.exports = exportsRaw
  return manifest
}

export function runB() {
// ── preset-structure（0.1.7 形态：presets/<role>.patch.yml 一条 @deepseek-ai/dsh-agent-preset
//    行，行内 config 带 id/name/description/order/plugins；角色技能仍在 presets/<role>/skills/，
//    ≥1 个且 frontmatter name = 目录名）──
  if (isGateActive('preset-structure')) {
    const gate = 'preset-structure'
  if (!existsSync(PRESETS)) fail(gate, `presets 目录不存在: ${relative(ROOT, PRESETS)}`)
  else {
      const patches = readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml'))
    if (patches.length === 0) fail(gate, 'presets/ 下没有任何 <role>.patch.yml（0.1.7 preset = 一条行）')
    for (const f of patches) {
        const id = f.replace(/\.patch\.yml$/, '')
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) fail(gate, `角色 id 不合规: ${id}（须 ^[a-z0-9][a-z0-9-]*$）`)
      const yml = readFileSync(join(PRESETS, f), 'utf8')
      if (!new RegExp(`^\\s*- id: preset-${id}\\s*$`, 'm').test(yml))
          fail(gate, `${f}: 缺 \`- id: preset-${id}\` 声明行`)
      if (!/^\s+name:\s*'@deepseek-ai\/dsh-agent-preset'\s*$/m.test(yml))
          fail(gate, `${f}: 声明行 name 须为 '@deepseek-ai/dsh-agent-preset'`)
      for (const field of ['id:', 'name:', 'description:', 'order:', 'plugins:']) {
          if (!new RegExp(`^\\s+${field}`, 'm').test(yml)) fail(gate, `${f}: config 缺字段 ${field}`)
      }
        // 时钟行（D32）：日期类事实必须有原生读数来源，每个角色统一挂 time-context。
        // 缺席不是风格问题——手册的日期契约会退回「用网页校准」，实测 4 处 journal 未来日期。
        const clocks = [...yml.matchAll(/^\s*- id: time-context\s*$/gm)].length
      if (clocks !== 1) fail(gate, `${f}: 须恰有一条 \`- id: time-context\`（D32 时钟行，当前 ${clocks} 条）——补 \`- id: time-context\` + name: '@deepseek-ai/dsh-time-context'`)
      else if (!/^\s+name:\s*'@deepseek-ai\/dsh-time-context'\s*$/m.test(yml))
          fail(gate, `${f}: time-context 行的 name 须为 '@deepseek-ai/dsh-time-context'`)
      const skillsDir = join(PRESETS, id, 'skills')
      if (!existsSync(skillsDir)) { fail(gate, `${id}: 缺 presets/${id}/skills/`); continue }
        const skills = readdirSync(skillsDir, { withFileTypes: true }).filter(d => d.isDirectory())
      if (skills.length === 0) fail(gate, `${id}: skills/ 下没有任何技能目录`)
      for (const s of skills) {
          const skillMd = join(skillsDir, s.name, 'SKILL.md')
        if (!existsSync(skillMd)) { fail(gate, `${id}: skills/${s.name}/ 缺 SKILL.md`); continue }
          const skillText = readFileSync(skillMd, 'utf8')
          const fm = skillText.split('---')
        if (fm.length < 3) { fail(gate, `${id}/skills/${s.name}/SKILL.md: 缺 frontmatter`); continue }
          if (!new RegExp(`^name:\\s*${s.name}\\s*$`, 'm').test(fm[1] ?? ''))
            fail(gate, `${id}/skills/${s.name}/SKILL.md: frontmatter name ≠ 目录名`)
          const codepoints = codepointLength(skillText)
          if (codepoints > SKILL_MAX_CODEPOINTS) {
            fail(gate, `${id}/skills/${s.name}/SKILL.md: ${codepoints} 码点 > ${SKILL_MAX_CODEPOINTS}（dsh-base tool-result-pruner 裁剪阈值）——将低频细则下放至同目录 references/*.md 并从正文点名`)
          }
          const refsDir = join(skillsDir, s.name, 'references')
          const diskRefs = existsSync(refsDir)
            ? readdirSync(refsDir, { withFileTypes: true }).filter(e => e.isFile() && e.name.endsWith('.md')).map(e => e.name).sort()
            : []
          const mentionedRefs = [...new Set([...skillText.matchAll(/\breferences\/([A-Za-z0-9._-]+\.md)\b/g)].map(m => m[1] ?? '').filter(Boolean))].sort()
          for (const file of diskRefs) {
            if (!mentionedRefs.includes(file)) {
              fail(gate, `${id}/skills/${s.name}/references/${file}: 未被 SKILL.md 点名（孤儿 reference）`)
            }
          }
          for (const ref of mentionedRefs) {
            if (!existsSync(join(refsDir, ref))) {
              fail(gate, `${id}/skills/${s.name}/SKILL.md: references/${ref} 悬空指针（文件不在盘）`)
            }
          }
      }
      }
    }
  }

  // ── pack-bundle-compat（dsh.bundle.patch 指向真实文件；engines.dsh 覆盖当前 vendor tag）──
  if (isGateActive('pack-bundle-compat')) {
    const gate = 'pack-bundle-compat'
  const pkgPath = join(PACK, 'package.json')
  if (!existsSync(pkgPath)) { fail(gate, 'deep-research-pack/package.json 不存在') }
    else {
      const pkg = readJsonRecord(pkgPath)
    const patch = fieldOf(fieldOf(fieldOf(pkg, 'dsh'), 'bundle'), 'patch')
    if (!patch) fail(gate, 'dsh.bundle.patch 未声明')
    else {
        const list: readonly unknown[] = Array.isArray(patch) ? patch : [patch]
      if (list.length === 0) fail(gate, 'dsh.bundle.patch 为空')
      for (const rel0 of list) {
          if (typeof rel0 !== 'string' || !existsSync(join(PACK, rel0))) fail(gate, `dsh.bundle.patch 指向的文件不存在: ${textOfStrict(rel0)}`)
      }
        // 0.1.7：preset 即行，bundle 必须随包携带自己的 preset patch（否则角色根本没被声明）
        const presetPatches = list.filter(x => typeof x === 'string' && /presets\/[a-z0-9-]+\.patch\.yml$/.test(x))
      if (presetPatches.length === 0) fail(gate, 'dsh.bundle.patch 未携带任何 presets/<role>.patch.yml（0.1.7 preset 行随 bundle 装载）')
      // 覆盖完整性（2026-09-26 复验发现：原判据只要"≥1 条"，新增角色忘登记第 5 条会**绿而坏**；
      // 2026-11-28 扩至 workers/：非角色 worker profile 同理，盘上每个 .patch.yml 都必须进 dsh.bundle.patch）：
      const bundlePatchDirs: Array<[string, string]> = [['presets', PRESETS], ['workers', join(PACK, 'workers')]]
      for (const [subDir, dirAbs] of bundlePatchDirs) {
          if (!existsSync(dirAbs)) continue
        const onDisk = readdirSync(dirAbs).filter(f => f.endsWith('.patch.yml')).map(f => `./${subDir}/${f}`)
        if (onDisk.length === 0) fail(gate, `防空语料：${subDir}/ 下零个 .patch.yml`)
        for (const rel1 of onDisk) {
            if (!list.includes(rel1)) fail(gate, `${subDir}/${rel1.replace(`./${subDir}/`, '')} 在盘上但未登记进 dsh.bundle.patch——新增 ${subDir} 漏登记 = 绿而坏`)
        }
        }
      }
      // 宿主只认 engines.dsh（没有第二个版本字段；`dsh.compatibility` 之类的自造键由 pack-manifest 拦）。
      const engine = fieldOf(fieldOf(pkg, 'engines'), 'dsh')
    if (typeof engine !== 'string' || engine.trim() === '')
        fail(gate, 'engines.dsh 未声明——宿主兼容检查会退回 peer 范围（补 packages/deep-research-pack/package.json 的 engines.dsh）')
    else if (!satisfiesVersion(VENDOR_TAG.replace(/^dsh-v/, ''), engine))
        fail(gate, `engines.dsh ${engine} 不覆盖当前 vendor tag ${VENDOR_TAG}——范围写窄或写错`)
    else {
      // 同一版本事实的人类副本：根 README / 包 README en+zh / contracts/client-ui.md / 手册源 / 生成手册（中文版 2026-11-25 补入）。
        const range = engine.trim()
      const endpoints = range.match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g) ?? []
      if (endpoints.length < 2) fail(gate, `engines.dsh ${range} 解析不出两个端点——无法对账人类副本`)
      const copies: Array<[string, boolean]> = [
          ['packages/deep-research-pack/README.md', true],
          ['packages/deep-research-pack/README.zh.md', true],
          ['docs/contracts/client-ui.md', true],
          ['_dist/安装手册.md', true],
          ['README.md', false],
        ];
        for (const [rel, exact] of copies) {
          const path = join(ROOT, rel)
        if (!existsSync(path)) {
            if (rel === '_dist/安装手册.md') continue // 缺席由 dist-manual-version 负责
          fail(gate, `${rel} 缺席——engines.dsh 的人类副本无法对账`)
          continue;
          }
          const text = readFileSync(path, 'utf8')
        const ok = exact ? text.includes(range) : endpoints.every(v => text.includes(v))
        if (!ok) fail(gate, `${rel} 的 engines.dsh 副本与 package.json 不一致（应为 ${exact ? range : endpoints.join(' / ')}）——同一事实多副本必须同步`)
      }
        // 手册源是模板：{dshEngine} 由 export-dist 注入；占位符改名/删除会让生成物失去版本事实。
        const manualSource = readFileSync(join(ROOT, 'tools/release/product-manual.md'), 'utf8')
      if (!manualSource.includes('{{dshEngine}}')) fail(gate, 'tools/release/product-manual.md 缺 {{dshEngine}} 占位——手册生成物拿不到 engines.dsh')
    }
    }
  }

  // ── prereq-sync（Node/DSH 兼容下限与人类副本/启动预检/发布模板同源——接手体检 GAP 收口）──
  // 唯一正本 = 根与包的 package.json engines；人类副本可以写当前值，但不得与 manifest 分叉。
  // 反证：把任一人类副本的 Node 下限换回旧值、把 DSH 基线写成旧值、删手册占位或让 bootstrap
  // 退回硬编码，本门禁必须点名；纯静态读，不依赖构建产物。
  if (isGateActive('prereq-sync')) {
    const gate = 'prereq-sync'
    const rootPkgSync = readJsonRecord(join(ROOT, 'package.json'))
    const packPkgSync = readJsonRecord(join(PACK, 'package.json'))
    const rootNodeRaw = fieldOf(fieldOf(rootPkgSync, 'engines'), 'node')
    const packNodeRaw = fieldOf(fieldOf(packPkgSync, 'engines'), 'node')
    const packDshRaw = fieldOf(fieldOf(packPkgSync, 'engines'), 'dsh')
    const rootNode = typeof rootNodeRaw === 'string' ? rootNodeRaw.trim() : ''
    const packNode = typeof packNodeRaw === 'string' ? packNodeRaw.trim() : ''
    const packDsh = typeof packDshRaw === 'string' ? packDshRaw.trim() : ''
    if (rootNode === '') fail(gate, '根 package.json 缺 engines.node——Node 下限无法对账')
    if (packNode === '') fail(gate, 'packages/deep-research-pack/package.json 缺 engines.node——Node 下限无法对账')
    else if (rootNode !== '' && packNode !== rootNode) {
      fail(gate, `packages/deep-research-pack/package.json engines.node = ${packNode} ≠ 根 package.json ${rootNode}——同一运行时下限两处必须同值`)
    }
    if (packDsh === '') fail(gate, 'packages/deep-research-pack/package.json 缺 engines.dsh——DSH 基线无法对账')
    const nodeCopies: ReadonlyArray<[string, string]> = [
      ['AGENTS.md', '根 AGENTS 首跑口径'],
      ['README.md', '根 README 安装前置'],
      ['CONTRIBUTING.md', 'CONTRIBUTING 前置'],
      ['docs/guides/bootstrap.md', 'bootstrap 指南'],
      ['packages/deep-research-pack/README.md', 'pack README'],
      ['packages/deep-research-pack/README.zh.md', 'pack README.zh'],
      ['_dist/安装手册.md', '生成安装手册'],
    ]
    if (rootNode !== '') {
      for (const [rel, label] of nodeCopies) {
        const path = join(ROOT, rel)
        if (!existsSync(path)) {
          fail(gate, `${rel} 缺席——${label}的 Node 下限副本无法对账`)
          continue
        }
        const text = readFileSync(path, 'utf8')
        const normalized = text.replaceAll('\\|', '|')
        if (!normalized.includes(rootNode)) {
          fail(gate, `${rel} 的 Node 下限副本与 package.json engines.node 不一致（应为 ${rootNode}）——同一事实多副本必须同步`)
        }
        if (text.split('\n').some(line => /^\s*\|/.test(line) && line.includes(rootNode))) {
          fail(gate, `${rel} 的 Markdown 表格里 Node 下限未转义竖线——写成 ${rootNode.replaceAll('|', '\\|')}（GFM 会把单元格拆开）`)
        }
      }
    }
    const manualSource = readFileSync(join(ROOT, 'tools/release/product-manual.md'), 'utf8')
    if (!manualSource.includes('{{nodeEngineTable}}')) {
      fail(gate, 'tools/release/product-manual.md 缺 {{nodeEngineTable}} 占位——手册生成物拿不到可放进 Markdown 表格的 engines.node')
    }
    const exporter = readFileSync(join(ROOT, 'tools/release/export-dist.ts'), 'utf8')
    if (!exporter.includes('.replaceAll(\'{{nodeEngineTable}}\'')) {
      fail(gate, 'tools/release/export-dist.ts 未注入 {{nodeEngineTable}}——安装手册会写出未替换占位或未转义竖线')
    }
    const bootstrap = readFileSync(join(ROOT, 'tools/build/bootstrap.sh'), 'utf8')
    const bootstrapChecks: ReadonlyArray<[boolean, string]> = [
      [/import\(pathToFileURL\(root \+ "\/packages\/deep-research-pack\/src\/lib\/shared\/version-range\.ts"\)\.href\)/.test(bootstrap),
        'tools/build/bootstrap.sh 必须实际 import packages/deep-research-pack/src/lib/shared/version-range.ts（仅留路径字符串/注释不算复用）'],
      [/readFileSync\(root \+ "\/package\.json", "utf8"\)/.test(bootstrap),
        'tools/build/bootstrap.sh 必须实际读取 package.json 的 engines.node'],
      [/satisfiesVersion\(process\.versions\.node, pkg\.engines\.node\)/.test(bootstrap),
        'tools/build/bootstrap.sh 必须实际调用 satisfiesVersion(process.versions.node, pkg.engines.node)——禁止改回硬编码 Node 下限'],
    ]
    for (const [okBootstrap, message] of bootstrapChecks) {
      if (!okBootstrap) fail(gate, message)
    }
    const description = fieldOf(packPkgSync, 'description')
    if (typeof description === 'string' && /DSH\s+`?\d+\.\d+\.\d+/.test(description)) {
      fail(gate, 'packages/deep-research-pack/package.json 的 description 不得写死 DSH 版本——兼容范围唯一源 = engines.dsh')
    }
    if (packDsh !== '') {
      const baseline = /(\d+\.\d+\.\d+)/.exec(packDsh)?.[1] ?? ''
      const dshDocs: ReadonlyArray<[string, string]> = [
        ['README.md', '根 README'],
        ['CONTRIBUTING.md', 'CONTRIBUTING'],
        ['packages/deep-research-pack/README.md', 'pack README'],
        ['packages/deep-research-pack/README.zh.md', 'pack README.zh'],
        ['tools/release/product-manual.md', '安装手册源'],
        ['_dist/安装手册.md', '生成安装手册'],
      ]
      for (const [rel, label] of dshDocs) {
        const path = join(ROOT, rel)
        if (!existsSync(path)) continue
        const text = readFileSync(path, 'utf8')
        for (const match of text.matchAll(/DSH\s+`?(\d+\.\d+\.\d+)/g)) {
          if (baseline !== '' && match[1] !== baseline) {
            fail(gate, `${rel} 仍写 DSH ${match[1]}——${label}当前基线 = DSH ${baseline}（以 engines.dsh 为准）`)
          }
        }
      }
    }
  }

  // ── client-half（pack 的 client 半声明闭环——release.entry-hardening 件⑤a）──
  // 为什么：vendor 的 validateClientHalvesDeclared() 只 glob vendor 树内 packages/client/*，仓外
  // pack 的 client 半在它射程外（company postmortem 0002 §Why every safety net missed it：上游
  // 门禁有 scope，out-of-tree pack 落在外面——本地镜像同款规则）。任一方向脱钩都是静默失效：
  // 有 exports 无声明 = 浏览器模块表永不枚举（client 半等于不存在）；有声明无 exports = 装载
  // 入口缺席。本门禁守声明面；真实安装形状（lib/client.js 在场）归 L2 release.entry。
  if (isGateActive('client-half')) {
    const gate = 'client-half'
  const pkgPath = join(PACK, 'package.json')
  if (!existsSync(pkgPath)) fail(gate, 'deep-research-pack/package.json 不存在')
  else {
      const pkg = readJsonRecord(pkgPath)
    const exportsClient = fieldOf(fieldOf(pkg, 'exports'), './client') !== undefined
    const declaresClient = fieldOf(fieldOf(pkg, 'dsh'), 'client') !== undefined
    if (exportsClient && !declaresClient)
        fail(gate, 'exports ./client 但未声明 dsh.client——浏览器模块表永不枚举本包 client 半（补 package.json 的 dsh.client 声明；company postmortem 0002 同款）')
    else if (declaresClient && !exportsClient)
        fail(gate, '声明 dsh.client 但 exports 无 ./client——client 半无装载入口（补 exports 的 "./client" 行）')
  }
  }

  // ── row-deps（preset 与 bundle 行引用的 @deepseek-ai/* 包必须在 peerDependencies）──
  if (isGateActive('row-deps')) {
    const gate = 'row-deps'
  const pkg = readJsonRecord(join(PACK, 'package.json'))
  const peerDepsRaw = fieldOf(pkg, 'peerDependencies')
  const peers = new Set(Object.keys(isRecord(peerDepsRaw) ? peerDepsRaw : {}))
  const WORKERS = join(PACK, 'workers')
  const declFiles = [
      ...readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml')).map(f => join(PRESETS, f)),
      ...(existsSync(WORKERS) ? readdirSync(WORKERS).filter(f => f.endsWith('.patch.yml')).map(f => join(WORKERS, f)) : []),
      join(PACK, 'cordis.patch.yml'),
      join(PACK, 'core.patch.yml'),
    ];
    for (const f of declFiles.filter(existsSync)) {
      const yml = readFileSync(f, 'utf8')
    for (const m of yml.matchAll(/name:\s*['"](@deepseek-ai\/[^'"]+)['"]/g)) {
        if (!peers.has(m[1] ?? '')) fail(gate, `${relative(ROOT, f)}: 行依赖 ${m[1]} 未声明进 peerDependencies`)
    }
    }
  }

  // ── pack-deps（源码与构建产物依赖闭包 = peerDependencies ∪ dsh.client.inject——BUG-608/610 升格 L0）──
  runPackDeps()

// ── pack-contract-sync（pack 的 tracked yml/md 零 runs/ 旧契约路径——persona
//    经系统提示注入、skill 经加载注入，携带已废目录契约即污染 run；D17 事故 2：pack
//    不在首轮 sweep 清单，13 处残留漏网被用户实测抓到）──
if (isGateActive('pack-contract-sync')) {
    const gate = 'pack-contract-sync'
  const r = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '--', 'packages/deep-research-pack'], { cwd: ROOT, encoding: 'utf8' })
  const files = (r.stdout || '').split('\n').filter(f => /\.(yml|md)$/.test(f))
  if (files.length === 0) fail(gate, 'packages/deep-research-pack 下无 tracked yml/md（ls-files 空）')
  for (const f of files) {
    // 索引有、工作树无（未暂存的删除/改名）：点名一条，别让 readFileSync 抛 ENOENT 崩掉 verify。
      if (!existsSync(join(ROOT, f))) { fail(gate, `${f} 在 git 索引但不在工作树——删除/改名请同 diff 更新索引（git add -A）后再判`); continue }
      const text = readFileSync(join(ROOT, f), 'utf8')
    const m = text.match(/runs\//g)
    if (m) fail(gate, `${f}: 携带已废目录契约 runs/（×${m.length}）——D17 后 run bundle = drt_<slug>/`)
  }
  }

  // ── role-list-sync（角色清单单一事实源 = 盘上 presets/；代码里出现角色清单字面量 → 红）──
  // 检测名从盘上目录现取（门禁自身零硬编码，新角色入列即自动纳入检测）。典型咬合形态：
  //   ① 单行 ≥3 个角色名 token（JS 数组 / bash for-in 列表）；② [...] 数组块内 ≥3 个角色名字符串；
  //   ③ { ... } 叶对象字面量键含 ≥3 个角色名（如 src/ 硬编码角色标签表，2026-12-03 防回退扩围）。
  // 合法的 ≤2 共现（探针成员名、prompt 覆盖对象逐行键）与注释不触发。消费点应 import checks/lib/shared/roles.ts 或读盘上 presets/。
  if (isGateActive('role-list-sync')) {
    const gate = 'role-list-sync'
  const roleNames = readdirSync(PRESETS).filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, ''))
  if (roleNames.length === 0) fail(gate, 'presets/ 下没有任何 <role>.patch.yml（单一事实源为空）')
  else {
      const tokenOf = (n: string): RegExp => new RegExp(`(^|[^a-z0-9-])${n}([^a-z0-9-]|$)`)
    const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '')
    const codeFiles = walkMany([join(ROOT, 'checks'), join(ROOT, 'tests'), join(ROOT, 'tools'), join(PACK, 'src')])
        .filter(f => /\.(mjs|sh|ts|tsx)$/.test(f) && !f.includes('smoke-workspace') && !f.includes('node_modules'))
    for (const f of codeFiles) {
        const rawText = readFileSync(f, 'utf8')
      const text = /\.(ts|tsx)$/.test(f) ? stripComments(rawText) : rawText
      for (const line of text.split('\n')) {
          const hits = roleNames.filter(n => tokenOf(n).test(line))
        if (hits.length >= 3) fail(gate, `${relative(ROOT, f)}: 角色清单硬编码（单行 ${hits.length} 个角色名：${hits.join(', ')}）——清单事实源 = 盘上 presets/，JS 用 checks/lib/shared/roles.ts、src 用 presets/ 读盘`)
      }
        for (const m of text.matchAll(/\[[^[\]]*\]/gs)) {
          const hits = roleNames.filter(n => new RegExp(`['"\`]${n}['"\`]`).test(m[0]))
        if (hits.length >= 3) fail(gate, `${relative(ROOT, f)}: 角色清单硬编码（[...] 数组块含 ${hits.length} 个角色名：${hits.join(', ')}）——清单事实源 = 盘上 presets/，JS 用 checks/lib/shared/roles.ts、src 用 presets/ 读盘`)
      }
        if (f.startsWith(PACK)) {
          for (const m of text.matchAll(/\{[^{}]*\}/gs)) {
            const hits = roleNames.filter(n => new RegExp(`(?:^|[,\\s])['"\`]?${n}['"\`]?\\s*:`).test(m[0]))
          if (hits.length >= 3) fail(gate, `${relative(ROOT, f)}: 角色清单硬编码（{...} 对象字面量含 ${hits.length} 个角色键：${hits.join(', ')}）——清单事实源 = 盘上 presets/，禁止在产品代码里手抄第二份角色映射`)
        }
        }
      }
    }
  }

  // ── client-keys（观察面 client 的 keyed 字面量单一正本——company 坑 1：
  //    "a typo simply never renders"，key 拼错不报错永不渲染。规则：① src/client/ 下任意层级的
  //    key/槽名字面量只许住 src/client/keys.ts（别处出现即红——杜绝第二份会漂移的清单）；② slots.inject 的第一参，
  //    register 描述符的 name/key/id 只许用标识符（引号字面量即红），且必须出自 keys.ts 的导出；
  //    ③ keys.ts 至少一个导出、src/client 至少一个文件（防空集——D18 边界内 client 面常在）。）──
  if (isGateActive('client-keys')) {
    const gate = 'client-keys'
  const clientDir = join(PACK, 'src', 'client')
  if (!existsSync(clientDir)) { fail(gate, 'packages/deep-research-pack/src/client/ 缺席（D18：观察面 client 面常在）') }
    else {
      const files = walk(clientDir).filter(abs => /\.(ts|tsx)$/.test(abs)).map(abs => relative(clientDir, abs))
    if (files.length === 0) fail(gate, 'src/client/ 无 .ts/.tsx（防空集：D18 边界内 client 面常在）')
    const keysPath = join(clientDir, 'contract', 'keys.ts')
    const keysFile = existsSync(keysPath) ? readFileSync(keysPath, 'utf8') : ''
    if (!existsSync(keysPath)) fail(gate, 'src/client/contract/ 缺 keys.ts（keyed 字面量的唯一正本）')
    else {
        const keyExports = new Set([...keysFile.matchAll(/export const (\w+) = '/g)].map(m => m[1]))
      if (keyExports.size === 0) fail(gate, 'keys.ts 无 `export const X = \x27…\x27` 导出（防空集）')
      // keyed 数组族（工具名族）也以 keys.ts 为唯一正本（审计 P3 件①）：族导出只许住
      // keys.ts，族值（wire 工具名等）在别处以引号字面量出现即红——值位拼错同样永不渲染。
      const familyExports = new Map<string, string[]>(
          [...keysFile.matchAll(/export const (\w+) = \[([^\]]*)\]/g)].map((m): [string, string[]] => [
            m[1] ?? '',
            [...(m[2] ?? '').matchAll(/'([^']+)'/g)].map(q => q[1] ?? ''),
          ]),
        );
        const familyValues = new Map<string, string>()
      for (const [name, vals] of familyExports) for (const v of vals) familyValues.set(v, name)
      for (const f of files) {
          if (f.replace(/\\/g, '/') === 'contract/keys.ts') continue
        const text = readFileSync(join(clientDir, f), 'utf8')
        // ① 槽名/包键字面量只许住 keys.ts。**类型位豁免**：PropsRuntime<'…'> 的泛型参数是
        //    编译期对 SlotMap 键检查的（拼错 = TS 红），不是本门禁要防的值位静默失效面——
        //    先抹掉类型位再扫（边界形态实证：Stage 2 的 PropsRuntime 用法被本门禁误咬，
        //    2026-09-25 收窄）。
        const valuePositionText = text.replace(/PropsRuntime<[^>]*>/g, '')
          for (const m of valuePositionText.matchAll(/['"](sidebar\.right\.[a-z.]+|dsh-deep-research-pack\/[a-z-]+)['"]/g))
            fail(gate, `src/client/${f}: keyed 字面量 ${m[1]} 出现在 keys.ts 之外（单一正本 = keys.ts，用导出的常量）`)
        // ② inject 首参与描述符 name/key/id 只许标识符，且出自 keys.ts
        for (const m of text.matchAll(/slots\.inject\(\s*(['"][^'"]+['"])/g))
            fail(gate, `src/client/${f}: slots.inject 首参是字面量 ${m[1]}——须用 keys.ts 导出的常量（拼错即永不渲染）`)
        for (const m of text.matchAll(/\b(name|key|id):\s*(['"][^'"]+['"])/g)) {
            if (/^(name|key|id)$/.test(m[1] ?? '') && /sidebar\.right\.|dsh-deep-research-pack\//.test(m[2] ?? ''))
              fail(gate, `src/client/${f}: 描述符 ${m[1]}: 是 keyed 字面量 ${m[2]}——须用 keys.ts 导出的常量`)
        }
          for (const m of text.matchAll(/slots\.inject\(\s*(\w+)\s*[,)]/g))
            if (!keyExports.has(m[1])) fail(gate, `src/client/${f}: slots.inject(${m[1]}) 的标识符不在 keys.ts 导出里`)
        for (const m of text.matchAll(/\b(?:name|key|id):\s*(\w+)\s*[,}]/g)) {
            if (/^(RESEARCH|TAB|PANE|KEY|SLOT)/.test(m[1] ?? '') && !keyExports.has(m[1] ?? ''))
              fail(gate, `src/client/${f}: 描述符用的 ${m[1]} 不在 keys.ts 导出里`)
        }
          // ③ keyed 数组族导出只许住 keys.ts（件①反证：RESEARCH_TOOL_KEYS 曾住 ResearchToolCard.tsx——
          //    族清单的第二份家 = 漂移面）。豁免 `inject`：Cordis 函数式插件的具名依赖声明
          //    （宿主合同，非 keyed 槽族——DSH 插件术语页的 name/inject/Config/apply 形态）。
          for (const m of text.matchAll(/export const (\w+)\s*=\s*\[/g))
            if (m[1] !== 'inject')
              fail(gate, `src/client/${f}: keyed 数组族导出 ${m[1]} 出现在 keys.ts 之外（单一正本 = keys.ts）`)
        // ④ 族值字面量（wire 工具名等）在 keys.ts 之外以引号出现即红——用 keys.ts 的族导出
        for (const m of text.matchAll(/['"]([^'"]+)['"]/g))
            if (familyValues.has(m[1] ?? ''))
              fail(gate, `src/client/${f}: 工具名族值 "${m[1]}" 字面量出现在 keys.ts 之外（用 ${familyValues.get(m[1] ?? '')} 导出）`)
        // ⑤ register 描述符的 shorthand `key,` 形态（无冒号——②的盲区）：取值来源必须可溯到
        //    keys.ts 导出（for-of 迭代或赋值右值 ∈ keyExports/familyExports）
        for (const m of text.matchAll(/slots\.register\(\s*\{([^}]*)\}/g)) {
            for (const s of (m[1] ?? '').matchAll(/\b(key|name|id)\s*[,}]/g)) {
              const ident = s[1]
            const bound = new RegExp(`(?:for\\s*\\(\\s*const\\s+${ident}\\s+of\\s+(\\w+)|const\\s+${ident}\\s*=\\s*(\\w+))`).exec(text)
            const src = bound ? (bound[1] ?? bound[2]) : null
            if (!src || (!keyExports.has(src) && !familyExports.has(src)))
                fail(gate, `src/client/${f}: 描述符 shorthand ${ident}, 的取值来源不可溯到 keys.ts 导出（拼错即永不渲染）`)
          }
          }
        }
      }
    }
  }

  // ── client-effect-wrap（驾驶舱 slot/页签/活标题注册全量包 scoped.effect——
  //    registrations are effects 的 dispose 即撤销贡献（test-strategy 语料台阶③；裸注册在
  //    重应用/卸载语义下无撤销边界）。扫全 src/client：注册装配并不只在 apply.ts，
  //    preset-surface / directory-browse-wiring / research-sidebar-wiring 也是登记点。
  //    用 TS AST 沿祖先判定，不能用单行正则（多行 effect 会误报，注释可绕过）。
  //    防空语料：全 client 零注册调用即红。反证：在非 apply.ts 新增裸 inject → 红。
  if (isGateActive('client-effect-wrap')) {
    const gate = 'client-effect-wrap'
    const clientDir = join(PACK, 'src', 'client')
    const files = existsSync(clientDir) ? walk(clientDir).filter(abs => /\.(ts|tsx)$/.test(abs)) : []
    if (files.length === 0) {
      fail(gate, 'src/client 下无 .ts/.tsx（防空语料：驾驶舱必须注册）')
    } else {
      let registrations = 0
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
        const visit = (node: ts.Node, wrappedByEffect: boolean): void => {
          let childWrapped = wrappedByEffect
          if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
            const prop = node.expression.name.text
            const receiver = node.expression.expression.getText(sf).replace(/\s+/g, '')
            const isSlots = /(?:^|\.)slots$/.test(receiver)
            const isTabs = /(?:^|\.)sidebarRightTabs$/.test(receiver)
            if ((isSlots && (prop === 'inject' || prop === 'register')) || (isTabs && prop === 'register')) {
              registrations += 1
              if (!wrappedByEffect) {
                fail(gate, `src/client/${relative(clientDir, file).replace(/\\/g, '/')}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}: 注册调用不在 scoped.effect 包裹内——registrations are effects（dispose 即撤销贡献），包 effect 或并入既有 effect`)
              }
            }
            if (prop === 'effect') childWrapped = true
          }
          ts.forEachChild(node, child => { visit(child, childWrapped) })
        }
        visit(sf, false)
      }
      if (registrations === 0) {
        fail(gate, 'src/client 无任何 slots.inject / slots.register / sidebarRightTabs.register（防空语料：驾驶舱必须注册）')
      }
    }
  }

// ── cockpit-doc-registry（驾驶舱模块注册表 docs/reference/cockpit-registry.generated.md 完整性与新鲜度）──
if (isGateActive('cockpit-doc-registry')) {
    const gate = 'cockpit-doc-registry'
  for (const problem of cockpitRegistryProblems(ROOT)) fail(gate, problem)
}

  // ── run-context-single-source（三操作桶的发现实现只有 run-context 一份）──
  // 客户端源码不得再出现 `_abandoned` 候选链（注释除外）：D28 的发现规则归
  // `src/lib/run-context.ts`，页签只消费 openRun / bundleCandidates。词法是窄代理；
  // 宽语义仍由模块测试与 review 把守。
  if (isGateActive('run-context-single-source')) {
    const gate = 'run-context-single-source'
  const files = trackedFiles({ gate, glob: 'packages/deep-research-pack/src/client' })
  if (files !== null) {
      const tsFiles = files.filter(({ rel }) => /\.(ts|tsx)$/.test(rel))
    if (tsFiles.length === 0) fail(gate, 'src/client 下 0 个 tracked .ts/.tsx（防空集：驾驶舱 client 面常在）')
    else {
        const offenders = []
      for (const { rel, text } of tsFiles) {
          for (const [index, line] of text.split('\n').entries()) {
            const trimmed = line.trim()
          if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) continue
          if (trimmed.includes('_abandoned')) offenders.push(`${rel}:${index + 1}`)
        }
        }
        if (offenders.length > 0) {
          fail(gate, `客户端出现三位置回退候选链（发现实现归 src/lib/run-context.ts）——${offenders.join('、')}（修正 = 用 openRun / bundleCandidates，不在页签里拼 archive/_abandoned）`)
      }
      }
    }
  }

  // ── pack-manifest（发布清单合同：DSH 读什么、我们只写什么）──
  // 依据：宿主只消费 `dsh.bundle` / `dsh.client` 与 `engines.dsh`（其余 `dsh.*` 键无消费者 = 自造
  // 字段）；Plugins 页与市场靠 locale + icon 显示（子路径插件读不到 package.json，只能在自己的
  // specifier 上导出）。反证：往 pkg.dsh 注入 compatibility → 红；删 locale/en.json → 红；
  // 给 files 加 lib/**/*.js.map → 红。
  if (isGateActive('pack-manifest')) {
    const gate = 'pack-manifest'
  const pkgPath = join(PACK, 'package.json')
  if (!existsSync(pkgPath)) fail(gate, 'deep-research-pack/package.json 不存在')
  else {
      const pkg = readJsonRecord(pkgPath)
    const dshField = fieldOf(pkg, 'dsh')
    if (dshField !== undefined && dshField !== null && !isRecord(dshField)) fail(gate, 'package.json 的 dsh 必须是对象（自造键/畸形形态由版本合同拦）')
    const allKeys = Object.keys(isRecord(dshField) ? dshField : {}).sort()
    const unknown = allKeys.filter(k => k !== 'bundle' && k !== 'client')
    if (unknown.length > 0) fail(gate, `dsh.* 出现 DSH 不读的键：${unknown.join(', ')}——版本合同只在 engines.dsh，显示面只在 locale/icon`)
    const enginesDsh = fieldOf(fieldOf(pkg, 'engines'), 'dsh')
    if (typeof enginesDsh !== 'string' || enginesDsh.trim() === '')
        fail(gate, 'engines.dsh 缺失——宿主安装/启动都会拒绝不兼容插件，没有它就等于不设准入')
    const descriptionField = fieldOf(pkg, 'description')
    if (typeof descriptionField !== 'string' || descriptionField.trim() === '')
        fail(gate, 'package.json.description 缺失——Plugins 页卡片只剩包名')
    const filesRaw = fieldOf(pkg, 'files')
    const files: readonly unknown[] = Array.isArray(filesRaw) ? filesRaw : []
    const bundlePatchRaw = fieldOf(fieldOf(dshField, 'bundle'), 'patch')
    const declaredPatches: readonly unknown[] = Array.isArray(bundlePatchRaw) ? bundlePatchRaw : []
    const patchYamls = declaredPatches
        .filter((rel): rel is string => typeof rel === 'string' && existsSync(join(PACK, rel)))
        .map(rel => readFileSync(join(PACK, rel), 'utf8'))
    const specifiers = packSpecifiersOf(patchYamls)
    if (specifiers.length === 0) fail(gate, '防空语料：dsh.bundle.patch 未解析出任何 dsh-deep-research-pack specifier')
    const metaTargets = displayMetaTargetsOf(specifiers, packManifestOf(pkg))
    for (const required of ['icon.svg', ...new Set(metaTargets.map(t => t.filesGlob))]) {
        if (!files.includes(required)) fail(gate, `files 缺 ${required}——显示元数据不会进 tarball（修正入口 = packages/deep-research-pack/package.json 的 files）`)
    }
      const forbidden = files.filter((f): f is string => typeof f === 'string' && !f.startsWith('!') && (f.endsWith('.map') || f.startsWith('src/')))
    if (forbidden.length > 0) fail(gate, `files 放进构建中间产物：${forbidden.join(', ')}（DSH 包约定不发布 src 与 maps）`)
    const iconField = fieldOf(pkg, 'icon')
    if (iconField !== undefined && iconField !== null && typeof iconField !== 'string')
      fail(gate, 'package.json 的 icon 必须是字符串路径')
    const iconPath = join(PACK, typeof iconField === 'string' ? iconField : 'icon.svg')
    if (!existsSync(iconPath)) fail(gate, `icon 指向的文件不存在：${typeof iconField === 'string' ? iconField : '（缺 icon 字段）'}`)
    else {
        const bytes = readFileSync(iconPath)
      if (bytes.length > 256 * 1024) fail(gate, `icon 超过 256 KiB（${bytes.length}）——宿主会判无效元数据`)
      if (!/^\s*<svg[\s>]/u.test(bytes.toString('utf8'))) fail(gate, 'icon.svg 不是自包含 SVG')
    }
      // 显示面：随包 YAML 点名的每个本包 specifier 都必须有 en+zh 的 title/description 与对应 exports（子路径不读 package.json）。
      const exportsRaw = fieldOf(pkg, 'exports')
      const exportsMap: Record<string, unknown> = isRecord(exportsRaw) ? exportsRaw : {}
    for (const { localeDir, localeKey, iconKey } of metaTargets) {
        for (const lang of ['en', 'zh']) {
          const file = join(PACK, localeDir, `${lang}.json`)
        if (!existsSync(file)) { fail(gate, `locale 缺 ${localeDir}/${lang}.json`); continue }
          let meta: unknown
        try {
          const localeDoc: unknown = JSON.parse(readFileSync(file, 'utf8'))
          meta = fieldOf(localeDoc, 'meta')
        } catch (error) { fail(gate, `${localeDir}/${lang}.json 不是合法 JSON：${String(error)}`); continue }
          for (const field of ['title', 'description']) {
            const metaValue = fieldOf(meta, field)
            if (typeof metaValue !== 'string' || metaValue.trim() === '')
              fail(gate, `${localeDir}/${lang}.json 缺 meta.${field}——插件卡片会回退到包名/空描述`)
        }
        }
        for (const key of [localeKey, iconKey]) {
          if (!Object.hasOwn(exportsMap, key)) fail(gate, `exports 缺 ${key}——显示资源无法被宿主按 specifier 解析`)
      }
      }
      for (const patchGlob of ['./presets/*.patch.yml', './workers/*.patch.yml']) {
        if (!Object.hasOwn(exportsMap, patchGlob)) fail(gate, `exports 缺 ${patchGlob}——随包 patch 子路径未显式导出`)
    }
    }
  }

  // ── market-index（发现面：_dist/market.json 是 format 1，且与包清单同源同版本）──
  // 依据：发现页/`plugin_market` 只读静态索引；格式 1 的硬字段 = name / versions[].version /
  // publishTimestamp / source / engines.dsh（规则源 = vendor 的 plugin-market index 格式文档）。
  // L0 是零依赖层，不 import workspace 里的校验器——真 `parseMarketIndex` 归 lifecycle.entry
  // （那里有完整 node_modules）。本门禁判：结构合法 + 与包清单一致 + 图标在格式上限内。
  // 反证：staged 索引里放回一个插件条目 → 红；删 staged 文案 → 红；把 format 改成 2 → 红。
  if (isGateActive('market-index')) {
    const gate = 'market-index'
  const indexPath = join(ROOT, '_dist', 'market.json')
  if (!existsSync(indexPath)) fail(gate, '_dist/market.json 缺席——跑 node tools/release/export-dist.ts 导出')
  else {
      let doc: unknown
    try { doc = JSON.parse(readFileSync(indexPath, 'utf8')) } catch (error) { fail(gate, `market.json 不是合法 JSON：${String(error)}`) }
      if (doc !== undefined) {
        const format = fieldOf(doc, 'format')
        if (format !== 1) fail(gate, `format 必须是 1（当前 ${textOfStrict(format)}）`)
      const localized = (value: unknown): boolean => typeof value === 'string' || (isRecord(value) && typeof value.en === 'string')
      const titleField = fieldOf(doc, 'title')
      if (!localized(titleField)) fail(gate, '索引缺 title（LocalizedText，必须含 en）')
      const descriptionField = fieldOf(doc, 'description')
      const descriptionEn = typeof descriptionField === 'string' ? '' : textOfStrict(fieldOf(descriptionField, 'en'))
      if (!localized(descriptionField) || !/staged/i.test(descriptionEn)) {
          fail(gate, 'staged 索引必须在 description.en 写明 staged（未发布 npm，本地 tarball 交付）')
      }
        const pluginsField = fieldOf(doc, 'plugins')
        if (!Array.isArray(pluginsField)) fail(gate, 'plugins 必须是数组')
      else if (pluginsField.length !== 0) fail(gate, `staged 索引不得包含可安装条目（当前 ${pluginsField.length} 个）——npm 未发布，列出 source=npm 会让用户点到 404`)
    }
    }
  }

  // ── readme-shape（文档合同：DSH package-bundle + 安装手册默认路径）──
  // 依据：DSH doc-standard 机械推导 dsh.bundle.patch → package-bundle；75 七问；70 十一段；
  // 手册默认首装 = CLI 建 custom profile（DSH 没有 UI 建 profile）+ 应用内 Plugins 页装包，
  // CLI 装包只作 web 自动化。反证：kind 改成 bundle → 红；删七问/模板节 → 红；手册缺 profile
  // 引导或把引导挪到 Plugins 页之后 → 红；手册缺安全/平台/Discover 前置 → 红；README 超预算 → 红。
  if (isGateActive('readme-shape')) {
    const gate = 'readme-shape'
  const readmePath = join(PACK, 'README.md')
  const manualPath = join(ROOT, 'tools', 'release', 'product-manual.md')
  if (!existsSync(readmePath)) fail(gate, 'pack README 缺席')
  else {
      const readme = readFileSync(readmePath, 'utf8')
    if (!readme.startsWith('---\n')) fail(gate, 'README 缺前置字段块（description/kind 在首块）——文档生成器不认')
    else {
        const front = readme.slice(4, readme.indexOf('\n---', 3))
      const keys = [...front.matchAll(/^([a-z][a-z0-9-]*):/gm)].map(m => m[1])
      const unexpected = keys.filter(k => k !== 'description' && k !== 'kind')
      if (unexpected.length > 0) fail(gate, `README 前置字段只允许 description/kind，发现 ${unexpected.join(', ')}`)
      if (!/^description:\s*\S/m.test(front)) fail(gate, 'README 前置字段缺 description')
      if (!/^kind:\s*"?package-bundle"?\s*$/m.test(front)) fail(gate, 'README 前置字段 kind 必须是 package-bundle（dsh.bundle.patch 的机械推导）')
    }
      for (const heading of ['## Summary', '## Table of Contents', '## Use this package', '## Data', '## Understand the implementation', '## Further Exploration', '## Model Experience', '## Known Limitations and Deferred Work', '## Dev Note']) {
        if (!readme.includes(heading)) fail(gate, `README 缺 DSH package-bundle 模板节：${heading}`)
    }
      for (const heading of ['## 研究怎么跑', '## 新增一个研究角色', '## 新增一个 skill', '## 发布（维护者）']) {
        if (readme.includes(heading)) fail(gate, `README 不应包含维护者/教程节：${heading}（内容应下沉到 docs/，README 只留链接）`)
    }
      const questions = [...readme.matchAll(/^\*\*([1-7])\. /gm)].map(m => m[1])
    if (questions.join('') !== '1234567') fail(gate, `README 首屏七问不全（找到 ${questions.join(',') || '无'}）——装什么/怎么装/版本前置/怎么验证/配置在哪层/升级回退/卸载数据`)
    // 首次安装顺序（2026-11-10 接手卫生）：pack README 曾把 tarball 装包写在 profile 引导之前；
    // 干净机器照做会先得到 base-only profile（缺 web-app，dump 出 3 条 patch entry not found），
    // 再跑 --from-default-profile 又会替换掉已装包。只查"有引导"不够，必须查先后。
    const bootstrapAt = readme.indexOf('--from-default-profile web')
    const installAt = readme.indexOf('add file:')
    if (bootstrapAt === -1) fail(gate, 'README 没有写 custom profile 的 CLI 引导（--from-default-profile web）——DSH 没有 UI 建自定义 profile')
    else if (installAt !== -1 && bootstrapAt > installAt) fail(gate, 'README 把 profile 引导放在 tarball 装包之后——首次安装必须先建 profile（顺序不可反）')
    if (/dsh\.compatibility/.test(readme)) fail(gate, 'README 仍写已删除的 dsh.compatibility 字段（版本合同只有 engines.dsh）')
    if (readme.split('\n').length > 310) fail(gate, `README 超出 310 行预算（当前 ${readme.split('\n').length}）——把维护者/架构内容下沉，不要扩顶`)
    // 用户段零开发命令/路径（BUG-220）：README 随 npm 发布，折叠的维护者段之外不得给用户
    // 仓内命令（那些路径不在 tarball 里）。判据正本 = checks/lib/repo/shipped-surface.ts。
    for (const problem of readmeUserSectionIssues(readme)) fail(gate, problem)
  }
    const readmeZhPath = join(PACK, 'README.zh.md')
  if (existsSync(readmeZhPath)) {
      for (const problem of readmeUserSectionIssues(readFileSync(readmeZhPath, 'utf8'))) fail(gate, `README.zh.md: ${problem}`)
  }
    if (!existsSync(manualPath)) fail(gate, '安装手册源 tools/release/product-manual.md 缺席')
  else {
      const manual = readFileSync(manualPath, 'utf8')
    const sections = [...manual.matchAll(/^## [一二三四五六七八九十]+、/gm)].length
    if (sections < 10) fail(gate, `安装手册应有至少十个编号节（当前 ${sections}）`)
    for (const heading of ['一、这是什么', '二、前置', '三、选择运行时与安装方式', '四、安装', '五、首次启动', '六、验证', '七、配置', '八、升级', '九、卸载与数据', '十、故障排查', '十一、安全与平台']) {
        if (!manual.includes(`## ${heading}`)) fail(gate, `安装手册缺节：${heading}`)
    }
      const bootstrap = manual.indexOf('--from-default-profile web')
    const plugins = manual.indexOf('### A. Plugins 页')
    const cli = manual.indexOf('dsh plugin')
    if (bootstrap === -1) fail(gate, '安装手册没有写 custom profile 的 CLI 引导（--from-default-profile web）——DSH 没有 UI 建自定义 profile，缺这一步默认路径到不了 deep-research')
    else if (plugins !== -1 && bootstrap > plugins) fail(gate, '安装手册把 profile 引导放在 Plugins 页之后——默认路径必须先有 custom profile')
    if (!manual.includes('dsh --profile deep-research')) fail(gate, '安装手册没有写 dsh --profile deep-research 启动')
    if (plugins === -1) fail(gate, '安装手册没有写 Plugins 页（发布后路径；当前 staged）')
    else if (cli !== -1 && cli < plugins) fail(gate, '安装手册先讲 CLI 装包再讲 Plugins 页——Plugins 页是发布后路径，CLI 只作 web 自动化')
    if (!manual.includes('本地 tarball')) fail(gate, '安装手册没有写当前唯一发布形态 = 本地 tarball')
    if (!/staged/i.test(manual)) fail(gate, '安装手册没有标注 npm/Plugins/Discover 为 staged（当前版本未上 npm）')
    if (!/仅 `dsh web`/.test(manual)) fail(gate, '安装手册没有标注 CLI 只适用 `dsh web`')
    if (!manual.includes('Custom plugin markets')) fail(gate, '安装手册没有写 Discover 的 experimental “Custom plugin markets” 前置')
    if (!manual.includes('--trusted-host')) fail(gate, '安装手册的安全节没有写 --trusted-host / 反代边界')
    if (!manual.includes('engines.dsh')) fail(gate, '安装手册没有写 engines.dsh')
  }
  }

  // ── release-vocab（现行合同文档不复活退役词）──
  // 依据：D41 的退役词清单；只扫现行合同文件，历史 notes/_backlog/decisions/terms 由历史注记承载。
  // 反证：向 README 注入“产品 profile” → 点名红；还原 → 绿。
  if (isGateActive('release-vocab')) {
    const gate = 'release-vocab'
  const files = [
      'README.md', 'CONTRIBUTING.md',
      'packages/deep-research-pack/README.md', 'packages/deep-research-pack/AGENTS.md',
      'tools/release/product-manual.md',
      'docs/README.md', 'docs/architecture.md', 'docs/testing.md', 'docs/policy.md',
      'docs/contracts/presets.md', 'docs/contracts/client-ui.md', 'docs/contracts/data-model.md',
      'docs/contracts/release.md', 'docs/contracts/roles.md', 'docs/contracts/methodology-mapping.md',
      'docs/contracts/run-forms.md', 'docs/contracts/git-boundary.md',
      'docs/guides/bootstrap.md', 'docs/guides/dev-loop.md', 'docs/guides/run-ops.md',
      'docs/guides/plugin-authoring.md', 'docs/guides/probe-playbook.md',
      'docs/reference/discipline-matrix.md', 'docs/reference/glossary.md', 'docs/reference/external.md',
    ];
    // 中文裸子串匹配；`产品内(?!容)` 豁免复合词「产品内容」（BUG-072）——真正要退的「产品内嵌」仍红。
    const banned = /插件即产品|产品 profile|产品形态|产品设置|产品用户|产品启动|产品面|产品化|产品包|产品账本|产品内(?!容)|P0–P4/
  for (const rel of files) {
      const path = join(ROOT, rel)
    if (!existsSync(path)) continue
    readFileSync(path, 'utf8').split('\n').forEach((line, i) => {
        if (banned.test(line) && !line.includes('term-policy: allow')) fail(gate, `${rel}:${i + 1} 复活退役词：${line.trim().slice(0, 80)}`)
    });
    }
  }
}
