/** 观察面 client 的 keyed 常量（唯一正本）。
 * 页签类型 id 与 keyed 槽体的 key **必须同值**（拼错任一处不报错、永不渲染——company 坑 1：
 * "a typo simply never renders"）。verify 门禁 client-keys 逐处对账：源里出现的每个 key
 * 字面量都必须等于这里的导出值，杜绝第二份会漂移的清单。 */

/** 「研究状态」页签：sidebarRightTabs.register 的 id 与 sidebar.right.pane.tab 槽的 key。 */
export const RESEARCH_TAB_KEY = 'dsh-deep-research-pack/research-status'

/** 「研究状态」页签的 kind（openTab 用；同页签类型注册的 discriminator）。 */
export const RESEARCH_STATUS_TAB_KIND = 'research-status'

/** 右栏官方空白引导页替代槽（chain，替代 shipped 指南针；V5.5）。 */
export const RESEARCH_GUIDE_SLOT = 'sidebar.right.tab.guide'

/** DSH 内置文件浏览页签 kind（供引导页底部的「查看底层研究文件」回退入口调用）。 */
export const DSH_FILES_TAB_KIND = 'files'

/** 「终稿」页签：接管 `drt_<slug>/final.md` 文件地址的页签类型 id（= 槽体 key）。 */
export const RESEARCH_FINAL_TAB_KEY = 'dsh-deep-research-pack/research-final'

/** 「终稿」页签的 kind（页签类型 discriminator；注册与路由同值）。 */
export const RESEARCH_FINAL_KIND = 'research-final'

// 认领范围 = basename 宽匹配 + `canOpen` 收窄到终稿族（三位置 + final/vN + readable*）。
//
// 为什么只写无分隔符的 glob（2026-11-03 实测）：vendor `tab-registry` 对**不含 `:`** 的
// pattern 一律用 `picomatch(..., { basename: true })` 编译——它拿地址的 basename 去匹配，
// 所以 `**/final/v*.md` / `final/v*.md` 这类带分隔符的写法**永远不命中**（basename 里没有
// `/`），终稿页签因此从不参与认领，点「读终稿」落到 vendor 文档预览（页签标题变 `v1.md`）。
// 精确性由 `canOpen: isFinalAddress` 承担；pattern 只负责进入候选。
export const RESEARCH_FINAL_PATTERN = 'final.md'
export const RESEARCH_FINAL_PATTERN_LEDGER = 'v*.md'
export const RESEARCH_FINAL_PATTERN_READER = 'readable*.md'
export const RESEARCH_FINAL_PATTERN_BRIEF = 'brief*.json'

/** 「证据卡」页签：接管 `drt_<slug>/evidence/*.md`（与终稿分屏对照）。 */
export const RESEARCH_EVIDENCE_TAB_KEY = 'dsh-deep-research-pack/research-evidence'
export const RESEARCH_EVIDENCE_KIND = 'research-evidence'
export const RESEARCH_EVIDENCE_PATTERN = '*.md'

/** 「研究状态」页签的 keyed 槽名（sidebar.right.pane.tab）。 */
export const RESEARCH_PANE_SLOT = 'sidebar.right.pane.tab'

/** 「研究状态」页签的**活标题**槽名（挂起时变"研究状态 · ⏳ 等你拍板"）。 */
export const RESEARCH_TITLE_SLOT = 'sidebar.right.pane.tab.title'

/** 品牌标槽（宿主 ui-sidebar 声明；虎鲸标的落点）。 */
export const RESEARCH_BRAND_MARK_SLOT = 'sidebar.brand.mark'

/** 品牌名槽（宿主 ui-sidebar 声明；Sousa 名的落点——与 mark 槽并列的 single slot）。 */
export const RESEARCH_BRAND_NAME_SLOT = 'sidebar.brand.name'

/** 空会话首屏 Hero 品牌标槽（宿主 ui-conversation 声明；Sousa 标的第二个正牌落点）。 */
export const RESEARCH_HERO_BRAND_MARK_SLOT = 'conversation.hero.brand.mark'

/** 产品首屏起步卡的 dock 槽名（conversation.input.dock；D38）。 */
export const RESEARCH_START_DOCK_SLOT = 'conversation.input.dock'

/** Composer 空编辑器研究语境占位语槽名（DSH 0.3.0 公开链式槽位，零 CSS hack）。 */
export const RESEARCH_INPUT_PLACEHOLDER_SLOT = 'conversation.input.placeholder'

/** 项目研究默认的 composer 左侧按钮槽（conversation.input.left；D50）。 */
export const RESEARCH_DEFAULTS_SLOT = 'conversation.input.left'

/** 项目研究默认按钮的 entry id（同一槽内的稳定身份）。 */
export const RESEARCH_DEFAULTS_BUTTON_ID = 'deep-research-defaults'

