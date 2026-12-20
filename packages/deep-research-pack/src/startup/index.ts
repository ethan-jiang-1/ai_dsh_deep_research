/**
 * startup — 产品的 Host 启动行（D40）：读产品设置/环境 → 登记工作区 → best-effort 建 Lead 会话。
 *
 * 为什么需要：纯 `dsh --profile deep-research` 没有 launcher 传参，产品必须自己知道工作区。
 * 读取顺序 = `DEEP_RESEARCH_WORKSPACE`（本次覆盖）→ `$DSH_HOME/deep-research/settings.json`；
 * 都没有时不登记、不建会话，首屏 onboarding 负责询问（client 行）。
 *
 * 约束：只调 DSH 的 `workspaceRegistry`（必选）与 `sessionController`（可选，web-app 提供）；
 * 不写 patch/storage domain、不新增 session event、不写浏览器存储。失败只 log，不阻断启动。
 */
import type { Context } from '@deepseek-ai/cordis'
import { runStartup } from './boot.ts'

/** Cordis 插件名。 */
export const name = 'deep-research-startup'

/** 依赖：工作区登记 + sessionController（启动行要建 Lead 会话；不再在 apply 时用同步 ctx.get 赌它已就绪，
 * BUG-881：Web 组合里 sessionController 晚于本行挂载时，旧写法会永远错过创建）。 */
export const inject: readonly string[] = ['workspaceRegistry', 'sessionController']

/**
 * 启动行 body。
 * @param ctx - Host context。
 */
export function apply(ctx: Context): void {
  // 注册是 effect：HMR/dispose 时取消在途的登记/建会话，避免重复 apply 多开一条 Lead 会话。
  ctx.effect(() => {
    const controller = new AbortController()
    void runStartup(ctx, controller.signal)
    return () => { controller.abort() }
  }, 'deep-research-startup: product host startup')
}
