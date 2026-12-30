<div align="center">

  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/hero-light.svg">
    <img alt="Sousa 深度研究" src="docs/assets/hero-light.svg" width="100%">
  </picture>

  <h1>Sousa 深度研究</h1>
  <p><strong>装在 DeepSeek Harness 里的多角色深度研究插件组合 · Composable DSH Bundle, Overlay not a fork</strong></p>

  <p>
    <img src="https://img.shields.io/badge/DSH-0.3.0--rc.4%2B-0f766e?style=flat-square" alt="DSH Compatibility">
    <img src="https://img.shields.io/badge/version-0.4.28-1d4ed8?style=flat-square" alt="Version">
    <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/ethan-jiang-1/ai_dsh_deep_research/ci.yml?style=flat-square&label=CI" alt="CI Status"></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-16a34a?style=flat-square" alt="MIT License"></a>
  </p>

  <p>
    <a href="#preview"><b>界面预览</b></a> ·
    <a href="#why"><b>为什么是它</b></a> ·
    <a href="#roles"><b>角色与核查</b></a> ·
    <a href="#install"><b>快速安装</b></a> ·
    <a href="#security"><b>安全与边界</b></a> ·
    <a href="#development"><b>源码开发</b></a>
  </p>

</div>

> **非官方社区项目**：本仓库是独立维护的 DSH 组合包（`dsh-deep-research-pack`），通过专用 custom profile `deep-research` 挂载到 DeepSeek Harness 上运行（不 fork 上游内核、不随包分发运行时或自定义安装器），非 DeepSeek 官方审查、背书或支持。

把一个问题交给一支会互相核查的研究小队：**Lead** 拆题与综合，**Scout** 广度侦察，**Analyst** 深度取证，**Critic** 物理只读挑错，交付每条关键结论都标明出处与风险边界的报告。研究产物全部留在你选的项目文件夹里。

<a id="preview"></a>
## 界面预览

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme-first-screen-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/readme-first-screen.png">
    <img alt="Sousa 深度研究主工作台（左栏研究态势 · 中栏交付对话 · 右栏终稿与阶段聚焦驾驶舱）" src="docs/assets/readme-first-screen.png" width="100%">
  </picture>
</p>

- **左栏**：Sousa 研究侧栏壳（「新研究」主入口、一级「方法库」+「开题默认」轻弹窗、跨会话实时研究态势标——`进行中` 待拍板置顶、`研究报告` 书架直达简报，底部「研究档案」抽屉承接归档/停放/孤儿/异常目录与悬停速览）。
- **中栏**：专注研究对话与交付卡（`readable-v1.md` 读者版与 `v1.md` 审计版），支持 `/` 与 `@` 研究指令流。
- **右栏**：并排打开「终稿」（独立核查背书带、读者 / 审计 / 核查清单切换）与「研究状态」（阶段聚焦卡、立项蓝图与 `进度与覆盖 ↔ 推理脉络` 切换）。

| 全屏三栏专注阅读与风险前置核查 | 嵌入式推理脉络（DAG） | 全局方法库 |
|---|---|---|
| ![全屏三栏专注阅读：常驻目录、读者版报告与右侧核查清单](docs/assets/preview-final-studio.png) | ![嵌入式推理脉络：只读 SVG DAG 与节点依赖边](docs/assets/preview-graph.png) | ![全局方法库：自定义研究方法与 8 种分析视角](docs/assets/preview-hub.png) |

<a id="why"></a>
## 为什么是它？

| 维度 | 普通单轮云端问答 | 默认单 Agent 编程壳 | **Sousa 深度研究** |
|---|---|---|---|
| **角色分工** | 单模型自说自话 | 面向写代码，无研究职能划分 | **四研究角色独立预设 + 方法编辑 + 两个非角色 worker** |
| **核查与防篡改** | 缺少独立复核 | 同上下文自写自审 | **独立 Critic 物理只读边界 + `readiness.json` v3 内容哈希绑定** |
| **证据溯源** | 链接散落、难复核 | 过程淹没在会话日志 | **全屏三栏精读、150ms 悬停 `[来源: evidence/...]`、风险前置核查** |
| **权限与打扰** | 云端黑盒托管 | 易频繁触发审批弹窗 | **写入限定用户工作区，正常路径零审批 UX，保留沙箱安全网** |
| **方法沉淀与归属** | 难以跨场复用 | 需改源码或提示词 | **本地可读 `drt_<slug>/` 工件 + 跨场 `method-library.md` + 卸载保数据** |
| **生态可组合性** | 封闭单体应用 | 与上游强耦合 | **零改 `vendor/dsh/`，可在 user profile 层按需叠加官方插件** |

<a id="roles"></a>
## 角色编队、隔离边界与协作流转

