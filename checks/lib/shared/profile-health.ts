// profile-health.ts — dev DSH profile 的版本面与 pack 镜像新鲜度预检（纯读；boot 前 fail-fast）。
//
// 为什么存在（BUG-066 + BUG-080）：
// 1. profile 的团队层版本未随 pin 重钉时，dsh 不退出、只是拒绝服务；boot 只看到「等待启动横幅超时」（BUG-066）。
//    record-role-fixture 会把旧手册录进新快照，而本机 snapshot-replay 对同一陈旧镜像回放仍假绿，直到干净 CI 炸红（BUG-080）。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)
const recordFieldOf = (value: unknown, field: string): unknown => isPlainRecord(value) ? value[field] : undefined
export function runtimeVersionOf(root: string): string | null {
  try {
    const raw: unknown = JSON.parse(readFileSync(join(root, 'vendor', 'dsh', 'package.json'), 'utf8'))
    const version = recordFieldOf(raw, 'version')
    return typeof version === 'string' && version !== '' ? version : null
  } catch {
    return null
  }
}
function collectPackRuntimeFiles(packDir: string): string[] {
  const rels: string[] = []
  if (existsSync(join(packDir, 'cordis.patch.yml'))) rels.push('cordis.patch.yml')
  const walk = (subDir: string) => {
    const abs = join(packDir, subDir)
    if (!existsSync(abs)) return
    for (const ent of readdirSync(abs, { withFileTypes: true })) {
      const childRel = `${subDir}/${ent.name}`
      if (ent.isDirectory()) walk(childRel)
      else if (ent.isFile()) rels.push(childRel)
    }
  }
  for (const dir of ['content', 'presets', 'workers']) walk(dir)
  for (const built of ['lib/index.js', 'lib/guards.js', 'lib/client.js', 'lib/content.js', 'lib/defaults.js', 'lib/method-library-tool.js', 'lib/fetch-fallback.js']) {
    if (existsSync(join(packDir, built))) rels.push(built)
  }
  return rels.sort()
}
function packMirrorDrift(packDir: string, mirrorDir: string): string[] {
  if (!existsSync(mirrorDir)) return ['node_modules/dsh-deep-research-pack（缺席）']
  const drifted: string[] = []
  for (const rel of collectPackRuntimeFiles(packDir)) {
    const srcPath = join(packDir, rel)
    const dstPath = join(mirrorDir, rel)
    if (!existsSync(dstPath)) {
      drifted.push(`${rel}（镜像缺席）`)
      continue
    }
    if (readFileSync(srcPath, 'utf8') !== readFileSync(dstPath, 'utf8')) {
      drifted.push(rel)
    }
  }
  return drifted
}
export function profileLayerIssues({
  profileDir,
  runtimeVersion,
  profileName = 'deep-research',
  legacyLayer = '@deepseek-ai/dsh-experimental-agent-team-profile',
  packDir,
}: {
  profileDir: string
  runtimeVersion: string
  profileName?: string
  legacyLayer?: string
  packDir?: string
}): string[] {
  const manifest = join(profileDir, 'package.json')
  if (!existsSync(manifest)) return [`profile 不在场：${profileDir}——${profileName === 'deep-research' ? '先跑 tools/channel/boot-run.sh（guides/dev-loop.md §2）' : `${profileName} 档已弃用，消费方改用 deep-research`}`]
  let pkg: Record<string, unknown>
  try {
    const raw: unknown = JSON.parse(readFileSync(manifest, 'utf8'))
    if (!isPlainRecord(raw)) return [`profile 清单不是 JSON 对象：${manifest}`]
    pkg = raw
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return [`profile 清单不可解析：${manifest}（${detail}）`]
  }
  if (typeof runtimeVersion !== 'string' || runtimeVersion === '') return ['读不到运行中 dsh 版本，拒绝用猜的版本门']
  const rawBundles = recordFieldOf(recordFieldOf(recordFieldOf(pkg, 'dsh'), 'profile'), 'bundles')
  const bundles: readonly unknown[] = isUnknownArray(rawBundles) ? rawBundles : []
  const dependencies = recordFieldOf(pkg, 'dependencies')
  const declaresLegacyLayer = isPlainRecord(dependencies) && dependencies[legacyLayer] !== undefined
  if (declaresLegacyLayer || bundles.includes(legacyLayer)) {
    return [`检测到已退役的 0.2.1 实验层 ${legacyLayer}（runtime ${runtimeVersion}）——profile 未随 0.2.2 pin 重建；${profileName === 'deep-research' ? '先跑 tools/channel/boot-run.sh 重建' : `${profileName} 档已弃用，消费方改用 deep-research（boot-run 只维护 deep-research）`}`]
  }
  const declaresPack = isPlainRecord(dependencies) && dependencies['dsh-deep-research-pack'] !== undefined
  const hasPack = declaresPack || bundles.includes('dsh-deep-research-pack')
  if (!hasPack) {
    return [`profile 缺 dsh-deep-research-pack——${profileName === 'deep-research' ? '先跑 tools/channel/boot-run.sh 重建' : `${profileName} 档已弃用，消费方改用 deep-research`}`]
  }
  if (typeof packDir === 'string' && packDir !== '' && existsSync(packDir)) {
    const mirrorDir = join(profileDir, 'node_modules', 'dsh-deep-research-pack')
    const drifted = packMirrorDrift(packDir, mirrorDir)
    if (drifted.length > 0) {
      const sample = drifted.slice(0, 4).join('、') + (drifted.length > 4 ? ` 等 ${drifted.length} 项` : '')
      const relProfile = relative(process.cwd(), profileDir) || profileDir
      return [`profile 内 pack 镜像与源码不一致（${sample}）——先跑 rm -rf '${relProfile}' && MCP_PLAYWRIGHT=0 bash tools/channel/boot-run.sh --prepare-profile 重建镜像`]
    }
  }
  return []
}
