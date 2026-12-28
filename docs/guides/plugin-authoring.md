# 插件作者入口（在本仓改 DSH 插件内容）

> 层：指南。本页是 DSH 插件作者文档 tier 的**本仓投影**——上游正本 = `vendor/dsh/` 的 `docs/cordis-tutorial/`（七讲，keyless 可运行）+ `docs/user/develop/{basic,framework,practice}` + `docs/user/develop/basic/publish.md`。本页只回答"在本仓改插件内容，落在哪、怎么验"。

## 为什么要有这一页

开发本插件时，coding agent 同时读**两个仓库**：本仓（插件内容）与 `vendor/dsh/`（机制本体）。
两边沿用同一套概念时，同样的检索模式与判断标准都成立；哪边自造词汇，agent 就要在哪边重建
一套局部模型（仓外语料 `_agent_ready_development/repo-harness/09-plugin-author-entry.md` §4——
钉版与路径登记 = [reference/external.md](../reference/external.md)，仓内不可解析）。
本页把本仓的落点钉在那些概念上。

## 词汇（与 DSH 对齐，不允许自造同义词）

| 术语 | DSH 定义 | 本仓落点 |
|---|---|---|
| plugin | 导出 `apply(ctx)` 的 TS 模块；注册即 `apply(ctx)`，配置经 cordis schema 校验 | 本仓自写插件：`src/index.ts`（Host 主入口：`researchRun` 投影、Lead `agentTeams` 自动开启与会话标题兜底）、`src/client/index.ts`（client 半：驾驶舱 + 首屏工作区恢复）、`src/client/contract/startup.ts`（纯谓词）、`src/content/index.ts`（手册 runtime context）、`src/startup/index.ts`（工作区登记/会话）、`src/defaults/index.ts`（项目研究默认：`research:defaults` 注入 + `/research-defaults` host command，D50）、`src/fetch-fallback/index.ts`（抓取回退 provider）、`src/guards/index.ts`（工具单调守卫与写后反馈）、`src/method-library-tool.ts`、`src/review-readiness-tool.ts`、`src/research-tools.ts`、`src/evidence-tool.ts`（窄 Host 工具写边界审查见 [review-standards.md](../contracts/review-standards.md) RS6）；新插件从 `vendor/dsh/docs/user/develop/basic/` 起步 |
| bundle | 你编写与分发的单位（`dsh.bundle`）——回答"这个包贡献什么"，是插入/覆盖 plugin rows 的 patch 层 | `packages/deep-research-pack/cordis.patch.yml` + 包内 `presets/`、`skills/` |
| profile / profile 归属 | 用户 `dsh --profile <name>` 启动的环境（`dsh.profile`）；三种归属 = shipped template / custom profile / application-owned | 本仓 = custom `deep-research`（CLI 引导建；当前用本地 tarball 装包，npm/Plugins 为 staged）；开发镜像同名；`desktop` 归官方 Desktop；profile 不是发布物、不是隔离边界 |
| app surface | profile 起的 surface（Web / headless / SDK / ACP / Desktop） | 本包 = Web（`dsh.client.platform: web`）；Desktop 仅互操作；headless/SDK/ACP 不在支持范围 |
| preset | 一个 agent 形态：persona 行 + 时钟行 + skills + 工具行 | `presets/<role>.patch.yml`（preset 行）+ `presets/<role>/skills/`（角色清单 = 盘上 presets/） |
| patch / overlay | 层叠覆盖条目（id 定向的 config 覆盖、禁用、插入） | `tools/record/research.overlay.yml`（源码域通道的镜像源） |

**Nothing is both**：bundle 与 profile 是两个 manifest 的两种东西，别把本包写成 profile。M1 安装形态（[contracts/run-forms.md](../contracts/run-forms.md)）不改变这条：包仍是 bundle；profile 由用户在 DSH 里创建/启动（`--from-default-profile web` + 本地 tarball 装包；npm/Plugins 为 staged），不是第二种分发单位。本包没有 launcher/scaffold，只有 bundle 内的启动行与安装形状诊断 doctor。