```mermaid
flowchart LR
  User["提出研究问题"] --> Lead["Lead 主编<br/>HITL1 立项与计划"]
  Lead --> Scout["Scout 侦察<br/>leads.md"]
  Lead --> Analyst["Analyst 分析<br/>evidence/*.md"]
  Scout --> Analyst
  Analyst --> Critic["Critic 核查（物理只读）<br/>review.md + Hash v3"]
  Critic --> Out["Lead 综合 · HITL2 审阅<br/>读者版 + 审计版交付"]
```

| 预设 / 组件 | 职能定位 | 唯一落盘面 | 关键隔离边界 |
|---|---|---|---|
| **Lead（主编）** | 立项对齐、组队派活、纯综合、终局交付 | `question.md` / `topics.md` / `plan.md` / `findings.md` / `final/` | 唯一持有 `tool-ask-user` 与 `tool-present`，不挂 `tool-web` |
| **Scout（侦察）** | 广度来源发现、分级去噪、排除显式化 | `leads.md` | 独立预设，无 `ask-user` / `present` |
| **Analyst（分析）** | question-list 驱动深挖、交叉验证、反例专搜 | `evidence/*.md` | 独立预设，无 `ask-user` / `present` |
| **Critic（核查）** | 狩猎无来源结论、逐条裁决、内容哈希就绪声明 | `review.md` / `review/readiness.json` | 无 `ask-user` / `subagent`，运行时强保只读边界 |
| **Method Editor** | 在方法库共创 6 字段研究方法条目 | `method-library.md`（经窄工具写入） | 无 `web` / `fs` / `subagent`，不参与研究 |
| **Workers（2 个）** | `research-worker`（单点取证）/ `research-wave`（同质扇出） | 对应证据与波次记录 | 薄组合，无 Team / `ask-user` / `present` / 递归 |

## 核心体验亮点

- **全屏三栏精读与悬停溯源**：点击「专注阅读」展开目录 + 正文 + 对照视图；悬停 `[来源: evidence/xx.md]` 150ms 即看证据等级、信源层级与核心摘录；核查清单优先聚焦未证实/存疑项。
- **阶段聚焦驾驶舱与交互质量雷达**：右栏按阶段自适应切换立项蓝图、轨道进度与 `证据质量雷达`（点击数字格直钻证据卡），顶部一键切至嵌入式「推理脉络」DAG。
- **原生 `/` 与 `@` 指令流**：输入框支持 `/lens`、`/method`、`/research-defaults`、`/hub` 与 `@` 证据/计划节点引用胶囊；左栏会话由 Host `sessionProjections` 增量折算实时状态标，零按行轮询。
- **可复用的方法库、开题默认与底部研究档案**：左栏顶部直达全幅双栏「方法库」与统一「开题默认」轻量弹窗（`research-defaults.json`），左栏底部「研究档案」抽屉按「补位 / 全部」收纳跨会话归档与异常目录。

<a id="install"></a>
## 3 分钟零 Key 体验与 5 分钟快速安装

### 先零 Key 体验完整界面（`pnpm demo`）

无需 API Key，也不会改动 `~/.dsh` 或仓内 `research-workspace/`。在源码仓完成 `pnpm install`、`bash tools/build/vendor-build.sh` 与 `pnpm build` 后直接运行 `pnpm demo`；完整五段体验导览与 DSH 原生 Seam 解剖见 [docs/guides/dsh-showcase.md](docs/guides/dsh-showcase.md)。

### 安装前置

| 项 | 要求 |
|---|---|
| DeepSeek Harness | `dsh --version` 落在 `>=0.3.0-rc.4 <0.4.0-0` 范围（DSH 0.3.0 已原生内置 Agent Teams，只需单包） |
| Node.js | `^24.22.3 \|\| >=26.13.1` |
| 包管理器与凭据 | `pnpm`；安装与首启不调模型，跑真实研究需 `DEEPSEEK_API_KEY` 或 Web 登录 |

### 装进专用 custom profile（当前本地 tarball）

```sh
# 1) 只做一次：建专用配置（--from-default-profile 会替换既有依赖与配置；已有 deep-research 请跳过）
dsh --profile deep-research --from-default-profile web --dump-default-config

# 2) 安装插件（0.4.28 当前以本地 tarball 交付；npm / Plugins 页为 staged）
dsh plugin --profile deep-research add file:/path/to/dsh-deep-research-pack-0.4.28.tgz

# 3) 启动
dsh --profile deep-research
```

