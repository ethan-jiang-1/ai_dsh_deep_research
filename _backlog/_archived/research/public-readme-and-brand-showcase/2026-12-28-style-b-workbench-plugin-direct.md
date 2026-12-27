---
topic: README 风格 B：DSH 工作台 / 能力增强插件直给型
intent: 拆解 DSH-better-sidebar、dsh-vision-toolkit、dsh-bottom-info-bar 与 dsh-market 等高星插件的务实直给写法，提供可直接仿写的根部 README 骨架。
---

# 风格 B：DSH 工作台 / 能力增强插件直给型（Pragmatic Plugin Direct）

## 一、风格画像与一句话气质

**「不绕弯子、不讲宏大愿景：先告诉你兼容哪个 DSH、几条命令怎么装、装完立刻多出什么好东西，配几张实打实的界面截图。」**

这是 DSH 插件生态里**星标最集中、转化效率最高**的务实派写法——读者默认已经知道 DSH 是什么，带着明确需求进来，只需要在半分钟内确认三件事：**能不能装在我这个版本？长什么样？怎么验/怎么排障？**

## 二、外部真实标杆拆解

- **`omdsh-dev/DSH-better-sidebar`**（~3.9k ⭐）— 深度改造侧栏与工作台的代表：
  - 兼容门槛极度靠前（直接写明需要 DSH 版本），紧接着直接给安装命令；
  - 贴心写上 **重启与硬刷新提醒**（`Cmd/Ctrl + Shift + R`），消掉插件生态最高频的「装了没变化」issue；
  - 功能清单严格按**用户能感知的工作区模块**分类，并列出第三方扩展 API 供其他插件对接；
  - 徽章干净：版本、下载量、CI 状态、MIT License。
- **`Anionex/dsh-vision-toolkit`**（~900 ⭐）— 工具能力增强代表：
  - 开场一句话锁死核心体验（「贴图即问」），双语文档结构清晰；
  - 紧跟实时运行截图与前端还原对比效果，直观证明能力上限；
  - 透明列出工具清单、外部凭据配置步骤与限制项。
- **`songoao25/dsh-bottom-info-bar`**（~68 ⭐）— 极简局部 UI 增强代表：
  - 紧贴效果截图展示输入框下方单行替换条长什么样；
  - 直接给出设置入口路径和自动保存行为说明，读者照着点就能用。
- **`dsh-market`**（~4.7k ⭐）— 安装双入口标杆：
  - 同时给出 **CLI 命令安装**与 **DSH 应用内 Plugins / 实验性市场订阅安装**两条路径（注：仅在包已发布且未禁用 Plugins 页时写为现行主路径），并说明校验与信任机制。

## 三、视觉、品牌与结构配方

- **Logo / Hero**：可选（往往只需标题 + 一枚小图标，或直接文字开场），重心不在品牌排场而在信息密度。
- **徽章**：紧凑单行放在标题正下方（版本、CI、DSH 兼容版本、License）。
- **双语**：按仓库受众决定单语或 `English | 中文` 互链。
- **截图 / 图示**：1 张总览图或**改造前后对照图**，再加 1–2 张关键局部特写。
- **安装与开发者入口**：**Install 放在最前排**，前置兼容门槛 + 重启/硬刷新与装好标志提醒（若本包禁用了 `ui-plugin-manager`，验装必须改指 doctor / `--dump-config` / 真启动日志）；紧跟 Features 与 Configuration 速查表；排查/FAQ 与源码构建收尾。
- **生态互操作**：若有扩展槽位、服务 API 或与其他热门插件配合关系，单列一小节说明。

## 四、可直接仿写的根部 README 结构骨架（Blueprint）

````markdown
# dsh-your-plugin

> **一句话说清装完立刻得到什么**。

[![DSH](https://img.shields.io/badge/DSH-%3E%3D0.3.0--rc.4%20%3C0.4.0--0-0f766e?style=flat-square)](...)
[![Version](https://img.shields.io/badge/version-x.y.z-blue?style=flat-square)](...)
[![License](https://img.shields.io/badge/license-MIT-green?style=flat-square)](LICENSE)

![Main UI Screenshot](docs/assets/main-screenshot.png)

## Supported Versions

- DeepSeek Harness: `>=0.3.0-rc.4 <0.4.0-0`
- Node.js: `...`

## Install

```sh
dsh --profile my-profile --from-default-profile web --dump-default-config
dsh plugin --profile my-profile add file:/path/to/package.tgz
dsh --profile my-profile
```
Restart `dsh` after bundle membership changes (and hard-refresh the browser if needed: `Cmd/Ctrl + Shift + R`).

## Verify

```sh
dsh --profile my-profile --dump-config
```

## Features

- **模块 A（用户一眼看懂）**：简短说明能做什么 + 关键快捷键。
- **模块 B**：……

## Configuration

| Key / Path | Default | What it does |
|---|---|---|
| `plugin-id.optionA` | `...` | ... |

## Troubleshooting & FAQ

- **装完界面没变化？** 确认重启 `dsh` 并执行硬刷新。
- **怎么排查依赖/配置？** 指向 doctor 或完整安装手册。

## Development

```sh
pnpm install && pnpm build && pnpm test
```

## License

[MIT](LICENSE) · Unofficial community plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).
````

## 五、适用场景 vs 不适用场景

- **最适合**：
  - 针对**已经在使用 DSH 的用户**、价值一眼就能说明白的功能增强插件；
  - 改造范围聚焦（如侧栏、底栏、视觉工具、搜索、市场面板）；
  - 追求最低阅读摩擦、最快完成安装转化。
- **不适合**：
  - 定位差异很大、需要解释「为什么我不是默认单 Agent 编程壳」的完整多角色工作台；
  - 概念全新、不先讲清楚背景和心智模型用户就看不懂为什么要装的系统。

## 六、落地成本、维护开销与避坑提醒

- **落地成本**：低到中。核心精力放在 1–3 张清晰的现行实拍图、准确的版本表和一行能跑通的安装命令。
- **维护开销**：低。功能迭代时只用更新 Features 条目、配置表和对应局部截图。
- **常见坑**：
  1. **漏掉前置门槛与重启提示**：DSH 插件装完不重启进程、或版本不匹配，新手会直接以为装坏了；
  2. **照抄“去 Plugins 页查看”**：本仓 `cordis.patch.yml` 已禁用 `ui-plugin-manager`，照抄风格 B 模板会直接踩中 `surface-disabled-sync` 门禁并误导用户；
  3. **过度简陋压扁产品壁垒**：体量较大时，纯直给型会把多角色协作与核查闭环压成普通功能清单——宜作为风格 A/C 的安装防坑模块使用。