## 参与阶梯（本仓版本；DSH 原表见仓外语料 `repo-harness/04`——登记处同上）

> 编号 S0–S3（S = 阶梯层级）；DSH 原表用 L0–L3，本仓改 S 前缀与评估五面 L0–L4 分离（编号消歧规则见 [docs/AGENTS.md](../AGENTS.md)）。

| 层级 | 本仓首选入口 | 典型变化 | 何时升级 |
|---|---|---|---|
| **S0 组合** | cordis 行 config、bundle 行、preset 行、profile 层 | 换 provider、调超时、开关并行、改工具行参数 | 配置表达不了新行为 |
| **S1 扩展点** | preset（persona / 时钟 / skills / 工具行）、`SKILL.md`、插件代码（`src/client/` 槽与页签；`src/fetch-fallback/` 注册 provider） | 新增研究角色、新增方法论 skill、调整工具面、新增观察面槽位 | 需要一项**可替换的完整能力** |
| **S2 capability seam** | Service Definition + Provider + Consumer | 新的研究能力接缝（本仓尚无） | 现有扩展点表达不了循环驱动 |
| **S3 core loop** | `agent-loop`（vendor 所有） | 改默认循环 | 本仓**不直接改**（vendor 只读铁律）；走上游 + 升 pin |

阶梯不是价值排序：S0 的部署替换是完整系统能力，S3 只是影响面最大。**横切义务**：任何层级
新增"模型可见"的事实时，必须同时扩展 `SessionEventMap` 并从日志可投影（model-visible ⟺
logged）——pack 行只引入**现成**能力，这项义务落在 vendor 面；本仓自写 client 注册 Orca 品牌、研究态势/终稿/引导页签、全局「研究工作台」与观察面槽位。工作台方法编辑走 Method Editor 窄 host 工具，项目默认块经 `/research-defaults` host command 写 workspace 文件（D50）。client 不直接写 bundle 文件，也不新增会话事件类型。

## 新行为落在哪：按顺序问归属

1. 只是替换配置或组合？→ 阶梯 S0（改 cordis 行 / bundle 行；证据跑评估面 L1+L2 冒烟）；
2. 能由现有 preset / skill / 工具行表达？→ S1（先看有没有可复制的范本）；
3. 是需要可替换 Provider、由 Consumer 通过稳定 Service Definition 使用的完整能力？→ S2；
4. 无论哪层，它是否新增模型可见、且必须在 reload / resume / fork 后重建的事实？→ 横切
   （SessionEventMap + 投影，vendor 面）；
5. 现有扩展点与 seam 都表达不了循环驱动？→ 才论证 S3（含升 pin 与流程合同重校）。

## 范本（照着改，别从零发明）

| 任务 | 范本 | 附带流程 |
|---|---|---|
| 新增研究角色 | `packages/deep-research-pack/presets/critic/`（skill 隔离最干净） | [`.agents/skills/adding-a-research-role`](../../.agents/skills/adding-a-research-role/SKILL.md) |
| 新增方法论 skill | `presets/lead/skills/synthesis/SKILL.md`（frontmatter `name`/`description` + 方法论正文） | 同上 |
| 新增/修改 bundle 行 | [pack bundle](../../packages/deep-research-pack/cordis.patch.yml) → [生成器](../../tools/record/render-overlay.ts) 渲染 overlay | `overlay-fresh` 检生成物；[boot-run](../../tools/channel/boot-run.sh) 检发布集与安装镜像 |
| 换行业研究思路 / 增改打法与视角 | 先分清引擎与思路，按 [research-customization.md](./research-customization.md) 配方表改齐 | `verify` + `pnpm test` + L1（详见该指南） |
| 新增机械门禁 | `checks/verify/verify.ts` + `docs/testing.md` §L0 | [`.agents/skills/writing-a-gate`](../../.agents/skills/writing-a-gate/SKILL.md) |
| 跑一次研究 | `packages/deep-research-pack/content/templates/run/` | [`.agents/skills/running-a-research-run`](../../.agents/skills/running-a-research-run/SKILL.md) |

