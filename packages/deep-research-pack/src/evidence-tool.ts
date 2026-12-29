/**
 * Host 半：Analyst / research-worker / research-wave 专属证据卡写入窄工具 `evidence_write_card`。
 *
 * 仅挂载于 `presets/analyst.patch.yml`、`workers/research-worker.patch.yml`、`workers/research-wave.patch.yml`
 * （绝不进根 `cordis.patch.yml`，防跨 preset 泄漏）。
 * 写盘前执行 fail-closed 全验（零脏盘）：
 *   1. preset 必须在 `{ analyst, research-worker, research-wave }` 内；
 *   2. `source_url` 必须已在当前会话配对成功的 `web_fetch`（http/https）或 `read`（工作区内 file://）事件中取证；
 *   3. 自动推导 `publisher` 注册域、戳写本地日期 `retrieved_at`；
 *   4. 校验八字段闭集枚举与 `topics.md` 的 `supports` / `lens` 集合；
 *   5. 经 `parseEvidenceMeta` 与 `inspectWrittenArtifact` 自检通过后再原子落盘 `evidence/<filename>`。
 *
 * `## 原文摘录` 逐行强制 `> ` 前缀；`## 解读` 保持自由散文（不制造伪口径字段）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { ensureSafeBundleSubdir, resolveBundleTarget } from './host/bundle-target.ts'
import {
  assertSafeYamlScalar,
  logHostTool,
  readAuthorizedToolSession,
  verifySourceProvenanceInSession,
} from './host/tool-tx.ts'
import { inspectWrittenArtifact } from './guards/policy.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from './method-library-io.ts'
import type { OwnSessionJournal } from './lib/events/journal-wire.ts'
import { isEvidenceCardName } from './lib/run/run-bundle.ts'
import {
  derivePublisherDomain,
  formatEvidenceCardMarkdown,
  parseEvidenceMeta,
} from './lib/run/evidence-matrix.ts'
import { LENS_IDS, lensScopeIssueOf, parseTopicsReport } from './lib/run/topics-schema.ts'

/** Cordis 插件名。 */
export const name = 'evidence-tool'

/** Top-level inject 仅声明 tools 服务。 */
export const inject = ['tools'] as const

const ALLOWED_PRESETS: ReadonlySet<string> = new Set(['analyst', 'research-worker', 'research-wave'])
const QUALITY_SET: ReadonlySet<string> = new Set(['A', 'B', 'C', 'D'])
const TIER_SET: ReadonlySet<string> = new Set(['primary', 'secondary', 'tertiary', 'weak'])
const TOPIC_ID_RE = /^T\d+$/

interface WriteCardOutcome {
  readonly bundle: string
  readonly path: string
  readonly publisher: string
  readonly retrievedAt: string
  readonly lens: string
  supports: string[]
  readonly quoteCount: number
}

async function requireEvidenceWriterSession(
  ctx: Context,
  exec: ToolRunContext,
): Promise<{
  readonly cwd: string
  readonly preset: string
  readonly journal: OwnSessionJournal
}> {
  const session = await readAuthorizedToolSession(ctx, exec, {
    allowedPresets: ALLOWED_PRESETS,
    codePrefix: 'EV',
    toolName: 'evidence_write_card',
    unauthorizedMessage: preset => `[EV_UNAUTHORIZED_PRESET] evidence_write_card 仅允许 analyst / research-worker / research-wave 调用（当前 preset=${preset ?? 'unknown'}）`,
    missingCwdMessage: '[EV_MISSING_CWD] evidence_write_card 需要带有效 cwd 的会话',
  })
  return { cwd: session.cwd, preset: session.preset, journal: session.journal }
}

const WRITE_CARD_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    publisher: { type: 'string', required: true },
    retrievedAt: { type: 'string', required: true },
    lens: { type: 'string', required: true },
    supports: { type: 'array', required: true, items: { type: 'string' } },
    quoteCount: { type: 'number', required: true },
  },
} as const

