// a-docs.ts — 域 A · md 文档卫生：tracked .md 的字节 / 链接 / 锚点 / 措辞合同（门禁列表 = context.gates 的 A 域段）。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve, relative, isAbsolute, sep } from 'node:path'
import { spawnSync } from 'node:child_process'
import { ROOT, fail, gates, gitOnce, isGateActive, note, readTextCached, trackedFiles } from '../context.ts'
import { isRetiredRoot, retiredRootHint, scanDocument } from '../../lib/repo/doc-surface.ts'
import { loadRedirectMap, notePathProblems, pathExistsForDoc } from '../../lib/repo/note-paths.ts'
import { cockpitRegistryProblems, commandsDocProblems, gatesLedgerProblems, packageCatalogProblems } from '../../lib/repo/docs-reference.ts'
import { MAX_REDIRECT_DEPTH, indexRedirects, resolveRedirect } from '../../lib/repo/redirect-ledger.ts'
import { isPrunedArchivePath, loadBacklogLedger } from '../../lib/repo/backlog-archive-ledger.ts'
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { fieldOf, isRecord } from '../../lib/shared/unknown-readers.ts'

/** 搬家登记簿 → 条目表（非法 JSON = 本门禁先红；非数组 = 红后按空表，不静默空转）。 */
const registryEntriesOf = (gate: string, registryPath: string): readonly unknown[] => {
  if (!existsSync(registryPath)) return []
  let parsed: unknown
  try { parsed = JSON.parse(readFileSync(registryPath, 'utf8')) } catch (e) {
    fail(gate, `test-path-redirects.json 非法 JSON：${e instanceof Error ? e.message : String(e)}`)
    return []
  }
  const raw = fieldOf(parsed, 'redirects')
  const items: readonly unknown[] = Array.isArray(raw) ? raw : []
  if (!Array.isArray(raw) && raw !== undefined) fail(gate, 'test-path-redirects.json 的 redirects 不是数组——账本形态不可判')
  return items
}

/** 读一篇 tracked Markdown，返回绝对路径与**围栏外**的逐行文本（文件缺席 = null，稀疏态由调用方跳过）。 */
const liveMarkdownLinesOf = (rel: string): { file: string, lines: string[] } | null => {
  const file = join(ROOT, rel)
  if (!existsSync(file)) return null
  const text = readTextCached(file).replace(/\r\n?/g, '\n')
  const fences = scanMarkdownFences(text)
  return {
    file,
    lines: text.split('\n').filter((_line, lineIdx) => !(fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary)),
  }
}

