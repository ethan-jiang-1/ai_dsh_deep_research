/**
 * session-start-ownership.ts —— 研究产品接管「裸 `startSession()`」（BUG-646）。
 *
 * 事故形态：Electron 桌面端 `shortcuts` 运行时 `native = true`，原生菜单/快捷键直接走
 * `ShortcutRegistry.invoke/dispatch`，**从不**经过 `observeFixedInput`；`ui-workspace` 的
 * `session.new` 命令于是直接调用 `uiWorkspace.startSession(undefined)`——无视侧栏选中的
 * 工作区、绕过 Hub 未保存草稿的离场守卫。
 *
 * 为什么在服务方法上接管（而不是注册同名命令）：vendor `Shortcuts.register` 对重复 id 直接
 * throw，且没有「替换 / 注销他人命令」的公开面（`registry` 是服务私有字段）。研究产品能合法
 * 拥有的唯一入口就是 `uiWorkspace.startSession` 本身——它正是那条命令的执行体。
 *
 * 契约：
 *   - **裸调用**（`workspaceId === undefined`）= 原生 `session.new` 的形态 → 交给研究侧
 *     （选中工作区 + 离场守卫 + 预置 Lead 预设）；
 *   - **显式 workspaceId**（本包 `chooseWorkspace` / 启动恢复 / 研究开跑）= 原样透传；
 *   - 返回 disposer，且只在方法仍是本适配器时还原（HMR / 重复装配不乱序）。
 */
export interface SessionStartTarget {
  startSession(workspaceId?: string, options?: unknown): void
}

const originalStartByTarget = new WeakMap<SessionStartTarget, SessionStartTarget['startSession']>()

/**
 * 安装「裸 startSession 归研究侧」接管。
 * @param uiWorkspace - `ui-workspace` 的服务实例（本包已依赖的公开服务）。
 * @param onBareStart - 原生 `session.new` 交给研究侧时执行的闭包（开研究 = 选中工作区 + 离场守卫）。
 * @returns 幂等 disposer：还原原始方法。
 */
export function installSessionNewOwnership(
  uiWorkspace: SessionStartTarget,
  onBareStart: () => void,
): () => void {
  // oxlint-disable-next-line typescript/unbound-method -- Captures original method reference to restore cleanly and rebind via .call.
  const original = uiWorkspace.startSession
  originalStartByTarget.set(uiWorkspace, original)
  let active = true
  let inBareStart = false
  function patched(this: SessionStartTarget, workspaceId?: string, startOptions?: unknown): void {
    if (active && workspaceId === undefined && !inBareStart) {
      inBareStart = true
      try {
        onBareStart()
      } finally {
        inBareStart = false
      }
      return
    }
    original.call(this, workspaceId, startOptions)
  }
  uiWorkspace.startSession = patched
  return () => {
    active = false
    if (uiWorkspace.startSession === patched) {
      uiWorkspace.startSession = original
      originalStartByTarget.delete(uiWorkspace)
    }
  }
}

/**
 * 直通调用未包装前的原始 `uiWorkspace.startSession`（BUG-664）。
 * 当 `startResearch` 的目标工作区解析为 `undefined` 时，直接落回宿主原始 `startSession`
 * （保留 `prompt` 等 options 且绝不再递归跳回 `onBareStart()`）。
 */
export function startSessionUnwrapped(
  uiWorkspace: SessionStartTarget,
  workspaceId?: string,
  startOptions?: unknown,
): void {
  // oxlint-disable-next-line typescript/unbound-method -- Captures method ref to rebind with uiWorkspace.
  const direct = originalStartByTarget.get(uiWorkspace) ?? uiWorkspace.startSession
  direct.call(uiWorkspace, workspaceId, startOptions)
}
