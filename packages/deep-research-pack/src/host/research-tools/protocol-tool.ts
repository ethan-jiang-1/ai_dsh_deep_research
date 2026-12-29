/**
 * Host 工具：`protocol_commit`（提交或升版 `protocol.json` 并带回滚同步 `question.md`）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { existsSync, rmSync } from 'node:fs'
import { ensureSafeBundleSubdir, resolveBundleTarget } from '../bundle-target.ts'
import { readLibraryFile, safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../../method-library-io.ts'
import { logHostTool } from '../tool-tx.ts'
import { foldLibrary } from '../../lib/method-library/library-fold.ts'
import { runTypeFromQuestionText } from '../../lib/review/review-readiness.ts'
import {
  DEVIATION_AUTHORITIES,
  OUTPUT_SHAPES,
  PROTOCOL_SCHEMA,
  bandOf,
  canonicalJsonString,
  decisionsProtocolVersionOf,
  designBodyOf,
  formatProtocolProjectionSection,
  syncQuestionProtocolSection,
  validateProtocol,
  type ProtocolProjectionAdjustment,
} from '../../lib/run/protocol-schema.ts'
import { parseStrictJson } from '../../lib/shared/json-strict.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import { formatToolErrorReason, readSafeExistingText, requireTopLevelLeadSession, type DefineToolFn } from './shared.ts'

interface ProtocolCommitOutcome {
  readonly bundle: string
  readonly version: number
  readonly status: 'draft' | 'approved'
  readonly path: string
  readonly archivedSnapshot?: string
  readonly questionSynced: boolean
  readonly librarySha256?: string
}

const PROTOCOL_METHOD_FIELD_KEYS = ['source', 'verify', 'report', 'limit'] as const
const DECISION_NOTE_ABS_PATH_RE = new RegExp(
  '(?:^|[\\s(`"\'[]|file://(?:localhost)?/?)'
  + '(?:/(?:Users|home|tmp|private|var|Volumes|opt|mnt|root|usr|Library|etc|bin|sbin|dev|proc|sys|run|boot|srv|data)/'
  + '|[A-Z]:[\\\\/]|~/|\\.\\./drt_)',
  'i',
)

const PROTOCOL_COMMIT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    status: { type: 'string', required: true, enum: ['draft', 'approved'] },
    path: { type: 'string', required: true },
    archivedSnapshot: { type: 'string' },
    questionSynced: { type: 'boolean', required: true },
    librarySha256: { type: 'string' },
  },
} as const

function formatDecisionBulletForProtocol(rawNote: string, version: number): string {
  if (/[\r\n\0\u0085\u2028\u2029]/.test(rawNote)) {
    throw new Error('[RT_PROTOCOL_INVALID] decision_note 不得包含换行或控制字符')
  }
  const trimmed = rawNote.trim()
  const verMatch = /protocol\s*[:：]\s*v(\d+)/i.exec(trimmed)
  if (verMatch !== null && Number(verMatch[1]) !== version) {
    throw new Error(`[RT_PROTOCOL_INVALID] decision_note 标注的 protocol: v${verMatch[1]} 与当前提交版本 v${version} 不一致`)
  }
  const withVersion = verMatch !== null
    ? trimmed
    : `${trimmed}（protocol: v${version}）`
  return withVersion.startsWith('- ') ? withVersion : `- ${withVersion}`
}

function normalizeMethodFields(raw: unknown): Record<(typeof PROTOCOL_METHOD_FIELD_KEYS)[number], string> | null {
  const rec = asRecord(raw)
  if (rec === null) return null
  const out = { source: '', verify: '', report: '', limit: '' }
  for (const key of PROTOCOL_METHOD_FIELD_KEYS) {
    const val = rec[key]
    if (typeof val !== 'string' || val.trim() === '') return null
    out[key] = val.trim()
  }
  return out
}

/** 注册 Lead 专属 `protocol_commit` 工具。 */
export function registerProtocolTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'protocol_commit',
    description: '由顶层 Lead 提交或升版 drt_<slug>/protocol.json：自动填充 BAND_TABLE 边界、UTC 时间戳与真实 library_fields_sha256，校验完整 Schema 与审批门，升版前归档 protocol/v<old>.json，并幂等同步 question.md §Protocol 与可选 §Decisions。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 或 cwd 即 bundle 时可省略' },
      status: { type: 'string', required: true, enum: ['draft', 'approved'], description: '协议状态：draft（草稿）或 approved（已批准）' },
      approval_basis: { type: 'string', enum: ['card', 'revision', 'auto'], description: 'approved 时必填：card / revision / auto' },
      bump_version: { type: 'boolean', description: '已存在 protocol.json 时是否归档旧版至 protocol/v<old>.json 并升版' },
      decision_note: { type: 'string', description: '可选：approved 且非 quick 时向 question.md §Decisions 尾部追加的拍板行' },
      method: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          id: { type: 'string', required: true },
          kind: { type: 'string', required: true, enum: ['preset', 'library', 'custom'] },
          library_name: { type: 'string' },
          fields: {
            type: 'object',
            additionalProperties: false,
            properties: {
              source: { type: 'string', required: true },
              verify: { type: 'string', required: true },
              report: { type: 'string', required: true },
              limit: { type: 'string', required: true },
            },
          },
          adjustments: {
            type: 'array',
            items: {
              oneOf: [
                { type: 'string' },
                {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    what: { type: 'string', required: true },
                    owner: { type: 'string' },
                    role: { type: 'string' },
                    lens: { type: 'string' },
                  },
                },
              ],
            },
          },
        },
      },
      source_scope: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          families: { type: 'array', required: true, items: { type: 'string' } },
          domains: { type: 'array', items: { type: 'string' } },
          exclude_domains: { type: 'array', items: { type: 'string' } },
          recency: { type: 'string' },
          language: { type: 'array', required: true, items: { type: 'string' } },
          authority: { type: 'string', required: true, enum: ['primary', 'secondary', 'any'] },
        },
      },
      effort: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          band: { type: 'string', required: true, enum: ['quick', 'standard', 'deep'] },
          nodes_max: { type: 'number' },
          cells_max: { type: 'number' },
          waves_max: { type: 'number' },
          allowed_depths: { type: 'array', items: { type: 'string' } },
        },
      },
      output: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          shape: { type: 'string', required: true, enum: [...OUTPUT_SHAPES] },
          sections: { type: 'array', required: true, items: { type: 'string' } },
          length: {
            type: 'object',
            additionalProperties: false,
            properties: {
              min: { type: 'number', required: true },
              max: { type: 'number', required: true },
              unit: { type: 'string', required: true, enum: ['words', 'pages'] },
            },
          },
          format: { type: 'string', enum: ['md'] },
          audience: { type: 'string', required: true },
        },
      },
      gates: {
        type: 'object',
        required: true,
        additionalProperties: false,
        properties: {
          hitl1: { type: 'string', required: true, enum: ['protocol_projection', 'none'] },
          hitl2: { type: 'string', required: true, enum: ['review', 'none'] },
          evidence_threshold: { type: 'string', required: true, enum: ['A', 'B', 'C'] },
          critic: { type: 'string', required: true, enum: ['report', 'claim', 'both', 'none', 'light'] },
          claim_verification: { type: 'string', required: true, enum: ['on', 'off'] },
        },
      },
      deviations: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            dimension: { type: 'string', required: true },
            from: { type: 'string', required: true },
            to: { type: 'string', required: true },
            why: { type: 'string', required: true },
            authority: { type: 'string', required: true, enum: [...DEVIATION_AUTHORITIES] },
          },
        },
      },
    },
    output: {
      schema: PROTOCOL_COMMIT_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已提交 ${value.path}（v${value.version}, status=${value.status}${value.archivedSnapshot === undefined ? '' : `, archived=${value.archivedSnapshot}`}, questionSynced=${String(value.questionSynced)}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<ProtocolCommitOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'protocol_commit')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const protocolRel = `${bundleRelPrefix}protocol.json`
        const existingRaw = readSafeExistingText(cwd, protocolRel)
        let existing: Record<string, unknown> | null = null
        if (existingRaw !== null) {
          const parsedExisting = parseStrictJson(existingRaw)
          if (!parsedExisting.ok) {
            throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 无法严格解析：${parsedExisting.detail}`)
          }
          const rec = asRecord(parsedExisting.value)
          if (rec === null) throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 不是 JSON 对象`)
          existing = rec
        }

        const bandSpec = bandOf(args.effort.band)
        if (bandSpec === undefined) {
          throw new Error(`[RT_INVALID_BAND] 未知 effort.band：${args.effort.band}`)
        }

        let libraryName: string | null = null
        let librarySha256: string | null = null
        let resolvedFields: Record<(typeof PROTOCOL_METHOD_FIELD_KEYS)[number], string>
        if (args.method.kind === 'library') {
          const candidateName = (args.method.library_name?.trim() || args.method.id.trim())
          if (candidateName === '') {
            throw new Error('[RT_LIBRARY_ENTRY_NOT_FOUND] method.kind=library 必须提供 library_name 或 method.id')
          }
          const libText = readLibraryFile(cwd)
          const entry = foldLibrary(libText).find(item => item.name === candidateName)
          if (entry === undefined) {
            throw new Error(`[RT_LIBRARY_ENTRY_NOT_FOUND] 工作区 method-library.md 中找不到条目「${candidateName}」`)
          }
          const libFields = normalizeMethodFields(entry.sections)
          if (libFields === null) {
            throw new Error(`[RT_LIBRARY_FIELDS_INCOMPLETE] 方法库条目「${candidateName}」四字段不完整`)
          }
          libraryName = candidateName
          librarySha256 = createHash('sha256').update(canonicalJsonString(libFields), 'utf8').digest('hex')
          if (args.method.fields !== undefined) {
            const passedFields = normalizeMethodFields(args.method.fields)
            if (passedFields === null || canonicalJsonString(passedFields) !== canonicalJsonString(libFields)) {
              throw new Error(`[RT_LIBRARY_FIELDS_MISMATCH] 传入 method.fields 与工作区方法库条目「${candidateName}」不一致`)
            }
          }
          resolvedFields = libFields
        } else {
          const passedFields = normalizeMethodFields(args.method.fields)
          if (passedFields === null) {
            throw new Error('[RT_INVALID_METHOD_FIELDS] preset/custom 方法必须提供非空四字段（source/verify/report/limit）')
          }
          resolvedFields = passedFields
        }

        const existingVersion = existing !== null && typeof existing.version === 'number' && Number.isSafeInteger(existing.version) && existing.version >= 1
          ? existing.version
          : null
        const bumpVersion = args.bump_version === true
        const willArchive = bumpVersion && existing !== null
        if (bumpVersion && existing !== null && existingVersion === null) {
          throw new Error(`[RT_PROTOCOL_CORRUPT] 现有 ${protocolRel} 缺有效正整数 version，无法归档升版`)
        }
        const version = existing === null
          ? 1
          : willArchive
            ? (existingVersion ?? 1) + 1
            : (existingVersion ?? 1)
        const archivedSnapshot = willArchive ? `${bundleRelPrefix}protocol/v${existingVersion ?? 1}.json` : undefined
        if (archivedSnapshot !== undefined) {
          if (existsSync(safeWorkspaceFilePath(cwd, archivedSnapshot, { createDir: false }))) {
            throw new Error(`[RT_SNAPSHOT_EXISTS] ${archivedSnapshot} 已存在，禁止覆写历史协议快照`)
          }
        }

        const nowIso = new Date().toISOString()
        const existingCreated = typeof existing?.created === 'string' && existing.created.trim() !== '' ? existing.created : nowIso
        const existingApprovedAt = typeof existing?.approved_at === 'string' && existing.approved_at.trim() !== ''
          ? existing.approved_at
          : null
        const approvedAt = args.status === 'draft'
          ? null
          : (willArchive ? nowIso : (existingApprovedAt ?? nowIso))
        const approvalBasis = args.status === 'draft'
          ? null
          : (args.approval_basis ?? null)

        const normalizedAdjustments: ProtocolProjectionAdjustment[] = []
        for (const item of args.method.adjustments ?? []) {
          if (typeof item === 'string') {
            const trimmed = item.trim()
            if (trimmed !== '') normalizedAdjustments.push(trimmed)
            continue
          }
          const what = item.what.trim()
          if (what === '') continue
          const owner = item.owner?.trim()
          const role = item.role?.trim()
          const lens = item.lens?.trim()
          normalizedAdjustments.push({
            what,
            ...(owner ? { owner } : {}),
            ...(role ? { role } : {}),
            ...(lens ? { lens } : {}),
          })
        }

        const methodObj = {
          id: args.method.id.trim(),
          kind: args.method.kind,
          library_name: libraryName,
          library_fields_sha256: librarySha256,
          fields: resolvedFields,
          adjustments: normalizedAdjustments,
        }
        const sourceScopeObj = {
          families: args.source_scope.families.map(item => item.trim()).filter(Boolean),
          domains: (args.source_scope.domains ?? []).map(item => item.trim()).filter(Boolean),
          exclude_domains: (args.source_scope.exclude_domains ?? []).map(item => item.trim()).filter(Boolean),
          recency: args.source_scope.recency === undefined || args.source_scope.recency.trim() === ''
            ? null
            : args.source_scope.recency.trim(),
          language: args.source_scope.language.map(item => item.trim()).filter(Boolean),
          authority: args.source_scope.authority,
        }
        const effortObj = {
          band: args.effort.band,
          band_v: bandSpec.band_v,
          nodes_max: args.effort.nodes_max ?? bandSpec.nodes_max,
          cells_max: args.effort.cells_max ?? bandSpec.cells_max,
          waves_max: args.effort.waves_max ?? bandSpec.waves_max,
          allowed_depths: args.effort.allowed_depths === undefined
            ? [...bandSpec.allowed_depths]
            : args.effort.allowed_depths.map(item => item.trim()).filter(Boolean),
        }
        const outputObj = {
          shape: args.output.shape,
          sections: args.output.sections.map(item => item.trim()).filter(Boolean),
          length: args.output.length ?? null,
          format: args.output.format ?? 'md',
          audience: args.output.audience.trim(),
        }
        const payload = {
          schema: PROTOCOL_SCHEMA,
          version,
          status: args.status,
          created: existingCreated,
          approved_at: approvedAt,
          approval_basis: approvalBasis,
          method: methodObj,
          source_scope: sourceScopeObj,
          effort: effortObj,
          output: outputObj,
          gates: { ...args.gates },
          deviations: (args.deviations ?? []).map(item => ({
            dimension: item.dimension.trim(),
            from: item.from.trim(),
            to: item.to.trim(),
            why: item.why.trim(),
            authority: item.authority,
          })),
        }

        if (existing !== null && existing.status === 'superseded' && !willArchive) {
          throw new Error(
            `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 superseded 状态，不可原地覆写；请传 bump_version: true 升版`,
          )
        }
        if (existing !== null && existing.status === 'approved' && !willArchive) {
          if (args.status !== 'approved') {
            throw new Error(
              `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，不可原地回退为 ${args.status}；请传 bump_version: true 升版`,
            )
          }
          if (approvalBasis !== existing.approval_basis) {
            throw new Error(
              `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，不可原地篡改 approval_basis；请传 bump_version: true 升版`,
            )
          }
          if (canonicalJsonString(designBodyOf(existing)) !== canonicalJsonString(designBodyOf(payload))) {
            throw new Error(
              `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态；修改设计正文必须传 bump_version: true 归档旧快照`,
            )
          }
          const existingDeviations: readonly unknown[] = Array.isArray(existing.deviations) ? existing.deviations : []
          const nextDeviations: readonly unknown[] = Array.isArray(payload.deviations) ? payload.deviations : []
          const prefixPreserved = nextDeviations.length >= existingDeviations.length
            && existingDeviations.every((entry, idx) => canonicalJsonString(entry) === canonicalJsonString(nextDeviations[idx]))
          if (!prefixPreserved) {
            throw new Error(
              `[RT_PROTOCOL_IMMUTABLE] 现有 v${existingVersion ?? 1} 已处于 approved 状态，deviations 只允许追加，不得删改既有记录`,
            )
          }
        }

        const rawDecisionNote = args.decision_note?.trim() ?? ''
        if (rawDecisionNote !== '' && DECISION_NOTE_ABS_PATH_RE.test(rawDecisionNote)) {
          throw new Error('[RT_PROTOCOL_INVALID] decision_note 不得包含本机绝对路径或跨 bundle ../drt_ 引用')
        }

        const qRel = `${bundleRelPrefix}question.md`
        const qText = readSafeExistingText(cwd, qRel)
        const runKind = qText === null ? '' : (runTypeFromQuestionText(qText) ?? '')
        const findings = validateProtocol(payload, runKind)
        const reds = findings.filter(f => f.level === 'red')
        if (reds.length > 0) {
          throw new Error(`[RT_PROTOCOL_INVALID] ${reds.map(f => f.message).join('；')}`)
        }
        if (
          args.status === 'approved'
          && args.gates.hitl1 !== 'none'
          && rawDecisionNote === ''
          && (qText === null || decisionsProtocolVersionOf(qText) !== version)
        ) {
          throw new Error(
            `[RT_PROTOCOL_MISSING_DECISION] approved 协议须提供 decision_note（或在 question.md §Decisions 预先记录 protocol: v${version}）`,
          )
        }

        const nextQuestion = qText === null
          ? null
          : syncQuestionProtocolSection(
            qText,
            formatProtocolProjectionSection(payload),
            args.status === 'approved' && args.gates.hitl1 !== 'none' && rawDecisionNote !== ''
              ? formatDecisionBulletForProtocol(rawDecisionNote, version)
              : null,
          )
        const questionSynced = qText !== null

        let wroteSnapshot = false
        let wroteProtocol = false
        let wroteQuestion = false
        try {
          if (archivedSnapshot !== undefined && existingRaw !== null) {
            ensureSafeBundleSubdir(cwd, bundleAbs, 'protocol', 'RT_INVALID_PROTOCOL_DIR', true)
            writeWorkspaceFileAtomic(cwd, archivedSnapshot, existingRaw, { createDir: false })
            wroteSnapshot = true
          }
          writeWorkspaceFileAtomic(cwd, protocolRel, `${JSON.stringify(payload, null, 2)}\n`, { createDir: false })
          wroteProtocol = true
          if (nextQuestion !== null && nextQuestion !== qText) {
            writeWorkspaceFileAtomic(cwd, qRel, nextQuestion, { createDir: false })
            wroteQuestion = true
          }
        } catch (writeError) {
          const rollbackAttempt = (label: string, fn: () => void): void => {
            try {
              fn()
            } catch (rbErr) {
              logHostTool(ctx, 'research-tools', 'warn', `event=protocol_rollback_error step=${label} reason=${formatToolErrorReason(rbErr, 120)}`)
            }
          }
          if (wroteQuestion && qText !== null) {
            rollbackAttempt('question', () => { writeWorkspaceFileAtomic(cwd, qRel, qText, { createDir: false }) })
          }
          if (wroteProtocol) {
            rollbackAttempt('protocol', () => {
              if (existingRaw !== null) {
                writeWorkspaceFileAtomic(cwd, protocolRel, existingRaw, { createDir: false })
              } else {
                rmSync(safeWorkspaceFilePath(cwd, protocolRel, { createDir: false }), { force: true })
              }
            })
          }
          if (wroteSnapshot && archivedSnapshot !== undefined) {
            rollbackAttempt('snapshot', () => {
              rmSync(safeWorkspaceFilePath(cwd, archivedSnapshot, { createDir: false }), { force: true })
            })
          }
          throw writeError
        }

        logHostTool(
          ctx,
          'research-tools',
          'info',
          `event=protocol_commit_ok bundle=${bundleLabel} version=${version} status=${args.status} questionSynced=${String(questionSynced)}`,
        )
        return Promise.resolve({
          bundle: bundleLabel,
          version,
          status: args.status,
          path: protocolRel,
          ...(archivedSnapshot === undefined ? {} : { archivedSnapshot }),
          questionSynced,
          ...(librarySha256 === null ? {} : { librarySha256 }),
        })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=protocol_commit_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Commit research protocol', kind: 'other' }),
  }))
}
