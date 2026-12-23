/**
 * doctor-core — `dsh-deep-research-doctor` 安装形状/配置诊断的纯判据核（零子进程）。
 * 集中管理安装副本完整性清单、effective config 配置行判读与 `settings.json` 校验。
 */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { asRecord } from '../lib/shared/text-fold.ts'
import { parseStrictJson } from '../lib/shared/json-strict.ts'
import { resolvePathInput } from './dsh-home.ts'
import { workspaceProblem } from '../startup/settings.ts'

/** dump config 判读结果。 */
export interface DumpConfigVerdict {
  readonly level: 'ok' | 'warn' | 'fail'
  readonly detail: string
}

/** settings.json 解析判读结果。 */
export interface SettingsVerdict {
  readonly workspace: string | null
  readonly warning: string | null
}

/**
 * 从 pack `package.json` 对象派生安装副本必须齐全的相对文件清单。
 * @param pkg - pack 清单对象。
 * @returns 去重后的相对文件路径列表。
 */
export function requiredInstalledFilesOf(pkg: Record<string, unknown> | null | undefined): string[] {
  const dsh = asRecord(pkg?.dsh)
  const bundle = asRecord(dsh?.bundle)
  const patchList = Array.isArray(bundle?.patch) ? bundle.patch : []
  const bundlePatches = patchList.map(p => String(p).replace(/^\.\//, ''))

  const exportsMap = asRecord(pkg?.exports) ?? {}
  const runtimeJs: string[] = []
  const localeFiles: string[] = []
  for (const spec of Object.values(exportsMap)) {
    const specRec = asRecord(spec)
    const target = typeof spec === 'string' ? spec : (typeof specRec?.default === 'string' ? specRec.default : null)
    if (target !== null && /^\.\/lib\/[^/]+\.js$/.test(target)) runtimeJs.push(target.slice(2))
    if (typeof spec === 'string' && /^\.\/locale[^/]*\/\*\.json$/.test(spec)) {
      const dir = spec.slice(2).replace(/\/\*\.json$/, '')
      localeFiles.push(`${dir}/en.json`, `${dir}/zh.json`)
    }
  }
  return [...new Set([
    ...bundlePatches,
    ...runtimeJs,
    ...localeFiles,
    'content/manual.md',
    'icon.svg',
  ])]
}

/**
 * 检查已安装副本目录下缺失的必需文件。
 * @param installedRoot - profile 中本包的安装目录。
 * @param pkg - pack 清单对象。
 * @returns 必需列表与缺失项列表。
 */
export function missingInstalledFiles(
  installedRoot: string,
  pkg: Record<string, unknown> | null | undefined,
): { readonly required: string[]; readonly missing: string[] } {
  const required = requiredInstalledFilesOf(pkg)
  return {
    required,
    missing: required.filter(p => !existsSync(join(installedRoot, p))),
  }
}

/**
 * 从 `cordis.patch.yml` 文本抽取所有本包期望配置行名。
 * @param patchText - `cordis.patch.yml` 原文。
 * @returns 行名称列表。
 */
export function expectedPackRowsOf(patchText: string): string[] {
  // BUG-1096：锚定非注释行并兼容单/双引号包裹，不误抓 `# name: ...` 或吞入双引号。
  const out: string[] = []
  for (const rawLine of patchText.split(/\r?\n/)) {
    if (/^\s*#/.test(rawLine)) continue
    const m = /^\s*(?:-\s*)?name:\s*(?:'(dsh-deep-research-pack[^'\s]*)'|"(dsh-deep-research-pack[^"\s]*)"|(dsh-deep-research-pack[^\s#]+))/
      .exec(rawLine)
    const row = m?.[1] ?? m?.[2] ?? m?.[3]
    if (row !== undefined) out.push(row)
  }
  return out
}

/**
 * 判读 `dsh --dump-config` 输出：区分 spawn 异常（warn）与缺行/patch 报错/零语料（fail）。
 * @param input - 进程退出状态、输出流与期望行集合。
 * @returns 判读级别与人类可读详情。
 */
export function evaluateDumpConfig(
  { status, errorMessage = null, stdout = '', stderr = '', expectedRows = [] }: {
    readonly status: number | null
    readonly errorMessage?: string | null
    readonly stdout?: string
    readonly stderr?: string
    readonly expectedRows?: readonly string[]
  },
): DumpConfigVerdict {
  if (errorMessage !== null) {
    return { level: 'warn', detail: `--dump-config 未跑成（${errorMessage}）——未验证 ≠ 通过` }
  }
  if (status !== 0) {
    return {
      level: 'fail',
      detail: `dsh --dump-config 退出 ${String(status)}：${(stderr || stdout).trim().split('\n').slice(-2).join(' / ')}`,
    }
  }
  if (/patch: entry .* not found|did not activate/.test(stderr)) {
    return {
      level: 'fail',
      detail: `dump 报 patch/激活错误：${stderr.trim().split('\n').slice(-2).join(' / ')}——按 id 查 profile patch 层`,
    }
  }
  if (expectedRows.length === 0) {
    return { level: 'fail', detail: 'pack 的 cordis.patch.yml 解析不出任何本包行名——判据失去语料（防空）' }
  }
  const missing = expectedRows.filter(
    name => !new RegExp(`^\\s*name:\\s*(?:'${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'|"${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"|${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\s*$`, 'm').test(stdout),
  )
  if (missing.length > 0) {
    return { level: 'fail', detail: `effective config 缺 ${missing.join(', ')}——安装副本与 profile patch 不匹配，重装本包` }
  }
  return { level: 'ok', detail: `${expectedRows.length} 个本包行在 effective config` }
}

/**
 * 判读 `deep-research/settings.json` 原文（校验 schemaVersion 2 与 workspace）。
 * @param rawText - JSON 原文。
 * @param settingsPath - 文件路径（用于报错上下文）。
 * @returns 解析出的 workspace 路径与可选警告消息。
 */
export function evaluateSettingsJson(rawText: string, settingsPath: string): SettingsVerdict {
  const strict = parseStrictJson(rawText)
  if (!strict.ok) {
    return { workspace: null, warning: `${settingsPath} 不可读/坏 JSON：${strict.detail}` }
  }
  const rec = asRecord(strict.value)
  if (rec?.schemaVersion !== 2) {
    return { workspace: null, warning: `${settingsPath} schemaVersion=${String(rec?.schemaVersion)}（期望 2）` }
  }
  if (typeof rec.workspace === 'string' && rec.workspace.trim() !== '') {
    return { workspace: rec.workspace, warning: null }
  }
  return { workspace: null, warning: 'schema 2 但没有 workspace——首屏 onboarding 会询问' }
}

/** doctor 的工作区判定结果（BUG-918/920）。 */
export interface DoctorWorkspaceVerdict {
  readonly workspace: string | null
  readonly path: string | null
  readonly problem: string | null
}

/**
 * doctor 工作区选择 + 校验（与 startup 同一 workspaceProblem 判据，env 空白的处理也同判）。
 * 纯函数：不读 env / 不读盘（workspaceProblem 自己读 stat）；CLI 传入从参数/环境/设置读到的候选。
 */
export function doctorWorkspaceVerdict(input: {
  readonly workspaceArg: string | null
  readonly envWorkspace: string | undefined
  readonly settingsWorkspace: string | null
  readonly osHome: string
  readonly dshHome: string
  readonly packRoot: string
}): DoctorWorkspaceVerdict {
  const nonBlank = (v: string | null | undefined): string | null => {
    const t = v?.trim()
    return t !== undefined && t !== '' ? t : null
  }
  const workspace = nonBlank(input.workspaceArg) ?? nonBlank(input.envWorkspace) ?? nonBlank(input.settingsWorkspace)
  if (workspace === null) return { workspace: null, path: null, problem: null }
  const path = resolve(resolvePathInput(workspace, input.osHome))
  return {
    workspace,
    path,
    problem: workspaceProblem(path, { home: input.osHome, dshHome: input.dshHome, packRoot: input.packRoot }),
  }
}
