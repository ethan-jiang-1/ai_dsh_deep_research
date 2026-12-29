/**
 * fetch-fallback/policy.ts — 本地抓取 → DeepSeek Fetch API 回退的零 vendor 公开门面（D31）。
 *
 * 私有实现收敛在 `./internal/`（`rules.ts`、`credentials.ts`、`orchestrate.ts`）；
 * 包外 keyless 回归与宿主烟测统一经本入口消费，不直插 `./internal/`。
 */
export {
  NEVER_FALLBACK_ERROR_CODES,
  PROVIDER_ID,
  detectBlockedShell,
  errorCodeOf,
  fallbackForError,
  fallbackNotice,
  fallbackStatusMatches,
  fallbackUrlCheck,
  isFallbackSafePublicHost,
  isFallbackSafePublicIp,
  isFallbackSafePublicUrl,
  legBudget,
  remainingAfterLocal,
  softBlockedHtmlBody,
  softBlockedNotice,
  visibleTextOf,
  type BlockedShellDetection,
  type FallbackUrlCheck,
  type ShellOutcome,
} from './internal/rules.ts'

export {
  resolveCredential,
  resolveFetchEndpoint,
  type CredentialsSource,
} from './internal/credentials.ts'

export {
  describeFailure,
  fetchWithFallback,
  markRescued,
  sanitizeUrlForLog,
  withDeadline,
  type FallbackDeps,
  type FallbackLogger,
  type FallbackSettings,
  type FetchOutcome,
  type FetchRequest,
} from './internal/orchestrate.ts'
