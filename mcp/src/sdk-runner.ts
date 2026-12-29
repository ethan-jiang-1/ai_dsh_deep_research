/**
 * sdk-runner.ts — `runtime/` 深模块顶层兼容门面（保留 `mcp/package.json#exports["./sdk-runner"]` 契约）。
 */
export {
  SdkResearchRunner,
  harvestWorkspaceReport,
  hasUnfrozenNewerReadinessPass,
  normalizeQuestionItems,
  type SdkResearchRunnerOptions,
} from './runtime/index.ts'