> 手里没有现成 tgz 时，请按下方 [源码开发](#development) 节生成 `_dist/dsh-deep-research-pack-0.4.28.tgz`；完整安装、升级、卸载、排障与安全合同见 [_dist/安装手册.md](_dist/安装手册.md)。

### 验证与重启提醒

```sh
dsh --profile deep-research --dump-config        # 确认 research-* 与 preset-* 行在场且无 patch entry not found
dsh --profile deep-research --no-open --port 0   # 真启动应打印 dsh web: 地址，且 stderr 无 did not activate
```

本包为保持纯研究导航默认禁用 `ui-plugin-manager`（不通过 Plugins 页验收装包）。`dsh-deep-research-doctor` 与 `--dump-config` 仅校安装形状，不替代真启动。更新插件后请重启 profile（如浏览器缓存旧资源，执行 `Cmd/Ctrl + Shift + R` 硬刷新）。

### 第一次研究

1. 打开终端打印的本机 token URL（仅本机使用，勿截图或转发）。
2. 选择一个项目目录（研究产物会写在其下）。
3. 直接用一句话到一段话提出你想弄清的问题。
4. 在 Lead 卡片里确认研究类型、深度、报告语言与时间口径（HITL1），审阅并确认研究计划。
5. 完成后先读「终稿」读者版，在交付卡选「定稿」或提修改意见（HITL2；审计版 `final/v<N>.md` 与读者版 `final/readable-v<N>.md` 同落盘）。

## 工作区产物与生态可组合性

```text
<你的项目>/
  method-library.md        # 跨场复用的方法库
  research-defaults.json   # 可选：项目级开题默认（不设 = 自动由 Lead 判断）
  drt_<slug>/              # 每场研究
    question.md topics.md plan.md
    evidence/              # [来源: evidence/xx.md] 的落点
    findings.md review.md
    final/v1.md            # 审计版
    final/readable-v1.md   # 读者版
  archive/                 # 已交付归档
```

- **换行业/定制研究打法**：见 [docs/guides/research-customization.md](docs/guides/research-customization.md)。
- **零改本包叠加生态能力**：如需定时追踪或动态网页抓取，可在你自己的 `deep-research` profile 层叠加官方扩展插件（示例见 [docs/guides/dsh-showcase.md](docs/guides/dsh-showcase.md)）。
- **跨插件 MCP 服务（source-only）**：`mcp/` 独立包当前为 `private: true`，未进入 0.4.28 发布链，用法见 [mcp/README.md](mcp/README.md)。

<a id="security"></a>
## 安全、隐私、零审批 UX 与已知边界

- **本地数据与卸载保数据**：研究产物只写你选的工作区；插件设置与会话/凭据在 `$DSH_HOME` 下（本包自有设置仅 `$DSH_HOME/deep-research/`）。卸载（`dsh plugin --profile deep-research remove dsh-deep-research-pack`）只移除插件与 patch 层，不会删除你的工作区、方法库或研究档案。
- **正常路径零审批 UX**：启动、运行与角色工具的写入全部收口于工作区内，不依赖 `approval: never` 或 `danger-full-access` 消弹，安全网保持 fail-closed（合同见 [docs/contracts/approval-ux.md](docs/contracts/approval-ux.md)）。
- **已知边界**：
  - 安装、首启与 `pnpm demo` 零 API Key；跑真实研究需 DeepSeek API Key 或账号登录（有 Key 时搜索与抓取回退完整，仅登录时抓取回退降级为本地）。
  - 平台范围：macOS 已验证，Linux 预期可用，Windows 与完整 Desktop 路径未承诺；仅支持 Web 界面。
  - 分发状态：当前仅提供本地 tarball；npm 与市场 Discover 为 staged 预留路径。
  - 磁盘治理：不对 `drt_<slug>/` 做自动 GC，清理归档由用户显式操作。

<a id="development"></a>
## 源码开发、文档地图、致谢与许可证

<details>
<summary>从源码构建、导出 tarball 与本地验证（贡献者 / 维护者）</summary>

```sh
git clone --recurse-submodules https://github.com/ethan-jiang-1/ai_dsh_deep_research.git
cd ai_dsh_deep_research
source tools/env.sh                # 隔离 DSH_HOME 至 runtime/harness-home 并激活 git hooks
pnpm install
bash tools/build/vendor-build.sh   # 构建只读 vendor/dsh 产物（pnpm test / typecheck 前置）
node tools/release/export-dist.ts  # 导出 _dist/dsh-deep-research-pack-0.4.28.tgz 与手册
pnpm verify && pnpm test           # keyless 结构校验与回归测试
```

</details>

- **安装与运维**：[_dist/安装手册.md](_dist/安装手册.md) · [docs/guides/dsh-showcase.md](docs/guides/dsh-showcase.md) · [docs/guides/research-customization.md](docs/guides/research-customization.md)
- **开发与架构**：[CONTRIBUTING.md](CONTRIBUTING.md) · [AGENTS.md](AGENTS.md) · [docs/README.md](docs/README.md) · [docs/architecture.md](docs/architecture.md) · [probes/README.md](probes/README.md)
- **包内自闭契约**：[packages/deep-research-pack/README.md](packages/deep-research-pack/README.md) · [中文投影](packages/deep-research-pack/README.zh.md)
- **安全披露与问题反馈**：[SECURITY.md](SECURITY.md) · [GitHub Issues](https://github.com/ethan-jiang-1/ai_dsh_deep_research/issues)（生态发现 Topic：`dsh-plugin`）

致谢 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 提供可组合插件内核。本项目以 [MIT License](LICENSE) 开源发布。
