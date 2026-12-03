// doctor-core.mjs — dsh-deep-research-doctor 只读诊断的纯判据核（零子进程、可独立校验）。
//
// 职责：集中管理安装副本完整性清单、effective config 挂载行判读与 settings.json 校验。
import { existsSync } from 'node:fs'
import { join } from 'node:path'

/** 从 pack package.json 派生安装副本必须齐全的文件清单。 */
export function requiredInstalledFilesOf(pkg) {
  const bundlePatches = (pkg?.dsh?.bundle?.patch ?? []).map((p) => String(p).replace(/^\.\//, ''))
  const runtimeJs = Object.values(pkg?.exports ?? {})
    .map((spec) => (typeof spec === 'string' ? spec : spec?.default))
    .filter((t) => typeof t === 'string' && /^\.\/lib\/[^/]+\.js$/.test(t))
    .map((t) => t.slice(2))
  const localeFiles = Object.values(pkg?.exports ?? {})
    .filter((spec) => typeof spec === 'string' && /^\.\/locale[^/]*\/\*\.json$/.test(spec))
    .flatMap((spec) => {
      const dir = spec.slice(2).replace(/\/\*\.json$/, '')
      return [`${dir}/en.json`, `${dir}/zh.json`]
    })
  return [...new Set([
    ...bundlePatches,
    ...runtimeJs,
    ...localeFiles,
    'content/manual.md',
    'icon.svg',
  ])]
}

/** 检查安装副本缺失文件列表。 */
export function missingInstalledFiles(installedRoot, pkg) {
  const required = requiredInstalledFilesOf(pkg)
  return {
    required,
    missing: required.filter((p) => !existsSync(join(installedRoot, p))),
  }
}

/** 从 cordis.patch.yml 文本抽取本包期望挂载行名。 */
export function expectedPackRowsOf(patchText) {
  return [...String(patchText).matchAll(/name:\s*'?(dsh-deep-research-pack[^'\s]*)'?/g)].map((m) => m[1])
}

/** 判读 `dsh --dump-config` 结果：区分执行异常（warn）与缺行/patch 报错/零语料（fail）。 */
export function evaluateDumpConfig({ status, errorMessage = null, stdout = '', stderr = '', expectedRows = [] }) {
  if (errorMessage !== null) {
    return { level: 'warn', detail: `--dump-config 未跑成（${errorMessage}）——未验证 ≠ 通过` }
  }
  if (status !== 0) {
    return {
      level: 'fail',
      detail: `dsh --dump-config 退出 ${String(status)}：${(stderr || stdout).trim().split('\n').slice(-2).join(' / ')}`,
    }
  }
  const patchError = /patch: entry .* not found|did not activate/.test(stderr)
  if (patchError) {
    return {
      level: 'fail',
      detail: `dump 报 patch/激活错误：${stderr.trim().split('\n').slice(-2).join(' / ')}——按 id 查 profile patch 层`,
    }
  }
  if (expectedRows.length === 0) {
    return { level: 'fail', detail: 'pack 的 cordis.patch.yml 解析不出任何本包行名——判据失去语料（防空）' }
  }
  const missing = expectedRows.filter((name) => !new RegExp(`^\\s*name:\\s*'?${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'?\\s*$`, 'm').test(stdout))
  if (missing.length > 0) {
    return { level: 'fail', detail: `effective config 缺 ${missing.join(', ')}——安装副本与 profile patch 不匹配，重装本包` }
  }
  return { level: 'ok', detail: `${expectedRows.length} 个本包行在 effective config` }
}

/** 判读 deep-research settings.json 内容（schema 2 + workspace）。 */
export function evaluateSettingsJson(rawText, settingsPath) {
  try {
    const parsed = JSON.parse(rawText)
    if (parsed?.schemaVersion !== 2) {
      return { workspace: null, warning: `${settingsPath} schemaVersion=${String(parsed?.schemaVersion)}（期望 2）` }
    }
    if (typeof parsed.workspace === 'string' && parsed.workspace.trim() !== '') {
      return { workspace: parsed.workspace, warning: null }
    }
    return { workspace: null, warning: 'schema 2 但没有 workspace——首屏 onboarding 会询问' }
  } catch (error) {
    return { workspace: null, warning: `${settingsPath} 不可读/坏 JSON：${error instanceof Error ? error.message : String(error)}` }
  }
}
