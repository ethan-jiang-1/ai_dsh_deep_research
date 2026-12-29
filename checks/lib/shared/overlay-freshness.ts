// overlay-freshness.ts — 源码域 research.overlay.yml 纯 fs 渲染与新鲜度校验核（零子进程，keyless）。
//
// 为什么存在：render-overlay.ts、verify 门禁 overlay-fresh 与 3 支 pack 行为探针此前各自要么
// spawn 子进程、要么零预检直接 boot tools/record/research.overlay.yml——改 pack 后漏重渲染
// 会让真模型探针静默评测旧 persona/旧配置。本模块收口唯一渲染与字节对账正本，严禁引入 child_process。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export const OVERLAY_REL_PATH = join('tools', 'record', 'research.overlay.yml')

/** 取一个目录下 patch 文件 `- insert:` 之后的正文（缩进已 ≥4，可直接并入 overlay 的 insert 列表）。 */
function patchBodies(dir: string, label: string): string {
  const parts: string[] = []
  for (const f of readdirSync(dir).filter(x => x.endsWith('.patch.yml')).sort()) {
    const lines = readFileSync(join(dir, f), 'utf8').split('\n').filter(l => !l.startsWith('#'))
    const i = lines.findIndex(l => l.trim() === '- insert:')
    if (i === -1) throw new Error(`${f}: 缺 "- insert:" 行`)
    const body = lines.slice(i + 1).join('\n').replace(/\s+$/, '')
    parts.push(`    # ── ${f}（由 tools/record/render-overlay.ts 从 pack ${label} 渲染）──\n${body}`)
  }
  return parts.join('\n\n')
}

/** 从 pack 源（presets/、workers/、cordis.patch.yml）确定性渲染源码域 overlay 全文。 */
export function renderResearchOverlay(root: string): string {
  const pack = join(root, 'packages', 'deep-research-pack')
  const cordisPath = join(pack, 'cordis.patch.yml')
  const cordisLines = readFileSync(cordisPath, 'utf8').split('\n')
  const insertIdx = cordisLines.findIndex(l => l.trim() === '- insert:')
  if (insertIdx === -1) throw new Error('cordis.patch.yml: 缺 "- insert:" 行')

  const bundleReplaces = cordisLines
    .slice(0, insertIdx)
    .filter(l => l.trim() !== '' && !l.trim().startsWith('#'))
    .join('\n')
    .replace(/\s+$/, '')

  const bundleInsertBody = cordisLines.slice(insertIdx + 1).join('\n').replace(/\s+$/, '')
  const bundleInserts = `    # ── cordis.patch.yml 的 bundle 级 insert 行（由 tools/record/render-overlay.ts 直读，镜像同源）──\n${bundleInsertBody}`

  const presetBodies = patchBodies(join(pack, 'presets'), 'presets')
  const workersDir = join(pack, 'workers')
  const workerBodies = existsSync(workersDir) ? patchBodies(workersDir, 'workers') : ''

  return `# 生成文件 —— 由 tools/record/render-overlay.ts 从 packages/deep-research-pack 渲染；**勿手改**
# （门禁 overlay-fresh 对账：改 pack 后跑 \`node tools/record/render-overlay.ts\` 重生成）。
#
# research.overlay.yml — 源码域 overlay（preset.e2e 真挂载用）
# 机制：\`--profile web --patch <本文件绝对路径>\` 在 profile 层之后追加本 overlay——行包名在
# vendor 源码工作区解析（boot 进程起自本仓，tsx/esm 从其 node_modules 解析），零安装混线。
# 0.1.7：preset 即行（config.plugins），web-app bundle 已 insert 出厂 registry（default:
# standard）与四个出厂 preset；replace 行（registry 默认 + 索引开关）与 insert 行均从
# pack 的 cordis.patch.yml 直读，本 overlay 不持有第二份。
${bundleReplaces}

- insert:
${presetBodies}

${workerBodies}

${bundleInserts}
`
}

export interface OverlayFreshnessResult {
  readonly ok: boolean
  readonly overlayPath: string
  readonly reason?: string
}

/** 校验磁盘上的 `tools/record/research.overlay.yml` 是否存在、非空且与 pack 当前渲染结果逐字节一致。 */
export function checkOverlayFreshness(root: string): OverlayFreshnessResult {
  const overlayPath = join(root, OVERLAY_REL_PATH)
  if (!existsSync(overlayPath)) {
    return {
      ok: false,
      overlayPath,
      reason: 'tools/record/research.overlay.yml 缺席——生成物必须在库（跑 `node tools/record/render-overlay.ts`）',
    }
  }
  const current = readFileSync(overlayPath, 'utf8')
  if (current.trim() === '') {
    return {
      ok: false,
      overlayPath,
      reason: '防空语料：tools/record/research.overlay.yml 为空——空生成物 / 空渲染结果同时在场会假绿，先重生成',
    }
  }
  let expected: string
  try {
    expected = renderResearchOverlay(root)
  } catch (err: unknown) {
    return {
      ok: false,
      overlayPath,
      reason: `overlay 源渲染失败：${err instanceof Error ? err.message : String(err)}`,
    }
  }
  if (expected.trim() === '') {
    return {
      ok: false,
      overlayPath,
      reason: '防空语料：pack 源渲染结果为空——拒绝按新鲜放行',
    }
  }
  if (current !== expected) {
    return {
      ok: false,
      overlayPath,
      reason: 'tools/record/research.overlay.yml 与 pack 渲染结果不一致——跑 `node tools/record/render-overlay.ts` 重生成',
    }
  }
  return { ok: true, overlayPath }
}

/** 探针启动前校验 overlay 新鲜度；不新鲜或缺失时打印修正命令并 `exit 2`（前置缺席 = 未跑）。 */
export function requireFreshOverlay(root: string, label: string): string {
  const res = checkOverlayFreshness(root)
  if (!res.ok) {
    console.error(`${label}: overlay 预检未通过（exit 2，未跑 ≠ 通过）：${res.reason ?? 'unknown'}`)
    process.exit(2)
  }
  return res.overlayPath
}
