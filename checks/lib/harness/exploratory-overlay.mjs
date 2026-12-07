// exploratory-overlay.mjs — 探索测试专用 overlay 组装器与资源释放生命周期纯核（keyless，零浏览器/子进程依赖）。
//
// 为什么存在（Batch 2 探索工具链顺滑度，2026-12-07）：
//   ① `tools/record/research.overlay.yml` 顶层锁死 `- id: locale (preference: zh)`，导致探索脚本
//      通过 `settings/update` 切多语言时必遭 `settings/rejected`；手写正则剥离或手抄 `--inspector`
//      YAML 极易漂移（第三轮就曾因手写 `use:` 键名导致三合一观测栈未挂载）。
//   ② 本纯件收口唯一正本：`INSPECTOR_OVERLAY_ENTRIES` 与 `tools/channel/boot-run-body.sh` 由单测双向
//      对账；`buildExploratoryOverlay` 在缺失 `- id: locale` 时 fail-loud；`runExploratoryLifecycle`
//      保证无论回调还是启动中段抛错，`finally` 必按 `closeBrowser → stopServer → reclaimPort` 释放资源。

/**
 * DSH 0.2.2 三合一实验观测栈条目（与 `tools/channel/boot-run-body.sh` 的 dev-inspector-block 双向对账）：
 * - `@deepseek-ai/dsh-experimental-inspector`：`sidebar.footer.action` + `/api/experimental-inspector/bootstrap`
 * - `@deepseek-ai/dsh-experimental-session-inspector`：`sidebarRightTabs.register` + `sidebar.right.pane.tab`
 * - `@deepseek-ai/dsh-experimental-client-ui-stats`：`conversation.view`
 */
export const INSPECTOR_OVERLAY_ENTRIES = Object.freeze([
  Object.freeze({
    id: 'experimental-inspector',
    name: '@deepseek-ai/dsh-experimental-inspector',
    disabled: false,
    config: Object.freeze({ captureFetch: true }),
  }),
  Object.freeze({
    id: 'session-inspector',
    name: '@deepseek-ai/dsh-experimental-session-inspector',
  }),
  Object.freeze({
    id: 'client-ui-stats',
    name: '@deepseek-ai/dsh-experimental-client-ui-stats',
  }),
])

/** DSH 0.2.2 三合一实验观测栈包名列表（与 `INSPECTOR_OVERLAY_ENTRIES` 同源）。 */
export const INSPECTOR_OVERLAY_PACKAGES = Object.freeze(
  INSPECTOR_OVERLAY_ENTRIES.map((entry) => entry.name),
)

const TOP_LEVEL_LOCALE_BLOCK_RE = /^-[ \t]+id:[ \t]+locale[ \t]*\r?\n(?:[ \t]+[^\n]*\r?\n?)*/m

/** 渲染三合一观测栈的标准 `- insert:` YAML 片段。 */
function renderInspectorInsertBlock() {
  const lines = [
    '',
    '- insert:',
    '    # BEGIN exploratory-inspector-block',
  ]
  for (const entry of INSPECTOR_OVERLAY_ENTRIES) {
    lines.push(`    - id: ${entry.id}`)
    lines.push(`      name: '${entry.name}'`)
    if ('disabled' in entry && entry.disabled !== undefined) {
      lines.push(`      disabled: ${String(entry.disabled)}`)
    }
    if ('config' in entry && entry.config !== undefined) {
      lines.push('      config:')
      for (const [k, v] of Object.entries(entry.config)) {
        lines.push(`        ${k}: ${typeof v === 'string' ? `'${v}'` : String(v)}`)
      }
    }
  }
  lines.push('    # END exploratory-inspector-block')
  lines.push('')
  lines.push('- id: session-log-download')
  lines.push('  disabled: false')
  lines.push('')
  return lines.join('\n')
}

