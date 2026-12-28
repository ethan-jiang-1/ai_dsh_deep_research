# AGENTS.md — deep-research-pack（插件内容子树）

本包以**配置为主**，含三处有界代码例外（研究驾驶舱 `src/client/` → `lib/client.js`、[构成正本](../../docs/contracts/client-ui.md)；D31 `src/fetch-fallback/`；D40 `src/content/`·`src/startup/`·`src/defaults/`·`src/guards/`）：包含 `cordis.patch.yml`、`presets/<role>.patch.yml`、`presets/<role>/skills/`、`workers/`、`content/`（runtime context 注入，**不落工作区**）与 `src/doctor/`（安装形状诊断 `scripts/doctor.mjs` 转发壳，bin `dsh-deep-research-doctor`）。交付形态 = bundle + 用户自建 custom profile `deep-research`（D41）；**无 launcher/scaffold/自定义安装器**。包级合同 = [README.md](README.md)，本文件只放子树指令。

## 改这个包时

- **`vendor/dsh/` 绝对只读铁律**：严禁修改或私改钉版（`vendor-clean`/`vendor-pin`+写边界把守；仅人类显性要求下同步官方上游调整，见根 [AGENTS §硬红线](../../AGENTS.md#dsh-源码机制权威在哪)）；遇宿主边界仅在包内适配或可逆降级并记上游反馈，禁写宿主内部 DOM hack。
- **两处一致**（pack 源 = 真源）：① `tools/record/research.overlay.yml` 由 `node tools/record/render-overlay.ts` 渲染（`overlay-fresh` 对账，勿手改）；② `runtime/harness-home/profiles/deep-research/` 随 `boot-run.sh` 同步（漂移即 fail-loud）。改完跑 `node checks/verify/verify.ts`。
- **双重编译面**：`src/lib` 归属 = `src/lib/faces.json`；`client` 不得 import `host`（`src-lib-faces.spec.ts`）。
- **界面文案 day-one 双语**：用户可见文本须同时有 zh/en（chrome/折层走 `src/client/locales/`，canonical 不译，UI 经 `builtin-display.ts` 取词）；改前读 [changing-ui-copy](../../.agents/skills/changing-ui-copy/SKILL.md)，守卫 = `client-locale`/`method-library/locales`/`i18n`/`cjk-source`，合同 = [client-ui.md §4](../../docs/contracts/client-ui.md)。
- **角色与依赖**：增改角色走 [adding-a-research-role](../../.agents/skills/adding-a-research-role/SKILL.md)；行依赖 `@deepseek-ai/*` 须进 `peerDependencies`（`row-deps`）；roster 真源 = 盘上 `presets/`（`role-list-sync`）。
- **包内容**：手册/模板改 `content/`（用 `{{research_pack_root}}`），不写工作区、不复建 `workspace/` 种子（`content-shape`）；放置规范 = [contracts/presets.md](../../docs/contracts/presets.md)；换行业/改研究思路 = [research-customization.md](../../docs/guides/research-customization.md)。
- **反回退守则（改 `src/` 必跑 `semantic-guardrails` + `role-list-sync`）**：不硬编码角色表；不在 `src/startup/settings.ts` 外拼 `homedir() + '.dsh'`；不在 `effect` 外持 `AbortController`；不用静默 `catch`（`@silent-catch: <理由>` 仅限静默/裸回退 `catch`，孤儿/非静默/重复标注由 `semantic-guardrails` 拦截；单行 `oxlint-disable-next-line` 理由须与源码事实一致，禁掩盖陈旧闭包/依赖；禁剥除 `(BUG-NNN)` 外键——正本 = [code-discipline.md §R7](../../docs/contracts/code-discipline.md)）；已打 tag 版本先升两处 `package.json` 再导出 `_dist/`。

## 模型可见文本与文档义务

- **模型可见面**（persona / skill / 手册）：证据阶梯与重启要求 = [adding-a-research-role §3–4](../../.agents/skills/adding-a-research-role/SKILL.md)；skills 角色硬隔离（`preset-structure` + L1 真挂载）；手册走 `ctx.systemPrompt.context()`，改它重录 snapshot B 层并跑 `l4-lite.e2e`。
- **包 README**：拥有包级合同（摘要/验证/配置/升级/卸载/数据/兼容；逐步安装归 `tools/release/product-manual.md`，受 `install-copies` 校验；`readme-shape` 已于 Wave 1 退役）；架构/发布归 `docs/contracts/`；已知限制放 `## Known Limitations and Deferred Work`（中文：`已知限制与延后工作`）。
- **启动/部署面**（`src/{startup,content,defaults}`、`scripts/doctor.mjs`、settings）改动跑 `lifecycle.entry` + `product-boot.entry` + `release.entry`。
- **硬边界优先于散文（R1）**：Critic/Method-Editor 只读、`present` 前置与写后纠偏由 `src/guards/` 注册 `ctx.tools.guard` 与 'tools/post-execute' 钩子（仅追加 `additionalContexts`，不篡改 `tool/result`）；Judge/Critic 提示词禁宽严偏置；禁同 preset 挂载后再用散文禁用工具。
