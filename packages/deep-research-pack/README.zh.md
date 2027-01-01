---
description: "面向 DSH 的 Deep Research 组合包：五个角色 preset、一个 worker profile、一个研究驾驶舱，以及可溯源的研究报告。"
kind: "package-bundle"
---

# dsh-deep-research-pack

[English](README.md) | 中文

> 本页是 [English](README.md)（合同正本）的中文投影：两版不一致时以英文版为准。

## 摘要

本组合包为 DSH profile 增加深度研究（Deep Research）能力：五个角色 preset（Lead、Scout、
Analyst、Critic、Method Editor）、一个非角色 worker profile（Research Worker）、
方法论 skill、Web 研究驾驶舱、一个抓取回退 provider、注入式研究内容，
以及用于登记一个工作区并打开首个 Lead 会话的启动行。它是组合包，不是 profile，也不是应用：它装进用户
自建的 custom profile（例如 `deep-research`），用户用 `dsh --profile` 启动该 profile。研究成果留在
用户的工作区；本包自身不携带运行时、启动器或安装器。

## 目录

- [使用本包](#使用本包)
  - [安装到 profile](#安装到-profile)
  - [开始一次研究](#开始一次研究)
  - [验证](#验证)
  - [配置](#配置)
  - [升级与回退](#升级与回退)
  - [卸载与数据](#卸载与数据)
  - [兼容性](#兼容性)
- [数据](#数据)
- [理解实现](#理解实现)
- [延伸阅读](#延伸阅读)
- [模型体验](#模型体验)
- [已知限制与延后工作](#已知限制与延后工作)
- [开发注记](#开发注记)
- [许可证](#许可证)

## 使用本包

### 安装到 profile

**1. 它是什么、装到哪里。** 一个**组合包**：`package.json` 在 `dsh.bundle.patch` 下声明八个
patch 文件。它装进名为 `deep-research` 的 **custom profile**；profile 是用户自己的具名组装，不是本包
发布的东西。安装后，该 profile 的 `dsh.profile.bundles` 含有 `dsh-deep-research-pack`，该组合包插入
`preset-{lead,scout,analyst,critic,method-editor}`、`preset-research-worker`、`research-content`、`research-defaults`、`research-guards`、`research-client`、
`research-startup` 与 `research-fetch-fallback`。Agent Teams（`agent-team`、`tool-agent-team` 与 `ui-agent-team`）已由 DSH 0.4 原生内置在 `dsh-base` 与 `dsh-web-app` 中，本包不重复插入，也不再需要单独安装实验团队层。

**2. 先创建 custom profile（仅当它不存在时）。** DSH 没有创建 custom profile 的 UI；CLI 是文档化的
路径。`--from-default-profile` 是**破坏性替换**，不是升级：

```sh
dsh --profile deep-research --from-default-profile web --dump-default-config
```

不要在已存在的 profile 上执行它：它会替换依赖与用户 patch。下一步把当前本地 tarball 装进该 profile。

**3. 怎么装（当前）。** 0.6.0 以本地 tarball 交付；npm/Plugins 页路径为 **staged**（尚未发布 npm）。
把 tarball 装进 profile：

```sh
dsh plugin --profile deep-research add file:/path/to/dsh-deep-research-pack-<version>.tgz
```

本包在 `deep-research` profile 中默认禁用 `ui-plugin-manager` 以保持纯研究导航；安装形状可用
`dsh-deep-research-doctor` 或 `dsh --profile deep-research --dump-config` 检查，运行时验收以真启动为准。在保留插件管理页的 profile
（如 Desktop 管理其应用自有 `desktop` profile 的互操作形态）中，已安装的组合包出现在 Plugins 页的
**Installed plugins**，市场入口在 npm 发布后可用。本包是针对 Web surface 开发和验证的。完整安装/升级/卸载序列的
owner = 安装手册；本节只是包级摘要。

**4. CLI 安装（包名形式，发布后；也用于 Web 自动化或离线）。** `dsh plugin --profile` 转发给 pnpm；
0.6.0 当前安装走第 3 步的本地 tarball，下面的包名形式在 npm 发布后以及 Web 自动化/离线时使用。
npm/源码版 `dsh` 拒绝 `desktop` profile；Desktop 应用自有的载体可以管理它，但第三方说明应
停留在显式的非 `desktop` profile 上：

```sh
dsh plugin --profile deep-research add dsh-deep-research-pack@<version>
```

对 headless、SDK 与 ACP profile 没有 Plugins 页；用同样的 `dsh plugin --profile` 形式并写明该
profile。离线时，把包 spec 换成 `file:/path/to/dsh-deep-research-pack-<version>.tgz`。

**5. 原生 Agent Teams（DSH 0.4）。** DSH 0.4 已在 `dsh-base` 与 `dsh-web-app` 中原生内置
Agent Teams（`agent-team` / `tool-agent-team` / `ui-agent-team`），不再需要安装独立实验团队层。
本包仅对 `lead` 根会话自动开启 `team/mode`，保持 `method-editor` 与非 Lead 根会话干净；若旧 profile
仍列着已退役的 `@deepseek-ai/dsh-experimental-agent-team-profile`，请移除它。

**6. “已安装”意味着什么。** 有三个相互独立的状态：pnpm 退出码 0、依赖已写入、包出现在
`dsh.profile.bundles` 中。只有第三个状态才会激活该层。没有 `dsh.bundle.patch` 的包只是一个依赖：
CLI 退出码 0 并给出警告，而应用内路径以 `not-bundle` 失败。成员关系变更后，重启该 profile。

**7. 运行时与版本。** 本包不随附 DSH。请使用来自 npm 或官方 Desktop 的 DSH；组合包声明
`engines.dsh`，由 host 检查。registry/路径 spec 在安装前就因不兼容被拒绝；git/tarball spec 可在
安装后判定并修复，且每次启动都会重新检查所有组合包。不要依赖版本豁免。

### 开始一次研究

在工作区中打开一个会话，提出一个研究问题。Lead 跑 HITL1（类型、深度、语言、可选的业务简报），提出
方法与计划，然后带领 Scout、Analyst 与 Critic 走完整个 run。HITL2 是交付前的终局审阅。完整操作手册是
[安装手册](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/_dist/%E5%AE%89%E8%A3%85%E6%89%8B%E5%86%8C.md)，
包内研究手册是 `content/manual.md`（以 runtime context 注入）。

### 验证

```sh
dsh --profile deep-research --dump-config
dsh --profile deep-research --no-open --port 0
```

`--dump-config` 必须显示上面列出的行 id，且 stderr 不得含有
`patch: entry "…" not found`。doctor 与 `--dump-config` 只校验安装形状与配置，不装载插件，不替代真启动。真实启动必须打印一个 `dsh web:` token URL，且不含
`did not activate` 或 `ERR_MODULE_NOT_FOUND`。在 UI 中，本包以“深度研究”出现并带图标；
左侧会话列表自带 Host `researchRun` 投影状态标，空白首屏提供意图起题卡与前协议期轻量开题默认弹窗；
顶栏提供状态胶囊，右侧栏提供研究状态（阶段自适应焦点卡、可下钻质量雷达与内置推理脉络切换）、
终稿（全屏三栏精读、150ms 悬停证据溯源、风险前置核查清单与版本切换）、证据卡阅读页签及研究引导页；输入框支持 `/lens`、
`/method`、`/research-defaults`、`/hub` 与 `@` 证据/计划引用胶囊及快捷键；左栏顶部直达「方法库」全高双栏工作面与「开题默认」统一弹窗，左栏底部提供「研究档案」抽屉（默认补位露出归档/停放/孤儿/异常，支持切换全量与 HoverCard 预览）。

### 配置

- **默认值**位于组合包 patch 中，随包发布。
- **用户覆盖**位于 profile patch 中；机器级偏好位于 `$DSH_HOME/cordis.patch.yml`；一次性诊断可用
  `--patch`。
- **整条替换**：一个 patch 会替换某行的整个 `config`；只重述一个字段会丢掉必填字段，并可能让某个
  必需插件在启动时失败。
- **设置页**：只有 `research-fetch-fallback.enabled` 标了 `.volatile()`，所以它是 Settings UI 暴露
  的唯一字段，且立即生效。超时与其他字段需要 profile patch 或 `--patch`。
- **工作区与上次会话**位于 `$DSH_HOME/deep-research/settings.json`，这是包自有的 home 文件，不是
  DSH 全局设置。解析顺序：`DEEP_RESEARCH_WORKSPACE` → 该文件 → 首屏选择器。
- **开题默认**在 `<workspace>/research-defaults.json`，只影响下一场研究的 HITL1 推荐。入口 =
  composer 的「开题默认」按钮与轻量弹窗（仅协议未锁且非自动或异常时显示）、左栏「开题默认」入口，或 `/research-defaults`。字段缺席 = 自动：由 Lead
  按题型判断；文件不写 `auto`。方法默认仍住 `method-library.md`。
- **凭据**来自 DSH：Models 页、凭据服务、环境变量，或 `$DSH_HOME/.credentials.yaml`。本包从不打包
  或转发 key。搜索使用 `DEEPSEEK_API_KEY`；抓取回退解析同一个 ref，缺失时报告
  `fallback unavailable`。
- **本 bundle 还会动到的 host 级行**：关闭 base 侧开发与工程 UI 面 `ui-trajectory`、`ui-sidebar-terminal`、`ui-schedule`、`entry-customization`、`ui-plugin-manager`、`ui-sidebar`、`ui-agent-preset`、`ui-brand-official`、`ui-goal`、`ui-settings-web-search`、`ui-permission`、`ui-skill`、`skill-office`、`ui-plan`、`ui-cordis`、`ui-jobs`、`session-log-download`、`command-feedback`、`ui-message-feedback`、`ui-open-in-app`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-shortcuts`、`ui-settings-session-log`、`ui-session-panel`、`action-cards`、`client-ui-action-cards`、`creation-recommendations`、`client-ui-creation-recommendations`、`plugin-recommendations` 与 `client-ui-plugin-recommendations`（以极薄研究侧栏壳替代通用侧栏、单入口 Lead 零预设选择器、关闭官方鲸鱼画布保 Sousa 品牌纯净、移除顶栏会话浮层面板并由驾驶舱研究状态/推理脉络承接队员与任务、关闭个性化推荐卡片与插件推荐技能、隐藏全局 Office 技能但保留右栏 `office-kit` 预览与底层快捷键服务 `shortcuts`、设置页收敛为通用 + 模型），显式保持 `fs-observation-policy` 开启（`disabled: false`）以保护多智能体并发写盘安全，把 `ui-chat` 设为紧凑会话与性能展示（`transcriptView: compact`、`performanceUsage: compact`）、把 profile 缺省语言钉到 `zh`（`locale`）、把 `lead` 设为预设默认（`agent-preset-registry`）、给 `llm-deepseek` 的有界重试并入 `MALFORMED_RESPONSE`、把 `web` 的搜索/抓取钉到 `deepseek-search-api` / `deepseek-fallback-fetch`，让 `session-query-sqlite` 走 `:memory:` + 首次搜索开索引，并把新的 `session-search-sqlite` 索引也钉在 `:memory:` 同时保留 Web 的 warmup，还把 `permission` 收窄为仅保留 `workspace-write` 单档、缺省 `workspace-write`（同时移除 `danger-full-access` 与 `read-only`——既无一键免审批宿主全权，也防止经 `/permission` 误切只读瘫痪写盘），并以 `ui-cua.enabled: false` 钉住 Computer Use 关闭（DSH 在 macOS/Windows 默认开启它，会把 CUA 工具与 `computer-use` 技能暴露给每个研究角色）；这些对**整个 profile** 生效，不只本包的会话。

### 升级与回退

0.6.0 升级用新版本的 tarball 重走第 3 步；npm 发布后也可用 Plugins 页更新或包名形式。
然后在组合包成员关系变化时**重启该 profile**。仅配置的修改在启用 HMR
时可以热重载。DSH 没有命令级回退：回退就是重装旧的确切版本，且旧包必须满足正在运行的 DSH 的
`engines.dsh`。工作区数据不会回退。

### 卸载与数据

```sh
dsh plugin --profile deep-research remove dsh-deep-research-pack
```

卸载会删除本包及其 patch 层。它不会删除工作区、方法库、profile、`$DSH_HOME/deep-research/settings.json`、
会话日志、凭据或 Workspace 登记。只有当你确实想删掉它们时，才显式删除 profile 与设置目录。逐条事实表
见 [数据](#数据)。

### 兼容性

| 项 | 值 |
|---|---|
| `engines.dsh` | `>=0.4.0-rc.2 <0.4.1-0`（host 权威；DSH 0.4 基线） |
| 已测基线 | `0.4.0-rc.2`（开发 pin，数据面 + 原生具名 subagent Agent Teams + 客户端驾驶舱 + 安装形状）。 |
| Node | `^24.22.3 \|\| >=26.13.1` |
| Surface | Web；Desktop 仅互操作；headless/SDK/ACP 不受本包支持 |

依赖档位：`remote.workspaceFiles` 与 `session.follow` 是 N0 core；`tool-present`、
`session-query-sqlite`、`ctx.credentials`、`agent-team`、`tool-subagent-control` 与
`@deepseek-ai/dsh-client-ui-agent-team` 均为 N1 原生插件；本包无 N2 experimental 或 E1 社区运行时依赖。

## 数据

一条事实一行。归属、权威、来源、读者与写者是彼此独立的角色；不要把它们合并成一个标签。

| 事实 | 归属 | 权威 | 来源 | 机制/路径 | 范围/键 | 读者 | 写者 | 可重建性 | 保留/删除 |
|---|---|---|---|---|---|---|---|---|---|
| preset、skill、手册、模板、启动行 | 本包 | 包版本 | 包构建 | 安装副本 `node_modules/dsh-deep-research-pack/` | profile 安装 | 模型（注入）、用户 | 运行时无写者 | 重装 | 随包删除 |
| `deep-research` profile 组合 | 用户 / DSH | profile manifest | profile 初始化 + plugin add | `$DSH_HOME/profiles/deep-research/` | profile | DSH、用户 | DSH、插件命令 | 重建 profile | 用户删除；卸载本包会保留 |
| Deep Research 设置（工作区、上次会话） | 本包 / 用户 | 文件 | 启动行、用户 | `$DSH_HOME/deep-research/settings.json` | home | 启动行、doctor、用户 | 启动行、用户 | 重选工作区 | 删除目录；卸载本包会保留 |
| 浏览器工作区提示 | 浏览器 | DSH Workspace registry | client | `localStorage['dsh.deep-research.workspaceId.v1']` | 设备/源 | client | client | 重选工作区 | 清除站点数据 |
| 诊断残迹（设置备份 + 工作区写锁） | 本包 / 用户 | 文件 | 启动行、Method Editor 工具、`/research-defaults` | `$DSH_HOME/deep-research/settings.json.corrupt`、`<workspace>/.method-library.lock`、`<workspace>/.research-defaults.lock` | home / 工作区 | doctor、工具 | 启动行、工具 | 重建 / 每次写重建 | 随被保护的数据一起删 |
| 方法库 | 用户 | 文件 | 用户、Lead、Method Editor | `<workspace>/method-library.md` | 工作区 | 用户、模型 | 用户、Lead、Method Editor 工具 | 否（用户数据） | 用户删除；卸载本包会保留 |
| 项目研究默认 | 用户 | 文件 | 用户、面板 | `<workspace>/research-defaults.json` | 工作区 | 模型（注入）、面板 | 面板经 `/research-defaults` host command | 否（用户数据） | 删文件即恢复自动；卸载本包会保留 |
| run bundle | 用户 | 文件 + journal | 角色 | `<workspace>/drt_<slug>/`, `archive/`, `_abandoned/` | 工作区 + slug | 模型、用户 | 角色、ops | 否 | 用户删除；无自动 GC |
| run 状态头 | run | 事实 + journal | 角色 | `<bundle>/run.md` | run | 模型、ops | 角色、ops | 派生 | 随 run bundle 走 |
| 交付与审计回执 | run / ops | 文件 + 会话日志 | `present`、ops | `delivered.json`, `manifest.json`, `acceptance.md`, `audit.md`, `node-gate.md` | run | 用户、ops | ops | ops 重跑 | 随 run bundle 走；审计需要本地会话 |
| 会话日志 | DSH | DSH 会话日志 | 会话 | `$DSH_HOME/sessions/` | 会话 | 模型、用户 | DSH | 否 | DSH 管理；卸载本包会保留 |
| 凭据 | DSH / provider | provider | 用户 | `$DSH_HOME/.credentials.yaml`、环境变量 | home | provider、按引用取用的插件 | 用户、DSH | 重新录入 | DSH 管理；永不导出 |
| 原生 Agent Teams（`agent-team`） | DSH 内置 | `dsh-base` / `dsh-web-app` | 随 DSH 0.4+ 内置 | 内置组合行（本包 Host 入口仅对 Lead 根会话自动开启 `team/mode`） | profile / 会话 | 用户、插件 | DSH、Host 入口 | 内置 | 随 DSH 内置；卸载本包不影响 base |
| 侧栏布局 | vendor / 浏览器 | 浏览器 | client | `localStorage['dsh.sidebar-right.v1.<sessionId>']` | 设备 | client | client | 重置 | 清除站点数据 |

**秘密与可迁移性。** 秘密只存在于 DSH 凭据中；本包既不存也不转发任何秘密。run bundle 与方法库随
工作区走；交付回执随 run bundle 走；`audit.md`、`node-gate.md` 与会话派生的证据需要原始的
`$DSH_HOME/sessions`，不会随行。共享的 `$DSH_HOME` 会看到其他工作区与会话；要干净环境请用独立的
`DSH_HOME`。

## 理解实现

<details>
<summary>实现内幕 —— 点击展开</summary>

`cordis.patch.yml` 是组合包层。它把 preset 名册默认值设为 `lead`，改写 `web`（搜索 + 抓取选择）、
`llm-deepseek`（重试策略）、`session-query-sqlite`（`openAt: first-search`，`path: ':memory:'`）与
`agent-preset-registry`，并插入 `research-fetch-fallback` 以及本包的内容、默认、启动与
client 行。团队可视化行（`ui-agent-team`）归团队机制层，不在本 patch 内。
`presets/<role>.patch.yml` 是每个角色一条 `@deepseek-ai/dsh-agent-preset` 行；
`presets/<role>/skills/` 存放该角色的方法论 skill。`content/` 以 runtime context 注入，不写入工作区。

| 路径 | 角色 |
|---|---|
| `cordis.patch.yml` | Host 侧的组合包行与默认 preset |
| `presets/*.patch.yml` | 五条角色 preset 行 |
| `workers/*.patch.yml` | 一条非角色 worker profile 行（`research-worker`） |
| `presets/*/skills/` | 按角色硬隔离的方法论 skill |
| `content/manual.md`, `content/templates/run/` | 注入的手册与 run 模板 |
| 源码半（构建为 `lib/`） | 注入内容、启动行、驾驶舱与抓取 provider |
| `scripts/doctor.mjs` | `dsh-deep-research-doctor` 安装形状/配置诊断（不装载插件） |

</details>

## 延伸阅读

- [安装与使用手册](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/_dist/%E5%AE%89%E8%A3%85%E6%89%8B%E5%86%8C.md)
- [运行形态合同](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/run-forms.md)
- [插件作者入口](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/guides/plugin-authoring.md)
- [研究驾驶舱设计](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/client-ui.md)
- [发布与版本](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/release.md)

## 模型体验

### Method Editor 的方法库操作

#### 模型看到什么

只有 Method Editor Agent 能看到 `method_library_upsert`、`method_library_set_default` 与 `method_library_remove`，且因其不参与研究执行，Host 内容行会跳过注入研究手册（`research:manual`）。每个页面操作都是一条以 `【方法库操作】` 开头的持久用户消息，携带一个 `operationId`、动作与目标名，保存操作还带条目的 SHA-256；保存工具另收到 `operationHash` 与 `defaultAction`，默认/删除工具只收到各自的 action/name。响应给出简短文本加给 client 的 `presentationMeta`。默认标记不属于 `method-draft`；只有显式页面操作能改变它。Lead 根会话另经 `mode: 'lead'` 独占暴露免 UI claim 的窄工具 `lead_method_library_save` / `lead_method_library_set_default` / `lead_method_library_remove`，共享同一把文件锁、四字段与单默认不变量；研究队友与子代理不可见这些工具，且 Lead 用 `write`/`edit`/`apply_patch` 裸改工作区根 `method-library.md` 会被 R1 守卫拒绝。

### 研究角色（Lead / Scout / Analyst / Critic）

#### 模型看到什么

每个研究角色的首请求携带其 persona、角色隔离的 skill 描述、工具 schema，以及以 runtime context 注入的研究手册（`content/manual.md`，D40），不落工作区。

## 已知限制与延后工作

- **首屏工作区**：默认值为共享的 `$DSH_HOME`；带已保存会话的浏览器可能打开上一个工作区。client 使用
  `dsh.sessions.current` 与工作区提示键切回；确定性选择已延后。
- **工作区选择器**：首屏的“选择项目目录”使用原生选择器；仅有浏览能力的部署没有专用目录浏览器，会
  如实报错，而不是假装成功。
- **Host 侧会话创建是尽力而为**：webserver 在就绪门存在之前就已开始监听；client 回退到空白会话或
  onboarding。
- **方法库范围**：它是工作区本地的用户数据；不跟随其他工作区，也没有版本历史或跨设备同步。它只通过
  Method Editor 的 Host 工具（`method_library_*`）或 Lead 专用窄工具（`lead_method_library_*`）写入；Lead 用通用 `write`/`edit`/`apply_patch` 裸改工作区根 `method-library.md` 会被 R1 守卫拒绝。
- **Agent Teams**：DSH 0.4 已原生内置 Agent Teams（`agent-team`、`tool-agent-team`、`ui-agent-team`）；本包仅对 `lead` 根会话自动开启 `team/mode`，并要求运行中的 DSH 满足 `engines.dsh`。
- **Workflow/Ralph 与 `research-wave` 已退场**：上游 DSH 0.4 移除了 workflow 引擎、workflow 工具、workflow run card 与 Ralph；本包因此不提供脚本 wave executor 或 typed per-cell receipt。同质 cell 改由 Lead 并行派原生 `research-worker`（一 cell 一个）并按文件事实对账；历史会话仍可读，但记录已删除 preset 的会话不能续跑。自定义研究侧栏以目录为选择单位，同目录的多个上游 workspace 不在其中拆分选择。remote exec-host 文件读本轮未支持，遇到 remote-only 会话会显式失败，不会错读本地同名路径。
- **抓取回退**：它只救援本地失败（超时、跨源重定向、不支持的内容类型、传输错误、5xx）；不救援 4xx、
  被阻断的 URL、非法 URL 或用户取消。API 回退文本携带来源标记，并隐藏最终 URL。
- **凭据**：回退只读取 API-key ref；DeepSeek 账号会话可以驱动 chat 与搜索，但不能驱动回退。
- **平台**：macOS 是已测基线；Linux 通过 npm 预期可用；Windows 与完整 Desktop 路径不在承诺范围内。

## 开发注记

<details>
<summary>维护者的工作上下文 —— 点击展开</summary>

以下是仓内文档，不是本包说明：[插件作者入口](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/guides/plugin-authoring.md)、
[新增一个研究角色](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/.agents/skills/adding-a-research-role/SKILL.md)、
[发布与版本](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/release.md)。
上面的安装步骤才是已验证的路径；发布制品由仓库的构建与发布导出流程生成（裸 `npm pack` 不是发布路径）。

</details>

## 许可证

MIT —— 见 [LICENSE](LICENSE)。