## 证据义务（改哪面跑什么）

下表命令（L1/L2/真模型档）均须先 `source tools/env.sh`——否则脚本自拒 exit 2（正本 = 根
AGENTS.md §命令速查）：

| 改动面 | 最小可信证据 |
|---|---|
| 角色 preset 行形状（`presets/<role>.patch.yml`：dsh-agent-preset 行 + config.plugins + skills/） | `node checks/verify/verify.ts`（`preset-structure` / `row-deps` / `role-list-sync`） |
| 接线（roster、bundle 行、skills 隔离） | `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`（L1 真挂载） |
| 安装形状（pack → 干净 profile → plugin add） | `node checks/smoke/release.entry.ts`（L2） |
| persona / skill 文本（模型可见） | 追加 `node checks/smoke/l4-lite.e2e.ts`（真模型档） |
| docs / AGENTS | 追加 `node probes/behavior/entry-chain-probe.ts`（真模型档） |
| 门禁本身 | 注入回归看红 → 还原 → 绿（流程正本 = [writing-a-gate 技能](../../.agents/skills/writing-a-gate/SKILL.md)；台账 = `docs/testing.md` §L0） |

### 自写代码的证据阶梯（驾驶舱与未来 `src/` 套件；test-strategy 语料五台阶移植）

本仓自写的插件代码（当前 = 驾驶舱 D18 + 抓取回退 D31 + host 半工具/投影行；未来任何 `src/` 套件同表对号）
按五个台阶逐级抬高入口真实性——跳过任何一级都有对应的静默失效形态。选层程序 =
[adding-a-test-asset](../../.agents/skills/adding-a-test-asset/SKILL.md)（本表只登记本仓现有载体，不复制判断规则）：