/**
 * 注册 `evidence_write_card` 窄工具。
 * @param ctx - host context。
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'evidence_write_card',
    description: '写入符合八字段契约的 evidence/*.md 证据卡：Host 自动核验 source_url 已在当前会话成功 web_fetch（或工作区内 file:// 已成功 read）、推导 publisher 注册域、戳写本地日期 retrieved_at，并校验 lens/supports 与 topics.md 一致后原子落盘。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 或 cwd 即 bundle 时可省略' },
      filename: { type: 'string', required: true, description: '证据卡文件名（如 t1-q3-revenue.md，不含目录分隔符）' },
      title: { type: 'string', required: true, description: '证据卡标题（# 标题行）' },
      source_url: { type: 'string', required: true, description: '本会话已成功 web_fetch 的 http(s) URL 或已 read 的工作区内 file:// 路径' },
      source_tier: { type: 'string', required: true, enum: ['primary', 'secondary', 'tertiary', 'weak'], description: '信源分层' },
      quality: { type: 'string', required: true, enum: ['A', 'B', 'C', 'D'], description: '证据质量等级 A–D' },
      supports: { type: 'array', required: true, items: { type: 'string' }, description: '支撑的 topic id 列表（如 ["T1"]）' },
      lens: { type: 'string', required: true, enum: [...LENS_IDS], description: '本卡所属单一证据面 lens id' },
      quotes: { type: 'array', required: true, items: { type: 'string' }, description: '逐字原文摘录列表（每项自动加 `> ` 前缀）' },
      analysis: { type: 'string', required: true, description: '## 解读 正文（自由散文，含口径/一手链/反例等说明）' },
      found_by: { type: 'string', description: '发现角色（省略时默认当前 preset）' },
      question_list: { type: 'string', description: '可选 ## Question List 节内容' },
      overwrite: { type: 'boolean', description: '是否覆盖已存在的同名证据卡（默认 false）' },
    },
    output: {
      schema: WRITE_CARD_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已写入 ${value.path}（publisher=${value.publisher}, lens=${value.lens}, supports=${value.supports.join(',')}, quotes=${value.quoteCount}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    async execute(args, exec): Promise<WriteCardOutcome> {
      try {
        const { cwd, preset, journal } = await requireEvidenceWriterSession(ctx, exec)
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'EV')

        const filename = args.filename.trim()
        if (
          filename === ''
          || filename.includes('/')
          || filename.includes('\\')
          || filename.includes('..')
          || filename.includes('\0')
          || !isEvidenceCardName(filename)
        ) {
          throw new Error(`[EV_INVALID_FILENAME] 非法证据卡文件名（必须是 evidence/ 下的单层 .md 证据卡名）：${filename}`)
        }
        const relPath = `${bundleRelPrefix}evidence/${filename}`
        const cardAbs = safeWorkspaceFilePath(cwd, relPath, { createDir: false })
        if (existsSync(cardAbs) && args.overwrite !== true) {
          throw new Error(`[EV_CARD_EXISTS] ${relPath} 已存在；如需重写请显式传 overwrite: true`)
        }

        assertSafeYamlScalar(args.title, 'title', 'EV')
        assertSafeYamlScalar(args.source_url, 'source_url', 'EV')
        if (args.found_by !== undefined) assertSafeYamlScalar(args.found_by, 'found_by', 'EV')
        const sourceUrl = args.source_url.trim()
        const title = args.title.trim()
        const analysis = args.analysis.trim()
        if (title === '') throw new Error('[EV_INVALID_ARGS] title 不能为空')
        if (analysis === '') throw new Error('[EV_INVALID_ARGS] analysis 不能为空')

        const trimmedFoundBy = args.found_by?.trim() ?? ''
        const foundByRaw = trimmedFoundBy !== '' ? trimmedFoundBy : preset
        assertSafeYamlScalar(foundByRaw, 'found_by', 'EV', { forbidHash: true, checkUnsafeHead: true })

        if (!TIER_SET.has(args.source_tier)) {
          throw new Error(`[EV_INVALID_ARGS] 非法 source_tier：${args.source_tier}`)
        }
        if (!QUALITY_SET.has(args.quality)) {
          throw new Error(`[EV_INVALID_ARGS] 非法 quality：${args.quality}`)
        }
        const lens = args.lens.trim().toLowerCase()
        if (!LENS_IDS.includes(lens)) {
          throw new Error(`[EV_INVALID_ARGS] 非法 lens：${args.lens}（闭集 = ${LENS_IDS.join('/')}）`)
        }
        const supports = [...new Set(args.supports.map(s => s.trim()).filter(Boolean))]
        if (supports.length === 0 || !supports.every(s => TOPIC_ID_RE.test(s))) {
          throw new Error('[EV_INVALID_ARGS] supports 必须是非空 T<n> 数组')
        }
        const quotes = args.quotes.map(q => q.trim()).filter(Boolean)
        if (quotes.length === 0) throw new Error('[EV_INVALID_ARGS] quotes 至少包含一条非空原文摘录')

        // 核验来源真实取证（web_fetch 成功且含 `Fetched ` 头，或目标 bundle 内 file:// read 成功；已过 ownSessionEventsOf 裁切）
        const localProof = verifySourceProvenanceInSession({
          cwd,
          bundleAbs,
          sourceUrl,
          journal,
          codePrefix: 'EV',
        })

        const publisher = derivePublisherDomain(sourceUrl)
        if (publisher === null) {
          throw new Error(`[EV_INVALID_PUBLISHER] 无法从 source_url 推导合法注册域 publisher：${sourceUrl}`)
        }

        // 与 topics.md 对齐（在盘时核查 topic id 与 lens 集合）
        const topicsAbs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}topics.md`, { createDir: false })
        if (existsSync(topicsAbs)) {
          const topicsText = readFileSync(topicsAbs, 'utf8')
          const report = parseTopicsReport(topicsText)
          if (report.duplicates.length > 0 || report.lensUnparsable.length > 0) {
            const parts: string[] = []
            if (report.duplicates.length > 0) parts.push(`重复 topic: ${report.duplicates.join(', ')}`)
            if (report.lensUnparsable.length > 0) parts.push(`无法解析 lenses 行: ${report.lensUnparsable.join(' | ')}`)
            throw new Error(`[EV_TOPICS_INVALID] topics.md 结构损坏，拒绝盲写证据卡（${parts.join('；')}）`)
          }
          if (report.topics.size > 0) {
            const unknownTopics = supports.filter(id => !report.topics.has(id))
            if (unknownTopics.length > 0) {
              throw new Error(`[EV_UNKNOWN_TOPIC] supports 引用了 topics.md 中不存在的 topic：${unknownTopics.join(', ')}`)
            }
            const issue = lensScopeIssueOf(report.topics, supports, lens)
            if (issue !== null) {
              throw new Error(
                `[EV_LENS_OUT_OF_SCOPE] lens=${issue.lens} 不在 ${issue.scopeLabel} 声明的视角集合（${issue.allowed.join('/')}）`,
              )
            }
          }
        }

        const now = new Date()
        const retrievedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
        const foundBy = foundByRaw
        const markdown = formatEvidenceCardMarkdown({
          title,
          sourceUrl,
          sourceTier: args.source_tier,
          publisher,
          retrievedAt,
          quality: args.quality,
          foundBy,
          supports,
          lens,
          quotes,
          analysis,
          ...(args.question_list === undefined ? {} : { questionList: args.question_list }),
        })

        const reparsed = parseEvidenceMeta(filename, markdown)
        const supportsMatch = reparsed !== null
          && reparsed.supports.length === supports.length
          && reparsed.supports.every((item, idx) => item === supports[idx])
        if (
          reparsed === null
          || reparsed.sourceUrl !== sourceUrl
          || reparsed.sourceTier !== args.source_tier
          || reparsed.publisher !== publisher
          || reparsed.retrievedAt !== retrievedAt
          || reparsed.quality !== args.quality
          || reparsed.foundBy !== foundBy
          || reparsed.lens !== lens
          || !supportsMatch
        ) {
          throw new Error('[EV_SELF_CHECK_FAILED] 生成的证据卡未通过八字段 parseEvidenceMeta 往返一致性自检')
        }
        const guardNotice = inspectWrittenArtifact(relPath, markdown, cwd)
        if (guardNotice !== null) {
          throw new Error(`[EV_SELF_CHECK_FAILED] 生成的证据卡未通过格式守卫自检：${guardNotice}`)
        }

        ensureSafeBundleSubdir(cwd, bundleAbs, 'evidence', 'EV_INVALID_EVIDENCE_DIR', true)
        const provId = filename.replace(/\.md$/i, '')
        const provRel = `${bundleRelPrefix}provenance/${provId}.json`
        const provAbs = safeWorkspaceFilePath(cwd, provRel)
        if (localProof !== null) {
          ensureSafeBundleSubdir(cwd, bundleAbs, 'provenance', 'EV_INVALID_PROVENANCE_DIR', true)
        }
        const hadPriorCard = existsSync(cardAbs)
        const priorCardBytes = hadPriorCard ? readFileSync(cardAbs) : null
        writeWorkspaceFileAtomic(cwd, relPath, markdown, { createDir: false })
        try {
          if (localProof !== null) {
            const provPayload = JSON.stringify({
              kind: 'local-file',
              path: localProof.localBundleRel,
              sha256: localProof.localSha256,
              retrieved_at: retrievedAt,
              channel: 'evidence_write_card',
            }, null, 2) + '\n'
            writeWorkspaceFileAtomic(cwd, provRel, provPayload, { createDir: false })
          } else if (existsSync(provAbs)) {
            unlinkSync(provAbs)
          }
        } catch (pairErr) {
          if (priorCardBytes !== null) writeFileSync(cardAbs, priorCardBytes)
          else if (existsSync(cardAbs)) unlinkSync(cardAbs)
          throw pairErr
        }
        logHostTool(ctx, 'evidence-tool', 'info', `event=write_card_ok bundle=${bundleLabel} file=${filename} publisher=${publisher} lens=${lens}`)
        return {
          bundle: bundleLabel,
          path: relPath,
          publisher,
          retrievedAt,
          lens,
          supports,
          quoteCount: quotes.length,
        }
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
        logHostTool(ctx, 'evidence-tool', 'warn', `event=write_card_error reason=${reason}`)
        throw error instanceof Error ? error : new Error(String(error))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Write evidence card', kind: 'other' }),
  }))
}
