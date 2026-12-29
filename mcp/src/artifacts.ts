/**
 * artifacts.ts — `bundle/` 深模块顶层兼容门面（保留既有导入面与外部测试路径）。
 */
export {
  ArtifactReadError,
  MAX_ARTIFACT_READ_BYTES,
  MAX_BUNDLE_FILE_BYTES,
  PARTIAL_UNVERIFIED_BANNER,
  evidenceIdOf,
  extractMarkdownOutline,
  extractMarkdownSection,
  inspectBundleState,
  listEvidenceFilenames,
  nextCallArgs,
  normalizeEvidenceFilename,
  normalizeEvidenceFilenameExact,
  paginateArtifactText,
  readBundleFileSafe,
  resolveBundleDir,
  withPartialUnverifiedBanner,
  type BundleInspection,
  type ContinuationCall,
} from './bundle/index.ts'
