// e2e-sandbox.ts — 端到端 / 真模型验证的**隔离沙箱**（专用 home + workspace）。
//
import { createHash } from 'node:crypto'
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
const LABEL_RE = /^[a-z][a-z0-9-]{0,63}$/
const PROFILE_RE = /^[a-z0-9][a-z0-9-]*$/
const PREFIX = 'e2e-'
export interface E2ESandbox {
  readonly dir: string
  readonly home: string
  readonly workspace: string
  readonly relativeDir: string
  cleanup(): void
}
export interface E2ESandboxOptions {
  root: string
  label: string
  sourceHome: string
  profiles?: readonly string[]
  credentials?: boolean
  neutralWorkspace?: boolean
  neutralWorkspaceBaseDir?: string
  now?: number
  pid?: number
  argv?: readonly string[]
  env?: Record<string, string | undefined>
}
function assertSandboxIdentity({ label, pid, now }: { label: string; pid: number; now: number }): void {
  if (typeof label !== 'string' || !LABEL_RE.test(label)) {
    throw new Error(`e2e-sandbox: label 必须匹配 ${LABEL_RE}（收到 ${JSON.stringify(label)}）`)
  }
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error(`e2e-sandbox: pid 必须是正整数（收到 ${JSON.stringify(pid)}）`)
  }
  if (!Number.isFinite(now) || now < 0) {
    throw new Error(`e2e-sandbox: now 必须是非负有限数（收到 ${JSON.stringify(now)}）`)
  }
}
export function e2eSandboxDirName({
  label,
  pid,
  now,
}: {
  label: string
  pid: number
  now: number
}): string {
  assertSandboxIdentity({ label, pid, now })
  return `${PREFIX}${label}-${pid}-${Math.floor(now).toString(36)}`
}
export function e2eNeutralWorkspaceName({
  label,
  pid,
  now,
}: {
  label: string
  pid: number
  now: number
}): string {
  assertSandboxIdentity({ label, pid, now })
  const hash = createHash('sha256').update(`${label}:${String(pid)}:${String(Math.floor(now))}`).digest('hex').slice(0, 8)
  return `work-${hash}`
}
export function shouldRemoveSandboxOnExit({
  code,
  keep,
}: {
  code: number | null
  keep: boolean
}): boolean {
  return code === 0 && !keep
}
const liveSandboxes: E2ESandbox[] = []
let exitHandlerInstalled = false
/** 把副本里的 symlink 物化为普通文件/目录：`runtime-clean` 的整棵删除守卫拒收任何 symlink。
 *  BUG-1192：必须校验目标 realpath 严格落在 allowedRoot（sourceHome）或副本根（profileRoot）内并记录 visited inode 防环。 */
