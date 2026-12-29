// f-repo.ts — 域 F · 仓规环境：symlink、秘密、路径卫生、反证记录、门禁台账、入口链、端口、hooks。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, existsSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { commandPathsAnywhere, scanCiCommands, scanDocument } from '../../lib/repo/doc-surface.ts'
import { rootLayoutProblems, rootUntrackedProblems } from '../../lib/repo/root-layout.ts'
import { collectModuleEntrypointViolations } from '../../lib/repo/module-entrypoint-graph.ts'
import { WIDE_SUPPRESS_EXT_RE, scanWideSuppressions } from '../../lib/repo/wide-suppress.ts'
import { ROOT, fail, isGateActive, walk, gitOnce, gitSpawn, trackedFiles } from '../context.ts'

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

  // ── module-entrypoint-graph（深模块 internal/ 私有边界、非 client 文件零环与 checks/lib 目录 DAG）──
  if (isGateActive('module-entrypoint-graph')) {
    const gate = 'module-entrypoint-graph'
    for (const reqDir of ['packages/deep-research-pack/src', 'mcp/src', 'checks/lib']) {
      if (!existsSync(join(ROOT, reqDir))) {
        fail(gate, `必需扫描目录缺失：${reqDir}（防空语料假绿）`)
      }
    }
    try {
      const violations = collectModuleEntrypointViolations(ROOT)
      for (const v of violations) {
        fail(gate, `${v.file}:${v.line} [${v.rule}] ${v.reason}`)
      }
    } catch (error) {
      fail(gate, error instanceof Error ? error.message : String(error))
    }
  }
}
