# Deep Research 安装与使用手册

| | |
|---|---|
| 版本 | {{version}} |
| 安装包 | `{{tarballName}}`（与本手册同目录） |
| 打包日期 | {{date}} |
| sha256 | `{{sha256}}` |
| 兼容基线 | DSH `engines.dsh`（当前 `{{dshEngine}}`）+ Node `^22.19.0 \|\| >=24.0.0` |
| 平台 | macOS 已验证；Linux 预期可用；Windows 与完整 Desktop 路径未承诺 |

> 当前发布形态 = 本地 tarball（§四 C）。npm / Plugins 页 / 市场 Discover 是 staged：本包还没发布到 npm，先按本手册装。

## 一、这是什么

Deep Research 是装在 **DeepSeek Harness（DSH）** 里的一套研究班子：你在 Web 界面里问一个问题，Lead 拆题、Scout 找来源、Analyst 读材料、Critic 挑错，最后交付一份每条关键结论都带出处的报告。

安装形态 = **DSH 插件（bundle）+ 一个专用配置（DSH 里叫 profile；本手册用 `deep-research`）**。它不是独立应用：不提供自己的运行时、启动器或安装器，只给 DSH 增加 5 个研究角色、研究驾驶舱、抓取回退与随包的研究手册。

它不建第二个启动器、不改 `web-startup` 的命令行、不写你的项目目录、不删你的数据。安装副本在 profile 的 `node_modules/dsh-deep-research-pack/`；研究产物在你选的工作区；deep-research 自己的设置只在 `$DSH_HOME/deep-research/`。

## 二、前置

| 项 | 要求 |
|---|---|
| 运行时 | 你自己的 `dsh`（npm 全局安装或官方 Desktop 内置）。`dsh --version` 必须在 `engines.dsh` 范围内（当前 `{{dshEngine}}`）。本包不提供、不升级、不签名 `dsh` |
| Node | 满足 `engines.node`（`^22.19.0 \|\| >=24.0.0`） |
| CLI 安装 | PATH 上有 `pnpm`；团队层需要可访问的 registry（或已缓存/预装） |
| 模型凭据 | 安装与首启不调用模型；跑研究需要 DeepSeek API key 或账号登录 |
| 工作区 | 可写目录；不要指向 `$HOME`、`$DSH_HOME`、安装树或它们的祖先 |
| home | 下文用默认 `DSH_HOME`（`~/.dsh`）；自定义 home 时替换。要干净环境：`DSH_HOME=<dir> dsh --profile deep-research` |
| 界面面 | 只支持 Web；官方 Desktop 仅互操作；headless/SDK/ACP 不在本包支持范围 |

**版本门**：registry/path spec 在写入依赖前检查，不匹配时 `nothing was installed`；git/tarball spec 可能装后判定并修复；启动时还会再查一次。不要默认用 exemption；确需接受风险时，只对 exact package + exact dsh version 授权。

## 三、选择运行时与安装方式

先看你的运行时：

| 运行时 | 适用 | 本手册支持 |
|---|---|---|
| npm 全局 `dsh` | Web（主路径） | 是 |
| 官方 Desktop 内置 `dsh` | Desktop 互操作 | 是（应用内插件页） |
| 源码 checkout | 本仓开发 | 否（见开发文档） |
| Python wheel / 容器 | 其他部署形态 | 不在本包范围 |

再看装包入口：

| 方式 | 适用 | 当前状态 |
|---|---|---|
| 离线 tarball | 所有人 | **唯一可用**（§四 C） |
| 应用内 Plugins 页 | 发布后 | staged（未上 npm，§四 A） |
| CLI（`--profile` 转发 pnpm） | Web 自动化 / 离线 / headless、SDK、ACP | tarball 形式现在可用（§四 C）；npm 包名形式发布后（§四 B） |
| 市场 Discover | 发布后 | staged（§四 D） |

**现在装：§四 开头建 profile → §四 C 的 tarball 命令。** A/B/D 是发布后或自动化路径，首次安装不用读。

## 四、安装

### 先建专用配置（仅首次）

已经有一个能用的 `deep-research` profile 就跳过这一步，直接从 A（发布后）或 C（现在）装包。

```sh
# 只做一次：建一个专用配置（已有 deep-research 就跳过）
# 注意：--from-default-profile 是替换，会删掉该配置原有的依赖与你加的配置
dsh --profile deep-research --from-default-profile web --dump-default-config
```

这条命令只创建 profile，不装包。CLI 对未知名 profile 首次只初始化 `dsh-base`，不会自带 Web 应用，所以顺序不能反。

### A. Plugins 页（发布后路径；当前 staged）

