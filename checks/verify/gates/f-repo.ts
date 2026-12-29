// f-repo.ts — 域 F · 仓规环境：symlink、秘密、路径卫生、反证记录、门禁台账、入口链、端口、hooks。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { rootLayoutProblems, rootUntrackedProblems } from '../../lib/repo/root-layout.ts'
import { collectModuleEntrypointViolations } from '../../lib/repo/module-entrypoint-graph.ts'
import { WIDE_SUPPRESS_EXT_RE, scanWideSuppressions } from '../../lib/repo/wide-suppress.ts'
import { ROOT, fail, isGateActive, gitOnce, trackedFiles } from '../context.ts'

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
