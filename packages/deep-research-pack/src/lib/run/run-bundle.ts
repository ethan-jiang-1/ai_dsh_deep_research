/**
 * run-bundle.ts —— run bundle 发现、读面、五态工件读取与正文谓词的公开入口（shared 面）。
 *
 * 将 `internal/run-context.ts`、`internal/artifact-read.ts` 与 `internal/artifact-content.ts`
 * 收口为单一公开入口；外部模块与测试严禁直插私有 `internal/` 子目录（由入口边界守卫把守）。
 */
export * from './internal/run-context.ts'
export * from './internal/artifact-read.ts'
export * from './internal/artifact-content.ts'