export function runA() {
// ── md-utf8-newline（所有 tracked .md 严格 UTF-8、恰一个结尾换行；git
//    ls-files 驱动——运行区（gitignored bundle/profile 镜像）不扫，研究手册合同既有；
//    旧版全树 walk 曾被 live run 的 leads.md 双尾换行咬红，2026-09-24 修正范围）──
  if (isGateActive('md-utf8-newline')) {
    const gate = 'md-utf8-newline'
  // quotepath=false（2026-10-21 卫生轮补宽，md-links 同款先例）：非 ASCII tracked 路径
  //（_dist/安装手册.md）被引号转义后 existsSync miss → 稀疏态 continue 静默跳过 = 漏扫；
  // 反证 = gates.e2e 案例 md-utf8-newline-nonascii-path（先红后绿实录见案例注释）。
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——fail-loud`)
  else {
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        const f = join(ROOT, rel)
      if (!existsSync(f)) continue // 稀疏态防御（同 md-links）
      const raw = readFileSync(f)
      const text = raw.toString('utf8')
      // 逐字节比对：decode 后再 encode 不一致 = 有非法字节（BUG-811：旧的 `EF BF BD` 前置
      // 是 U+FFFD 的**合法**编码，只会在已替换的文本上命中，原始非法字节永远不会进入检查）。
      // 合法书写 U+FFFD 字面量时 roundtrip 相等 → 仍通过。
      if (!Buffer.from(text, 'utf8').equals(raw)) fail(gate, `${rel} 含非 UTF-8 字节`)
        if (!text.endsWith('\n')) fail(gate, `${rel} 缺结尾换行`)
      else if (text.endsWith('\n\n')) fail(gate, `${rel} 结尾多于一个换行`)
    }
    }
  }

  // ── md-links（除 notes/archived/*.md 冻结历史出链外，其余 tracked .md 的相对链接必须可解析且目标被 git 跟踪；git ls-files 驱动——基础整治 C10）──
  // 原版只扫具名目录（docs/notes/…），根目录其余 tracked .md 逃检——本单子文件初稿 31 条死链
  // 同刻全绿即实证。覆盖面 = tracked 集合（未 staged 的新文件扫不到——pre-commit 在 staged 后兜住）；反引号仓内路径归 doc-paths 门禁（2026-11-03）。
  // BUG-016 加宽（2026-10-07）：链接目标**盘上存在但未被 git 跟踪**同样红——旧判据查盘上
  // 存在性，绿色依赖机器状态（本机有归档产物就绿，fresh clone 即红，_done/_reference 摘要
  // 链接 research-workspace/archive/ 实证）。链接语法 = 仓内可解析承诺；引用运行区/本机数据
  // 请用反引号散文路径。目录目标按"其下有 tracked 文件"判。
  if (isGateActive('md-links')) {
    const gate = 'md-links'
  // quotepath=false（2026-10-07 ls-files 族收口同款）：非 ASCII 路径（_dist/安装手册.md）的
  // 引号转义会让 tracked 集合查不到 → 假红；旧版未加此参时该文件被 existsSync 跳过 = 静默漏扫
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) {
      fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——本门禁覆盖面依赖仓库态，fail-loud`)
  } else {
      const lsAll = gitOnce(['-c', 'core.quotepath=false', 'ls-files'])
    if (lsAll.status !== 0) fail(gate, 'git ls-files（全量）不可用——tracked 目标判定失效，fail-loud')
    const trackedAll = new Set<string>(lsAll.stdout.split('\n').filter(Boolean))
    // 路径重定向登记簿（2026-11-15；2026-11-17 链式化）：旧路径只追加，旧条目的 `to` 可再次成为
    // `from`——解析沿链到最终落点；环/过深/重复 from/失真条目一律红。
    const registryPath = join(ROOT, 'checks', 'test-path-redirects.json')
    const archiveLedgerState = loadBacklogLedger(ROOT)
    if (archiveLedgerState.exists && archiveLedgerState.problems.length > 0) {
      for (const p of archiveLedgerState.problems) fail(gate, p)
    }
    const archiveLedger = archiveLedgerState.ledger
    let redirected = 0
    let prunedRefs = 0
    const entries: readonly unknown[] = registryEntriesOf(gate, registryPath)
      const indexed = indexRedirects(entries)
    for (const problem of indexed.problems) fail(gate, problem)
    const redirects = indexed.map
    for (const entry of entries) {
        const from = fieldOf(entry, 'from')
        const to = fieldOf(entry, 'to')
        if (typeof from !== 'string' || typeof to !== 'string') continue // 形状问题已报
      if (existsSync(join(ROOT, from))) {
          fail(gate, `重定向登记簿条目失真：${from} 仍在盘上——搬走时再登记，或删条目`); continue
      }
        const res = resolveRedirect(redirects, to)
      if (res.cycle || res.tooDeep) { fail(gate, `重定向登记簿${res.cycle ? '成环' : `链过深（>${MAX_REDIRECT_DEPTH}）`}：${from}`); continue }
        if (!existsSync(join(ROOT, res.final))) {
          if (isPrunedArchivePath(archiveLedger, res.final)) continue
          fail(gate, `重定向登记簿目标不存在：${from} → ${to}（最终 ${res.final}）`); continue
      }
        if (!trackedAll.has(res.final)) {
          if (isPrunedArchivePath(archiveLedger, res.final)) continue
          fail(gate, `重定向登记簿目标未被 git 跟踪：${from} → ${res.final}`); continue
      }
      }
      const ARCHIVE_POOL_INDEXES = new Set([
        '_backlog/_archived/AGENTS.md',
        '_backlog/_archived/README.md',
        '_backlog/_archived/fixed_bugs/README.md',
        '_backlog/_archived/settled_issues/README.md',
        '_backlog/_archived/suspended_bugs/README.md',
        '_backlog/_archived/suspended_issues/README.md',
        '_backlog/_archived/research/README.md',
      ])
      const isTrackedTarget = (abs: string): boolean => {
        const rel = relative(ROOT, abs)
      if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) return false // BUG-1189：拒绝仓外绝对路径（如 /etc/hosts）
      if (trackedAll.has(rel)) return true
      try {
          if (statSync(abs).isDirectory()) {
            const prefix = rel.endsWith('/') ? rel : `${rel}/`
          for (const t of trackedAll) if (t.startsWith(prefix)) return true
        }
        } catch { /* 目标不存在由存在性断言管 */ }
        return false
    };
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('notes/archived/') && rel !== 'notes/archived/AGENTS.md') continue // 冻结归档免扫出链（AGENTS 宪章除外；入链仍由 md-links 检查）
      const f = join(ROOT, rel)
      if (!existsSync(f)) continue // 稀疏态防御
      const text = readFileSync(f, 'utf8').replace(/\r\n?/g, '\n')
      const lines = text.split('\n')
      const fences = scanMarkdownFences(text)
      for (const [lineIdx, line] of lines.entries()) {
          if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
        for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
            const rawTarget = m[1]
          if (rawTarget === undefined) continue
            const target = rawTarget.split('#')[0] ?? ''
          if (!target || /^[a-z]+:\/\//i.test(target) || target.startsWith('mailto:')) continue
          const abs = resolve(dirname(f), target)
          if (!existsSync(abs)) {
              const relTarget = relative(ROOT, abs).split('\\').join('/')
              const isFrozenArchiveCard = rel.startsWith('_backlog/_archived/') && !ARCHIVE_POOL_INDEXES.has(rel)
            const res = resolveRedirect(redirects, relTarget)
            if (res.cycle || res.tooDeep) { fail(gate, `${rel}: 链接经重定向账本${res.cycle ? '成环' : '过深'} → ${relTarget}`); continue }
              if (res.final !== relTarget) {
                if (!existsSync(join(ROOT, res.final))) {
                  if (isFrozenArchiveCard && isPrunedArchivePath(archiveLedger, res.final)) {
                    prunedRefs++; continue
                  }
                  fail(gate, `${rel}: 链接经账本落到不存在的 ${res.final}（旧路径 ${relTarget}）`); continue
              }
                // 账本只服务**冻结层**：`notes/archived/`（封印件不追改）、`_backlog/_archived/`、
                // `vendor/`、`snapshots/replay/`。其余一律就地改指新位置——含 `notes/implemented/`
                // 与 `notes/rejected/`：上游 `implemented/AGENTS.md` 的"事实随实现同 diff 更新"
                // 是本仓执行的同一条纪律，账本对活跃层不构成豁免（2026-11-30 收口：此前 implemented/
                // rejected/ 在豁免名单里，53 篇 157 条链接靠重定向伪装成绿，活层事实静默腐烂）。
                // doc-paths 的退役根守卫看不见 markdown 链接目标，故这一条只在本门禁成立。
                if (!/^(notes\/archived\/|_backlog\/_archived\/|vendor\/|snapshots\/replay\/)/.test(rel)) {
                  fail(gate, `${rel}: 活文档链接依赖搬家账本 → ${relTarget}（现行 = ${res.final}）——活面必须直接指新路径；账本只服务冻结层`)
                continue;
                }
                redirected++; continue
            }
              if (isFrozenArchiveCard && isPrunedArchivePath(archiveLedger, relTarget)) {
                prunedRefs++; continue
              }
              fail(gate, `${rel}: 链接不可解析 → ${target}（若为搬家：登记 checks/test-path-redirects.json）`)
          } else if (!isTrackedTarget(abs)) fail(gate, `${rel}: 链接目标未被 git 跟踪 → ${target}（链接语法 = 仓内可解析承诺；运行区/本机数据引用请用反引号路径——BUG-016）`)
        }
        }
      }
      if (redirected > 0) note(gate, `${redirected} 条链接经 test-path-redirects.json 解析到新位置`)
      if (prunedRefs > 0) note(gate, `${prunedRefs} 条冻结热窗互引经 _backlog/_archived/ledger.json 放行`)
    }
  }

  // ── md-anchors（除 notes/archived/*.md 冻结历史出链外，其余相对链接的 #fragment 必须在目标文件里真的存在——
  //    《_agent_ready_development》语料 verify.ts 吸纳：它校验"内部链接与锚点"，
  //    本仓 md-links 只管文件存在，锚点漂移（标题改名后片段失效）是它的盲区。
  //    slug 规则照抄 GitHub：小写、去非 [字母/数字/_/空格/-]、空格→'-'、重复加 -N；
  //    另认手写 <a id="...">。外链与 mailto 不检（同 md-links）。）──
  if (isGateActive('md-anchors')) {
    const gate = 'md-anchors'
  const slug = (h: string): string => h
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')   // 链接 → 其文字
      .replace(/[*`]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_ -]/gu, '')
      .replaceAll(' ', '-')
  const anchorsOf = (f: string): Set<string> => {
      const out = new Set<string>()
    const seen = new Map<string, number>()
    const text = readTextCached(f).replace(/\r\n?/g, '\n')
    const fences = scanMarkdownFences(text)
    for (const [lineIdx, line] of text.split('\n').entries()) {
        if (fences[lineIdx]?.inFence || fences[lineIdx]?.isFenceBoundary) continue
      const m = /^ {0,3}#{1,6}\s+(.+?)\s*$/.exec(line)
      const heading = m?.[1]
      if (heading !== undefined) {
          const base = slug(heading)
        let a = base
        let n = seen.get(base) ?? 0
        while (out.has(a)) { n += 1; a = `${base}-${n}` }
          seen.set(base, n)
        out.add(a)
      }
        for (const id of line.matchAll(/<a\s+[^>]*\bid="([^"]+)"[^>]*>/g)) {
            const anchorId = id[1]
          if (anchorId !== undefined) out.add(anchorId)
        }
    }
      return out
  };
    const cache = new Map<string, Set<string>>()
  const anchorsFor = (f: string): Set<string> => {
      if (!cache.has(f)) cache.set(f, existsSync(f) ? anchorsOf(f) : new Set<string>())
    return cache.get(f) ?? new Set<string>()
  };
    // quotepath=false（2026-10-21 卫生轮补宽，同 md-utf8-newline/md-links 先例）：非 ASCII tracked
    // 路径的引号转义会让 existsSync miss → 静默跳过；反证 = gates.e2e 案例 md-anchors-nonascii-path。
    const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '*.md'])
  if (r.status !== 0) fail(gate, 'git ls-files 不可用——覆盖面依赖仓库态，fail-loud')
  else {
      for (const rel of r.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('notes/archived/') && rel !== 'notes/archived/AGENTS.md') continue // 冻结归档免扫出链（README 宪章除外）
        const page = liveMarkdownLinesOf(rel)
        if (page === null) continue
        for (const line of page.lines) {
        for (const m of line.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
            const rawLink = m[1]
          if (rawLink === undefined) continue
            const [target = '', frag] = rawLink.split('#')
          if (!frag || /^[a-z]+:\/\//i.test(rawLink) || rawLink.startsWith('mailto:')) continue
          const abs = target === '' ? page.file : resolve(dirname(page.file), target)
          if (!existsSync(abs)) continue // 文件缺席归 md-links（单一失败源）
          let decodedFrag: string
          try {
            decodedFrag = decodeURIComponent(frag)
          } catch {
            fail(gate, `${rel}: 锚点百分比编码无效 → ${m[1]}`)
            continue
          }
          if (!anchorsFor(abs).has(decodedFrag)) {
              fail(gate, `${rel}: 锚点不可解析 → ${m[1]}（目标文件无此标题或 a-id）`)
          }
          }
        }
      }
    }
  }

  // ── doc-paths（live 文档 + Agent Note 现在时段的仓内路径必须存在（盘面 ∪ 搬家簿）——2026-11-03 七维卫生审计 D1-2；2026-11-30 扩到 notes 现在时段）──
  // 为什么：md-links 只管 Markdown 链接，反引号 / 散文 / 表格 / 围栏路径清单 / HTML href 里的散路径
  // 无人把守；agent 会照它们去读文件，指向空处 = 探索成本 + 误诊。
  // 形态正本 = checks/lib/repo/doc-surface.ts 的 SHAPES：本门禁只消费 token，不再自己枚举形态；
  // 形态台账 ↔ gates.e2e 案例双向对账（tests/checks/shared/doc-surface-shapes.test.ts），补一种写法不用改这里。
  // 分工：命令行（围栏 / 缩进 / CI）归 call-surface；本门禁只判路径面。
  // 范围：live 文档（notes/ 历史层、tests/fixtures/ 样本、vendor/、snapshots/replay/ 录制证据除外）；
  // 活指令面（_backlog/methods/*.md + _backlog/triggers.md）同在合同内——它们被技能与根 AGENTS 当
  // 当前步骤读（BUG-212：按目录判冻结会把活文档整树豁免）。
  // 解析优先级：仓根 → 文档所在目录（包内相对写法）→ `vendor/dsh/` 前缀；无扩展名再试
  // `.md/.mjs/.sh/.cjs/.ts`（`tools/README` 这类简写）。
  // 外链白名单（必须带理由）：company 仓路径与"守则要求不存在"的反例路径——路径存在性对它们不成立。
  // 构建产物（`packages/*/lib/`）按构建产物口径放行（gitignored，fresh clone 不存在）。
  // 退役根（dev|scripts|probes/run）残留引用点名报红；裸目录名、vendor/包内 shorthand、同句讨论退役放行。
  // 防空语料：路径 token / 散文 token / 文档数 / 活指令文档数 任一低于下限 → 红。
  if (isGateActive('doc-paths')) {
    const gate = 'doc-paths'
  const files = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => f.startsWith('vendor/') || f.startsWith('notes/') || f.startsWith('tests/fixtures/')
      || f.startsWith('snapshots/replay/')
      || (f.startsWith('_backlog/') && !f.startsWith('_backlog/methods/') && f !== '_backlog/triggers.md'),
      emptyMsg: '防空语料：未扫到任何 live 文档',
    })
  if (files) {
      const EXTS = ['.md', '.mjs', '.sh', '.cjs', '.ts']
    // 退役根名放行条件：① 裸目录名（讨论退役本身，以 / 结尾）② vendor 源 shorthand
    // （vendor/dsh/scripts/AGENTS.md 等）③ 包内 shorthand（packages/deep-research-pack/scripts/doctor.mjs）。
    const retiredAllowed = (p: string): boolean => !p.startsWith('vendor/') && (p.endsWith('/') || ['vendor/dsh/', 'packages/deep-research-pack/']
        .some(base => EXTS.concat(['']).some(e => existsSync(join(ROOT, base + p + e)))))
    // 显式豁免（必须带理由）：company 仓路径（外部参考，不随本仓）；反例路径（dev-runtime-clean 守则要求它不存在）。
    const EXEMPT = new Set(['docs/release.md', 'tests/layering.spec.ts', 'tools/harness-home'])
    const existsForDoc = (p: string, rel: string): boolean => pathExistsForDoc(ROOT, p, rel, EXEMPT)
    const FORM_LABEL: Record<string, string> = {
        backtick: '反引号路径', prose: '散文路径', table: '表格路径', 'fence-path': '围栏路径', 'html-href': 'HTML href 路径',
      };
      const isInstructionDoc = (f: string): boolean => f.startsWith('_backlog/methods/') || f === '_backlog/triggers.md'
    let checked = 0; let proseChecked = 0; let docs = 0; let instructionDocs = 0
    for (const { rel, text } of files) {
        docs++
      if (isInstructionDoc(rel)) instructionDocs++
      for (const token of scanDocument(text)) {
          if (token.kind === 'label') {
          // 讨论退役用裸目录名（`probes/run/`）；具体文件/无尾斜杠的入口名 = 引用。
            if (!/^(?:scripts|dev|probes\/run)(?:\/|$)/.test(token.text) || token.text.endsWith('/')) continue
          const hint = retiredRootHint(`${token.text}/`)
          fail(gate, `${rel}:${token.line} 链接文字是退役根名 \`${token.text}\`——现行 = ${hint}；标签也是入口名，agent 会照它去找`)
          continue;
          }
          if (token.kind !== 'path') continue
        const p = token.path
        if (typeof p !== 'string') continue
        checked++;
          if (token.form === 'prose' || token.form === 'table') proseChecked++
        if (isRetiredRoot(p)) {
            if (retiredAllowed(p)) continue
          fail(gate, `${rel}:${token.line} 退役根名 \`${p}\`——现行根 = ${retiredRootHint(p)}（vendor/包内 shorthand 与裸目录名已放行）`)
          continue;
          }
          if (existsForDoc(p, rel)) continue
        fail(gate, `${rel}:${token.line} ${FORM_LABEL[token.form] ?? '路径'} ${p} 不存在（仓根/文档目录/vendor 均未命中）——live 文档的散文件引用也是合同；修正路径或改用 Markdown 链接`)
      }
      }
      if (checked < 300) fail(gate, `防空语料：只解析到 ${checked} 条仓内路径 token（过少 = 扫描面被收窄）`)
    if (proseChecked < 50) fail(gate, `防空语料：只解析到 ${proseChecked} 条散文/表格仓内路径（过少 = 扫描面被收窄）`)
    if (docs < 100) fail(gate, `防空语料：只扫到 ${docs} 份 live 文档（过少 = 扫描面被收窄）`)
    if (instructionDocs < 4) fail(gate, `防空语料：只扫到 ${instructionDocs} 份活指令文档（_backlog/methods + triggers.md）——活/冻结按目录判是 BUG-212 的根因`)
  }

    // ── doc-paths · notes 现在时段：判据正本 = lib/repo/note-paths.ts（规则 = Note notes-present-tense-path-contract）；
    //    本块只管文件集与防空语料。
    const noteFiles = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => !f.startsWith('notes/implemented/') || f.endsWith('/AGENTS.md'),
      emptyMsg: '防空语料：notes/implemented/ 下未扫到任何 Note——现在时段路径合同失去对象',
    })
  if (noteFiles) {
      const { problems, stats } = notePathProblems({ root: ROOT, files: noteFiles, redirectMap: loadRedirectMap(ROOT) })
    for (const problem of problems) fail(gate, problem)
    if (stats.noteCount < 50) fail(gate, `防空语料：只扫到 ${stats.noteCount} 篇 implemented Note（过少 = 扫描面被收窄）`)
    if (stats.presentChecked < 100) fail(gate, `防空语料：现在时段只解析到 ${stats.presentChecked} 条路径 token（过少 = 节过滤器把正文全吃掉了）`)
    note(gate, `notes 现在时段 ${stats.presentChecked} 条路径 token 经盘面/搬家簿解析（${stats.ledgerHits} 条经簿）`)
  }
  }

  // ── doc-budgets（常驻文档 UTF-8 字节预算——上游 verify-doc-budgets 的中文等价物：预算由
  //    checks/doc-budgets.json 拥有（不硬编码），登记项必须存在、不超字节上限且留 ≥5% 余量
  //    （2026-12-12：余量是给"下一行"的空间；docs/README 95.2% 实例），仓内新增
  //    AGENTS.md 必须登记（缺登记即红）。guides 与正文档是生长面，不设顶（vendor "review
  //    governs unbudgeted tiers" 同款）。运行区（tools/）与 vendor 不扫。──
  if (isGateActive('doc-budgets')) {
    const gate = 'doc-budgets'
  const manifestPath = join(ROOT, 'checks', 'doc-budgets.json')
  if (!existsSync(manifestPath)) fail(gate, 'checks/doc-budgets.json 缺席——常驻文档预算的 owner')
  else {
      let manifest: Record<string, unknown> = {}
    try {
        const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
      if (isRecord(parsed)) manifest = parsed
      else fail(gate, 'doc-budgets.json 不是 JSON 对象——预算 manifest 不可判')
    } catch (error) { fail(gate, `doc-budgets.json 不是合法 JSON：${String(error).slice(0, 80)}`) }
      // `_` 前缀默认是 manifest 元数据键（_note/_unit/_raises）；但 `_backlog/AGENTS.md` 是真实路径，
      // 也必须受预算（2026-10-20 审计 P1：旧过滤把它的预算静默跳过）。
      const budgeted = Object.keys(manifest).filter(k => !k.startsWith('_') || k.endsWith('.md'))
    for (const rel of budgeted) {
        const limit = manifest[rel]
      if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
          fail(gate, `${rel}: 预算上限非法（${JSON.stringify(limit)}）——须为正整数字节数`)
        continue;
        }
        const f = join(ROOT, rel)
      if (!existsSync(f)) { fail(gate, `${rel}: 已登记预算但文件缺席`); continue }
        const bytes = Buffer.byteLength(readFileSync(f, 'utf8'), 'utf8')
      if (bytes > limit) {
          fail(gate, `${rel} ${bytes} B > 预算 ${limit} B——处置序：下放/压缩；升顶须改 manifest 并在同一变更登记理由`)
      } else {
          const free = limit - bytes
          const floor = Math.ceil(limit * 0.05)
        if (free < floor) {
            fail(gate, `${rel} ${bytes} B / 预算 ${limit} B：余量 ${free} B < 5%（下限 ${floor} B）——下放/压缩；升顶须改 manifest 并在同一变更登记理由`)
        }
      }
      }
      // AGENTS.md 枚举 = tracked-only（git ls-files；md-links 族同款 quotepath=false）。
      // 2026-10-08 收口（审计 P3 件④）：原 walk(ROOT) 无差别枚举把 gitignored 运行区卷进
      // 预算登记面——release.entry probeWs 直接铺工作区（非 node_modules 层）的 AGENTS.md
      // 实测误红（runtime/smoke-workspace 探针复现）。范围纪律正解 = 覆盖面跟 tracked 走。
      const lsAgents = spawnSync('git', ['-c', 'core.quotepath=false', 'ls-files', '*AGENTS.md'], { cwd: ROOT, encoding: 'utf8' })
    if (lsAgents.status !== 0) fail(gate, `git ls-files 不可用（${lsAgents.stderr.slice(0, 120)}）——覆盖面依赖仓库态，fail-loud`)
    for (const rel of lsAgents.stdout.split('\n').filter(Boolean)) {
        if (rel.startsWith('tools/') || rel.startsWith('vendor/')) continue
      if (!Object.hasOwn(manifest, rel)) fail(gate, `${rel}: 常驻指令文件未登记预算（checks/doc-budgets.json）`)
    }
    }
  }

  // ── docs-reference-fresh（三份参考生成物 package-catalog / cockpit-registry / gates-ledger 新鲜度与 commands.md ↔ package.json 双向校验）──
  if (isGateActive('docs-reference-fresh')) {
    const gate = 'docs-reference-fresh'
    for (const problem of [
      ...packageCatalogProblems(ROOT),
      ...cockpitRegistryProblems(ROOT),
      ...gatesLedgerProblems(ROOT, gates),
      ...commandsDocProblems(ROOT),
    ]) fail(gate, problem)
  }

// ══ 域 B · pack 与驾驶舱（preset 形状/pack 声明/client 半/槽与登记合同） ══
}
