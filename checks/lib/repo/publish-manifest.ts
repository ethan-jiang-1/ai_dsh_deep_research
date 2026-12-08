// publish-manifest.ts — 发布 manifest 的收口（BUG-236 类级）。
//
// 为什么：npm pack 原样打包源 package.json，本仓的 devDependencies 是 `workspace:*` 协议——
// 发布物因此带 14 条 npm/pnpm 无法解析的版本声明，并把内部 dev 包清单带进发布面。
// 发布包不需要 devDependencies：导出时在 staging 副本里剥离，tarball 的 manifest 因此干净。
// 纯函数、零 fs；调用方（export-dist）负责复制目录与写盘，pack.e2e 在真 tarball 上复核。

/** 宽松记录视图：manifest / publint 消息是自由形态 JSON，读取时按对象形态防御。 */
type LooseRecord = { readonly [key: string]: unknown }

/** unknown → 可读记录；非对象（含数组）→ null。 */
function asLooseRecord(value: unknown): LooseRecord | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as LooseRecord : null
}

/** 返回剥离 devDependencies 的副本（不改入参）；其余字段顺序保持不变。 */
export function stripDevDependencies(manifest: Record<string, unknown>): Record<string, unknown> {
  const { devDependencies: _devDependencies, ...rest } = manifest
  return rest
}

/** 删除发布 manifest 的 scripts（BUG-249）：build/prepack 是开发命令，安装/发布不需要。 */
export function stripScripts(manifest: Record<string, unknown>): Record<string, unknown> {
  const { scripts: _scripts, ...rest } = manifest
  return rest
}

/** 发布 manifest 的 scripts 判据：必须缺席或为空（任何键 = 开发命令随包，红）。 */
export function scriptIssues(manifest: unknown): string[] {
  const scripts = asLooseRecord(manifest)?.scripts
  if (scripts === undefined) return []
  const scriptRecord = asLooseRecord(scripts)
  if (scriptRecord === null || Object.keys(scriptRecord).length === 0) return []
  return [`发布 manifest 带 scripts：${Object.keys(scriptRecord).join(', ')}——构建/发布命令是开发动作，发布包不需要`]
}

/** 发布 manifest 的协议检查：不得出现 workspace 协议（dependencies/peer/dev 任一字段）。 */
export function workspaceProtocolIssues(manifest: unknown): string[] {
  const issues: string[] = []
  const root = asLooseRecord(manifest)
  for (const field of ['dependencies', 'peerDependencies', 'devDependencies', 'optionalDependencies']) {
    const deps = asLooseRecord(root?.[field])
    if (deps === null) continue
    for (const [name, range] of Object.entries(deps)) {
      if (typeof range === 'string' && range.startsWith('workspace:')) issues.push(`${field}.${name} 仍是 workspace 协议（${range}）`)
    }
  }
  return issues
}

/** publint 消息的最小可读形状（code / path / args.actualFilePath 三处）。 */
export interface PublintMessageLike {
  code?: unknown
  path?: unknown
  args?: unknown
}

/**
 * 过滤 publint 对 browser classic-script `./client` 与 `./worker` 的已知误报（与 `vendor/dsh/scripts/publint-browser-format.ts` 同构）。
 * @param message publint 消息（`code` / `path` / `args.actualFilePath` 三处按运行时形态读）
 * @returns 是否属于已知误报
 */
export function isBrowserBundleFormatFalsePositive(message: PublintMessageLike | null | undefined): boolean {
  if (message?.code !== 'FILE_INVALID_FORMAT') return false
  const rawPath = asLooseRecord(message.args)?.actualFilePath
  const filePath = typeof rawPath === 'string' ? rawPath : ''
  const exportKey = Array.isArray(message.path) ? message.path.join('/') : ''
  return /(^|\/)lib\/(?:client(?:\.browser)?|worker)\.js$/.test(filePath)
    || (filePath === '' && /(^|\/)\.\/worker$/.test(exportKey))
}
