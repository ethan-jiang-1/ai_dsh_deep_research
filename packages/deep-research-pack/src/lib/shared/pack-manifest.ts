/**
 * pack-manifest.ts — 从 `packages/deep-research-pack/package.json` 单源派生安装必需文件与物化复制根（零 Node I/O）。
 *
 * 供 `doctor-core.ts`、`domain.ts`（公开导出面）、`mcp/src/bootstrap.ts` 与 `mcp/src/doctor.ts` 同源消费，
 * 消灭手抄 `PACK_ITEMS_TO_COPY` 清单与漏拷 `locale-*` / `icon.svg` 漂移。
 */
import { asRecord } from './text-fold.ts'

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
 * 从 pack `package.json` 对象派生无头 profile 物化时必须复制与内容戳校验的顶层条目（文件/目录名）。
 * @param pkg - pack 清单对象。
 * @returns 去重并排序的顶层条目列表。
 */
export function requiredPackCopyRootsOf(pkg: Record<string, unknown> | null | undefined): string[] {
  const roots = new Set<string>([
    'package.json',
    'core.patch.yml',
    'cordis.patch.yml',
    'lib',
    'presets',
    'workers',
    'content',
    'locale',
    'icon.svg',
  ])
  for (const rel of requiredInstalledFilesOf(pkg)) {
    const top = rel.split('/')[0]
    if (top !== undefined && top !== '') roots.add(top)
  }
  const filesList = Array.isArray(pkg?.files) ? pkg.files : []
  for (const rawEntry of filesList) {
    if (typeof rawEntry !== 'string') continue
    const trimmed = rawEntry.trim()
    if (trimmed === '' || trimmed.startsWith('!')) continue
    const top = trimmed.replace(/^\.\//, '').split('/')[0]
    if (top !== undefined && (top.startsWith('locale') || top.endsWith('.patch.yml'))) {
      roots.add(top)
    }
  }
  return [...roots].sort()
}
