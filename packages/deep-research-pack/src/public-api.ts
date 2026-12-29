/**
 * public-api.ts — 测试可穿过的公开 Seam 聚合面。
 *
 * 只 re-export 现有公开模块；不承载新逻辑。让测试能穿过稳定入口而非逐文件直插内部实现
 * （RS2 公开 Seam 即测试面）。
 */
export * from './client/locales.ts'
export * from './client/contract/keys.ts'
export * from './client/contract/status-types.ts'
export * from './client/contract/session-follow.ts'
export * from './lib/shared/i18n.ts'
export * from './lib/review/review-readiness.ts'
export * from './lib/method-library/library-fold.ts'
