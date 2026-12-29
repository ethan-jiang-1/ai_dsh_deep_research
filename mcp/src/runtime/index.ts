/**
 * runtime/index.ts — MCP 运行时深模块公开入口（原子落盘、profile 自举、SDK JSON-RPC 客户端与执行器）。
 */
export {
  atomicWriteFile,
  atomicWriteJson,
  errnoCodeOf,
} from './internal/atomic-fs.ts'
export {
  ensureSdkProfile,
  resolveInstalledPackDir,
  tarballEntryProblem,
  type BootstrapSdkProfileOptions,
  type BootstrappedSdkProfile,
} from './internal/bootstrap.ts'
export {
  SdkJsonRpcClient,
  buildScrubbedChildEnv,
  isProcessAlive,
  type SdkNotification,
  type SpawnSdkClientOptions,
} from './internal/sdk-client.ts'
export {
  SdkResearchRunner,
  harvestWorkspaceReport,
  hasUnfrozenNewerReadinessPass,
  normalizeQuestionItems,
  type SdkResearchRunnerOptions,
} from './internal/sdk-runner.ts'
