/**
 * doctor/diagnostics.ts — 仓内零子进程诊断与路径纯判据入口（不入 `package.json#exports`）。
 *
 * 供启动设置与诊断回归统一穿过 doctor 公开入口，
 * 不直插内部实现，也不引入 CLI 的子进程闭包。
 */
export {
  CREDENTIALS_FILENAME,
  credentialStatus,
  type CredentialStatusOptions,
  type CredentialStatusResult,
} from './internal/credentials-status.ts'
export {
  doctorWorkspaceVerdict,
  evaluateDumpConfig,
  evaluateSettingsJson,
  expectedPackRowsOf,
  missingInstalledFiles,
  requiredInstalledFilesOf,
  type DoctorWorkspaceVerdict,
  type DumpConfigVerdict,
  type SettingsVerdict,
} from './internal/doctor-core.ts'
export {
  expandHomePath,
  resolveDshHome,
  resolvePathInput,
} from './dsh-home.ts'
export {
  DSH_APP_PACKAGE,
  findAnchorFromExecutable,
  findDshExecutable,
  findDshExecutableForAnchor,
  inferInstallAnchor,
  readAnchorVersion,
  resolveRowPeers,
  type InstallAnchor,
} from './internal/install-anchor.ts'
export {
  PACK_NAME,
  WEB_APP_BUNDLE,
  checkEngines,
  checkNodeEngine,
  hasPackInstall,
  installedPackVersion,
  packInstallPath,
  packManifest,
  profileBundles,
  profileDirectory,
  readJsonRecord,
  readProfileManifest,
  validateProfileName,
  type EngineCheckResult,
  type PackManifestSummary,
} from './internal/profile-read.ts'
export {
  LEGACY_TEAM_LAYER,
  installedLegacyTeamVersion,
} from './internal/team-layer.ts'
