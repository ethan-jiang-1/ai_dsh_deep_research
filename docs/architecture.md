# 架构：repo 形态、组合层与通道选型

> 层：顶层总架构（为什么这样分层与组合）。工程范式照搬 `ai_dsh_company`（解剖报告见 [dsh-plugin-repo-anatomy](../notes/archived/process/2026-09-24-dsh-plugin-repo-anatomy.md)）；DSH 机制的权威在本仓 `vendor/dsh/` pinned submodule（tag 与钉 commit 正本 = [AGENTS.md](../AGENTS.md) + `.gitmodules`；绝对只读铁律由 `vendor-pin`/`vendor-clean` + pre-commit 写边界把守，仅人类显性要求下同步官方上游调整，[vendor-submodule Note](../notes/archived/process/2026-09-24-vendor-submodule.md)）。
> 读完去哪：角色契约 = [contracts/roles.md](./contracts/roles.md)；运行状态 = [contracts/data-model.md](./contracts/data-model.md)；研究驾驶舱 = [contracts/client-ui.md](./contracts/client-ui.md)。

## 1. repo 形态

独立 repo + 两个自写包 + 运行时工作区：

```text
packages/deep-research-pack/   DSH 插件包：presets/<role>/ + cordis.patch.yml + content/（随包只读手册与 run 模板）
                               + src/startup/（启动行）+ 研究驾驶舱（src/client/ + lib/client.js，正本 = docs/contracts/client-ui.md）
                               + 抓取回退 provider（src/fetch-fallback/ + lib/fetch-fallback.js）
mcp/                           独立 MCP 服务包（source-only/private；不进入 0.5.4 发布链；见 mcp/AGENTS.md）
research-workspace/            dev 工作区实例：角色会话 cwd（drt_<slug>/ + method-library.md + 可选 research-defaults.json）；
                               用户工作区 = 任意目录（首屏选择 / DEEP_RESEARCH_WORKSPACE）
docs/ notes/ checks/ tests/ probes/ tools/   文档/决策/门禁/回归/探针/运维（分层原则见 docs/README.md 与 docs/policy.md）
vendor/dsh/                    pinned submodule（绝对只读铁律：仅人类显性要求下同步官方上游调整；正本 = AGENTS.md；pnpm dsh 从此起）
```

### 第一性分层：harness / run bundle

**`研究报告 = harness(bundle)`**——全仓最高分层不变量：

- **harness（框架）= 只读函数**：`packages/deep-research-pack/**`（preset + skills + bundle 行 + `content/` 只读手册与模板，由 `src/content` 注入）与 `docs/`、`notes/`。对任何一次研究是同一份，不持 per-run 状态，run 期间零写入；演进只走开发环，由 run 复盘证据驱动。
- **run bundle = 一次调研的全部变量**：`<workspace>/drt_<slug>/`（dev 实例 = `research-workspace/drt_<slug>/`；drt = Deep Research Topic）——包含 `question.md`（定稿 / HITL1 快照 / `## Decisions` append-only）、`topics`、`leads`、`evidence`、`findings`、`review`、`drafts`、`final/`（版本化交付）与 `journal.md`。恢复本次研究所需即 bundle 变量；交付副本（`final/vN`）不可变，bundle 本身可显式 rerun/续跑（非冻结，见 [contracts/data-model.md](./contracts/data-model.md)）。
- **rerun 三分语义**（源头 DEEP_RESEARCH_HARNESS post-final-recovery 对齐）：表述性微调在当前版原位更新（版本号不变）；证据扩张落同 bundle `final/` 下一版；结构性另起建新 bundle（sibling 预检 + 用户同意）。不搬 CLI 状态引擎与 per-bundle `BUNDLE_MAP`。
- **消歧**：DSH 语境"bundle 行"（`cordis.patch.yml` 配置行）≠ run bundle（研究实例容器）——后者两词连用，禁缩写成裸 "bundle"。