/** 研究语义工具卡的 keyed 槽名（tool.call.toolview；key = wire 工具名，见 ResearchToolCard）。 */
export const RESEARCH_TOOLVIEW_SLOT = 'tool.call.toolview'

/** 研究语义工具卡的 wire 工具名族（toolview 槽的 keyed key——必须与 wire 注册名逐字一致，
 *  拼错不报错、永不渲染）。族正本住这里（审计 P3 件①收口：曾住 ResearchToolCard.tsx，
 *  门禁 client-keys 规则③④⑤把守单一正本）。新增研究语义工具卡时在族尾追加 wire 名。
 *  注：`'spawn_teammate'` 刻意保留，仅作历史 0.2.1 会话日志的只读渲染兼容（0.2.2 新会话不再发出）。 */
export const RESEARCH_TOOL_KEYS = ['spawn_teammate', 'web_search', 'web_fetch', 'subagent'] as const

/** subagent origin / follow 地址标识（命名导出，避免消费方硬编码 RESEARCH_TOOL_KEYS 下标）。 */
export const SUBAGENT_ORIGIN_KEY = RESEARCH_TOOL_KEYS[3]

/** 方法编辑对话：根级 portal 宿主座位（shell.overlay；会话树在 main 之外，DOM teleport 进页内右栏）。 */
export const METHOD_COACH_PORTAL = 'shell.overlay'

/** 方法编辑 portal 的 entry id。 */
export const METHOD_COACH_PORTAL_ID = 'deep-research-pack/method-coach-portal'

/** 方法编辑 portal 目标格内的私有 session 子槽。 */
export const METHOD_COACH_CHAT = 'method.coach.chat'

/** 方法库写库工具的 wire 名（toolview 卡 key 与 host 工具名逐字一致）。 */
export const METHOD_LIBRARY_TOOL = 'method_library_upsert'

/** 方法库删库工具的 wire 名（toolview 卡 key 与 host 工具名逐字一致）。 */
export const METHOD_LIBRARY_REMOVE = 'method_library_remove'

/** 方法库默认操作工具的 wire 名（toolview 卡 key 与 host 工具名逐字一致）。 */
export const METHOD_LIBRARY_DEFAULT = 'method_library_set_default'

/** Lead 主会话方法库保存工具的 wire 名（BUG-787）。 */
export const LEAD_METHOD_LIBRARY_SAVE = 'lead_method_library_save'

/** Lead 主会话设默认工具的 wire 名（BUG-787）。 */
export const LEAD_METHOD_LIBRARY_SET_DEFAULT = 'lead_method_library_set_default'

/** Lead 主会话删库工具的 wire 名（BUG-787）。 */
export const LEAD_METHOD_LIBRARY_REMOVE = 'lead_method_library_remove'

/** 方法库工具卡族全部 wire 名（UI 三枚 + Lead 三枚），供 apply.ts 统一挂载 toolview（BUG-787）。 */
export const METHOD_LIBRARY_TOOL_KEYS = [
  'method_library_upsert',
  'method_library_remove',
  'method_library_set_default',
  'lead_method_library_save',
  'lead_method_library_set_default',
  'lead_method_library_remove',
] as const

/** 会话顶栏研究状态胶囊槽与 entry id。 */
export const RESEARCH_HEADER_PILL_SLOT = 'conversation.session.header.actions'
export const RESEARCH_HEADER_PILL_ID = 'deep-research-status-pill'
export const RESEARCH_NON_LEAD_BADGE_ID = 'deep-research-pack/non-lead-preset-badge'

/** 会话回合尾研究里程碑卡槽、entry id 与 Turn data key。 */
export const RESEARCH_TURN_TAIL_SLOT = 'conversation.chat.turnTail'
export const RESEARCH_TURN_TAIL_ID = 'deep-research-milestone'
export const RESEARCH_TURN_DATA_KEY = 'deep-research-milestone'

/** 全局「研究工作台（Research Hub）」左侧导航入口与 main keyed 面板（M6）。 */
export const RESEARCH_HUB_MAIN_SLOT = 'main'
/** 帧级覆盖层列表槽（对话框/提示；`shell.overlay`）。 */
export const RESEARCH_SHELL_OVERLAY_SLOT = 'shell.overlay'
/** 包内目录浏览弹窗在覆盖层里的条目 id（`browse` 能力下选择工作区目录，BUG-644）。 */
export const RESEARCH_DIRECTORY_BROWSE_ID = 'deep-research-directory-browse'
/** 开题默认配置弹窗在覆盖层里的条目 id（M2 轻弹窗）。 */
export const RESEARCH_DEFAULTS_MODAL_ID = 'deep-research-defaults-modal'
export const RESEARCH_HUB_PANEL_SLOT = 'sidebar.panellist'
export const RESEARCH_HUB_PANEL_TRAILING_SLOT = 'sidebar.panellist.trailing'
export const RESEARCH_HUB_PANEL_ID = 'deep-research-hub'

