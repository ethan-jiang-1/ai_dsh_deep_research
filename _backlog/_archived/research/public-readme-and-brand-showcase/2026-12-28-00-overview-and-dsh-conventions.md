---
topic: DSH 插件对外根部 README 五类风格总览与跨仓共性规范
intent: 提供五种主流 README 风格的横向速查对比表，以及不挑风格的 DSH 生态 7 条共性底线（安装路径、双语、徽章、预览图与市场索引、Monorepo 分工），服务本仓风格比选与后续复用。
---

# DSH 插件对外根部 README 五类风格总览与跨仓共性规范

## 一、如何使用本风格库

本目录参考外部 DSH 插件调研框架，将开源根部 README 收敛为 **5 份同构的独立风格样板**（A–E），每份都按「风格画像 → 真实标杆拆解 → 视觉与结构配方 → 可直接仿写的 Markdown 骨架 → 适用/不适用 → 维护成本与避坑」六节撰写，并补充一份针对本仓的实查差距审计（[2026-12-28-repo-brand-readme-and-gate-audit.md](2026-12-28-repo-brand-readme-and-gate-audit.md)）。

建议阅读顺序：
1. 先扫下方「五类风格横向对比表」，锁定 1–2 个气质最贴合的候选；
2. 点开对应 `2026-12-28-style-*.md` 看真实标杆与完整 Blueprint 骨架；
3. 按需单选一种，或做主辅混搭（例如用风格 A 的着陆页骨架 + 风格 C 的 `Why` 对比表与 `Known Limitations` + 风格 B 的前置兼容与防坑提示）；
4. 落地前逐条核对「三、不挑风格的 DSH 生态 7 条共性底线」及本仓专属约束（见审计材料）。

## 二、五类风格横向对比表

| 风格代号与定位 | 独立样板 | 代表真实项目 | 第一屏抓手 | 视觉投入 | 最适合的仓库画像 | 最大踩坑点 |
|---|---|---|---|---|---|---|
| **风格 A**：开源桌面产品 / DSH 插件门面型 | [style-a](2026-12-28-style-a-distribution-product-landing.md) | `amplifthq/oh-my-dsh`、`CherryHQ/cherry-studio`、`lobehub/lobe-chat` | 居中 Logo / 宽幅 `hero.svg` + 一句话定位 + 全景 UI 图 | 高（Hero + 多场景截图，明暗适配） | 完整桌面工作台、多视图插件组合、深度定制原生 UI | 截图过多过重不压缩、空洞营销词、越界自称“发行版” |
| **风格 B**：DSH 工作台 / 能力增强插件直给型 | [style-b](2026-12-28-style-b-workbench-plugin-direct.md) | `omdsh-dev/DSH-better-sidebar`、`Anionex/dsh-vision-toolkit`、`songoao25/dsh-bottom-info-bar`、`dsh-market` | 兼容版本门槛 + 一行 `dsh plugin add` + 实拍/对照图 | 中（1–3 张局部/分栏实拍图） | 单点或工作台级增强插件、面向已有 DSH 用户的工具扩展 | 缺乏「为什么需要它」的上下文，陌生访客难建立心智 |
| **风格 C**：概念隐喻 + `Why` 叙事转化漏斗型 | [style-c](2026-12-28-style-c-concept-metaphor-funnel.md) | `kenz1117/dsh-engram` | 记忆点隐喻头图 + `Quick Start` → `Why this one` 对比表 + 流转图 | 中高（概念头图 + 流转图 + 标注 UI 图） | 引入新心智模型（多角色协同、物理权限隔离、可溯源证据链）且需说服专业读者 | 隐喻过度生造导致晦涩，或对比表失真却缺诚实局限 |
| **风格 D**：轻消费 / 伴生应用痛点故事型 | [style-d](2026-12-28-style-d-consumer-companion-story.md) | `shaobeichen/dsh-pocket`、`Clarklevis1995/dsh-mobile`（*Whaleness*）、`saya-ch/dsh-mobile` | 独立品牌名 + 口语化 Slogan + 痛点开场 + 多端实拍并排图 | 高（定制品牌 Hero + 多设备故事图） | 面向终端用户/非重度极客的伴生客户端、高频生活化痛点 | 只讲情绪故事不交代安全模型、前置版本与边界 |
| **风格 E**：极简硬核工程 / 方法论极客型 | [style-e](2026-12-28-style-e-minimalist-engineering-harness.md) | `deepseek-ai/deepseek-harness`、`code-yeongyu/oh-my-opencode`、`obra/superpowers`、`anomalyco/opencode` | 一句话锋利主张 + 两行命令 + 架构/编排流图或目录树 | 低（纯排版/ASCII/Mermaid，无凑数截图） | CLI、协议、技能库、底层 harness 或纯开发者方法论仓库 | 拿给强 UI 桌面工作台套用，导致访客完全看不到软件长相 |

## 三、不挑风格的 DSH 生态 7 条共性底线

以下规律来自本仓 pinned `vendor/dsh/` 上游文档（`vendor/dsh/README.md`、`vendor/dsh/docs/user/develop/basic/publish.zh.md`、`vendor/dsh/docs/cookbook/adding-a-plugin-preview.zh.md`、`vendor/dsh/docs/user/guide/plugin-market.zh.md`）及生态高频实践，任何风格都建议守住：