**为什么单包多角色**（company D1 同构）：DSH 的 preset 是自包含组合，角色差异住在 `presets/<id>/`；包是发布与安装单位，角色不是。"行多包少"——bundle 行与 preset 目录都在一个包里，`plugin add` 一次全装。无头 SDK/跨插件复用通过独立 `core.patch.yml`、严格研究预设白名单、`./hitl` 与零影子纯领域导出 `./domain` 解耦产品 Web 壳（[core-shell-decoupling Note](../notes/archived/architecture/2026-12-21-core-shell-decoupling-and-sdk-pilot.md)），并由根目录独立 MCP 服务面 `mcp/`（`dsh-deep-research-mcp`）对外暴露（[root-mcp Note](../notes/implemented/architecture/2026-12-21-root-mcp-service-surface.md) · [Phase 1 总账](../notes/archived/architecture/2026-12-21-root-mcp-service-and-auto-testbed.md) · [MCP V2 企业级接口与零影子领域暴露](../notes/implemented/architecture/2026-12-22-mcp-v2-enterprise-interface-and-domain-exposure.md) · [MCP 单源 Schema、解析收口与原子写 Note](../notes/implemented/architecture/2026-12-26-mcp-single-source-schema-and-atomic-io.md)）。

## 2. 两层组合面

| 层 | 载体 | 放什么 | 教义 |
|---|---|---|---|
| bundle 层 | `cordis.patch.yml` | host 共享行：preset roster（`default: lead`）、检索底座（[deepseek-search](../notes/archived/feature/2026-10-27-deepseek-search-api-retrieval.md) / [fetch-fallback](../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md)）、present、`fs-observation-policy`；团队行与 `ui-agent-team` 由 DSH 0.4 `dsh-base`/`dsh-web-app` 原生内置（[Note](../notes/archived/process/2026-09-24-m2-p1-run-channel.md)）；provider 行归 base 出厂行（守卫 = [presets.spec.ts](../tests/pack/scripts/presets.spec.ts)） | `- id:` 只替换已有行；**新增必须 `- insert:`**；`baseUrl` = profile 目录，路径写错会 ENOENT 静默空 |
| preset 层 | `presets/<role>.patch.yml`（单行 `@deepseek-ai/dsh-agent-preset`，`config.plugins` 内声明子插件；`presets/<role>/` 只放 `skills/`） | 角色组合：persona + 时钟（`time-context`）+ 硬隔离 skills + 工具面 + `agent-instructions` | **preset 自包含**（DSH 无 patch 继承）：角色要用的行必须自己声明 |

`tool-todo` 行若显式声明，`allowParallelInProgress` 是**必填 config**（漏抄会导致挂载炸且 UI 吞错，四研究角色 preset 已全部带上）。

## 3. 协作通道（多角色 + DSH 0.4 原生具名 `subagent` / Agent Teams）

| 通道 | 载体 | 用途 | 边界依据 |
|---|---|---|---|
| **Agent Teams + 具名 `subagent`（主通道）** | `dsh-base` / `dsh-web-app` 原生内置 `agent-team` + `tool-agent-team` + `ui-agent-team`，配合 `tool-subagent` + `tool-subagent-control`（[m2-p1-run-channel](../notes/archived/process/2026-09-24-m2-p1-run-channel.md)） | Lead 用 `subagent({ name, description, prompt, agent_preset })` 派生具名角色队友（`scout`/`analyst`/`critic`），跨轮 `send_message` 与共享任务板协同 | 队友原生运行各自角色的独立预设组合与 `presets/<role>/skills`；Lead-only `team/mode` 由 host 插件在 `agent/created` 按 preset 自动开启，不污染 `method-editor` |
| 单点 / 同质并行 worker | `tool-subagent`（`maxDepth: 2`、`allowedAgentPresets: [scout, analyst, critic, research-worker]`、默认 `research-worker`，[worker-profiles](../notes/implemented/architecture/2026-11-11-worker-profiles.md)） | 单点快捷查证或同质 cell 取证（`research-worker`，一 cell 一个） | 每次委派占用 1 个 Activation（全 run 上限 8）；worker 不挂 `tool-subagent-control`；每 cell 一个 Lead 自派，没有脚本 executor |
| present（交付） | `tool-present`（仅 lead preset 组合） | 成品声明：`final.md` / `final/vN` 是唯一成品 | 仅 Lead 持有 `tool-present`，非 Lead 角色无此工具 |

