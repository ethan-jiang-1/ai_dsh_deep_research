// f-repo.ts — 域 F · 仓规环境：symlink、秘密、路径卫生、反证记录、门禁台账、入口链、backlog、端口、hooks。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, readdirSync, existsSync, readlinkSync } from 'node:fs'
import { join, relative, sep, dirname } from 'node:path'
import { BACKLOG_LEDGER_REL, BUG_ID_GLOBAL_RE, coldBacklogPointerProblems, HARD_CAPACITY_LIMITS, isBugIdPruned, loadBacklogLedger, SOFT_CAPACITY_LIMITS } from '../../lib/repo/backlog-archive-ledger.ts'
import { backlogLivenessProblems } from '../../lib/repo/backlog-liveness.ts'
import { loadRedirectMap } from '../../lib/repo/note-paths.ts'
import { parseStagedChanges, stagedChangePairingProblems } from '../../lib/repo/staged-change-pairing.ts'
import { isTestFile, placementIssues } from '../../lib/repo/test-placement.ts'
import { commandPathsAnywhere, scanCiCommands, scanDocument } from '../../lib/repo/doc-surface.ts'
import { rootLayoutProblems, rootUntrackedProblems } from '../../lib/repo/root-layout.ts'
import { gatesLedgerProblems } from '../../lib/repo/docs-reference.ts'
import { WIDE_SUPPRESS_EXT_RE, scanWideSuppressions } from '../../lib/repo/wide-suppress.ts'
import { missingProbeFields, renderProbeIndex, scanProbeEntries } from '../../lib/shared/probe-index.ts'
import { ROOT, gates, fail, isGateActive, note, walk, gitOnce, gitSpawn, trackedFiles } from '../context.ts'

/** 留证块：首行 `// 负例留证|夹具留证 YYYY-MM-DD：` + 连续 `//` 续行；ID 必须落在注释行内
 *  且带完整编号边界（BUG-812：旧正则既让 `BUG-77` 命中 `BUG-777`，也让下一行普通代码中的
 *  ID 冒充留证）。`id === null` 只判块在场（*conformance* 文件名义务）。 */
function hasRedRecord(text: string, id: string | null): boolean {
  const idRe = id === null ? null : new RegExp(`(?<![A-Za-z0-9-])${id}(?![0-9])`)
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^\s*\/\/\s*(?:负例留证|夹具留证)\s+\d{4}-\d{2}-\d{2}：/.test(lines[i] ?? '')) continue
    const block: string[] = [lines[i] ?? '']
    for (let j = i + 1; j < lines.length; j += 1) {
      const line = lines[j] ?? ''
      if (!/^\s*\/\//.test(line)) break
      block.push(line)
    }
    if (idRe === null || idRe.test(block.join('\n'))) return true
  }
  return false
}

