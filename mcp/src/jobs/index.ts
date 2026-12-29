/**
 * jobs/index.ts — MCP 任务生命周期深模块公开入口（持久化、指纹、文案格式化、队列调度与事件驱动等待）。
 */
export {
  ResearchServiceError,
  formatCallerAnswerPrompt,
  formatInitialPrompt,
  isActiveOrSuspended,
  isTerminalStatus,
  nextActionForStatus,
  statusViewSignature,
  validateReplyQuestionInput,
} from './internal/answer-format.ts'
export {
  computeRequestFingerprint,
  legacyRequestFingerprint,
  mergeHitlLog,
  requestFingerprintMatches,
  sanitizeHostPaths,
  verifiedOf,
} from './internal/job-fingerprint.ts'
export {
  JOB_ID_RE,
  isContainedPath,
  parsePersistedJobRecord,
} from './internal/job-persistence.ts'
export { JobQueueScheduler, type QueuedJobTask } from './internal/queue-scheduler.ts'
export { StatusWaiterHub } from './internal/status-waiter.ts'
