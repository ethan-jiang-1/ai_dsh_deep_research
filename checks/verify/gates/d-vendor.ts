// d-vendor.ts — 域 D · vendor 对齐：submodule 只读铁律、仓规约定与 vendored 解析。
// （升 pin 复述对账与纪律矩阵核验已于 Wave 1 降频至 bumping-vendor-pin 技能流程，不再作为日常 L0 噪声。）

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import { ROOT, fail, isGateActive, gitOnce, gitSpawn } from '../context.ts'
import { submodulePinnedCommitOf } from '../../lib/harness/write-boundary.ts'
import { fieldOf, isRecord } from '../../lib/shared/unknown-readers.ts'

export function runD() {
  // ── vendor-pin（vendor/dsh submodule 在位且钉住 dsh-v0.3.0-rc.4 = 22a53e17f6；D10 销账机械面）──
  if (isGateActive('vendor-pin')) {
    const gate = 'vendor-pin'
    const PIN = '22a53e17f6b4c38096bfa655da76c46f2f9887b3'
    if (!existsSync(join(ROOT, '.gitmodules'))) fail(gate, '.gitmodules 缺席')
    else {
      const gm = readFileSync(join(ROOT, '.gitmodules'), 'utf8')
      if (!/path = vendor\/dsh/.test(gm)) fail(gate, '.gitmodules 缺 vendor/dsh 条目')
      if (!/url = https:\/\/github\.com\/deepseek-ai\/deepseek-harness\.git/.test(gm)) {
        fail(gate, '.gitmodules URL 非 deepseek-harness 正源')
      }
    }
    const r = gitOnce(['submodule', 'status', '--cached', 'vendor/dsh'], 'worktree')
    const pinned = submodulePinnedCommitOf(r.stdout)
    if (pinned === null) fail(gate, 'submodule status 不可读（或 index 与 worktree/提交不一致）——检查 git submodule init/update 与 index gitlink')
    else if (pinned !== PIN) fail(gate, `vendor/dsh 钉在 ${pinned.slice(0, 8)}——应为 ${PIN.slice(0, 8)}（dsh-v0.3.0-rc.4）`)
  }

  // ── vendor-clean（vendor/dsh 只读铁律：零未提交改动——机制权威不许就地改）──
  if (isGateActive('vendor-clean')) {
    const gate = 'vendor-clean'
    const r = gitSpawn(['-C', 'vendor/dsh', 'status', '--porcelain'], 'worktree')
    if (r.status !== 0) fail(gate, 'vendor/dsh git status 不可用——submodule 未初始化？（或 git 环境变量污染）')
    else if (r.stdout.trim()) fail(gate, `vendor/dsh 有未提交改动（只读铁律）：${r.stdout.trim().split('\n')[0]}…`)
  }

  // ── repo-conventions（与 vendor 本体的机械约定逐条对齐：.editorconfig/.gitattributes/engines.node/env 清洗/hooks/tools 路径）──
  if (isGateActive('repo-conventions')) {
    const gate = 'repo-conventions'
    const read = (rel: string): string | null => (existsSync(join(ROOT, rel)) ? readFileSync(join(ROOT, rel), 'utf8') : null)
    const editorconfig = read('.editorconfig')
    if (editorconfig === null) fail(gate, '.editorconfig 缺席（编辑器侧文本约定；vendor/dsh/.editorconfig 吸纳）')
    else {
      for (const needle of ['root = true', 'end_of_line = lf', 'insert_final_newline = true']) {
        if (!editorconfig.includes(needle)) fail(gate, `.editorconfig 缺 "${needle}"`)
      }
    }
    const gitattributes = read('.gitattributes')
    if (gitattributes === null) fail(gate, '.gitattributes 缺席（仓库正本形态 = LF；byte 级门禁的前提）')
    else if (!/^\* text=auto eol=lf$/m.test(gitattributes)) fail(gate, '.gitattributes 缺 "* text=auto eol=lf"')
    const vendorPkg = join(ROOT, 'vendor', 'dsh', 'package.json')
    if (!existsSync(vendorPkg)) fail(gate, 'vendor/dsh/package.json 缺席——engines 对齐无证据源')
    else {
      const vendorManifest: unknown = JSON.parse(readFileSync(vendorPkg, 'utf8'))
      const rootManifest: unknown = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
      const want = fieldOf(fieldOf(vendorManifest, 'engines'), 'node')
      const got = fieldOf(fieldOf(rootManifest, 'engines'), 'node')
      if (typeof want !== 'string') fail(gate, 'vendor/dsh/package.json 无 engines.node——对齐基准缺失')
      else if (got !== want) fail(gate, `package.json engines.node = ${JSON.stringify(got)} ≠ vendor ${JSON.stringify(want)}（机制基线源码启动的 engines 区间必须与 vendor 一致）`)
    }
    if (!existsSync(join(ROOT, 'checks', 'lib', 'shared', 'env.ts'))) fail(gate, 'checks/lib/shared/env.ts 缺席（子进程 env 清洗助手）')
    const scriptsDir = join(ROOT, 'checks')
    const scanTargets: string[] = []
    for (const ent of readdirSync(scriptsDir, { withFileTypes: true })) {
      if (ent.name === 'lib' || ent.name === 'node_modules') continue
      if (ent.isFile() && ent.name.endsWith('.ts')) scanTargets.push(`${scriptsDir}/${ent.name}`)
      else if (ent.isDirectory()) {
        for (const sub of readdirSync(join(scriptsDir, ent.name), { withFileTypes: true })) {
          if (sub.isFile() && sub.name.endsWith('.ts')) scanTargets.push(join(scriptsDir, ent.name, sub.name))
        }
      }
    }
    if (scanTargets.length === 0) fail(gate, 'checks/ 扫描到 0 个 .ts 入口——分组结构变了而扫描未跟进（防空语料）')
    for (const p of scanTargets) {
      const text = readFileSync(p, 'utf8')
      if (/env:\s*\{\s*\.\.\.process\.env/.test(text)) {
        fail(gate, `${relative(ROOT, p)}: spawn env 整体透传 process.env——改用 checks/lib/shared/env.ts 的 scrubbedEnv/withModelKey（凭据卫生）`)
      }
    }
    const hook = read('tools/hooks/pre-commit')
    if (hook === null) fail(gate, 'tools/hooks/pre-commit 缺席')
    else if (!hook.includes('git diff --cached --check')) fail(gate, 'pre-commit 缺 git diff --cached --check（暂存面空白/冲突标记检查）')
    const prePush = read('tools/hooks/pre-push')
    if (prePush === null) fail(gate, 'tools/hooks/pre-push 缺席——D9 本地类型门缺席（push 前不跑 typecheck）；修正 = 恢复文件并保持可执行')
    else if (!/^\s*pnpm typecheck\b/m.test(prePush)) fail(gate, 'tools/hooks/pre-push 缺 `pnpm typecheck` 调用——push 前只跑增量仓库 typecheck；修正 = 恢复该行')
    const shWalk = (dir: string, prefix = ''): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(ent =>
      ent.isDirectory() ? shWalk(join(dir, ent.name), `${prefix}${ent.name}/`)
        : (ent.name.endsWith('.sh') ? [join('tools', `${prefix}${ent.name}`)] : []))
    const devEntries = [
      ...shWalk(join(ROOT, 'tools')),
      ...(existsSync(join(ROOT, 'tools', 'hooks'))
        ? readdirSync(join(ROOT, 'tools', 'hooks'), { withFileTypes: true })
          .filter(ent => ent.isFile()).map(ent => join('tools', 'hooks', ent.name))
        : []),
    ]
    if (devEntries.length === 0) fail(gate, 'tools/ 无 shell 入口——扫描退化为空集（防空语料）')
    for (const rel of devEntries) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      for (const hit of text.matchAll(/checks\/(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:ts|mjs)/g)) {
        if (!existsSync(join(ROOT, hit[0]))) {
          fail(gate, `${rel}: 引用不存在的 ${hit[0]}——模块搬家/收敛后消费方未跟（node 调用失败/静默误报）`)
        }
      }
    }
  }

  // ── vendor-links（vendored 解析机械面：@deepseek-ai/* devDeps 全解析为 link:vendor/dsh/ 且 overrides 三件套无 registry 条目）──
  if (isGateActive('vendor-links')) {
    const gate = 'vendor-links'
    const lockPath = join(ROOT, 'pnpm-lock.yaml')
    const pkgPath = join(ROOT, 'package.json')
    if (!existsSync(lockPath)) fail(gate, 'pnpm-lock.yaml 缺席')
    else if (!existsSync(pkgPath)) fail(gate, 'package.json 缺席')
    else {
      const lock = readFileSync(lockPath, 'utf8')
      const pkg: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'))
      const links = lock.match(/link:vendor\/dsh\//g) ?? []
      if (links.length === 0) fail(gate, 'lockfile 里 link:vendor/dsh/ 出现 0 次——vendored 解析面为空（防空语料）')
      const lockLines = lock.split('\n')
      const devDeps = fieldOf(pkg, 'devDependencies')
      const deps = (isRecord(devDeps) ? Object.keys(devDeps) : []).filter(d => d.startsWith('@deepseek-ai/'))
      for (const dep of deps) {
        const i = lockLines.findIndex(l => l.trim() === `'${dep}':`)
        if (i === -1) {
          fail(gate, `${dep}: lockfile importer 无该 devDependency 条目（lock 与 package.json 不同步？跑 pnpm install）`)
          continue
        }
        if (!/version: link:vendor\/dsh\//.test(lockLines.slice(i, i + 4).join('\n'))) {
          fail(gate, `${dep}: 未解析为 link:vendor/dsh/...（registry 副本混入闭包？E1 事故再现——见 vendor/README.md）`)
        }
      }
      for (const name of ['cordis', 'cosmokit', 'schemastery']) {
        if (new RegExp(`^  ['"]?/?@deepseek-ai/${name}@\\d`, 'm').test(lock)) {
          fail(gate, `lockfile 里有 @deepseek-ai/${name} 的 registry 版本条目——overrides 的 link: 钉法失效`)
        }
      }
    }
  }
}
