/**
 * sdk-client.ts — `runtime/` 深模块顶层兼容门面。
 */
export {
  SdkJsonRpcClient,
  buildScrubbedChildEnv,
  isProcessAlive,
  type SdkNotification,
  type SpawnSdkClientOptions,
} from './runtime/index.ts'
