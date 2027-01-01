/**
 * preset-fallback.ts —— `settings.agentPreset` 兜底字典（zh / en）。
 *
 * `cordis.patch.yml` 禁用 `ui-agent-preset` 后，settings 通用设置面仍可能在
 * Settings →「内置插件 → 全部」中通过 `ctx.locale.bind('settings.agentPreset')` +
 * `presetDisplayText()` 翻译 DSH 出厂 5 个预设名。此处仅补这 10 条必需词条，零新增依赖，
 * 放在 `locales/` 下受 `client-locale` / `cjk-source` 一致性约束。
 */

/** DSH 内置预设展示字典命名空间。 */
export const AGENT_PRESET_LOCALE_NS = 'settings.agentPreset'

export const agentPresetFallbackZh: Readonly<Record<string, string>> = {
  presetStandardName: '标准模式',
  presetStandardDescription: '处理代码、文件和资料，适合大多数任务。Agent 会按需使用检索、编辑和终端等工具。',
  presetChatName: '聊天模式',
  presetChatDescription: '接近 DeepSeek 网页端的对话体验：按需联网搜索、阅读链接后作答。不读写文件，也不运行命令。',
  presetPtcName: 'PTC 模式',
  presetPtcDescription: '包含标准模式的所有能力，更适合批量调用工具，并对结果进行筛选、整理、去重、统计或汇总的任务。',
  presetMinimalName: '极简模式',
  presetMinimalDescription: 'Agent 使用终端和图片读取工具，并支持上下文压缩，适合测试和对比其基础表现。',
  presetCordisName: '创造模式',
  presetCordisDescription: '用对话定制 DSH：让 Agent 编写插件，添加新功能或界面；也能组合工具和提示词，创建自己的模式。',
}

export const agentPresetFallbackEn: Readonly<Record<string, string>> = {
  presetStandardName: 'Standard mode',
  presetStandardDescription:
    'Work with code, files, and information. Suitable for most tasks, with search, editing, terminal commands, and other tools available as needed.',
  presetChatName: 'Chat mode',
  presetChatDescription:
    'A conversation close to DeepSeek Chat on the web. It searches the web and reads links as needed, and does not read or change files or run commands.',
  presetPtcName: 'PTC mode',
  presetPtcDescription:
    'Includes all Standard mode capabilities. Better suited to tasks that call tools in batches and then filter, organize, deduplicate, count, or summarize the results.',
  presetMinimalName: 'Minimal mode',
  presetMinimalDescription:
    'The agent uses a terminal and image reading, with context compaction. Useful for testing and comparing its basic performance.',
  presetCordisName: 'Creator mode',
  presetCordisDescription:
    'Customize DSH through conversation. Let the agent write plugins that add features or UI, or combine tools and prompts to create your own mode.',
}