export function runF() {
// ── secrets-untracked（tracked 清单零敏感/残留物 + 禁建 .claude/ / CLAUDE.md；gitignore 不作用于已跟踪文件）──
  if (isGateActive('secrets-untracked')) {
    const gate = 'secrets-untracked'
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files'])
  if (r.status !== 0) {
      fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——本门禁依赖仓库态，fail-loud`)
  } else {
      const bad = r.stdout.split('\n').filter(Boolean).filter(f =>
        /\.credentials\.ya?ml$/i.test(f)
      || (/(^|\/)\.env(\..+)?$/i.test(f) && !(/(^|\/)(?:[^/]*\.)?\.?env\.example$/i.test(f) && !/(?:\.key|\.pem|\.credentials)/i.test(f)))
      || /(?:\.key|\.pem|\.credentials)\.env\.example$/i.test(f)
      || /(^|\/)\.envrc$/i.test(f)
      || /\.pem$/i.test(f)
      || /\.key$/i.test(f)
      || /(^|\/)node_modules\//.test(f)
      || /(^|\/)\.pnpm-store\//.test(f)
      || /(^|\/)\.(vscode|idea|cursor)\//.test(f)
      || /(^|\/)\.claude(\/|$)/i.test(f)
      || /(^|\/)CLAUDE(?:\.local)?\.md$/i.test(f)
      || /(^|\/)\.tmp[^/]*\//.test(f)
      || /(^|\/)_tmp\//.test(f)
      || /(^|\/)coverage\//.test(f)
      || /(^|\/)\.cache\//.test(f)
      || /(^|\/)(Thumbs\.db|Desktop\.ini)$/.test(f)
      || /\.(swp|swo)$/.test(f)
      || f.endsWith('.local')
      || f.startsWith('packages/deep-research-pack/lib/')
      || f.startsWith('mcp/lib/')
      || f.startsWith('runtime/')
      || f.endsWith('.tgz')
      || /\.log$/i.test(f)
      || f.endsWith('.DS_Store'))
    for (const f of bad) fail(gate, `敏感/残留物已被 tracked：${f}（gitignore 管不住已跟踪文件，须 git rm --cached）`)
    // 研究工作区整树占位（2026-12-05，用户指令）：目录本身只是 placeholder，tracked 清单零项。
    // 红证 = gates.e2e secrets-untracked-workspace-leak 注入；决定理由 =
    // notes/implemented/process/2026-12-05-workspace-placeholder.md。
    const ws = r.stdout.split('\n').filter(Boolean).filter(f => f.startsWith('research-workspace/'))
    for (const f of ws) fail(gate, `研究工作区文件已被 tracked：${f}——整树是运行态占位，不得入库（git rm --cached 退场；边界正本 = docs/contracts/git-boundary.md）`)
  }
  }

// ── root-layout（根目录 tracked 顶层白名单——2026-12-09 用户指令：结构已成熟，新增根条目必须先商量）──
// 为什么：根目录是进入仓库的第一眼坐标系。此前新增根目录/根文件只需 mkdir + git add，之后所有
// 扫描面都把它当既有事实；用户要求"今后凡是会进 GIT 的根目录，必须和人商量"。判据 = tracked 顶层
// 条目 ↔ checks/root-layout.json 双向对账 + 批准证据（kind / role / approved / 点名该路径的 Note）。
// 只判 tracked 面（git ls-files）：runtime/、research-workspace/ 等 gitignored 运行区不进屋——这正是
// 用户划的边界（"扣除不进 GIT 的"）。判据本体 = checks/lib/repo/root-layout.ts（纯函数，负控 =
// tests/checks/repo/root-layout.test.ts）；真入口反证 = gates.e2e 的 root-layout-* 案例。
  if (isGateActive('root-layout')) {
    const gate = 'root-layout'
    const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files'])
    if (r.status !== 0) {
      fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——本门禁依赖仓库态，fail-loud`)
    } else {
      // 判据的两半必须来自**同一个快照**：tracked 面 = 索引（git ls-files），登记簿与批准 Note 也读索引
      // （`git show :path`）。读工作树会出现两个方向的错判——未 staged 的登记/Note 让未登记条目假绿，
      // 而路径限定提交（索引只含本次路径）又会把已批准条目当幽灵假红（2026-12-09 评审实证）。
      // `GIT_INDEX_FILE` 在场时 `:path` 照它解析，正好等于将被提交的内容。
      const readIndexFile = (rel: string): string | null => {
        const out = gitOnce(['show', `:${rel}`])
        return out.status === 0 ? out.stdout : null
      }
      const registryText = readIndexFile('checks/root-layout.json')
      let registry: unknown
      if (registryText === null) {
        fail(gate, 'checks/root-layout.json 不在暂存面——登记簿必须与根条目同一变更入库（先与人类商量，再 git add checks/root-layout.json；本门禁只判将被提交的快照）')
      } else {
        try {
          registry = JSON.parse(registryText)
        } catch (error) {
          fail(gate, `checks/root-layout.json（暂存面）不是合法 JSON：${String(error).slice(0, 120)}`)
          registry = undefined
        }
        if (registry !== undefined) {
          const problems = rootLayoutProblems({
            tracked: r.stdout.split('\n').filter(Boolean),
            registry,
            readNote: readIndexFile,
          })
          for (const problem of problems) fail(gate, problem)
        }
      }
      const untracked = gitOnce(
        ['-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard', '--directory'],
        'worktree',
      )
      if (untracked.status !== 0) {
        fail(gate, `git ls-files --others 不可用（${untracked.stderr.slice(0, 120)}）——untracked 根面无法判定，fail-loud`)
      } else {
        for (const problem of rootUntrackedProblems({
          untracked: untracked.stdout.split('\n').filter(Boolean),
          registry,
        })) fail(gate, problem)
      }
    }
  }

  // ── host-paths（live 面零本机绝对 home 路径——跨环境纪律）──
  // 病根：公开仓库里出现 /Users/<name>/... 这类路径，换机器/换用户就不可解析；历史 notes、
  // _backlog、snapshots、tests/fixtures 是冻结证据，允许保留旧路径。live 面 = 随包内容、当前
  // 文档、脚本、CI、工作区种子——新内容必须环境无关（相对路径 / 环境变量 / 占位符）。
  if (isGateActive('host-paths')) {
    const gate = 'host-paths'
  const LIVE_PREFIXES = ['packages/deep-research-pack/', 'mcp/', 'docs/', 'checks/', 'tools/', 'probes/', '.github/', '_dist/']
  const LIVE_ROOT = new Set(['README.md', 'AGENTS.md', 'CONTRIBUTING.md', 'SECURITY.md', 'LICENSE'])
  const LIVE_WORKSPACE = new Set(['research-workspace/AGENTS.md', 'research-workspace/NODES.md', 'research-workspace/question-patterns.md', 'research-workspace/.gitignore.example'])
  const isLive = (f: string): boolean => LIVE_ROOT.has(f) || LIVE_PREFIXES.some(p => f.startsWith(p))
    || LIVE_WORKSPACE.has(f) || f.startsWith('research-workspace/templates/')
  const files = trackedFiles({
      gate,
      exclude: f => !isLive(f),
      emptyMsg: '防空语料：live 面零文件被扫到——范围被收窄，fail-loud',
    })
  // 只认“真实用户名形态”的绝对 home 路径；本页自己的示例用 <name>/...，不会命中。
  const HOST = /(?:^|[^A-Za-z0-9_])\/(?:Users|home)\/[A-Za-z0-9._-]+\/|[A-Za-z]:[\\/]Users[\\/][A-Za-z0-9._-]+|\/private\/var\/folders\//
  if (files) for (const { rel, text } of files) {
      const lines = text.split('\n')
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
      if (line === undefined) continue
      const m = HOST.exec(line)
      if (m) {
          fail(gate, `${rel}:${i + 1} 出现本机绝对路径「${m[0]}」——live 内容必须环境无关（改相对路径/环境变量/占位符；历史证据留 notes/_backlog/snapshots/tests/fixtures）`)
        break;
        }
      }
    }
  }

  // ── probe-registry（根 probes/ 的头注与索引保鲜——状态/触发/索引字节一致）──
  // 为什么：探针迁根后，目录清单与触发条件不能靠手维护；company 的教训 = 手写清单必漂。
  // 判据：每支 probes/*.ts|*.cjs（_index.ts 除外）头注必填六字段（状态/一句话/何时跑/档位/
  // 判据/不证明）；INDEX.generated.md 与目录渲染字节一致；probes/README.md 链接索引。
  // 防空语料：零探针即红（范围收窄 = 门禁静默空转）。反证 = gates.e2e 案例
  // `probe-registry-missing-header`（删一支的「何时跑」→ 红；还原 → 绿）。
  if (isGateActive('probe-registry')) {
    const gate = 'probe-registry'
  const dir = join(ROOT, 'probes')
  if (!existsSync(dir)) {
      fail(gate, 'probes/ 缺席——根目录是探针事实源')
  } else {
      const entries = scanProbeEntries(dir)
    if (entries.length === 0) {
        fail(gate, 'probes/ 扫到 0 支探针——防空语料（目录结构变了而登记面未跟进）')
    }
      const missing = []
    for (const { file, fields } of entries) {
        for (const field of missingProbeFields(fields)) missing.push(`${file} 缺「${field}」`)
    }
      if (missing.length > 0) {
        fail(gate, `头注必填字段缺失：${missing.join('；')}——修正 = 按 docs/guides/probe-playbook.md 的头注协议补字段`)
    }
      const indexPath = join(dir, 'INDEX.generated.md')
    const expected = renderProbeIndex(entries)
    if (!existsSync(indexPath)) {
        fail(gate, 'probes/INDEX.generated.md 缺席——运行 node probes/_index.ts --write')
    } else if (readFileSync(indexPath, 'utf8') !== expected) {
        fail(gate, 'probes/INDEX.generated.md 与目录不一致——运行 node probes/_index.ts --write（生成物勿手改）')
    }
      const readme = join(dir, 'README.md')
    if (!existsSync(readme) || !readFileSync(readme, 'utf8').includes('](INDEX.generated.md)')) {
        fail(gate, 'probes/README.md 未链接 INDEX.generated.md——门户只做指针，不手枚举')
    }
    }
  }

  // ── guard-red-record（tests 面反证义务机械化——2026-10-09 卡收官）──
  // 为什么：「新契约测试带反证」此前是 tests/AGENTS 的散文义务（「只交付绿 = 不知道测试会不会
  // 咬人」）——verify 门禁面有 gates.e2e（真注入真红），tests 面零机械：标题声称守卫具体事故
  // （BUG-nnn）的测试，红配方只在头注散文里，走没走没人拦。判法（company checks/run-gates.mjs
  // guard-red-record@5c050ea 移植 + 本仓适配：双址解析 + 夹具留证第二形态 + 防空语料）：
  //   ① 守卫声明 = test/it 标题串带 BUG-nnn——标题是"我在守一条具体不变量"的正式声明，
  //      注释提 BUG 号只是解释（不算声明）；
  //   ② 事故卡双址可解析：_backlog/bugs/（活跃）∪ _backlog/_archived/fixed_bugs/（已修）——
  //      悬空编号 = 声称守一个不存在的过去 → 红；
  //   ③ 逐编号留证：文件里有「// 负例留证 YYYY-MM-DD：…BUG-nnn…」块（散文红配方）或
  //      「// 夹具留证 YYYY-MM-DD：…BUG-nnn…」（指名永久负例夹具——本仓「夹具语义由消费它的
  //      契约测试钉住」惯例），一篇声明 N 个事故就要 N 条，不许一条笼统行糊过去。
  // ⚠ 本门禁不证明的：它不制造回归不跑测试，故不证明留证是真的（留证写了但假，本门禁看不出
  //   ——那靠人复现）；它证明"声称守卫具体事故的测试必须交出红法写在旁边的配方"。
  if (isGateActive('guard-red-record')) {
    const gate = 'guard-red-record'
  const bugDirs = [join(ROOT, '_backlog', 'bugs'), join(ROOT, '_backlog', '_archived', 'fixed_bugs')]
  const archiveLedgerState = loadBacklogLedger(ROOT)
  if (archiveLedgerState.exists && archiveLedgerState.problems.length > 0) {
    for (const p of archiveLedgerState.problems) fail(gate, p)
  }
  const archiveLedger = archiveLedgerState.ledger
  const bugCardExists = (n: string): boolean => bugDirs.some(d => existsSync(d) && readdirSync(d).some(f => f.startsWith(`BUG-${n}-`)))
    || isBugIdPruned(archiveLedger, Number(n))
  const problems = []
  let claims = 0
  // 2026-10-20 起 tests/ 按域分子目录（run/cockpit/pack/contracts）：递归扫描，fixtures/_tmp 除外。
  // 命名迁移（D53 + ts-02）：spec 车道 = *.spec.{ts,tsx}；门禁自身 = tests/checks/*/*.test.ts。
  // 两个面都要扫——判据测试（*conformance*）住 checks 时也必须交红配方。
  const testsRoot = join(ROOT, 'tests')
  const testFiles = walk(testsRoot).filter(f => (/\.spec\.(?:ts|tsx)$/.test(f) || (f.endsWith('.test.ts') && relative(testsRoot, f).startsWith(`checks${sep}`)))
    && !f.includes(`${sep}fixtures${sep}`) && !f.includes(`${sep}_tmp${sep}`))
  if (testFiles.length === 0) fail(gate, '防空语料：tests/ 下零个 *.spec.{ts,tsx}——扫描面失效')
  for (const file of testFiles.sort()) {
      const f = relative(ROOT, file)
    const text = readFileSync(file, 'utf8')
    // ① 标题里的 BUG 号 = 守卫声明（node:test 的 test('…')；含 await t.test 子测形态；同一标题多 ID 全取）
    const claimed = new Set<string>()
    for (const m of text.matchAll(/^\s*(?:await\s+)?(?:t\.)?(?:test|it)\(\s*(['"`])((?:\\.|(?!\1)[^\n])*)\1/gm)) {
        const title = m[2]
      if (title === undefined) continue
        for (const id of title.match(BUG_ID_GLOBAL_RE) ?? []) claimed.add(id)
    }
      // 判据测试（文件名含 conformance）= 不变量 + 变异矩阵的常驻守卫：必须给出红配方，
      // 即使标题不声称具体事故（D52；否则「只交付绿」的判据测试没人知道会不会咬人）。
      if (/conformance\.(?:spec|test)\.(?:ts|tsx)$/.test(f)) {
        claims++
      if (!hasRedRecord(text, null))
          problems.push(`${f}：判据测试（*conformance*）缺「// 负例留证/夹具留证 YYYY-MM-DD：」块——不变量测试必须给出红配方`)
    }
      if (claimed.size === 0) continue
    for (const id of [...claimed].sort()) {
        claims++
      const num = id.slice(4)
      // ② 双址 + 冷账本三址解析
      if (!bugCardExists(num)) {
          problems.push(`${f}：标题声称守卫 ${id}，但 _backlog/bugs/、_backlog/_archived/fixed_bugs/ 与 ${BACKLOG_LEDGER_REL} 都没有 ${id} 卡（悬空事故号）`)
        continue;
        }
        // ③ 留证块（首行带标签+日期，续行 //；ID 必须在注释块内且带完整编号边界）——负例/夹具二选一形态
      if (!hasRedRecord(text, id)) {
          problems.push(`${f}：标题声称守卫 ${id}，但文件里没有「// 负例留证/夹具留证 YYYY-MM-DD：…${id}…」块（这条守卫没人知道能不能红——tests/AGENTS「只交付绿 = 不知道测试会不会咬人」）`)
      }
      }
    }
    if (claims === 0) fail(gate, '防空语料：tests 标题零个 BUG-nnn 守卫声明被扫到——判据源失效（已知 ask-drive 等多处带声明）')
  else if (problems.length > 0) fail(gate, `这些测试声称守卫具体事故却没交出可复核的红配方：${problems.join('；')}`)
}

  // ── staged-change-pairing（D52）：暂存区里的成对变更 ──
  // 为什么：卡归档与 Note、金标准与重录理由都要求「同一变更」，但这两条此前只是散文。
  // 无暂存（普通 verify / 干净树）= 无对象；pre-commit 才有真对象。
  if (isGateActive('staged-change-pairing')) {
    const gate = 'staged-change-pairing'
  // pre-commit 把「本次实际提交的临时索引」放在 GIT_INDEX_FILE；索引面必须保留它（BUG-793），
  // 同时剥 GIT_DIR/WORK_TREE/NAMESPACE 防外层仓库污染。两态正本 = lib/repo/git-env.ts。
  const stagedOut = gitSpawn(['-c', 'core.quotepath=false', 'diff', '--cached', '--name-status', '-M'], 'index')
  if (stagedOut.status !== 0) {
      note(gate, 'git 不可用——无暂存上下文，跳过（非仓库/初始状态）')
  } else {
      const staged = parseStagedChanges(stagedOut.stdout)
    if (staged.length === 0) {
        note(gate, '暂存区为空——无对象')
    } else {
        const stagedWriteTargets = new Set(
          staged
            .filter(entry => /^[AMRC]/.test(entry.status))
            .map(entry => entry.paths.at(-1))
            .filter((p): p is string => p !== undefined),
        )
        const problems = stagedChangePairingProblems({
          staged,
          read: (rel: string) => {
            if (stagedWriteTargets.has(rel)) {
              const out = gitSpawn(['show', `:${rel}`], 'index')
              return out.status === 0 ? out.stdout : null
            }
            try { return readFileSync(join(ROOT, rel), 'utf8') } catch { return null }
          },
          exists: (rel: string) => existsSync(join(ROOT, rel)),
          readHead: (rel: string) => {
            const out = gitSpawn(['show', `HEAD:${rel}`], 'index')
          return out.status === 0 ? out.stdout : null
        },
          redirectMap: loadRedirectMap(ROOT),
        })
      if (problems.length > 0) fail(gate, problems.join('；'))
    }
    }
  }

  // ── test-placement（BUG-191 / BUG-200 / BUG-207）：tests/ 落点全集 − 已知子集 = 空 ──
  // 为什么：pack-mirror / test-owner-mirror / test-lanes 只枚举已知子树，未知落点 + 重生成资产账
  // = 全绿（M1/M4 合成）。本门禁把落点规则放进 L0：git ls-files tracked 面，任何测试文件不在
  // 已知 home（含未知深度/顶层平铺）= 红；符号链接目录（mode 120000）另判——node --test 不跟随它，
  // 放行等于接受一个永不运行的「测试目录」（BUG-207）。规则正本 =
  // checks/lib/repo/test-placement.ts；负控 = tests/checks/repo/test-placement.test.ts +
  // gates.e2e `test-placement-unknown-subtree`（注入 tests/cockpit/misc/… → 点名红）。
  if (isGateActive('test-placement')) {
    const gate = 'test-placement'
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', '-s', 'tests'])
  if (r.status !== 0) {
      fail(gate, `git ls-files -s tests 不可用（${r.stderr.slice(0, 120)}）——本门禁依赖仓库态，fail-loud`)
  } else {
      const entries = r.stdout.split('\n').filter(Boolean).map((line) => {
        const tab = line.indexOf('\t')
      return { mode: line.slice(0, tab).split(' ')[0], rel: line.slice(tab + 1) }
    });
      const testPaths = entries.filter(entry => isTestFile(entry.rel)).map(entry => entry.rel)
    if (testPaths.length === 0) fail(gate, '防空语料：tests/ 扫到 0 个测试文件——扫描面失效')
    for (const link of entries.filter(entry => entry.mode === '120000')) {
        let target = ''
      try { target = readlinkSync(join(ROOT, link.rel)) } catch { /* 索引项在盘上不可读时仍按索引报 */ }
        fail(gate, `${link.rel}: tests 下不得有符号链接（→ ${target || '（不可读）'}）——node --test 不跟随 symlink 目录，位置门禁也不能静默跳过；先移除链接（确需时走显式登记表）`)
    }
      // 非测试模块（读取缝/助手）也要进闭集：此前只判 spec，带错后缀的 .mjs 可从 glob 里静默漂移。
      const scanned = entries.filter(entry => entry.mode !== '120000').map(entry => entry.rel)
    if (scanned.length > 0) for (const issue of placementIssues(scanned)) fail(gate, issue)
  }
  }

  // ── gate-ledger-sync（docs/reference/gates-ledger.generated.md 集合与新鲜度 = context.ts gates 数组）──
  if (isGateActive('gate-ledger-sync')) {
    const gate = 'gate-ledger-sync'
  for (const problem of gatesLedgerProblems(ROOT, gates)) fail(gate, problem)
}

  // ── entry-chain（文档链骨干存在性——正本 = 根 AGENTS.md §入口链与 §布局）──
  // md-links 已机械覆盖全部 tracked .md 的链接解析；本门禁补它的盲区：文档链骨干成员
  // （根/子树 AGENTS.md、00-index、design、guides、evaluation——含仅以反引号/散文指针
  // 提到的，md-links 不检非链接形态）必须在场。成员清单是链的存在性投影，非第二正本；
  // 改链结构时同 diff 更新本清单。
  if (isGateActive('entry-chain')) {
    const gate = 'entry-chain'
  const members = [
      'AGENTS.md', 'docs/README.md', 'docs/AGENTS.md', 'docs/architecture.md',
      'docs/testing.md', 'docs/policy.md',
      'docs/contracts/presets.md', 'docs/contracts/client-ui.md', 'docs/contracts/data-model.md',
      'docs/contracts/release.md', 'docs/contracts/roles.md', 'docs/contracts/methodology-mapping.md',
      'docs/contracts/run-forms.md', 'docs/contracts/git-boundary.md', 'docs/contracts/code-discipline.md',
      'docs/guides/bootstrap.md', 'docs/guides/dev-loop.md', 'docs/guides/run-ops.md',
      'docs/guides/plugin-authoring.md', 'docs/guides/probe-playbook.md',
      'docs/reference/package-catalog.generated.md', 'docs/reference/commands.md', 'docs/reference/glossary.md',
      'checks/AGENTS.md', 'notes/AGENTS.md', 'packages/deep-research-pack/AGENTS.md',
      'tests/AGENTS.md', '_backlog/AGENTS.md', '_backlog/issues', 'notes/proposed', 'probes/README.md',
    ];
    for (const rel of members) {
      if (!existsSync(join(ROOT, rel))) fail(gate, `入口链成员缺席：${rel}（正本 = AGENTS.md §入口链；改链须同 diff 更新本门禁清单）`)
  }
    if (existsSync(join(ROOT, 'AGENTS.md'))) {
      const agentsText = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
    if (!/^## 入口链/m.test(agentsText)) {
        fail(gate, 'AGENTS.md 缺 §入口链 标题——入口链定义的家')
    }
      const oneHopTargets = [
        'docs/architecture.md', 'docs/README.md', 'docs/AGENTS.md',
        'packages/deep-research-pack/AGENTS.md', 'docs/guides/bootstrap.md', 'docs/testing.md',
      ];
      for (const target of oneHopTargets) {
        if (!agentsText.includes(`(${target})`)) {
          fail(gate, `AGENTS.md 缺 1 跳直链 (${target})——fresh agent 必须从根首屏 1 跳直达核心入口`)
      }
      }
    }
  }

  // ── backlog-liveness（backlog 各池的结构与生命周期合同——规则正本 = _backlog/AGENTS.md +
  //    _backlog/README.md，实现 = checks/lib/repo/backlog-liveness.ts）。只证结构：不证明结论、证据质量或
  //    实施授权；活跃卡带当前 metadata，归档正文保留不追补；空池合法，制度文件缺席/未跟踪即红（防空）。
  //    2026-11-02 补齐 acceptance-presence 族（`待落地` 的 `结论倾向：现在做`/非空 `## 验收标准`/
  //    `去向`、`修复就绪/修复落地` 的非空 `## 修复判据`、活跃研究题名页状态/结论）。──
  if (isGateActive('backlog-liveness')) {
    const gate = 'backlog-liveness'
  const r = gitSpawn(['ls-files', '-z', '_backlog/'], 'index')
  if (r.status !== 0) fail(gate, 'git ls-files failed for backlog; cannot establish tracked scope')
  else {
    const trackedBacklog = r.stdout.split('\0').filter(Boolean)
    for (const problem of backlogLivenessProblems(join(ROOT, '_backlog'), trackedBacklog)) fail(gate, problem)
    const archiveLedgerState = loadBacklogLedger(ROOT)
    const archiveLiveIndexes = new Set([
      '_backlog/_archived/AGENTS.md',
      '_backlog/_archived/README.md',
      '_backlog/_archived/fixed_bugs/README.md',
      '_backlog/_archived/settled_issues/README.md',
      '_backlog/_archived/suspended_bugs/README.md',
      '_backlog/_archived/suspended_issues/README.md',
      '_backlog/_archived/research/README.md',
    ])
    const pointerTargets = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => !(f.startsWith('notes/implemented/') || f.startsWith('notes/rejected/')
        || (f.startsWith('_backlog/') && (!f.startsWith('_backlog/_archived/') || archiveLiveIndexes.has(f)))),
      emptyMsg: '防空语料：未扫到任何冷归档指针载体文档',
    })
    if (pointerTargets) {
      for (const problem of coldBacklogPointerProblems(pointerTargets, {
        existsOnDisk: rel => existsSync(join(ROOT, rel)),
        ledger: archiveLedgerState.ledger,
      })) {
        fail(gate, problem)
      }
    }
    const archivedFiles = trackedBacklog.filter(f => f.startsWith('_backlog/_archived/') && f !== BACKLOG_LEDGER_REL && f !== '_backlog/_archived/AGENTS.md').length
    const archivedBugs = trackedBacklog.filter(f => f.startsWith('_backlog/_archived/fixed_bugs/') && f.endsWith('.md') && !f.endsWith('/README.md')).length
    if (archivedFiles > HARD_CAPACITY_LIMITS.totalArchivedFiles || archivedBugs > HARD_CAPACITY_LIMITS.fixedBugs) {
      fail(gate, `_backlog/_archived/ 规模 ${archivedFiles} 文件（fixed_bugs ${archivedBugs} 张）越过硬顶（${HARD_CAPACITY_LIMITS.totalArchivedFiles} / ${HARD_CAPACITY_LIMITS.fixedBugs}）——归档区已无界增长；就地运行 pnpm backlog:gc --apply（先 --dry-run 核对出树清单与 fail-closed 跳过项；不抬顶）`)
    } else if (archivedFiles > SOFT_CAPACITY_LIMITS.totalArchivedFiles || archivedBugs > SOFT_CAPACITY_LIMITS.fixedBugs) {
      note(gate, `_backlog/_archived/ 规模 ${archivedFiles} 文件（fixed_bugs ${archivedBugs} 张）超出软窗口（${SOFT_CAPACITY_LIMITS.totalArchivedFiles} / ${SOFT_CAPACITY_LIMITS.fixedBugs}）——建议运行 pnpm backlog:gc --apply（越硬顶 ${HARD_CAPACITY_LIMITS.totalArchivedFiles} / ${HARD_CAPACITY_LIMITS.fixedBugs} 即红）`)
    }
  }
}

  // ── port-exclusive（冒烟/探针端口独占——checks/AGENTS「端口与临时路径自持有」
  //    承诺的机械面；审计 P3 件⑤）。判据：tracked checks/、probes/ 与 tools/ 的 .ts/.sh 中，端口
  //    缺省声明（`port =` / `PORT=` 赋值行）同一端口号至多一个文件认领；取值引用
  //    DSH_RUN_PORT（run 通道覆写变量）的声明是通道连接方或通道本身（hitl-answer /
  //    run-kickoff / boot-run——连接方跟着通道走不是独占认领），豁免；注释行的用法示例
  //    （`// 用法：… [--port 3101]`）不是声明，不认领。防空语料：0 个声明被检查即红
  //    （检测回归 = 门禁静默空转）。──
  if (isGateActive('port-exclusive')) {
    const gate = 'port-exclusive'
  const ls = gitSpawn(['-c', 'core.quotepath=false', 'ls-files', 'checks', 'probes', 'tools'], 'index')
  if (ls.status !== 0) fail(gate, `git ls-files 不可用（${ls.stderr.slice(0, 120)}）——覆盖面依赖仓库态，fail-loud`)
  const claims = new Map<string, string[]>()
  let checked = 0
  for (const rel of ls.stdout.split('\n').filter(Boolean)) {
      if (!/\.(ts|sh)$/.test(rel)) continue
    let text
    try { text = readFileSync(join(ROOT, rel), 'utf8') }
      catch { fail(gate, `${rel}: tracked 文件不可读——fail-loud`); continue }
      text.split('\n').forEach((line, i) => {
        if (/^\s*(\/\/|#)/.test(line)) return
      if (!/\bport\b\s*[:=]/i.test(line)) return
      if (/DSH_RUN_PORT/.test(line)) return
      const m = /(?<port>\d{4,5})\b/.exec(line)
      const portText = m?.groups?.port
      if (portText === undefined) return
      checked++
      const at = claims.get(portText)
      if (at === undefined) claims.set(portText, [`${rel}:${i + 1}`])
      else at.push(`${rel}:${i + 1}`)
    });
    }
    if (checked === 0) fail(gate, '0 个端口声明被检查（检测回归 = 门禁空转）——fail-loud')
  for (const [port, at] of claims) {
      const files = [...new Set(at.map((s: string) => s.split(':')[0]))]
    if (files.length > 1)
        fail(gate, `端口 ${port} 被 ${files.length} 个文件同时认领（${at.join('、')}）——checks/AGENTS「端口独占」承诺（并发跑各自起 dsh 实例即撞号）；修正 = 改其一缺省端口，或确属通道连接方时显式改走 DSH_RUN_PORT`)
  }
  }

  // ── hooks-active（pre-commit 激活态；审计 P3 件⑥）。判据：git config
  //    core.hooksPath 指向 tools/hooks（tools/env.sh 幂等设置，相对/绝对路径都认）。为什么在
  //    L0：fresh clone 未 source env.sh = 提交零门禁，红 commit 溜进历史有 postmortem 前科
  //    （毕业漂移复盘）——verify 是收尾必跑命令，在此 fail-loud 让"门禁没激活"在第一次
  //    手跑 verify 时就现形，修正入口直接给出。GIT_* 剥离（checks/AGENTS 子进程纪律）。──
  if (isGateActive('hooks-active')) {
    const gate = 'hooks-active'
  const r = gitSpawn(['config', 'core.hooksPath'], 'worktree')
  const v = (r.stdout || '').trim().replace(/\/+$/, '')
  if (r.status !== 0 || !v || !v.replace(/\\/g, '/').endsWith('tools/hooks'))
      fail(gate, `pre-commit / pre-push 门禁未激活（core.hooksPath = ${v || '未设置'}）——本仓提交/push 纪律 = 红灯拦门，未激活 = 裸奔；修正 = source tools/env.sh（幂等 git config core.hooksPath tools/hooks）`)
}
  // ── dev-parity（dev 通道 = 用户路径的同机制子集，差异有界且登记）──
  // 依据（用户意图 2026-11-02）：dev 只为调试而与用户安装路径不同，不能是"另一条载入路"。可机械判的
  // 同形点 = profile 名、安装源、roster 写入者、版本门、profile 用户层零写入；差异清单的载体 =
  // tools/README 的 parity 表。反证：把 run-driver 默认 profile 改回 research → 红；把 MCP 行写回
  // profile patch（cat >> … cordis.patch.yml）→ 红；把团队层版本改回读包清单 → 红。
  if (isGateActive('dev-parity')) {
    const gate = 'dev-parity'
  const bootPath = join(ROOT, 'tools', 'channel', 'boot-run-body.sh')
  const wrapperPath = join(ROOT, 'tools', 'channel', 'boot-run.sh')
  const ownerPath = join(ROOT, 'tools', 'channel', 'start-channel.ts')
  const driverPath = join(ROOT, 'tools', 'channel', 'run-driver.ts')
  const readmePath = join(ROOT, 'tools', 'README.md')
  const devParityFiles: Array<[string, string]> = [['tools/channel/boot-run.sh', wrapperPath], ['tools/channel/boot-run-body.sh', bootPath], ['tools/channel/start-channel.ts', ownerPath], ['tools/channel/run-driver.ts', driverPath], ['tools/README.md', readmePath]]
  for (const [file, path] of devParityFiles) {
      if (!existsSync(path)) fail(gate, `${file} 缺席——dev 通道的 parity 判据失去对象`)
  }
    if (existsSync(bootPath) && existsSync(driverPath) && existsSync(wrapperPath) && existsSync(ownerPath)) {
      const boot = readFileSync(bootPath, 'utf8')
    const wrapper = readFileSync(wrapperPath, 'utf8')
    const owner = readFileSync(ownerPath, 'utf8')
    const driver = readFileSync(driverPath, 'utf8')
    if (!/PROFILE="\$\{DSH_RUN_PROFILE:-deep-research\}"/.test(boot))
        fail(gate, 'boot-run body 默认 profile 不是用户安装 profile 名 deep-research——dev 与用户路径身份不一致（改 PROFILE 默认值）')
    // wrapper 必须真 exec owner；仅在注释里提到 owner、实际直跑 body 也要红。
    if (!/^\s*exec\s+node\s+"\$SCRIPT_DIR\/start-channel\.ts"\s+"\$@"\s*$/m.test(wrapper) || !owner.includes('boot-run-body.sh'))
        fail(gate, 'tools/channel/boot-run.sh → start-channel.ts → boot-run-body.sh 委托链断开——wrapper 须 exec 启动 owner，由 owner 调用 body')
    if (!/DSH_RUN_PROFILE \|\| 'deep-research'/.test(driver))
        fail(gate, "run-driver 默认 profile 不是 'deep-research'——驱动与安装面身份不一致")
    // 版本必须从**实际启动的 runtime**（构建产物 DSH_BOOT 或 tsx 源码 dsh）的 --version 派生，
    // 不许读包清单——dev 与用户测的必须是同一版本带的组合。
    const runtimeDerived = boot.includes('RUNTIME_VER="$("${DSH_BOOT[@]}" --version')
      || /RUNTIME_VER="\$\(dsh --version/.test(boot)
    if (!runtimeDerived)
        fail(gate, '运行中 runtime 版本未从实际启动的 DSH_BOOT/dsh --version 派生——dev 会测到用户不会有的组合')
    if (/compatibility\.dshReleases/.test(boot))
        fail(gate, 'boot-run 仍在读 dsh.compatibility.dshReleases（已删除的字段）——版本门只能来自 dsh --version')
    if (!/DEV_OVERLAY="\$STATE_DIR\/dev-overlay\.yml"/.test(boot) || !/PATCH_ARGS=\(--patch "\$DEV_OVERLAY"\)/.test(boot))
        fail(gate, 'dev-only 行未走 --patch 覆盖层（DEV_OVERLAY/PATCH_ARGS 缺席）——用户路径没有这一层')
    if (/cat >> "\$PROFDIR\/cordis\.patch\.yml"/.test(boot))
        fail(gate, 'boot-run 仍在写 profile 用户层（cordis.patch.yml）——与"roster 只由 dsh plugin 写"的用户合同相反')
  }
    if (existsSync(readmePath)) {
      const readme = readFileSync(readmePath, 'utf8')
    const section = readme.indexOf('## 与用户安装路径的 parity')
    if (section === -1) fail(gate, 'tools/README 缺 parity 表（差异必须显性化，不能只活在代码注释里）')
    else {
        const table = readme.slice(section).split('\n## ')[0] ?? ''
      if (table === '') fail(gate, 'parity 表读取失败——parity 小节为空')
      // 行数 = 表格行 − 表头 − 分隔行（不按首列文字猜，中文/代码各异）。
      const rows = table.split('\n').filter(line => line.startsWith('|')).length - 2
      if (rows < 8) fail(gate, `parity 表只有 ${rows} 行机制点——同形点与允许差异都要在场（防空语料）`)
      if (!table.includes('允许差异')) fail(gate, 'parity 表没有"允许差异"列——差异与同形点不可区分')
      if (!table.includes('dev-parity')) fail(gate, 'parity 表没指向守它的门禁 dev-parity')
    }
    }
  }

  // ── call-surface（agent 调用面——2026-11-17）：文档命令 / 探针头注 / CI run 里的仓内路径──
  // 为什么：本仓的调用者是模型。它照 skills/docs 的围栏命令敲、照探针 INDEX 的「何时跑」敲、
  // 照 CI 的 `run:` 跑；这些字符串不在 import 图，也不在 doc-paths 的路径面。搬文件后断链只能等
  // agent/CI 真跑时炸，而且可能数天后。判据 = 可执行行里的仓内路径必须存在；占位符/构建产物/运行区放行。
  // 形态正本 = checks/lib/repo/doc-surface.ts（scanDocument / scanCiCommands / commandPathsAnywhere）：
  // 命令归一（env 前缀、sudo/env/time、`&&` 链、`./`、heredoc body、四空格缩进、`run: >-` 折叠块）全在
  // 枚举器里；本门禁只消费 token。命令形态台账（COMMAND_FORMS）与 gates.e2e 案例双向对账
  // （tests/checks/shared/doc-surface-shapes.test.ts）——补一种写法不再需要改这里。
  if (isGateActive('call-surface')) {
    const gate = 'call-surface'
  const EXTS = ['.md', '.mjs', '.sh', '.cjs', '.ts', '.json', '.yml', '.yaml']
  const resolvable = (p: string, rel: string): boolean => {
      if (/[<>{}*?$…[\]]/.test(p)) return true
    if (/^packages\/[^/]+\/lib(\/|$)/.test(p)) return true
    const base = dirname(join(ROOT, rel))
    const cands = [p, `vendor/dsh/${p}`, ...EXTS.map(e => p + e)].map(c => join(ROOT, c))
    cands.push(join(base, p), ...EXTS.map(e => join(base, p + e)))
    return cands.some(c => existsSync(c))
  };
    const liveDoc = (f: string): boolean => !f.startsWith('vendor/') && !f.startsWith('notes/') && !f.startsWith('tests/fixtures/')
    && !f.startsWith('snapshots/replay/')
    && (!f.startsWith('_backlog/') || f.startsWith('_backlog/methods/') || f === '_backlog/triggers.md')
  let md = 0
  const docs = trackedFiles({ gate, glob: '*.md', exclude: f => !liveDoc(f), emptyMsg: '防空语料：未扫到 live 文档' })
  if (docs) for (const { rel, text } of docs) {
      for (const token of scanDocument(text)) {
        if (token.kind !== 'command') continue
      for (const p of token.paths ?? []) {
          md++
        if (!resolvable(p, rel)) fail(gate, `${rel}:${token.line} 文档命令（${token.form}）指向不存在的路径 ${p}——agent 会照它敲；改文档或改路径（生成物则重跑生成器）`)
      }
      }
    }
    if (md < 40) fail(gate, `防空语料：只解析到 ${md} 条围栏命令路径（过少 = 扫描面被收窄）`)
  let probe = 0
  if (existsSync(join(ROOT, 'probes'))) for (const abs of walk(join(ROOT, 'probes'))) {
      if (!/\.(ts|cjs)$/.test(abs)) continue
    const rel = relative(ROOT, abs)
    for (const [i, line] of readFileSync(abs, 'utf8').split('\n').slice(0, 80).entries()) {
        if (!/^\s*(?:\/\/|\*)/.test(line)) continue
      for (const p of commandPathsAnywhere(line)) {
          probe++
        if (!resolvable(p, rel)) fail(gate, `${rel}:${i + 1} 头注命令指向不存在的路径 ${p}——INDEX「何时跑」是 agent 入口`)
      }
      }
    }
    if (probe < 20) fail(gate, `防空语料：只解析到 ${probe} 条探针头注命令（过少 = 扫描面被收窄）`)
  let ci = 0
  const wfs = trackedFiles({ gate, glob: '.github/workflows/*.yml', emptyMsg: '防空语料：未扫到 CI 工作流' })
  const actions = trackedFiles({ gate, glob: '.github/actions/*/*.yml', emptyMsg: '防空语料：未扫到 composite actions' })
  for (const list of [wfs, actions]) {
    if (list) for (const { rel, text } of list) {
      for (const token of scanCiCommands(text)) {
        for (const p of token.paths ?? []) {
          ci++
          if (!resolvable(p, rel)) fail(gate, `${rel}:${token.line} run: 指向不存在的路径 ${p}——CI 只在真跑时炸，且可能数天后`)
        }
      }
    }
  }
  if (ci < 15) fail(gate, `防空语料：只解析到 ${ci} 条 CI run 路径（过少 = 扫描面被收窄）`)
}

  // ── no-wide-suppress（零文件级/宽抑制注释：禁 /* eslint-disable / /* oxlint-disable / @ts-nocheck / @ts-ignore —— R0）──
  // 为什么：文件级禁用或无规则抑制会悄无声息废掉整页静检；极少数必须豁免场景只允许具名规则的 next-line/line 注释。
  // 核心 = checks/lib/repo/wide-suppress.ts（仅扫真实 JS/TS 词法注释，不误咬字符串/正则）；防空语料 = 零源文件即红。
  if (isGateActive('no-wide-suppress')) {
    const gate = 'no-wide-suppress'
  const files = trackedFiles({
      gate,
      exclude: f => !WIDE_SUPPRESS_EXT_RE.test(f)
      || f.startsWith('vendor/')
      || f.startsWith('tests/fixtures/')
      || f.startsWith('snapshots/')
      || f.startsWith('research-workspace/')
      || f.startsWith('packages/deep-research-pack/lib/'),
      emptyMsg: '防空语料：no-wide-suppress 未扫到任何 JS/TS 源文件——覆盖面失效',
    })
  if (files) {
      for (const { rel, text } of files) {
        for (const hit of scanWideSuppressions(text)) {
          fail(gate, `${rel}:${hit.line} 发现宽抑制注释（${hit.reason}）——修复问题或改用带原因的具名规则单行抑制`)
      }
      }
    }
  }
}