function materializeSymlinks(
  root: string,
  allowedRoot: string,
  profileRoot: string = root,
  visited = new Set<string>(),
): void {
  let entries
  try {
    entries = readdirSync(root, { withFileTypes: true })
  } catch {
    return
  }
  const allowedReal = realpathSync(allowedRoot)
  const profileReal = realpathSync(profileRoot)
  const isInside = (base: string, target: string): boolean => {
    const rel = relative(base, target)
    return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
  }
  for (const entry of entries) {
    const abs = join(root, entry.name)
    if (entry.isSymbolicLink()) {
      let target: string
      try {
        target = realpathSync(abs)
      } catch (error) {
        throw new Error(`e2e-sandbox: profile 内 symlink 目标不可达（${abs}）`, { cause: error })
      }
      if (!isInside(allowedReal, target) && !isInside(profileReal, target)) {
        throw new Error(`e2e-sandbox: 拒绝越界 symlink（目标超出 sourceHome）：${abs} -> ${target}`)
      }
      const targetStat = statSync(target)
      const inodeKey = `${String(targetStat.dev)}:${String(targetStat.ino)}`
      if (targetStat.isDirectory() && visited.has(inodeKey)) {
        throw new Error(`e2e-sandbox: 拒绝循环目录 symlink：${abs} -> ${target}`)
      }
      rmSync(abs, { force: true })
      if (targetStat.isDirectory()) {
        const nextVisited = new Set(visited)
        nextVisited.add(inodeKey)
        cpSync(target, abs, { recursive: true })
        materializeSymlinks(abs, allowedRoot, profileRoot, nextVisited)
      } else if (targetStat.isFile()) {
        copyFileSync(target, abs)
        chmodSync(abs, targetStat.mode & 0o777)
      } else {
        throw new Error(`e2e-sandbox: profile symlink 指向非文件/目录（${abs}）`)
      }
    } else if (entry.isDirectory()) {
      materializeSymlinks(abs, allowedRoot, profileRoot, visited)
    }
  }
}
function removeSandboxDirs(dir: string, workspace: string): void {
  rmSync(dir, { recursive: true, force: true })
  if (workspace !== join(dir, 'workspace')) {
    rmSync(workspace, { recursive: true, force: true })
  }
}
function installExitHandler(argv: readonly string[], env: Record<string, string | undefined>): void {
  if (exitHandlerInstalled) return
  exitHandlerInstalled = true
  process.on('exit', (code: number | null) => {
    const keep = argv.includes('--keep') || env.E2E_SANDBOX_KEEP === '1'
    for (const sandbox of liveSandboxes) {
      if (shouldRemoveSandboxOnExit({ code, keep })) {
        try {
          removeSandboxDirs(sandbox.dir, sandbox.workspace)
        } catch (error) {
          console.error(`[e2e-sandbox] 清理失败 ${sandbox.relativeDir}：${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }
  })
}
export function createE2ESandbox({
  root,
  label,
  sourceHome,
  profiles = [],
  credentials = true,
  neutralWorkspace = false,
  neutralWorkspaceBaseDir,
  now = Date.now(),
  pid = process.pid,
  argv = process.argv,
  env = process.env,
}: E2ESandboxOptions): E2ESandbox {
  const absoluteRoot = resolve(root)
  const source = resolve(sourceHome)
  if (!existsSync(source)) throw new Error(`e2e-sandbox: 源 home 不在场：${source}`)
  for (const profile of profiles) {
    if (!PROFILE_RE.test(profile)) throw new Error(`e2e-sandbox: profile 名非法：${JSON.stringify(profile)}`)
  }
  const base = join(absoluteRoot, 'runtime', 'smoke-workspace')
  const dir = join(base, e2eSandboxDirName({ label, pid, now }))
  const home = join(dir, 'home')
  let workspace = join(dir, 'workspace')
  if (neutralWorkspace) {
    const rawBase = neutralWorkspaceBaseDir === undefined ? tmpdir() : resolve(neutralWorkspaceBaseDir)
    mkdirSync(rawBase, { recursive: true })
    workspace = join(realpathSync(rawBase), e2eNeutralWorkspaceName({ label, pid, now }))
  }
  mkdirSync(home, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  try {
    if (credentials) {
      const credential = join(source, '.credentials.yaml')
      if (!existsSync(credential)) throw new Error(`e2e-sandbox: 源 home 缺凭据 ${credential}`)
      const target = join(home, '.credentials.yaml')
      copyFileSync(credential, target)
      chmodSync(target, 0o600)
    }
    for (const profile of profiles) {
      const from = join(source, 'profiles', profile)
      if (!existsSync(from)) {
        throw new Error(`e2e-sandbox: 源 home 缺 profile ${profile}（${from}）——先建 profile（如 tools/channel/boot-run.sh）`)
      }
      mkdirSync(join(home, 'profiles'), { recursive: true })
      const target = join(home, 'profiles', profile)
      cpSync(from, target, { recursive: true, verbatimSymlinks: true })
      materializeSymlinks(target, source)
    }
    writeFileSync(
      join(dir, 'owner.json'),
      `${JSON.stringify({ kind: 'e2e-sandbox', label, pid, createdAt: new Date(now).toISOString(), profiles, workspaceDir: workspace }, null, 2)}\n`,
    )
  } catch (error) {
    removeSandboxDirs(dir, workspace)
    throw error
  }
  const sandbox: E2ESandbox = {
    dir,
    home,
    workspace,
    relativeDir: relative(absoluteRoot, dir),
    cleanup(): void {
      removeSandboxDirs(dir, workspace)
      const at = liveSandboxes.indexOf(sandbox)
      if (at !== -1) liveSandboxes.splice(at, 1)
    },
  }
  liveSandboxes.push(sandbox)
  installExitHandler(argv, env)
  console.log(`[e2e-sandbox] ${sandbox.relativeDir}（退出码 0 自动清理；失败、--keep 或 E2E_SANDBOX_KEEP=1 保留现场）`)
  return sandbox
}
