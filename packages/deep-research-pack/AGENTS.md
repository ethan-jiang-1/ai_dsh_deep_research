# AGENTS.md — deep-research-pack（插件内容子树）

本包是**配置为主 + 研究驾驶舱（Research Cockpit——观察面 client 套件，D18 有界例外；
另两处 = D31 抓取回退 provider、D40 启动行/内容注入；[构成正本](../../docs/contracts/client-ui.md)）**：
贡献 = `cordis.patch.yml` 的 bundle 行 + `presets/<role>.patch.yml`（一条
`@deepseek-ai/dsh-agent-preset` 行，config.plugins 内声明 persona/skills/工具行）+
`presets/<role>/skills/` + 驾驶舱（`src/client/`，构建产物 `lib/client.js`）+
`content/`（研究手册 T0 + generic 按需细则 + run 模板 + lens 目录，`src/content` 以 runtime context 注入，**不落工作区**）+
`src/startup/`（Host 工作区登记/会话）+ `src/defaults/`（项目研究默认 host command + 注入，D50）+ `src/doctor/`（只读 `scripts/doctor.mjs` 转发壳，bin
`dsh-deep-research-doctor`）。交付形态 = bundle + 用户自建 custom profile `deep-research`（D41）；**没有
launcher/scaffold，没有自定义安装器**。包级当前合同在 [README.md](README.md)；
本文件只放该子树的**指令**。上游对应物 = DSH `packages/AGENTS.md`。

## 改这个包时

- **`vendor/dsh/` 绝对只读铁律**：严禁碰或擅改 `vendor/dsh/` 及钉版（`vendor-clean`/`vendor-pin`+写边界把守；仅人类显性要求下同步官方上游调整，见根 [AGENTS §硬红线](../../AGENTS.md#dsh-源码机制权威在哪)）；遇宿主边界仅在包内适配或可逆降级并记上游反馈，禁写宿主内部 DOM hack。
- **两处一致**（pack 源 = 唯一真源）：① `tools/record/research.overlay.yml` 由
  `node tools/record/render-overlay.mjs` **从 pack 渲染**（门禁 `overlay-fresh` 对账，勿手改）；
  ② `runtime/harness-home/profiles/deep-research/`（run 通道镜像）随 `boot-run.sh` 同步，
  其漂移检测逐文件比对，不符即 fail-loud；改完 pack 跑 `node checks/verify/verify.mjs`；
- **双重编译面**：`src/lib` 文件的 host/shared/client 归属 = `src/lib/faces.json`；host include = host+shared，client 不得 import host；门禁 = `tests/pack/contract/src-lib-faces.spec.mjs`。
- **界面文案 day-one 双语**：任何用户可见文本（页签/按钮/空态/提示、数据面折层、内置打法/领域示范等）必须同时有 zh/en；
  chrome/折层走 `src/client/locales/`，canonical 内容（skill/库格式/模型 prompt）不动、UI 经显示投影取词，模型面不翻译。
  改前加载 [changing-ui-copy](../../.agents/skills/changing-ui-copy/SKILL.md)；
  守卫 = `tests/cockpit/client/locales/client-locale.spec.mjs`、`tests/cockpit/client/method-library/locales.spec.mjs`、
  `tests/cockpit/shared/i18n.spec.mjs`、`tests/checks/repo/cjk-source.test.mjs`；
  合同 = [contracts/client-ui.md §4](../../docs/contracts/client-ui.md)。
- 新增/修改角色走 [`.agents/skills/adding-a-research-role`](../../.agents/skills/adding-a-research-role/SKILL.md)；
- 行引用的 `@deepseek-ai/*` 必须同时出现在 `peerDependencies`（`row-deps` 门禁）；
- 角色清单（roster）的事实源 = 盘上 `presets/`，不要在代码里写第二份角色字面量
  （`role-list-sync` 门禁）；
- 手册/模板是**包内容**：改 `content/`（模板路径用 `{{research_pack_root}}`），不往工作区写文件；
  包内不得重新出现 `workspace/` 种子（`content-shape` 门禁）；新内容放哪/怎么长 = [contracts/presets.md](../../docs/contracts/presets.md)。
- **反回退守则（改 `src/` 提交期即跑 `semantic-guardrails` + `role-list-sync`）**：不硬编码角色表（读 `presets/*.patch.yml`）；不在 `src/startup/settings.ts` 外拼 `homedir() + '.dsh'`；不在 `effect` 外持 `AbortController`；不用 `return undefined`/`continue` 静默吞 `catch`（合理容错标 `/* @silent-catch: <理由> */` 或 `onWarn`）；已打 git tag 的版本先升两处 `package.json` 再导出 `_dist/`。

## 模型可见文本（persona / skill / 手册）

- 它们**进模型请求** = "模型可见"面：证据阶梯（真模型档 + snapshot B 层）与重启要求 =
  [adding-a-research-role 技能 §3–4](../../.agents/skills/adding-a-research-role/SKILL.md)；
  skills 按角色硬隔离（`preset-structure` + L1 真挂载断言）；手册走
  `ctx.systemPrompt.context()`，改它要重录 snapshot B 层并跑 `l4-lite.e2e`。

## 文档义务

- 包 README 拥有**包级**合同（安装形态摘要/验证/配置/升级/卸载/数据/兼容）；用户逐步安装合同的 owner = 手册源（tools/release/product-manual.md），本 README 只留摘要与首装顺序（readme-shape + install-copies 校验）；行为/架构细节 = docs/contracts/ 与 docs/architecture.md，发布 = docs/contracts/release.md；README 或发布集改变同 diff 更新；
- 启动/部署面（`src/startup`、`src/content`、`src/defaults`、`scripts/doctor.mjs`、`$DSH_HOME/deep-research/settings.json`）改动要跑
  `lifecycle.entry` + `product-boot.entry` + `release.entry`（L2 安装/首启形状）；
- **已知限制与延后工作**：放固定节 `## Known Limitations and Deferred Work`（中文名：已知限制与延后工作）。
- **硬边界优先于散文（R1）**：工具流水线约束（Critic/`claim-verdict` 只读终稿与证据、`present` 前置盘面检查、写后格式纠偏）随 `src/guards/` 注册到 DSH `ctx.tools.guard` 与 'tools/post-execute' 事件（只追加 `additionalContexts`，绝不篡改 `tool/result` 审计真相），复用 `src/lib/` 同源正本；Judge / Critic 提示词禁止宽严倾向性偏置（如"宁可误报也不放过"）；禁止在同一 preset 上挂载后再靠散文口头禁用工具（Lead 不挂 `tool-web` 与非 Lead 技能目录）。
