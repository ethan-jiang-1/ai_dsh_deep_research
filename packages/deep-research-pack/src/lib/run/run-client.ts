/**
 * run-client.ts —— 客户端观察面绑定、可信政策、终稿可用性探测、步骤与版本折算的公开入口（client 面）。
 *
 * 收口 `internal/binding-trust.ts`、`internal/bundle-bind.ts`、`internal/final-availability.ts`、
 * `internal/run-fold.ts` 与 `internal/run-version.ts`；外部模块与测试严禁直插私有 `internal/` 子目录
 *（由入口边界守卫把守）。
 */
export * from './internal/binding-trust.ts'
export * from './internal/bundle-bind.ts'
export * from './internal/final-availability.ts'
export * from './internal/run-fold.ts'
export * from './internal/run-version.ts'