| 台阶 | 本仓证据 | 载体 |
|---|---|---|
| ① 导出形态守卫 | `src/index.ts` / `src/client/index.ts`：named exports（`inject` / `apply`）在场、无 `export default`、`inject` 为字符串数组 | `tests/pack/contract/export-shape.spec.ts`（keyless 秒级） |
| ② 行为 / 谓词 | `src/lib/` 每个折算谓词有正例 + 错误路径用例，同 diff 交付 | `tests/<domain>/*.spec.{ts,tsx}` |
| ③ 注册生命周期与原语装配 | 静态全量包 `scoped.effect(...)` + **DSH 生产原语进程内直挂**（`Context`/`SlotRegistry`/`LocaleRuntime`/`SidebarRightTabRegistry`/`SessionProjectionRegistry`/`ToolRuntime` 验 dispose 撤回、重挂洁净与服务不受牵连，详见 [DSH 原生测试武器库](../testing.md#dsh-native-test-weapons)）。host 半同样对号：`method-library-tool` 的 3 工具 + 1 投影在真 `ToolRuntime`/`SessionProjectionRegistry` 上验 dispose；`fetch-fallback` 的 `web` provider 注册因 fetch 闭包被 `layering` 禁止进 `tests/`，证据住其专有 e2e 车道 | verify 门禁 `client-effect-wrap` + [browser-plugin.spec.ts](../../tests/cockpit/client/browser-plugin.spec.ts) / [host-projection-plugin.spec.ts](../../tests/pack/contract/host-projection-plugin.spec.ts) / [method-library-tool-hmr.spec.ts](../../tests/pack/contract/method-library-tool-hmr.spec.ts) / [fetch-fallback.e2e.ts](../../checks/smoke/fetch-fallback.e2e.ts) |
| ④ 真实组合 | 两级：**进程内真 Loader** 读真 `cordis.yml`（证 YAML → `unwrapExports` → `apply` 这条链，以及 `disabled: true` 真的阻断挂载——出厂面收窄的第一类语义）+ **发布形态** pack 构建产物经真 DSH web 装载（挂载失败只有真会话抓得到） | [loader-composition.vendor.spec.ts](../../tests/vendor/loader-composition.vendor.spec.ts) / [bundle-composition.vendor.spec.ts](../../tests/vendor/bundle-composition.vendor.spec.ts) + `client-load.entry`（真浏览器断言清单） |
| ⑤ 组装面 | persona、全部 request/header 与四处 user/message 注入（工作区指令 / skill 目录 / 运行时上下文 / 时钟序列）走 snapshot-replay B 层（组装请求 diff）；用户可见面走 C 层渲染金标准 | `snapshot-replay.entry` + 场景声明 [snapshots/replay/research-face/snapshot.json](../../snapshots/replay/research-face/snapshot.json) |

## 交付与部署形态（本包怎么送到用户手里）

完整运行形态合同（M1 安装 / M2 独立开发 / M3 移交、P/H/W 归属、升级/回滚、冷启动证据）=
[contracts/run-forms.md](../contracts/run-forms.md)；本节只保留作者面的拓扑。

DSH 的规则（上游正本 = `vendor/dsh/docs/user/develop/basic/publish.md`）：**bundle 是你编写与
分发的单位，profile 是用户启动的环境，二者互斥**。本仓据此的交付拓扑：

| 参与方 | 形态 | 谁提供 |
|---|---|---|
| DSH 本体 | 平台（`@deepseek-ai/dsh-base` + `dsh-web-app` 两个 bundle） | 用户装 DSH |
| 本包 | 一个 bundle（`dsh-deep-research-pack`） | 本仓 |
| 团队机制层 | DSH 0.3.0 原生内置（`agent-team` / `tool-agent-team` / `ui-agent-team`，**N1 原生插件**，原实验层已合流退役） | vendor（本包**故意不重复 insert** 团队行——Host 仅对 `lead` 根会话开启 `team/mode`） |
| 研究工作区 | 会话 cwd 的目录；只承载研究产物（`drt_*`/`archive/`/`_abandoned/`/`method-library.md`）；用户任意目录，开发实例 = `research-workspace/` | 用户目录（首屏选择/`DEEP_RESEARCH_WORKSPACE`） |
| 内容注入 + 启动行 | `src/content`：把 `content/manual.md` 以 runtime context 注入；`src/startup`：读 `$DSH_HOME/deep-research/settings.json`/登记工作区/best-effort 会话 | 本包（D40） |
| 项目研究默认 | `src/defaults`：`research:defaults` runtime context + `/research-defaults` host command；`research-defaults.json` 住 workspace | 本包（D50） |
| 安装形状诊断 doctor | `dsh-deep-research-doctor`：profile roster/版本/原生团队状态/工作区/凭据；不安装、不启动、不装载插件 | 本包 `packages/deep-research-pack/scripts/doctor.mjs` |

**内容不落工作区**：研究手册由 `src/content` 以 runtime context 注入每个角色；NODES/判型库是
Lead 的 skills；模板在包内 `content/templates/run/`。用户项目自己的 `AGENTS.md` 仍由
agent-instructions 注入，冲突时项目优先。安装步骤（用户视角）与前置 = [`_dist/安装手册.md`](../../_dist/安装手册.md)；
包合同 = [pack README](../../packages/deep-research-pack/README.md)；诊断 = 包内只读
`dsh-deep-research-doctor`（tarball 装法用安装副本内脚本全路径）。

本仓开发面的生成物各有生成器与新鲜度门禁（漂移即红）：`tools/record/research.overlay.yml`
（`tools/record/render-overlay.ts` → `overlay-fresh`）、run 通道 profile 镜像
（`tools/channel/boot-run.sh` 幂等重建，逐文件漂移检测）、dist 导出手册（`tools/release/export-dist.ts`
→ `dist-manual-version`——一条命令出 tarball + 安装手册到 `_dist/`，tarball 不进库，
手册 tracked；版本动必须重导出，导出不是发布）。

## 改动影响面（添 / 换 / 删要一起动什么）

一次改动往往牵动多处；漏一处的表现是"本地对、部署错"或"静默不生效"。本表是**文件级**影响面；
**执行程序**（必跑哪些面、生成物与检查的次序、done 判据）的唯一 owner =
[guides/dev-loop.md §2 任务型路由表](./dev-loop.md)。按下表一次改齐：

| 你要做的事 | 必须一起动 | 最小证据 |
|---|---|---|
| 加/换一条 bundle 行（host 共享面） | `cordis.patch.yml` → `node tools/record/render-overlay.ts` 重渲染；行引用的 `@deepseek-ai/*` 进 `peerDependencies` | `overlay-fresh` / `row-deps` 门禁 + L1 真挂载 + L2 安装形状 |
| 加一个研究角色 | 按 [`adding-a-research-role`](../../.agents/skills/adding-a-research-role/SKILL.md) §2 的同步面逐项做（清单以技能为准） | `preset.e2e` 真挂载（L1）+ `preset-structure` / `role-list-sync` |
| 加一个方法论 skill | `presets/<role>/skills/<n>/SKILL.md`（frontmatter `name` 逐字等于目录名）；persona 若点名 skill 名须同 diff 对账（各 preset 的 persona 均有硬引用） | `preset-structure` + L1 的 skills 隔离断言 |
| 改研究手册 / 模板 | 改 `packages/deep-research-pack/content/`（手册/模板）；模板路径由 `research_pack_root` 插值 | `content-shape` 门禁 + `snapshot-replay` B 层 + `l4-lite` 真模型 |
| 加部署脚本 / bin | `package.json` 的 `files` + `bin`（当前只有诊断 doctor） | `release.entry`（L2：真装一次，装完能跑） |
| 加观察面 client 面能力 | `src/client/` + `tsconfig.client.json` 的 include + `dsh.client.inject` + keyed 字面量进 `keys.ts` | `client-load.entry`（真浏览器）+ `client-keys` 门禁 |
| 改**现有**观察面页签（最频改动） | 页签 → 文件 → 职责的构成正本 = [contracts/client-ui.md §2](../contracts/client-ui.md)；折算住 `src/lib/`（纯函数，别在组件里堆逻辑）；新路径进 contracts/client-ui.md 登记 | `client-load.entry`（页签可点可读；失败留 png/html/console/meta）+ `docs-reference-fresh` / `client-keys` 门禁 |
| 改 persona / skill / 手册文本（模型可见） | 同 diff 跑真模型档；运行中的 web 缓存 boot 文本，须重启通道 | `l4-lite.e2e`（真模型档） |
| 换 vendor pin | `tools/build/vendor-build.sh` 全链重建 + 逐条重审 | [bumping-vendor-pin 技能](../../.agents/skills/bumping-vendor-pin/SKILL.md)（流程正本；历次轮次见归档） |
| 改 profile 镜像 | 不手改——改 pack 源后跑 `bash tools/channel/boot-run.sh`：组合不完整/缺席时它重建，漂移时它 **exit 1** 并打印 `rm -rf <profile>` 补救（直接 `dsh --profile deep-research` 会静默用旧镜像） | boot-run 漂移检测（fail-loud） |

**一句话规则**：源改一处（pack），生成物跑生成器，证据按面选档（keyless 证管道 / 真模型档
证 agent 行为），部署形状变更追加 L2。

## 继承边界（哪些是 DSH 开发机制，哪些是插件交付合同）

- **插件交付合同（必须继承）**：bundle/profile/patch 语义、`engines.dsh`、README 与安装说明形状、
  安装/升级/卸载生命周期、数据卡。这些直接决定用户能否装、能否退、数据在哪。
- **DSH 自身的 development harness（可选继承）**：`AGENTS.md`、Agent Notes、gates、review 纪律。
  它们服务“改 DSH/本仓”的 agent；本仓选择继承是为了自持与可审计（逐行三态见
  [discipline-matrix](../reference/discipline-matrix.md)），不是插件发布的强制形态。
- **可迁移原则**：一个事实一个 owner、生成物有生成器、决定有记录；是原则，不是复制形态。
