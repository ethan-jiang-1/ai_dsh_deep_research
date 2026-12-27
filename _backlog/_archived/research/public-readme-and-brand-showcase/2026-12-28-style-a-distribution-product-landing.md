---
topic: README 风格 A：开源桌面产品 / DSH 插件门面型
intent: 拆解 oh-my-dsh、Cherry Studio 与 LobeChat 的产品级门面写法，提供可直接仿写的根部 README 骨架、本仓术语红线与避坑清单。
---

# 风格 A：开源桌面产品 / DSH 插件门面型（Product Landing）

## 一、风格画像与一句话气质

**「打开仓库像打开一款成熟开源软件的首页，30 秒看清品牌气质、真实界面、安全立场与上手路径。」**

它把仓库根目录当成**产品着陆页**而非源码说明书：先让人感受到「这是一套认真打磨过的完整工作台」，再用清晰的界面图、能力分区和安全边界建立信任，最后才把开发者编译与仓内工程命令收到页面下半部或折叠区。

> **本仓术语红线**：据 [release-model-terms Note](../../../../notes/implemented/process/2026-11-02-release-model-terms.md) 与 [run-forms.md](../../../../docs/contracts/run-forms.md)，`dsh-deep-research-pack` 的交付模型是 **`bundle + custom profile`（`deep-research`）**，不随包分发运行时、启动器或安装器。仿写风格 A 时**借鉴着陆页视觉与信息层次，不得自称“Harness 发行版”或使用 `release-vocab` 禁词**。

## 二、外部真实标杆拆解

- **`amplifthq/oh-my-dsh`（及 `LaplaceYoung/oh-my-dsh`）** — 形态最贴近 DSH 叠加层（Overlay）：
  - 顶部置入宽幅 `assets/hero.svg` 横幅，紧接一句极锋利的定位（*"Overlay, not a fork."*），一秒交代和上游的关系；
  - 徽章精简克制（版本、MIT License、技术栈等），紧贴语言切换或导航锚点；
  - 显式放一条非官方社区免责声明（独立维护，非 DeepSeek 官方背书）；
  - 将**权限 / 安全边界与 fail-closed 行为**提升为一等章节单列，而不是埋在 FAQ 里。
- **`CherryHQ/cherry-studio`** — 桌面 AI 工作台开源门面标杆：
  - 居中高质感 Logo + 副标题（*"Your AI workspace for models, agents, and productivity"*）+ 快捷上手锚点；
  - 中上首屏位置直接上**按功能分类的高清真实 UI 截图**，让访客在决定安装前先体验视觉品质；
  - 功能介绍用清晰的分组列表，而不是大段无排版散文。
- **`lobehub/lobe-chat`** — 生态与工程感兼顾的旗舰门面：
  - 醒目的品牌主视觉 + 一句话价值主张 + 紧凑的高信号徽章行 + 快捷导航；
  - 先讲用户视角的核心卖点与本地/隐私可控，再提供快捷安装，**源码开发与贡献者指南严格后置**。

## 三、视觉、品牌与结构配方

- **Logo / Hero**：居中 `<div align="center">` 区块；优先使用宽幅 `hero.svg` 或 `<picture>` 明暗主题双图，确保 GitHub 亮/暗底色都不糊边、不隐身。
- **徽章**：控制在 4–5 枚高信号徽章（DSH 兼容范围、版本、CI 状态、License、可选入口）。
- **双语**：按仓根布局成本权衡——成对独立文件（`README.md` + `README.zh.md`/`README.en.md`）或纯中文单语根 README（包内另保双语）。
- **截图 / 图示**：首屏 1 张主界面全景图 + 2–3 张核心场景分屏图（明暗双态更好）；严控单图体积与隐私脱敏，**确保图中 UI 与现行代码一致**。
- **安装与开发者入口**：主流程只讲面向终端用户的安装（前置条件 → 建专用 profile → 装包 → 验证与重启）；源码开发与贡献者命令全部沉底或收进 `<details>`。
- **安全与边界**：单列「安全、隐私与已知边界」，明确本地数据落点、权限模型与 fail-closed 行为。

## 四、可直接仿写的根部 README 结构骨架（Blueprint）

