// styles.ts — 驾驶舱注入的页面级样式（从 client/index.ts 拆出，2026-11-03 审计 P4）。
//
// 所有权标在 <html data-dsh-deep-research>：每段规则都以它为前缀（2026-11-03 G-12），
// 卸载时随 refcount 归零移除——此前是无标记的裸 <style>，跨插件归属不可见、卸载后残留
// 选择器仍在页面上生效。作用域仍是"整页匹配 vendor 稳定钩子 / 契约锚点"；fail-soft：vendor 删钩子时规则只是不再命中。
// 移除条件：vendor 卡头自带换行/最小宽后移除问卡补丁；上游 ui-conversation 暴露 conversation.hero.brand.name / headline 后移除 Hero 补丁。

import { RESEARCH_HERO_BRAND_MARK_SLOT, RESEARCH_HERO_OPTIONS_SLOT } from './keys.ts'

const MARKER = 'data-dsh-deep-research'
let installed = 0

function acquire(): void {
  if (installed === 0) document.documentElement.setAttribute(MARKER, '')
  installed += 1
}

function release(): void {
  installed = Math.max(0, installed - 1)
  if (installed === 0) document.documentElement.removeAttribute(MARKER)
}

function selectorOfRule(rule: string): string {
  const brace = rule.lastIndexOf('{')
  return brace === -1 ? rule : rule.slice(0, brace)
}

const QUESTION_CARD_NARROW_RULES = [
  `html[${MARKER}] [data-question-key] header{flex-wrap:wrap;row-gap:6px}`,
  `html[${MARKER}] [data-question-key] header>div:first-child{flex:1 1 14em}`,
] as const

const METHOD_COACH_PORTAL_RULES = [
  `html[${MARKER}] [data-method-coach-portal] [data-preview]{display:none !important}`,
  `html[${MARKER}] [data-method-coach-portal] [data-tool="skill"]{display:none !important}`,
  `html[${MARKER}] [data-method-coach-portal] [data-process-activity="context"]{display:none !important}`,
] as const

const SEMANTIC_TEXT_TOKEN_RULES = [
  // DSH design-platform.css 把全部 --dsw-* 主题变量挂在 body / body[data-ds-dark-theme] 而非 :root/html；
  // 必须挂在 html[...] body 上，color-mix() 才能解析并响应浅/深切换（BUG-724 真实 Chromium 实测修正）。
  `html[${MARKER}] body{--drp-text-success:color-mix(in srgb,var(--dsw-alias-state-success-primary) 50%,var(--dsw-alias-label-primary));--drp-text-warn:color-mix(in srgb,var(--dsw-alias-state-warn-label) 50%,var(--dsw-alias-label-primary))}`,
  // 上游 <Tag tone="success|warning"> 默认读浅色对比度 <3.0 的 --dsw-alias-state-success/warn-primary（实测 2.28:1）；
  // 收口到本包容器内继承 --drp-text-success/--drp-text-warn，确保活 DOM 徽标在浅/深主题下均 >=3.0。
  `html[${MARKER}] :is([data-research-face],[data-final-layout],[data-testid="deep-research-hub"],[data-testid="research-evidence-tab"],[data-testid="deep-research-start"]) [data-tone="success"]{color:var(--drp-text-success)}`,
  `html[${MARKER}] :is([data-research-face],[data-final-layout],[data-testid="deep-research-hub"],[data-testid="research-evidence-tab"],[data-testid="deep-research-start"]) [data-tone="warning"]{color:var(--drp-text-warn)}`,
] as const

const METHOD_LIBRARY_ROW_RULES = [
  `html[${MARKER}] [data-method-library-row]{background:transparent;transition:background-color .12s ease,border-color .12s ease}`,
  `html[${MARKER}] [data-method-library-row]:not([aria-current="true"]):hover{background:var(--dsw-alias-interactive-bg-hover)}`,
  `html[${MARKER}] [data-method-library-row]:focus-visible{outline:2px solid color-mix(in srgb, var(--dsw-alias-state-business-primary) 70%, transparent);outline-offset:2px}`,
  `html[${MARKER}] [data-method-library-row]:focus:not(:focus-visible){outline:none}`,
] as const

const HERO_HEADLINE_OVERRIDE_RULES = [
  `html[${MARKER}] span:has(> [data-slot="${RESEARCH_HERO_BRAND_MARK_SLOT}"]){flex:0 1 auto;min-width:0;max-width:100%}`,
  `html[${MARKER}] span:has(> [data-slot="${RESEARCH_HERO_BRAND_MARK_SLOT}"]) + span:not([data-slot]):not(:has([data-slot])){display:none}`,
] as const

