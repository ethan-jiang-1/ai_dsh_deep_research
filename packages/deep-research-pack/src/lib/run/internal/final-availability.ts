/**
 * final-availability.ts —— 「记录里的那份终稿，现在还能不能在宿主文件面上读到」的纯判定。
 *
 * 为什么需要它：`deliverables/presented` 是 DSH 的**历史声明**——`present` 在那一刻让宿主
 * 验过文件在场（`tool-present` 先 stat 后 append），它从不承诺「文件以后还在」。驾驶舱把这条
 * 历史声明当成此刻的承诺（绿点「报告已就绪」+「研究报告」书架 + 直达终稿），于是 bundle 被删
 * 或移走后观察面继续撒谎（BUG-772；同机制第 3 次，前两次 = BUG-582/BUG-600 的回执假绿）。
 *
 * 本模块只回答一个问题，答案必须是三值，缺一不可：
 *   · `available` —— 按记录的终稿路径能在宿主文件面上定位到 bundle 且那份文件在盘；
 *   · `missing`   —— 宿主明确回答「没有」（`workspace-file/not-found`）；
 *   · `unknown`   —— 读不到答案（通道/权限/超时/非法路径）。**降级绝不冒充 `missing`**：
 *                    一次网络抖动不该把一份好报告从书架上摘下来。
 *
 * 边界纪律（与 run-context / D28 同源）：位置规则、桶序（根 → archive → `_abandoned`）、
 * missing 与 unreadable 的区分全部复用 `openRun` + `finalReadPlan`；本模块**不复制第二份路径
 * 语义**，也不做任何写操作。I/O 由注入的 `RunSource` 提供：当前唯一适配器 = 浏览器
 * `remote.workspaceFiles`（宿主 `ctx.workspaceFiles` 的 DSH 原生面，不新造路由）；将来若宿主侧
 * 也要判可用性，接同一个 `RunSource` 接口即可，不得另写一份路径语义。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { finalReadPlan } from './final-target.ts'
import { openRun, type RunSource } from './run-context.ts'

/** 终稿可用性的三种落定答案（`unknown` 不是缺失，是「没读到答案」）。 */
export type FinalAvailability = 'available' | 'missing' | 'unknown'

/** 消费面的读值：未探测/过期待探 = `pending`（保持现状，不新增假绿也不误报缺失）。 */
export type FinalAvailabilityProbe = 'pending' | FinalAvailability

/** 一次探测的结论；`detail` 只用于日志与排障，不进入任何用户可见文案的分支。 */
export interface FinalAvailabilityAnswer {
  readonly state: FinalAvailability
  readonly detail?: string
}

/** 事实的键：一个会话的一条交付路径就是一条可独立探测的事实。 */
export function finalAvailabilityKeyOf(sessionId: SessionId | string, deliveredPath: string): string {
  return `${sessionId}\u0000${deliveredPath}`
}

/** 会话 → 读面（浏览器 = `browserRunSource(workspaceFiles, sessionId)`；测试可传假件）。 */
export type RunSourceProvider = (sessionId: SessionId) => RunSource

/**
 * 探测一条交付路径此刻的可用性。
 *
 * 判据顺序（任一步 `unreadable` 都只降级成 `unknown`）：
 *   ① 路径不是 run bundle 终稿族 → `unknown`（本模块不判断非终稿路径，也不许据它说缺失）；
 *   ② `openRun` 按 D28 位置规则定位 bundle：三处皆无 → `missing`；读面失败 → `unknown`；
 *   ③ 记录的终稿文件在定位到的 bundle 内 stat：在盘 → `available`；not-found → `missing`。
 *
 * @param source - 该会话的读面。
 * @param deliveredPath - 交付声明里的规范相对路径（`drt_x/final/v1.md` / `archive/drt_x/...`）。
 * @param opts - 取消信号（页面卸载/会话切换）。
 * @returns 三值答案，永不 throw（读面抛错也归 `unknown`）。
 */
export async function probeFinalAvailability(
  source: RunSource,
  deliveredPath: string,
  opts?: { readonly signal?: AbortSignal },
): Promise<FinalAvailabilityAnswer> {
  const plan = finalReadPlan(deliveredPath)
  if (plan === null) return { state: 'unknown', detail: `not a run-bundle final path: ${deliveredPath}` }
  try {
    const opened = await openRun(source, deliveredPath, opts)
    if (!opened.ok) {
      return opened.reason === 'missing'
        ? { state: 'missing', detail: opened.detail ?? 'run bundle not found' }
        : { state: 'unknown', detail: opened.detail ?? opened.reason }
    }
    // 记录点名的目标优先：悬空声明不得借同 bundle 的其它终稿文件冒充可用（BUG-600/424 同判据）。
    const target = await opened.value.version(plan.target, opts)
    if (target.ok) return { state: 'available' }
    return target.reason === 'missing'
      ? { state: 'missing', detail: target.detail ?? `${plan.target} not found` }
      : { state: 'unknown', detail: target.detail ?? target.reason }
  } catch (cause) {
    return { state: 'unknown', detail: String(cause) }
  }
}