1. **非官方社区声明与不 fork 立场**：独立插件应在首屏显式说明 *"Unofficial community project... Overlay, not a fork"*，避免被误认为官方 DeepSeek 产品，也第一时间立住与上游的清晰边界。
2. **兼容性前置（`engines.dsh` / Node / pnpm）**：在安装命令之前或紧贴处标注支持的 DSH 版本范围（本仓当前为 `>=0.3.0-rc.4 <0.4.0-0`）与 Node/pnpm 要求，防止用户照抄命令后才在启动时报错。
3. **终端用户安装 vs 源码贡献者开发彻底分流**：
   - 前半区只讲「怎么装进我的 DSH」（本地 tarball / 发布后 npm 包或 Plugins 页 + 安装后验证与重启提醒；本仓亦提供 `pnpm demo` 零 Key 体验通道，需明示前置）；
   - 后半区（或 `<details>` 折叠）才放源码构建、测试与维护命令；
   - **特别注意 `github:` 直装门槛**（据 `vendor/dsh/docs/user/develop/basic/publish.zh.md`）：git 安装拉取的是源码而非构建产物，作者须提供自包含 `prepare` 脚本，且 pnpm ≥ 10 要求用户显式在 profile `pnpm-workspace.yaml` 配置 `allowBuilds` 授权执行构建脚本；若不想让用户做构建授权，应改为分发预构建 npm 包或 tarball。
4. **品牌与视觉标识单一真源**：
   - 产品展示名、npm 包名与仓库 slug 允许职责解耦，但 `icon.svg`、客户端 BrandMark、README Logo/Hero 与 GitHub Social Preview 应同源同母题，杜绝两套图或两个中文名打架；
   - 若计划对接 DSH 插件市场索引（据 `vendor/dsh/docs/user/guide/plugin-market.zh.md`）：`icon` 支持相对路径文件或不超过 **32 KiB** 的内联 `data:` URL；
   - 若计划提供 DSH 官方插件详情页配图（据 `vendor/dsh/docs/cookbook/adding-a-plugin-preview.zh.md`）：固定 `640×300`（32:15）的 `docs/preview.svg` + `docs/preview.zh.svg`，自包含无 `<text>`/脚本/样式表/外链（文字转路径），中英双图合计 ≤ 1 MiB，同一张图兼容明暗主题。
5. **徽章克制纪律**：只留 4–5 枚高信号徽章（DSH 兼容版本、包版本、CI 状态、License、可选语言/入口），不堆凑数徽章墙。
6. **双语与开源发现标配**：
   - **双语策略三选一**：
     - `README.md`（EN）+ `README.zh.md`（ZH）：对齐 DSH 上游与国际 GitHub 惯例；
     - `README.md`（ZH）+ `README.en.md`（EN）：更贴合中文默认受众与本地化界面；
     - 纯中文单语 `README.md`（或短文单页双语）：零跨文件漂移，且在本仓**不触发根目录白名单扩展**（包内已维护 `README.md` EN + `README.zh.md` ZH）。
   - **仓根 `LICENSE`**、GitHub Topics 加 **`dsh-plugin`**（据 `vendor/dsh/README.md`），并补齐 `package.json` 的 `description`、`icon`、`homepage`、`repository` 与 `engines.dsh`。
7. **Monorepo / Bundle 仓库的多 README 分工**：
   - **仓根 `README.md`**：面向陌生访客与潜在用户，负责「看懂价值 → 建立信任 → 最短安装 → 找手册/示范」；
   - **分发包内 `packages/<pkg>/README.md`（及 `README.zh.md`）**：随 tarball / npm 分发的**自闭装包契约**，只讲装什么、怎么装、配置项、数据卡、升级卸载与已知限制，不外链仓内私有路径。

## 四、跨仓 5 分钟选型决策树

开写根部 README 前，按以下 5 问直接定位：

1. **主要交付是一套完整桌面工作台 / 多视图插件组合吗？**
   - 是 → 以 **风格 A** 打底（注意按仓内术语红线表达，不夸大成随包运行时的发行版）。
2. **主要是给已有 DSH 用户加一个好用的局部功能（侧栏/工具/底栏/视觉）吗？**
   - 是 → 以 **风格 B** 打底。
3. **是否引入了用户此前没见过的新心智模型（如多角色协同研究、物理只读核查、逐句证据溯源与哈希绑定）且需要说服专业读者？**
   - 是 → 选 **风格 C**，或在风格 A/B 里嫁接它的 **`Why` 对比表 + 流转图 + `Known Limitations`**。
4. **核心卖点是极强的日常痛点或移动/桌面伴生体验，目标用户包含大量非开发者？**
   - 是 → 选 **风格 D**（独立品牌名 + 痛点场景开篇 + 极简 4 步上手）。
5. **纯 CLI / 底层框架 / 协议 / 技能方法论，几乎没有值得展示的 GUI？**
   - 是 → 选 **风格 E**，绝不要硬凑花哨 UI 图。

> 注：本仓（`dsh-deep-research-pack`）的具体现状盘点、ADR 与机械门禁约束以及 4 项待拍板取舍，见同目录 [2026-12-28-repo-brand-readme-and-gate-audit.md](2026-12-28-repo-brand-readme-and-gate-audit.md) 与消费者卡 [2026-12-28-public-readme-and-brand-showcase.md](../../settled_issues/2026-12-28-public-readme-and-brand-showcase.md)。
