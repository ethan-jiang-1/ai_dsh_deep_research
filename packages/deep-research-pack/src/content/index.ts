/**
 * content — 产品内容注入行（D40）：把包内的研究手册以 runtime context 注入每个 agent。
 *
 * 为什么不是工作区 `AGENTS.md`：`agent-instructions` 只从会话 cwd 链发现候选**文件名**，
 * 不能指定包内绝对路径（vendor 过滤 `/`、`\`、`.`、`..`）。`systemPrompt.context` 是 DSH 的
 * 正式 seam：带 order、可插值、成为 durable 的 user-role 快照，模型可见且可重建。
 *
 * 手册里的 `{{research_pack_root}}` 由本行注册的变量解析，避免写死本机安装路径。
 * 边界：只读包内文本；不写文件、不新增会话事件、不声明 storage domain。
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'

/** Cordis 插件名。 */
export const name = 'deep-research-content'

/** systemPrompt 由 web-app 组合提供；本行只贡献一段 runtime context 与一个变量。 */
export const inject: readonly string[] = ['systemPrompt']

/** 安装副本根：构建产物在 `lib/content.js`，向上一级即包根。 */
const PACK_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** 手册路径：构建产物在包根的 `lib/` 下；从源码运行（tsx 直跑）时向上一级。 */
function manualPathOf(packRoot: string): string {
  const built = join(packRoot, 'content', 'manual.md')
  return existsSync(built) ? built : join(packRoot, '..', 'content', 'manual.md')
}

/** 结构类型：避免把 @deepseek-ai/dsh-system-prompt 拉成运行时 import。 */
interface SystemPromptLike {
  variable(name: string, provider: () => string): unknown
  context(input: {
    name: string
    order: number
    interpolate?: boolean
    text: string | ((context: unknown) => string)
  }): (() => void) | undefined
}

interface AgentLike {
  readonly ctx?: Context
  readonly session?: {
    readonly header?: { readonly agentPreset?: string }
  }
}

interface AgentPresetsLike {
  composedPreset?(ctx: Context): string | undefined
  presetForSession?(session: unknown): string | null
}

/** 不做研究、不读 run bundle 的角色无需注入 17 KB 研究手册。 */
const MANUAL_EXCLUDED_PRESETS: ReadonlySet<string> = new Set(['method-editor'])

/** 一次性执行 worker（不立项、不 HITL、不交付、不做跨轮恢复）只注入共享文件/证据/owner 核，省去 Lead 专有段。 */
const WORKER_SCOPED_PRESETS: ReadonlySet<string> = new Set(['research-worker', 'research-wave'])

const WORKER_OMITTED_MANUAL_HEADINGS: readonly string[] = [
  '状态头、读序与恢复',
  '交付与审查终局',
  '交付物三态',
  '交互纪律',
  '完成判据',
]

/** 判断某 preset 是否需要注入研究手册（未知/缺失 preset 保持向后兼容默认注入）。 */
export function shouldInjectManual(preset: string | null | undefined): boolean {
  if (typeof preset !== 'string' || preset.trim() === '') return true
  return !MANUAL_EXCLUDED_PRESETS.has(preset.trim())
}

/**
 * 按 preset 裁切静态手册文本（单 preset 内全程常量，不破坏 KV cache）：
 *   - `method-editor` → 空串；
 *   - `research-worker` / `research-wave` → 仅保留跨角色共享铁律、目录、来源证明、owner、lens 与证据卡契约；
 *   - 研究角色（lead/scout/analyst/critic）与未知 preset → 完整手册。
 */
export function manualTextForPreset(manual: string, preset: string | null | undefined): string {
  if (!shouldInjectManual(preset)) return ''
  const normalized = typeof preset === 'string' ? preset.trim() : ''
  if (!WORKER_SCOPED_PRESETS.has(normalized)) return manual
  const sections = manual.split(/(?=^## )/m)
  const kept = sections.filter(
    (section, index) => index === 0 || !WORKER_OMITTED_MANUAL_HEADINGS.some((heading) => section.startsWith(`## ${heading}`)),
  )
  return `${kept.join('').trimEnd()}\n`
}

function resolveAssemblyPreset(ctx: Context, assembleContext: unknown): string | undefined {
  const agent = (assembleContext as { agent?: AgentLike } | undefined)?.agent
  if (agent === undefined) return undefined
  const get = (ctx as unknown as { get?(name: string): unknown }).get
  const presets = typeof get === 'function' ? (get.call(ctx, 'agentPresets') as AgentPresetsLike | undefined) : undefined
  const fromComposed = agent.ctx !== undefined ? presets?.composedPreset?.(agent.ctx) : undefined
  if (typeof fromComposed === 'string' && fromComposed !== '') return fromComposed
  const fromSession = agent.session !== undefined ? presets?.presetForSession?.(agent.session) : undefined
  if (typeof fromSession === 'string' && fromSession !== '') return fromSession
  return agent.session?.header?.agentPreset
}

/** 嵌套沙箱的运行时提示（BUG-349）：脚本层不可用时明确告诉模型不要承诺 workflow 扇出。 */
function capabilityNote(): string {
  if (process.env.DSH_SANDBOX_UNAVAILABLE !== '1') return ''
  return '\n\n## 运行环境能力\n\n- 脚本层沙箱不可用（嵌套沙箱）：不要声明或承诺 workflow 的脚本层扇出；改走对话层 subagent，并在 plan/waves 显式记 `sandbox-unavailable`。\n'
}

/**
 * 注册 `research_pack_root` 变量与研究手册 runtime context。
 *
 * `input` 是测试注入位（packRoot / manual 文本）——模块加载不读盘，apply 才读；
 * 直跑源码时 packRoot 是 `源码半`，`manualPathOf` 会回退到上一级。
 * @param ctx - Host context。
 * @param input - 可选的根与手册文本（缺省读包内 `content/manual.md`）。
 */
export function apply(ctx: Context, input: { packRoot?: string; manual?: string } = {}): void {
  const packRoot = input.packRoot ?? PACK_ROOT
  const manual = (input.manual ?? readFileSync(manualPathOf(packRoot), 'utf8')) + capabilityNote()
  const systemPrompt = (ctx as unknown as { systemPrompt?: SystemPromptLike }).systemPrompt
  if (systemPrompt === undefined) {
    ctx.logger.warn('deep-research: systemPrompt 不在组合中；跳过研究手册注入')
    return
  }
  // registrations are effects（vendor 根 AGENTS Conventions）：注册挂进 ctx.effect，
  // fiber 回收/HMR 重放时随作用域撤销；否则重复 apply 会重复注入同一段 runtime context
  //（2026-11-03 审计 D7-3）。
  ctx.effect(() => {
    // 两个注册都返回 effect disposer（vendor system-prompt API 合同）；都要接住，否则
    // HMR/重放时变量留在服务作用域、重名注册会抛（2026-11-03 审计 D7）。
    const disposeVariable = systemPrompt.variable('research_pack_root', () => packRoot)
    const disposeContext = systemPrompt.context({
      name: 'research:manual',
      // 外部贡献用固定数值；getContextOrder 只接受 first-party 名单。
      order: 205,
      interpolate: true,
      text: (assembleContext) => manualTextForPreset(manual, resolveAssemblyPreset(ctx, assembleContext)),
    })
    return () => {
      if (typeof disposeContext === 'function') disposeContext()
      if (typeof disposeVariable === 'function') disposeVariable()
    }
  }, 'deep-research: research manual context')
}