1. 已有 `deep-research` profile（仅首次需要本节开头那条命令；不要重复）。
2. `dsh --profile deep-research` 启动。
3. 打开 Plugins 页，安装 `dsh-deep-research-pack@{{version}}`（来自包名或已配置的索引）。
4. 同页找到 `agent-team-profile`（标记 official/optional），打开；完整多角色研究需要它（doctor 把缺失记为硬失败；只做快问快答可跳过，但团队任务不可用）。
5. 重启 profile，让新装的插件生效。

Desktop 的 Plugins 页管理 application-owned `desktop` profile，装进去是互操作形态，不是 `deep-research` 主路径。npm/source `dsh` 不能管理 `desktop`；Desktop 自带的 carrier 可以，但第三方说明默认不把它当用户路径。

### B. CLI 装包（Web 自动化 / 离线 / headless、SDK、ACP）

前置 = 本节开头的 profile。CLI 安装是面绑定的：npm/source `dsh` 不能管理 `desktop`；headless/SDK/ACP 没有 Plugins 页，用显式 profile 走同一条命令。面向 Web GUI 用户时，CLI 仅 `dsh web` 自动化：

```sh
# 团队层版本必须等于运行中的 dsh --version
DSH_VER="$(dsh --version)"
dsh plugin --profile deep-research add dsh-deep-research-pack@{{version}}
dsh plugin --profile deep-research add "@deepseek-ai/dsh-experimental-agent-team-profile@$DSH_VER"
```

不要用 `@latest` 装团队层：它在 registry 上的 `latest` 不指向当前 DSH 版本线，CLI 侧只认 exact 版本。

### C. 本地 tarball（当前唯一发布形态）

{{version}} 现在就走这段；npm 发布前不要走包名或 Plugins 页。

```sh
# 团队层版本必须等于运行中的 dsh --version
DSH_VER="$(dsh --version)"
dsh plugin --profile deep-research add file:/path/to/{{tarballName}}
dsh plugin --profile deep-research add "@deepseek-ai/dsh-experimental-agent-team-profile@$DSH_VER"
```

- 把 `/path/to/{{tarballName}}` 换成你下载的安装包（与本手册同目录）。
- **“装成功”有三个独立状态**：pnpm 成功 / dependency 写入 / `dsh.profile.bundles` 含本包。只有第三个让功能存在。
- 装/卸插件后**必须重启 profile**；只改配置的 patch 在 HMR 开启时可能即时生效。

### D. 市场 Discover（staged）

`_dist/market.json` 是 staged 空索引（`plugins: []`），不承诺可安装；npm 发布前只用 §四 C。发布后按 Plugins → Experimental plugins → More 打开 Custom plugin markets，到 Discover → Add index source 添加托管地址。

## 五、首次启动

```sh
dsh --profile deep-research
# 或先指定工作区：
DEEP_RESEARCH_WORKSPACE="$HOME/projects/acme" dsh --profile deep-research
```

DSH 会打印带 token 的 URL；浏览器打开即进首屏。token URL 是本机秘密，不要截图、转发或写日志。

- 未指定工作区时，首屏起步卡有「选择项目目录」：选完研究产物写到该目录；下次启动会记住（浏览器提示键；换浏览器需重选）。
- 首屏 = Orca 品牌 + 工作区标题 + 起步卡（4 张起题灵感与预期产出微标 / 最近研究续接 / 凭据提示 / 选择项目目录）；默认 preset = Deep Research Lead；右栏默认收起，打开会话后提供「研究状态」（顶部可切「进度与覆盖 ↔ 推理脉络」）与交付/预审期「终稿」宽幕精读台；左侧全局「研究工作台」聚合「全部研究智库」与「研究打法与偏好」。
- 项目默认：在全局「研究工作台 → 研究打法与偏好」顶部设置，或经 `/` 呼出 `/research-defaults`；只存深度 / 输出 / 来源，不选 = 自动（纯自动时输入框左侧胶囊静默隐身，设过值或需检查时自动显性化）；方法默认同在「研究打法与偏好」内嵌方法库维护。
- 工作区解析优先级：`DEEP_RESEARCH_WORKSPACE` > `$DSH_HOME/deep-research/settings.json` 里保存的工作区 > 首屏选择。`header.cwd` 是会话初始目录；后续 `working_directory` 不改变它，也不改变沙箱可写根。
- 原生首启只有 token 门，没有欢迎向导；首屏由本包的 client/startup 行回答。

### 第一次研究

1. 打开终端打印的 URL。
2. 首屏选一个项目目录（未选时起步卡会提示），然后问一个研究问题，一句话到一段话都行。
3. Lead 先问三件事：研究类型 / 要多深 / 报告语言与时间范围——一张卡选完（快问快答型跳过计划确认）。
4. Lead 给计划；确认后组队开跑。
5. 期间不用盯：右栏「研究状态」看流程轨道、活动流与等你决定的挂起问题；需要你补事实或审阅时才会停。
6. 交付审阅：先读「终稿」的读者版；确认后落 `final/v<N>.md` 与 `final/readable-v<N>.md` 并 present 两份。

