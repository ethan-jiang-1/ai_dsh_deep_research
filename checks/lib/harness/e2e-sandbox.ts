// e2e-sandbox.ts — 端到端 / 真模型验证的**隔离沙箱**（专用 home + workspace）。
//
// 为什么存在（2026-12-16 用户直派：端到端测试内容混进日常通道）：
//   历史真模型冒烟/探针直接以 `runtime/harness-home` 作 DSH_HOME、以仓内共享 cwd 建会话，
//   这些会话/工作区不会随测试结束消失；下次启动开发通道时，sidebar 的「未分组」与
//   research-workspace 组会出现一大片测试内容（伪装成真实会话）。测试产物与真实研究
//   数据的唯一可靠分界是**从创建那一刻起就进不同的 home / workspace**。
//
// 约定（option 2 隔离命名 + option 1 的成功清理，两者兼得）：
//   - 任何会建会话/run bundle 的验证从**开发 home 只读复制**凭据与所需 profile 到
//     `runtime/smoke-workspace/e2e-<label>-<pid>-<time>/{home,workspace}`；
//   - boot、session/create、日志读取全部只用这个沙箱 home；开发 home 只作只读 seed；
//   - 进程 exit 0 自动删除沙箱（成功不留垃圾）；非 0 / 信号 / `--keep` / `E2E_SANDBOX_KEEP=1`
//     保留完整现场（bug 现场的会话、workspace、日志都在同一个 `e2e-*` 目录里）；
//   - 保留现场与历史遗留都可用唯一的 `tools/clean/runtime-clean.ts` 清（`runtime/` 契约正本 =
//     docs/contracts/runtime-layout.md）。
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

/** 一个活动的 E2E 沙箱句柄；`cleanup()` 幂等。 */
export interface E2ESandbox {
  readonly dir: string
  readonly home: string
  readonly workspace: string
  readonly relativeDir: string
  cleanup(): void
}

/** `createE2ESandbox` 的可注入边界（测试用；缺省读进程 pid/时间/argv/env）。 */
export interface E2ESandboxOptions {
  root: string
  label: string
  sourceHome: string
  profiles?: readonly string[]
  credentials?: boolean
  /** 开启时将模型可见工作区建在 `os.tmpdir()/work-<8hex>`（物理脱离仓根 `.git` 树且全绝对路径零考场词）。 */
  neutralWorkspace?: boolean
  /** `neutralWorkspace: true` 时的父目录覆写（默认 `realpathSync(tmpdir())`；测试可注入）。 */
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

/** 沙箱目录名（`e2e-<label>-<pid>-<base36 time>`）；非法 label/pid 显式抛错，不静默清洗。 */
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

/** 中性工作区目录名（`work-<8hex>`）：全小写十六进制哈希，零考场词且脱离仓根。 */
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

/** 退出清理判据：只有成功退出且调用方没要求保留时才删。 */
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

/**
 * 创建隔离沙箱并登记退出清理。
 *
 * @param options.root - 仓根（沙箱固定落在 `runtime/smoke-workspace/e2e-*`）
 * @param options.label - 脚本短名（同时进目录名与 owner.json）
 * @param options.sourceHome - 开发 home（只读 seed：凭据与显式列出的 profile）
 * @param options.profiles - 要从源 home 复制的 profile 名（如 `deep-research`）
 * @param options.credentials - 是否复制 `.credentials.yaml`（缺省 true；keyless 档可关）
 * @param options.neutralWorkspace - 是否将工作区独立建于 `os.tmpdir()/work-<8hex>`（脱离仓根 `.git` 且无考场词）
 */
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
