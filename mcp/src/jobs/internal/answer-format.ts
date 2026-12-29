/**
 * answer-format.ts — 任务提示格式化、答题校验、状态转换辅助与服务级错误（`mcp/src/` 私有子模块）。
 */
import type {
  AnswerInput,
  ClaimsSummary,
  InquireInput,
  JobProgressView,
  JobRecord,
  JobStatus,
  PendingQuestion,
  QuestionItem,
  ReadinessDetails,
} from '../../types.ts'

/** 服务级错误（携带机器可读错误码）。 */
export class ResearchServiceError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'ResearchServiceError'
    this.code = code
  }
}

export function formatInitialPrompt(input: InquireInput): string {
  const lines = [`研究主题：${input.topic}`]
  if (typeof input.context === 'string' && input.context.trim() !== '') {
    lines.push('', '补充背景：', input.context.trim())
  }
  const prefs = input.preferences
  if (prefs !== undefined) {
    const prefPairs = [
      prefs.method ? `方法偏好=${prefs.method}` : null,
      prefs.depth ? `深度=${prefs.depth}` : null,
      prefs.language ? `语言=${prefs.language}` : null,
      prefs.audience ? `受众=${prefs.audience}` : null,
    ].filter((x): x is string => x !== null)
    if (prefPairs.length > 0) {
      lines.push('', `调用方偏好：${prefPairs.join('；')}`)
    }
  }
  return lines.join('\n')
}

function answerItemHasContent(item: { readonly selected?: readonly string[]; readonly custom?: string }): boolean {
  const hasSelected = item.selected !== undefined && item.selected.some(label => label.trim() !== '')
  const hasCustom = typeof item.custom === 'string' && item.custom.trim() !== ''
  return hasSelected || hasCustom
}

function assertSelectedLabelsAllowed(question: QuestionItem, selected: readonly string[] | undefined): void {
  if (selected === undefined) return
  const nonEmpty = selected.map(s => s.trim()).filter(Boolean)
  if (question.multiSelect !== true && nonEmpty.length > 1) {
    throw new ResearchServiceError(
      'INVALID_ARGUMENT',
      `Question "${question.id}" is single-select (multiSelect=false); received ${nonEmpty.length} selections`,
    )
  }
  if (question.options === undefined || question.options.length === 0) return
  const allowed = new Set(question.options.map(option => option.label))
  for (const label of selected) {
    if (label.trim() === '') continue
    if (!allowed.has(label) && !allowed.has(label.trim())) {
      throw new ResearchServiceError(
        'INVALID_OPTION',
        `Selected label "${label}" is not an option of question "${question.id}" (allowed: ${[...allowed].join(', ')})`,
      )
    }
  }
}

export function validateReplyQuestionInput(
  pending: PendingQuestion,
  input: Extract<AnswerInput, { action: 'reply_question' }>,
): void {
  const questions = pending.questions
  const answers = input.answers

  if (answers !== undefined && answers.length > 0) {
    const questionById = new Map(questions.map(question => [question.id.trim(), question]))
    const seenIds = new Set<string>()
    for (const item of answers) {
      const id = item.id.trim()
      const question = questionById.get(id)
      if (question === undefined) {
        throw new ResearchServiceError(
          'UNKNOWN_QUESTION_ID',
          `answers[] contains unknown question id "${item.id}" (pending ids: ${questions.map(q => q.id).join(', ')})`,
        )
      }
      if (seenIds.has(id)) {
        throw new ResearchServiceError(
          'DUPLICATE_QUESTION_ID',
          `answers[] answers question id "${item.id}" more than once`,
        )
      }
      seenIds.add(id)
      if (!answerItemHasContent(item)) {
        throw new ResearchServiceError(
          'EMPTY_ANSWER',
          `answers[] entry for question id "${item.id}" is empty; provide selected options or custom text`,
        )
      }
      assertSelectedLabelsAllowed(question, item.selected)
    }
    const missingIds = questions.filter(question => !seenIds.has(question.id.trim())).map(question => question.id)
    if (missingIds.length > 0 || seenIds.size !== questions.length) {
      throw new ResearchServiceError(
        'INCOMPLETE_ANSWERS',
        `answers[] must cover every pending question exactly once; missing: ${missingIds.length > 0 ? missingIds.join(', ') : '(pending questions contain duplicate ids)'}`,
      )
    }
    return
  }

  const hasShorthandSelected = Array.isArray(input.selected)
    && input.selected.some(label => typeof label === 'string' && label.trim() !== '')
  const hasShorthandCustom = typeof input.custom === 'string' && input.custom.trim() !== ''
  if (hasShorthandSelected || hasShorthandCustom) {
    const onlyQuestion = questions[0]
    if (questions.length !== 1 || onlyQuestion === undefined) {
      throw new ResearchServiceError(
        'SHORTHAND_REQUIRES_SINGLE_QUESTION',
        `selected/custom shorthand requires exactly one pending sub-question (has ${questions.length}); pass answers[] with each QuestionItem.id instead`,
      )
    }
    assertSelectedLabelsAllowed(onlyQuestion, input.selected)
    return
  }

  throw new ResearchServiceError(
    'EMPTY_ANSWER',
    'reply_question requires non-empty answers[], selected options, or custom text',
  )
}