产物：

```text
<工作区>/
  method-library.md        # 方法库
  research-defaults.json   # 项目研究默认（可选；不选 = 自动）
  drt_<slug>/              # 每场研究
    question.md topics.md plan.md
    evidence/              # 每条 [来源: evidence/xx.md] 的落点
    findings.md review.md
    final/v1.md            # 审计版
    final/readable-v1.md   # 读者版
  archive/                 # 已交付归档
  _abandoned/
```

## 六、验证

界面可见的变化（先看这几处）：

- 左侧导航出现全局「研究工作台」（全部研究智库 / 研究打法与偏好），设置弹窗收敛为「通用设置 + 模型」两栏（无工程开发者设置项）。
- 打开一个研究会话后：右栏展示「研究状态」（顶部支持「进度与覆盖 ↔ 推理脉络」切换）；终稿在交付或审阅期自动出现并支持宽幕三栏精读。

机器核对（可选）：

```sh
dsh --profile deep-research --dump-config        # 组合树：完整清单见附录 A
dsh --profile deep-research --no-open --port 0   # 真启动：应打印 dsh web: http://…/?token=…
```

`--dump-config` 的完整 id 清单与期望见附录 A；stderr 不应有 `patch: entry "…" not found`。真启动不应出现 `did not activate` / `ERR_MODULE_NOT_FOUND`。

只读诊断（不写 profile）：

```sh
"${DSH_HOME:-$HOME/.dsh}/profiles/deep-research/node_modules/.bin/dsh-deep-research-doctor" \
  --profile deep-research --install-only
```

## 七、配置

日常只需要三项：

- **工作区**：启动前 `DEEP_RESEARCH_WORKSPACE=<dir>`，或首屏选择；优先级见 §五。研究产物只写这个目录。
- **模型凭据**：Models 页 / credentials 服务 / 启动环境变量 / `$DSH_HOME/.credentials.yaml`。凭据不进 profile patch；本包只按 ref 读取。搜索与抓取回退都用 `DEEPSEEK_API_KEY`（回退缺失时标 `fallback unavailable`，只走本地）。
- **抓取回退开关**：Settings 页里的 `research-fetch-fallback.enabled` 可即时开关；超时等其余字段要改 profile patch 或用 `--patch`（见附录 A）。

deep-research 自己的设置文件（工作区、上次会话）= `$DSH_HOME/deep-research/settings.json`，无秘密；不是 DSH 全局设置，也不是 profile patch。

配置层（patch 优先级、整份替换、`!!js`、`--dump-config`）属于维护者细节，见附录 A。

## 八、升级

停掉正在跑的 profile，然后按当前发布形态装新版本的 tarball（与 §四 C 同一条命令）：

```sh
# 把 <new-version> 换成新版本号；路径换成你下载的位置
dsh plugin --profile deep-research add "file:$HOME/downloads/dsh-deep-research-pack-<new-version>.tgz"
dsh --profile deep-research
```

npm 发布后也可以用 Plugins 页的 Update，或 `dsh plugin --profile deep-research add dsh-deep-research-pack@<new-version>`（把 <new-version> 换成新版本）。

- 装/卸插件后**必须重启 profile**；只改配置的 patch 在 HMR 开启时可能即时生效。
- 工作区数据不随包升级；方法库不被覆盖；内容（手册/模板）随包版本，新开 Lead 会话生效。
- 没有命令级回滚：回退 = 把旧版本重新装一次。升级前记下当前版本；旧包必须满足运行中 DSH 的 `engines.dsh`。工作区数据不回滚。

## 九、卸载与数据

```sh
dsh plugin --profile deep-research remove dsh-deep-research-pack
dsh plugin --profile deep-research remove @deepseek-ai/dsh-experimental-agent-team-profile  # 不需要团队层时
rm -rf "$DSH_HOME/profiles/deep-research" "$DSH_HOME/deep-research"                         # 要删 profile/设置时
```

卸载只回收包与 patch 层；工作区产物保留（`method-library.md`、`research-defaults.json`、`drt_*`、`archive/`、`_abandoned/`）。`$DSH_HOME` 的会话/凭据/Workspace 登记是 DSH 的，本包不删。安装副本里的 `node_modules/.bin/dsh-deep-research-doctor` 随包删除——它是只读诊断入口，不写 profile。

