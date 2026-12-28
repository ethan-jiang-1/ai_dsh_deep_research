/**
 * run-delivery.ts —— 终稿版本词法、交付回执解码、呈现地址与查看目标的公开入口（shared 面）。
 *
 * 收口 `internal/final-target.ts`；外部模块与测试严禁直插私有 `internal/` 子目录
 *（由入口边界守卫把守）。
 */
export * from './internal/final-target.ts'