// BUG-748：350px 窄屏下宿主 hero 的 flex 居中在可用高度不足时把品牌标题顶到视口外（y=-35）；
// 窄屏改为顶部对齐并允许容器内滚动，保证标题完整可见。
const HERO_TOP_ALIGN_RULES = [
  `html[${MARKER}] [data-content-phase="hero"]{align-items:flex-start;justify-content:flex-start;padding-top:12px;overflow-y:auto}`,
  `html[${MARKER}] [data-slot="conversation.hero.frame"]{align-self:flex-start;flex:0 0 auto}`,
] as const

const HERO_OPTIONS_NARROW_RULES = [
  `html[${MARKER}] :has(> * > [data-slot="${RESEARCH_HERO_OPTIONS_SLOT}"]){flex-wrap:wrap;row-gap:6px;min-width:0;max-width:100%}`,
  `html[${MARKER}] :has(> [data-slot="${RESEARCH_HERO_OPTIONS_SLOT}"]){flex:0 1 auto;min-width:0;max-width:100%}`,
  `html[${MARKER}] [data-slot="${RESEARCH_HERO_OPTIONS_SLOT}"]{flex:0 1 auto;min-width:0;max-width:100%}`,
] as const

// BUG-689：利用 ui-conversation InputBar 的语言无关结构锚点（ContextMeter 作为 [data-composer-dock] 的直接子 span，
// 与位于 [data-slot="conversation.composer.dock"] 内的 StartCard/StatsPills 物理隔离），覆盖 0.2.2 全部 8 种及未来所有内置语言。
const CONTEXT_METER_HIDE_RULES = [
  `html[${MARKER}] [data-composer-dock] > span:has(> button[aria-haspopup="dialog"]){display:none !important}`,
] as const

/**
 * 驾驶舱跨宿主 CSS 覆盖选择器的单一权威清单（从上方规则字符串同源派生）。
 * 供真实 Chromium 巡检断言「每条宿主样式补丁在对应场景必须命中 >= 1 个活 DOM 节点」，
 * 防止上游 DSH 调整包裹层后出现 BUG-657 式「源码正则绿但真实浏览 0 命中」假绿。
 */
export const COCKPIT_HOST_OVERRIDE_SELECTORS = {
  'blank-hero': [
    selectorOfRule(HERO_HEADLINE_OVERRIDE_RULES[0]),
    selectorOfRule(HERO_HEADLINE_OVERRIDE_RULES[1]),
    selectorOfRule(HERO_OPTIONS_NARROW_RULES[0]),
    selectorOfRule(HERO_OPTIONS_NARROW_RULES[1]),
    selectorOfRule(HERO_OPTIONS_NARROW_RULES[2]),
    selectorOfRule(HERO_TOP_ALIGN_RULES[0]),
    selectorOfRule(HERO_TOP_ALIGN_RULES[1]),
  ],
  'method-library': [
    selectorOfRule(METHOD_LIBRARY_ROW_RULES[0]),
  ],
  'question-card': [
    selectorOfRule(QUESTION_CARD_NARROW_RULES[0]),
    selectorOfRule(QUESTION_CARD_NARROW_RULES[1]),
  ],
  'method-coach': [
    selectorOfRule(METHOD_COACH_PORTAL_RULES[0]),
    selectorOfRule(METHOD_COACH_PORTAL_RULES[1]),
  ],
  'context-meter': [
    selectorOfRule(CONTEXT_METER_HIDE_RULES[0]),
  ],
} as const

/** 问卡窄列修复：右栏展开后标题不塌成一字一行（2026-10-21 实测）。 */
export function installQuestionCardNarrowFix(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'question-card-narrow')
  style.textContent = QUESTION_CARD_NARROW_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/** 方法编辑 portal 样式：在方法编辑会话内隐藏模型思考预览与 skill 工具行，保持问答聚焦。 */
export function installMethodCoachPortalStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'method-coach-portal')
  style.textContent = METHOD_COACH_PORTAL_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/** 方法库条目行的状态样式（hover / 焦点环 / 过渡）。选中视觉住 `libraryRowStyle`（inline）；
 *  焦点环画在行外圈、与选中态分开——"焦点 = 选中"的误读是 BUG-047 的另一半现场。 */
export function installMethodLibrarySelectionStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'method-library-row-states')
  style.textContent = METHOD_LIBRARY_ROW_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/**
 * 空白会话 Hero 标题组隐藏补丁（不改上游 DSH）。
 * 上游 ui-conversation 仅暴露 conversation.hero.brand.mark，未提供 conversation.hero.brand.name /
 * headline 槽位，故以契约锚点 [data-slot="conversation.hero.brand.mark"] 隐藏紧邻的原生 .titleGroup
 * （排除含 data-slot 的节点避免误伤未来新增槽位），同时放开外层 hitbox 的 flex: none 以便窄屏换行。
 * 移除条件：上游 ui-conversation 暴露 conversation.hero.brand.name / headline 公开槽位后，迁移并删除本函数。
 */
export function installHeroHeadlineOverrideStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'hero-headline-override')
  style.textContent = HERO_HEADLINE_OVERRIDE_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/**
 * 空白会话 Hero 控件行的窄视口收口（BUG-642）。
 *
 * 上游 `ConversationRoot.module.css` 把 `.heroWorkspaceRow` 钉为不换行的 `display:flex`、`.heroOptions`
 * 为 `flex:none;margin-left:auto`——390px 窄视口扣掉 55px rail 后中间列仅约 335px，
 * WorkspaceChip + AgentPresetChip + 完整文案的「自动托管 · 偏好」之和超出该宽度，
 * 偏好入口被右边界裁掉且 `elementFromPoint` 落空。包内以契约锚点
 * `[data-slot="conversation.hero.options"]` 收口：允许该行换行、允许槽位自身收缩，
 * 具体按钮的省略号裁剪住 `HeroResearchOptions.module.css`（`.chip` / `.chipLabel`）。
 * 移除条件：上游 ui-conversation 为 hero 控件行提供有界换行/压缩策略后删除本函数。
 */
export function installHeroOptionsNarrowStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'hero-options-narrow')
  style.textContent = HERO_OPTIONS_NARROW_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/**
 * 输入框下方 ContextMeter 百分比圆环语义隐藏（V5.5 决策 C1，不改上游 DSH）。
 * 上游 ui-conversation 的 ContextMeter 直接内联渲染于 InputBar 且暂未提供关闭配置项；
 * 仅按双语 `context.aria`（`上下文已用…` / `…of context used`）+ `aria-haspopup="dialog"` 隐藏外层 span，
 * 消除面向管理者的 Token 焦虑。移除条件：上游开放隐藏上下文占用指示器配置开关后删除本函数。
 */
export function installContextMeterHideStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'context-meter-hide')
  style.textContent = CONTEXT_METER_HIDE_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/** 浅/深双主题自适应语义前景色（与主文字墨色混调保证 >= 4.5:1 WCAG AA 对比度，BUG-724）。 */
export function installSemanticTextTokenStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'semantic-text-tokens')
  style.textContent = SEMANTIC_TEXT_TOKEN_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/**
 * 驾驶舱页面级样式补丁的单一装配口：七段各自独立 `<style>` + refcount 标记，
 * 入口只需一个 `scoped.effect`（拆开注册曾让 index.ts 越过 500 行客户单文件上限）。
 * @returns 组合 disposer（按反向顺序移除，refcount 归零时摘掉 `<html>` 归属标记）。
 */
/**
 * BUG-733 终稿打印收口（全局段）：隐藏宿主侧栏/对话/页签条，把右栏面板展开为全宽静态流；
 * 终稿自身的工具栏/TOC/inspector 由 ResearchFinalTab.module.css 的 @media print 关闭。
 */
const FINAL_PRINT_RULES = [
  '@media print {',
  '  html, body { background: #fff !important; height: auto !important; overflow: visible !important; } /* token-exempt: print paper is fixed white */',
  '  [data-shell-bottom], [data-shell-overlay], [data-conversation-session] { display: none !important; }',
  '  [data-testid="research-sidebar-shell"], .FGIY2q_centerCol, .FGIY2q_mainPanel { display: none !important; }',
  '  .FGIY2q_frame { display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }',
  '  .FGIY2q_rightbarCol { width: 100% !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }',
  '  [data-sidebar-right-panel] { position: static !important; width: 100% !important; max-width: none !important; height: auto !important; overflow: visible !important; border: none !important; }',
  '  [data-sidebar-right-panel] .tabBody { overflow: visible !important; height: auto !important; min-height: 0 !important; }',
  '  [data-sidebar-right-panel] [role="tablist"] { display: none !important; }',
  '}',
]

/** 安装终稿打印收口样式（幂等 refcount）。 */
export function installFinalPrintStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'final-print')
  style.textContent = FINAL_PRINT_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

/** 安装窄屏 hero 顶部对齐补丁。 */
export function installHeroTopAlignStyles(): () => void {
  const style = document.createElement('style')
  style.setAttribute(MARKER, 'hero-top-align')
  style.textContent = HERO_TOP_ALIGN_RULES.join('\n')
  acquire()
  document.head.appendChild(style)
  return () => { style.remove(); release() }
}

export function installCockpitStylePatches(): () => void {
  const disposers = [
    installQuestionCardNarrowFix(),
    installMethodCoachPortalStyles(),
    installMethodLibrarySelectionStyles(),
    installHeroHeadlineOverrideStyles(),
    installHeroOptionsNarrowStyles(),
    installContextMeterHideStyles(),
    installSemanticTextTokenStyles(),
    installFinalPrintStyles(),
    installHeroTopAlignStyles(),
  ]
  return () => { for (const dispose of disposers.reverse()) dispose() }
}