/**
 * 基于 `tools/record/research.overlay.yml` 正本拼装探索测试专用 overlay：
 * - `allowMutableLocale: true`：精确剥离顶层 `- id: locale` 块（使动态 `settings/update('locale', ...)` 生效）；
 *   若基础 overlay 不含该块则 fail-loud 抛错，不静默放行。
 * - `inspector: true`：追加 DSH 0.2.2 三合一观测栈 `- insert:` 块（若未包含），并重开 `session-log-download`（`disabled: false`）以支持 `--export-zip` 拉取 `/api/session.export`。
 *
 * @param {string} rawYaml
 * @param {{ allowMutableLocale?: boolean, inspector?: boolean }} [options]
 * @returns {string}
 */
export function buildExploratoryOverlay(rawYaml, options = {}) {
  if (typeof rawYaml !== 'string') {
    throw new TypeError('exploratory-overlay: rawYaml 必须是字符串')
  }
  const { allowMutableLocale = false, inspector = false } = options
  let out = rawYaml

  if (allowMutableLocale) {
    if (!TOP_LEVEL_LOCALE_BLOCK_RE.test(out)) {
      throw new Error('exploratory-overlay: allowMutableLocale 未在基础 overlay 中找到顶层 "- id: locale" 块（请检查 research.overlay.yml）')
    }
    out = out.replace(TOP_LEVEL_LOCALE_BLOCK_RE, '')
  }

  if (inspector) {
    const missing = INSPECTOR_OVERLAY_PACKAGES.filter((pkg) => !out.includes(pkg))
    if (missing.length > 0) {
      const normalized = out.endsWith('\n') ? out : `${out}\n`
      out = normalized + renderInspectorInsertBlock()
    }
  }

  return out
}

/**
 * 探索会话的资源生命周期纯状态机（可 100% 进程内单测）：
 * 按 `pickPort → bootServer → launchBrowser → fn` 顺序执行，并在 `finally` 中严格按逆序
 * `closeBrowser → stopServer → reclaimPort` 释放已创建的每一层资源。
 * - 若业务回调或前置启动抛错，清理阶段即便失败也不得覆盖主错误；
 * - 若业务回调成功但清理阶段失败，则 fail-loud 抛出首个清理错误。
 *
 * @template TServer
 * @template TBrowser
 * @template TCtx
 * @template TResult
 * @param {{
 *   pickPort: () => Promise<number>,
 *   bootServer: (port: number) => Promise<TServer>,
 *   launchBrowser: (server: TServer) => Promise<{ browser: TBrowser, ctx: TCtx }>,
 *   closeBrowser: (browser: TBrowser) => Promise<void>,
 *   stopServer: (server: TServer) => Promise<void>,
 *   reclaimPort: (port: number) => Promise<void>,
 * }} deps
 * @param {(ctx: TCtx) => Promise<TResult>} fn
 * @returns {Promise<TResult>}
 */
export async function runExploratoryLifecycle(deps, fn) {
  /** @type {number | null} */
  let port = null
  /** @type {TServer | null} */
  let server = null
  /** @type {TBrowser | null} */
  let browser = null
  /** @type {unknown} */
  let primaryError = null
  let hasPrimaryError = false
  /** @type {TResult} */
  let result = /** @type {TResult} */ (undefined)

  /** @type {unknown[]} */
  const cleanupErrors = []
  try {
    port = await deps.pickPort()
    server = await deps.bootServer(port)
    const launched = await deps.launchBrowser(server)
    browser = launched.browser
    result = await fn(launched.ctx)
  } catch (error) {
    primaryError = error
    hasPrimaryError = true
  } finally {
    if (browser !== null) {
      try { await deps.closeBrowser(browser) } catch (err) { cleanupErrors.push(err) }
    }
    if (server !== null) {
      try { await deps.stopServer(server) } catch (err) { cleanupErrors.push(err) }
    }
    if (port !== null) {
      try { await deps.reclaimPort(port) } catch (err) { cleanupErrors.push(err) }
    }
  }
  if (hasPrimaryError) {
    throw primaryError
  }
  if (cleanupErrors.length > 0) {
    throw cleanupErrors[0]
  }
  return /** @type {TResult} */ (result)
}
