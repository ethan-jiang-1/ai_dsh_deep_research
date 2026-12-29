/**
 * bootstrap.ts — `runtime/` 深模块顶层兼容门面（保留 `mcp/package.json#exports["./bootstrap"]` 契约）。
 */
export {
  ensureSdkProfile,
  resolveInstalledPackDir,
  tarballEntryProblem,
  type BootstrapSdkProfileOptions,
  type BootstrappedSdkProfile,
} from './runtime/index.ts'