/** 右栏页签更多菜单项槽位与入口 id。 */
export const RESEARCH_TAB_MENU_ITEM_SLOT = 'sidebar.right.tab.menu.item'
export const RESEARCH_TAB_MENU_HUB_ID = 'deep-research-open-hub'

/** 左栏会话行研究状态标、悬停摘要与行菜单快捷项（消费 Host `researchRun` 投影）。 */
export const RESEARCH_SESSION_ROW_LEADING_SLOT = 'sidebar.session.row.leading'
export const RESEARCH_SESSION_ROW_LEADING_ID = 'deep-research-pack/session-row-leading'
export const RESEARCH_SESSION_ROW_HOVER_SLOT = 'sidebar.session.row.hover'
export const RESEARCH_SESSION_ROW_HOVER_ID = 'deep-research-pack/session-row-hover'
export const RESEARCH_SESSION_MENU_ITEM_SLOT = 'sidebar.workspaces.session.menu.item'
export const RESEARCH_SESSION_MENU_OPEN_FINAL_ID = 'deep-research-pack/session-open-final'


/** Composer `/` 研究命令名（装饰 Host `research-defaults` + 三个客户端研究指令）。 */
export const RESEARCH_CMD_DEFAULTS = 'research-defaults'
export const RESEARCH_CMD_LENS = 'lens'
export const RESEARCH_CMD_METHOD = 'method'
export const RESEARCH_CMD_HUB = 'hub'

/** Composer `@` 研究上下文触发源名与已发送消息用户文本节点槽/键。 */
export const RESEARCH_TRIGGER_SOURCE = 'research'
export const RESEARCH_USER_TEXT_NODE_SLOT = 'conversation.user.text.node'
export const RESEARCH_USER_TEXT_NODE_KEY = 'researchRef'

/** 研究侧栏壳（替代 ui-sidebar；原样声明全部 8 个标准子槽并直连原生服务）。 */
export const RESEARCH_SIDEBAR_SLOT = 'sidebar'
export const RESEARCH_SHELL_LEADING_SLOT = 'shell.leading'
export const RESEARCH_SIDEBAR_TOGGLE_BADGE_SLOT = 'sidebar.toggle.badge'
export const RESEARCH_SIDEBAR_PANEL_ACTIONS_SLOT = 'sidebar.panellist.actions'
export const RESEARCH_SIDEBAR_WORKSPACES_SLOT = 'sidebar.workspaces'
export const RESEARCH_SIDEBAR_SETTINGS_SLOT = 'sidebar.settings'
export const RESEARCH_SIDEBAR_FOOTER_ACTION_SLOT = 'sidebar.footer.action'
export const RESEARCH_SIDEBAR_PANEL_ICON_SLOT = 'sidebar.panel.icon'
export const RESEARCH_SIDEBAR_PANEL_TRAILING_SLOT = 'sidebar.panel.trailing'
export const RESEARCH_SIDEBAR_SESSION_ACTION_SLOT = 'sidebar.session.action'

/** 0.2.2 模型菜单扩展项槽位与原生 Agent Teams 开关 id（由 preset-surface 以 priority: -1 遮蔽防误关）。 */
export const MODEL_OPTIONS_SLOT = 'conversation.input.model.options'
export const MODEL_OPTIONS_AGENT_TEAM_ID = 'agent-team'

/** 跨平台全局快捷键 ID（遵循 DSH `a.b` 命名格式）。 */
export const RESEARCH_SHORTCUT_STATUS = 'deepResearch.status'
export const RESEARCH_SHORTCUT_GRAPH = 'deepResearch.graph'
export const RESEARCH_SHORTCUT_HUB = 'deepResearch.hub'

/** 通用设置开发者残余条目槽位与 ID（经原生 SlotCore priority: -1 遮蔽，零 CSS hack；V5.5）。 */
export const SETTINGS_ACTION_SLOT = 'settings.action'
export const SETTINGS_OPEN_DOCUMENT_ID = 'open-document'
export const SETTINGS_GENERAL_ITEM_SLOT = 'settings.general.item'
/** 0.3.0：通用设置内置「显示」分组的行槽（ui-settings-general 的 developer-tools 行迁入此槽）。 */
export const SETTINGS_GENERAL_GROUP_DISPLAY_ITEM_SLOT = 'settings.general.group.display.item'
export const SETTINGS_DEVELOPER_TOOLS_ID = 'developer-tools'