| 事实 | owner | 卸载后 |
|---|---|---|
| presets / skills / 手册 / 模板 / 启动行 | 包 | 删除（随包） |
| `deep-research` profile + 团队层 | 用户 / DSH | 保留；显式删 profile 才消失 |
| `$DSH_HOME/deep-research/settings.json` | 包 / 用户 | 保留；删目录即重置 |
| 工作区 `drt_*` / `archive/` / `_abandoned/` / `method-library.md` / `research-defaults.json` | 用户 | 保留；用户自己删 |
| 会话 / 凭据 / Workspace 登记 | DSH | 保留（DSH 语义） |
| 浏览器提示键 / 侧栏布局 | 浏览器 | 保留；清站点数据 |

完整逐事实数据卡（owner/authority/source/mechanism/scope/readers/writers/rebuildability/retention）= [pack README §Data](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/packages/deep-research-pack/README.md#data)。

## 十、故障排查

| 现象 | 判断 | 处置 |
|---|---|---|
| 装完界面没变化 | 没重启 profile，或装进了别的 profile | 重启；`dsh --profile deep-research --dump-config` 确认 roster |
| 安装命令 127 / 失败 | pnpm 缺失或 registry 不通 | 先装 pnpm；看输出末尾 `diagnostics: …/pnpm.log` |
| `engines.dsh` 不匹配 | 宿主版本超出包声明的范围；registry/path 可能装前拒绝，tarball/git 可能装后判定并修复 | 升级/切换 DSH，或装匹配的包版本；不要默认用 exemption |
| 团队工具缺席 | 团队层没开 | Plugins 页打开 `agent-team-profile`，重启 |
| 没有模型 key | 首屏凭据提示 | Web 里用账号登录，或配 `DEEPSEEK_API_KEY`；搜索可用、抓取回退降级为本地 |
| 端口占用 | listener 报 EADDRINUSE | `dsh --profile deep-research -- --port <free>` |
| profile 半装 | 上次安装中断 | `dsh plugin --profile deep-research remove dsh-deep-research-pack` 后重试 |
| Desktop 装完没变化 | 装进了 `desktop` 或别的 profile | Desktop 走自己的 Plugins 页；主路径是 `deep-research` profile |

## 十一、安全与平台

- **token URL**：本机秘密；不要截图、转发或写入日志。默认只在本机监听。
- **远程/反代**：不要 wildcard bind；用具体地址 + 反向代理 + TLS，并配置 `--trusted-host`。`--public-url` 只做广告，不授予信任；`--trusted-host` 才放行代理 authority。
- **凭据**：走 env / credentials，不写进 profile patch；不要把 `.credentials.yaml` 或会话日志当研究备份。
- **出网**：搜索 query 与回退时的目标 URL 会发给 DeepSeek；本地抓取成功时页面不出本机。
- **平台**：macOS 已验证；Linux 预期可用；Windows / 完整 Desktop 路径未承诺。不支持 headless/SDK/ACP 的驾驶舱面。

## 附录 A：高级配置（patch 层与机器核对）

DSH 的配置层从低到高：Config schema 默认值 → bundle patch（本包默认值）→ profile patch（用户/设置页）→ home patch（`$DSH_HOME/cordis.patch.yml`，同 home 所有 profile）→ CLI `--patch` → app args/env/credentials → 客户端状态。后层赢。

- **默认值**在 bundle patch，随包版本发布；用户覆盖留 profile/home patch。
- **整份替换**：patch 对目标 row 的 `config` 是整份替换，不是字段合并。只写 `port` 会丢 `host` 等必填字段，required plugin 可能在 boot 时失败；要么写全，要么只覆盖非必填字段。
- **`!!js` 表达式**：row 保留表达式时，`--port` 等 app 参数才能压过 config；用户 patch 换成字面值后，参数会被静默忽略。
- **Settings 页**：只有 `research-fetch-fallback.enabled` 标了 `.volatile()`，可即时生效；超时等其余字段不是 volatile。
- **组合树（`--dump-config`）**：应出现 `preset-{lead,scout,analyst,critic,method-editor}`、`preset-{research-worker,research-wave}`、`research-content`、`research-defaults`、`research-guards`、`research-client`、`research-startup`、`research-fetch-fallback`、`tool-present`、`session-query-sqlite`；同时改写 base 的 `web`（检索）、`llm-deepseek`（重试）、`session-query-sqlite`（会话检索）与 `agent-preset-registry`（默认 preset = lead）。打开团队层时还会有 `ui-agent-team`；stderr 不应有 `patch: entry "…" not found`。

## 已知限制与延后工作

- 首屏工作区是 best-effort；浏览器已有 saved Session 时可能打开上次工作区，client 会尝试切回。
- 首屏「选择项目目录」走 native chooser；browse-only 部署没有专门的目录浏览 UI。
- 团队机制层是 experimental：上游可能改 API 或撤能力；版本必须匹配运行中的 DSH。
- 一个工作区一条 pack 版本线；run bundle 无自动 GC，删除是用户显式动作。
- 本包不使用 attachments / spill / KB-RAG / storage domain；会话删除与附件 GC 是 DSH 边界。