- **运行态压缩与硬边界（Issue 4）**：6 个 preset/worker 按 DSH 0.4 规范挂隔离 `compaction` 组；`research:run-anchor` 以离散投影锚点配合 `required: true` 穿透 `includeRuntimeContext:false` 抑制（压缩后重发由 DSH `RuntimeContextProjection` 自动完成；非深研/未绑定为空）；`guards` 提供通用连败熔断与写边界；`fetch-fallback` 的 `200 OK` 挑战页仅 fail-loud `soft_blocked`。值级 `thresholdRatio=0.6` + `retainTail: true` 只证明配置/结构/回放；0.4 新增 `TargetPressureConfigError`，小窗口/高输出模型的配置边界另用矩阵直测，真实长程溢出减降待真模型观测；决策 = [Issue 4 Note](../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)。
- **Lead-only Team 隔离（BUG-071 / BUG-143）**：`agent-team` / `tool-agent-team` 是会话级 `team/mode` opt-in。本包 host 插件仅对 `lead` 根会话自动开启 `team/mode`，非 `lead` 根会话与 `method-editor` 默认不开 Team，避免身份/工具污染。
- **worker profile（[worker-profiles Note](../notes/implemented/architecture/2026-11-11-worker-profiles.md)）**：只剩 `workers/research-worker.patch.yml`（叶子：fs/fs-search/skill/todo/web/evidence）。它是非研究角色，不计入 `presets/` 角色清单；`research-wave` 与 workflow engine/tool 已随上游 0.4 删除，历史 plan 的 `workflow`/wave 读侧仍由 strategy/protocol 审计识别，不再作为活动通道（[workflow-adoption 否决](../notes/rejected/architecture/2026-09-30-workflow-adoption.md)）。
- **单包安装（无外部实验团队层）**：原实验层 `@deepseek-ai/dsh-experimental-agent-team-profile` 已随上游合流退役，profile 只需安装 `dsh-deep-research-pack` 单包即可开箱即用（迁移决策见 [vendor-pin-bump-022rc5 Note](../notes/archived/process/2026-12-06-vendor-pin-bump-022rc5.md) · [vendor-pin-bump-030rc2 Note](../notes/archived/process/2026-12-15-vendor-pin-bump-030rc2.md)）。

## 4. 工具面（四研究角色共同基座 + 差异；方法编辑见 [roles.md §5](./contracts/roles.md)）

- **工具底座与角色差异**：全角色共持 `tool-fs` / `tool-fs-search` / `tool-skill` / `tool-todo`（`tool-skill` 以 `excludedSkills` 排除上游全局技能 `official-plugins` / `personalized-pages`，只暴露角色自己的 skill 目录）；**`tool-web`** 随非 Lead 研究角色（Scout/Analyst/Critic）与 worker 挂载（Lead 刻意不挂，不代跑搜索；`fetch: true`、`searchTimeoutMs`、`fetchTimeoutMs: 45000` 为抓取两腿兜底，正本见 preset 源）。
- **检索底座与 provider 选择**：web providers 归 dsh-base 的 host 面出厂行，不进本包 bundle；bundle 的 `- id: web` 替换行固定搜索为 `deepseek-search-api`（[deepseek-search Note](../notes/archived/feature/2026-10-27-deepseek-search-api-retrieval.md)）、抓取为本包回退 provider `deepseek-fallback-fetch`（先本地 http，取不到再走 Fetch API，[fetch-fallback Note](../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md)；外发前的公网地址边界 = [public-url-boundary](../notes/archived/bug-fix/2026-12-13-fetch-fallback-public-url-boundary.md)；web seam 为单 provider 语义、pack 层不做搜索降级的负向证明见 [search-fallback-seam](../notes/archived/architecture/2026-09-27-search-fallback-seam.md)）。Search/Fetch API 与 chat 共用 `DEEPSEEK_API_KEY`；实验性 `browser-use` 族暂不采纳（理由与重启判据见 [browser-use 否决](../notes/rejected/feature/2026-09-30-browser-use-adoption.md)）。
- **lead 独有**：`tool-ask-user`（HITL 两点交互唯一持有人）+ `tool-present`（成品声明权）。
- **lead / scout / analyst**：`tool-subagent`（`maxDepth: 2` + `allowedAgentPresets` 见 §3）。
- **critic 刻意无**（独立 preset 组合）：无 `ask-user` 与 `subagent`，仅挂载 `tool-subagent-control`（`interrupt: false`）以便回报 Lead——队友直接运行对应角色的独立预设组合，角色边界同时由组合层与 Host guards 双重守住，HITL 仍仅由 Lead 发起。