````markdown
<div align="center">

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img alt="Brand Name" src="docs/assets/hero-light.svg" width="100%">
  </picture>

  <h1>Brand Name</h1>
  <p><strong>一句话定位：装在 DeepSeek Harness 里的 XXX 插件组合（Overlay, not a fork）。</strong></p>

  <p>
    <img src="https://img.shields.io/badge/DSH-%3E%3D0.3.0--rc.4%20%3C0.4.0--0-0f766e?style=flat-square" alt="DSH Compatibility">
    <img src="https://img.shields.io/badge/version-0.4.25-blue?style=flat-square" alt="Version">
    <img src="https://img.shields.io/badge/license-MIT-green?style=flat-square" alt="License">
  </p>

  <p>
    <a href="#preview"><b>界面预览</b></a> ·
    <a href="#why"><b>为什么是它</b></a> ·
    <a href="#install"><b>快速安装</b></a> ·
    <a href="#security"><b>安全与边界</b></a> ·
    <a href="#development"><b>源码开发</b></a>
  </p>

</div>

> **Unofficial community project**: independently maintained as a composable DSH bundle — not reviewed, endorsed, or supported by DeepSeek.

---

## Preview

<p align="center">
  <img src="docs/assets/overview.png" alt="Main Workspace Preview" width="100%">
</p>

| 场景 A（核心主场） | 场景 B（特色工作面） |
|---|---|
| ![Scene A](docs/assets/scene-a.png) | ![Scene B](docs/assets/scene-b.png) |

## Features

- **能力组 1**：用用户收益描述，避免内部代号或实现黑话。
- **能力组 2**：……

## Quick Start

### Prerequisites
- DeepSeek Harness `>=X.Y.Z <A.B.C`
- Node.js `...` · pnpm `...`

### Install into a dedicated DSH profile
```sh
dsh --profile my-app --from-default-profile web --dump-default-config
dsh plugin --profile my-app add file:/path/to/package.tgz
dsh --profile my-app
```

## Security & Privacy

- **本地数据目录**：写清落在哪、卸载是否保留。
- **权限与隔离边界**：用清晰表格列出哪些能力可用、哪些物理隔离。
- **已知边界**：诚实说明目前不做什么、证明不了什么。

## Development & Docs

<details>
<summary>从源码开发与验证（维护者 / 贡献者）</summary>

放 `git clone`、`pnpm install`、`pnpm verify`、`pnpm test` 与仓内文档地图链接。

</details>

## Acknowledgements & License

Built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Released under the [MIT License](LICENSE).
````

## 五、适用场景 vs 不适用场景

- **最适合**：
  - 改变了 DSH 主交互体验、侧栏或新增多视图工作台的**插件组合（bundle）**；
  - 希望吸引外部试用者、潜在贡献者或非编程知识工作者的仓库；
  - 有足够值得展示的高辨识度真实 UI 界面与明确安全主张的项目。
- **不适合**：
  - 只有几十行代码的单工具脚本、无 UI 的小插件（头图 + 大篇幅会显得头重脚轻）；
  - 尚无稳定界面、截图每周都会彻底大改的早期实验原型。

## 六、落地成本、维护开销与避坑提醒

- **落地成本**：中高。需要统一 Logo/Hero 母题、至少 3–4 张脱敏且构图干净的现行界面图，并对齐仓根预算与门禁。
- **维护开销**：中。大改 UI 后需要同步重拍截图；利用仓内 `pnpm demo` + Playwright 脚本可显著降低重拍成本。
- **常见坑**：
  1. **只堆空话形容词**：避免满屏 *"next-gen / blazing-fast / revolutionary"*，每条特性都要能对上一张图、一张表或一个真实行为；
  2. **截图过期或塞爆体积**：单图尽量压到数百 KiB 内，且绝不能展示已被 `cordis.patch.yml` 禁用的页面（如本仓旧 `readme-plugins.png`）；
  3. **暗色模式隐身**：透明底深色 Logo 在 GitHub Dark Theme 下会消失，务必做 `<picture>` 切换或带实体底色徽标；
  4. **把开发命令写在最前面**：普通访客看到 `nvm`、submodule、构建脚本往往直接关页面。