/** 将外部调用方回答渲染为回灌给 DSH Lead 的结构化提示。 */
export function formatCallerAnswerPrompt(pending: PendingQuestion, answer: Exclude<AnswerInput, { action: 'abort' }>): string {
  if (answer.action === 'use_recommended') {
    const summary = pending.recommendedAnswers
      .map(a => `${a.id}: ${a.selected.join(', ') || '(default)'}`)
      .join('; ')
    return `[外部调用方确认采用推荐项，questionId=${pending.questionId}] ${summary}\n请基于该确认继续推进研究。`
  }
  if (answer.answers !== undefined && answer.answers.length > 0) {
    const pendingIds = new Set(pending.questions.map(question => question.id.trim()))
    const answerIds = answer.answers.map(item => item.id.trim())
    const answerIdSet = new Set(answerIds)
    const fullyCovered = answerIds.length === pending.questions.length
      && answerIdSet.size === answerIds.length
      && pending.questions.every(question => answerIdSet.has(question.id.trim()))
      && answerIds.every(id => pendingIds.has(id))
    const lines = [fullyCovered
      ? `[外部调用方已按题号回答全部问题，questionId=${pending.questionId}]`
      : `[外部调用方已按题号回答以下问题（尚有问题未回答），questionId=${pending.questionId}]`]
    for (const item of answer.answers) {
      const sel = (item.selected ?? []).map(s => s.trim()).filter(Boolean).join(', ')
      const cust = typeof item.custom === 'string' ? item.custom.trim() : ''
      const detail = [sel ? `已选=${sel}` : null, cust ? `补充=${cust}` : null].filter(Boolean).join('；')
      lines.push(`- ${item.id}: ${detail}`)
    }
    lines.push('请基于以上结构化回答继续推进研究。')
    return lines.join('\n')
  }
  const selectedText = (answer.selected ?? []).join(', ')
  const customText = typeof answer.custom === 'string' ? answer.custom.trim() : ''
  const parts = [
    selectedText ? `已选=${selectedText}` : null,
    customText ? `补充说明=${customText}` : null,
  ].filter((x): x is string => x !== null)
  return `[外部调用方已回答问题，questionId=${pending.questionId}] ${parts.join('；')}\n请基于该回答继续推进研究。`
}

export function isTerminalStatus(status: JobStatus): boolean {
  return status === 'delivered' || status === 'partial_unverified' || status === 'failed' || status === 'aborted'
}

export function isActiveOrSuspended(status: JobStatus): boolean {
  return status === 'queued' || status === 'running' || status === 'suspended_waiting_caller'
}

/** 长轮询唤醒判据用的派生视图摘要（BUG-954：排除随时间漂移的 `elapsedSec`）。 */
export function statusViewSignature(view: {
  readonly status: JobStatus
  readonly progress: JobProgressView
  readonly reportReady: boolean
  readonly verified: boolean
  readonly readiness?: 'PASS' | 'FAIL' | 'UNKNOWN'
  readonly readinessDetails?: ReadinessDetails
  readonly claimsSummary?: ClaimsSummary
  readonly summary?: string
  readonly pendingQuestion?: PendingQuestion
  readonly error?: { readonly code: string; readonly message: string }
}): string {
  const { elapsedSec: _elapsedSec, ...stableProgress } = view.progress
  return JSON.stringify([
    view.status,
    stableProgress,
    view.reportReady,
    view.verified,
    view.readiness ?? null,
    view.readinessDetails ?? null,
    view.claimsSummary ?? null,
    view.summary ?? null,
    view.pendingQuestion?.questionId ?? null,
    view.error?.code ?? null,
  ])
}

export function nextActionForStatus(job: JobRecord): { readonly nextAction: string; readonly recommendedNextPollSec?: number } {
  if (job.status === 'queued') {
    return {
      recommendedNextPollSec: 15,
      nextAction: 'Job is queued. Call research_status(jobId, waitSeconds=20) to wait for progress; do not tight-loop.',
    }
  }
  if (job.status === 'running') {
    return {
      recommendedNextPollSec: 20,
      nextAction: 'Research is in progress. Call research_status(jobId, waitSeconds=20) to long-poll for stage transitions or completion; do not tight-loop.',
    }
  }
  if (job.status === 'suspended_waiting_caller') {
    const pq = job.pendingQuestion
    if (pq?.mustAskUser === true || (pq?.recommendedAnswers.length ?? 0) === 0) {
      return {
        nextAction: `Job paused on clarification question (${pq?.questionId ?? 'unknown'}). Do NOT guess or call use_recommended. If you already have explicit user/business context, call research_answer(action="reply_question", questionId, answers/selected/custom); otherwise ask the end user first.`,
      }
    }
    return {
      nextAction: `Job paused on structured HITL card (${pq?.questionId ?? 'unknown'}). Review pendingQuestion and call research_answer with action="reply_question" or action="use_recommended" (passing exact questionId).`,
    }
  }
  if (job.status === 'delivered') {
    return {
      nextAction: 'Research delivered. Call research_report(jobId, view="brief") first for executive summary, outline, and quality badge; pass view="full" or view="artifact" to drill down.',
    }
  }
  if (job.status === 'partial_unverified') {
    return {
      nextAction: 'Research ended as partial_unverified (Critic checks did NOT pass). Call research_report(jobId, view="brief") and inspect artifact="review" or "readiness"; clearly disclose unverified status to the end user.',
    }
  }
  if (job.status === 'aborted') {
    return {
      nextAction: 'Job was aborted. Start a new research_inquire call if investigation is still needed.',
    }
  }
  return {
    nextAction: `Job failed (${job.error?.code ?? 'UNKNOWN'}). Inspect error details before retrying with a new idempotencyKey.`,
  }
}