## 5. 环境与验证

- **隔离与机制基线**：`tools/env.sh` 将 `DSH_HOME` 重定向到 `runtime/harness-home`（数据面隔离）并拦截裸 `dsh`（代码面隔离）；机制基线始终是本仓 `vendor/dsh/`，首次准备见 [guides/bootstrap.md](./guides/bootstrap.md)。

- **LLM/web_search socket 预载隔离（BUG-810）**：`tools/channel/llm-socket-isolation.cjs` 必须覆盖标准 `fetch(Request|string|URL, init)`、大小写无关 `POST` 与精确 `api.deepseek.com` host/path；`undici` 查找用纯 fs 扫描（无 shell），`NODE_OPTIONS` 的 `--require` 路径带引号以承受空格。决定理由 = [socket isolation Note](../notes/archived/bug-fix/2026-12-13-socket-isolation-fetch-and-path.md)。
- **验证宪法**：五面合同与测试策略见 [testing.md](./testing.md)；preset 类改动的完成定义 = `preset.e2e` 真挂载。

## 6. 偏离与有界例外（默认严格 DSH 纪律，偏离须挂 Note + 约束证据）

全仓逐源三态与偏离登记正本 = [reference/discipline-matrix.md](./reference/discipline-matrix.md)——本节只钉跨切面架构级有界例外与偏离：

- **包默认零自写 JS、零构建的有界例外**：仅允许研究驾驶舱双半（[contracts/client-ui.md](./contracts/client-ui.md) · [observability-gui Note](../notes/implemented/feature/2026-09-24-observability-gui.md)）、抓取回退 provider（[fetch-fallback Note](../notes/implemented/architecture/2026-10-27-fetch-fallback-provider.md)）与必要启动/内容/默认/守卫行；仓级维护脚本不受限。
- **Team 默认通道 = Lead-only 预授权**：vendor 官方 POLICY 是会话级 opt-in（`packages/team/tool-agent-team/src/index.ts`）；本产品仅在 `lead` 根会话自动开启 `team/mode` 并隐藏模型菜单开关防误关，非 `lead` 会话保持默认关闭。
- **对外交付零外部依赖**：pack 采纳面不得引入用户侧外部账号 / API key / 付费订阅；mcp-client 通道选本地 Playwright MCP 而非需账号的远程抓取服务。
- **深模块边界（Round 4 收口）**：全仓围绕六组深模块收敛——① `src/guards/`（无环守卫与写后审计）、② `src/lib/review/`（零 Zod 共享入口 `review-readiness.ts` 与 `readiness.json` 的 `reviewSha256` 审稿正文哈希绑定，阻断读路径散文裂脑）、③ `src/lib/run/`（以 face-clean `bundle.ts` / `client-run.ts` 取代原 3 个假 barrel，`domain.ts` 瘦至 267 行，`OwnSessionJournal` 强绑定会话头，`ArtifactCodec` 覆盖 `readable` / `topics` / `plan` / `brief` 4 类允许裸写工件）、④ `src/fetch-fallback/` + `src/doctor/`（独立 `./doctor` 导出，MCP 侧直接复用）、⑤ `mcp/src/jobs/`（stat-only dirty sentinel waiter 取代 1s 同步全盘轮询）、⑥ `mcp/src/bundle/` 与 `mcp/src/runtime/`（有界读取、零影子裁决投影、原子落盘与隔离执行，顶层保留兼容门面）。
- **Host 独占依赖与客户端域边界**：`zod`（`method-library-commands.ts` / `protocol-schema.ts` / `verdicts-schema.ts`）与 `yaml`（`credentials-parse.ts`）严守 Host 独占（向 `lib/client.js` 零泄漏）；`src/client/` 各域向 `internal/` 隔离内部实现，配合 Layer-0 `MethodLibraryStore`（`useSyncExternalStore` 模式）收敛方法库状态；认知工具与评测体系包含 `research_calc` / `bundle_preflight` / `render_report_html`、窄 `evidence`/`leads`/`findings` 工具、按角色裁剪的手册/技能与去泄题 Eval v4 校准。
