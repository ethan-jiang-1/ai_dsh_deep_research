/**
 * bundle/index.ts — MCP 产物读取、零影子 Critic 裁决投影与 Markdown 分层分页深模块公开入口。
 */
export {
  ArtifactReadError,
  MAX_ARTIFACT_READ_BYTES,
  MAX_BUNDLE_FILE_BYTES,
  evidenceIdOf,
  listEvidenceFilenames,
  normalizeEvidenceFilename,
  normalizeEvidenceFilenameExact,
  readBundleFileSafe,
  resolveBundleDir,
} from './internal/artifact-reader.ts'
export {
  inspectBundleState,
  type BundleInspection,
} from './internal/bundle-inspector.ts'
export {
  PARTIAL_UNVERIFIED_BANNER,
  extractMarkdownOutline,
  extractMarkdownSection,
  nextCallArgs,
  paginateArtifactText,
  withPartialUnverifiedBanner,
  type ContinuationCall,
} from './internal/markdown-slice.ts'
