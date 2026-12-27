---
topic: 本仓根部 README、Orca 品牌识别与门禁约束全量审计
intent: 盘点 ai_dsh_deep_research 现有品牌分裂、过时截图、开源基础件、历史 ADR 与机械门禁硬约束，给出适配本仓的风格选型落点与 4 项待人类拍板取舍。
---

# 本仓根部 README、Orca 品牌识别与门禁约束全量审计

## 一、本仓现状盘点（7 项实查事实）

1. **品牌名三方分裂与旧名残留**：
   - 根 [README.md](../../../../README.md) 标题为 `Deep Research for DSH`，未出现已定调的 **Orca** 品牌；
   - 客户端 [BrandMark.tsx](../../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 与双语字典 [zh.ts](../../../../packages/deep-research-pack/src/client/locales/zh.ts) / [en.ts](../../../../packages/deep-research-pack/src/client/locales/en.ts)（以及 `client-load.entry.ts` / `product-boot.entry.ts` / `cockpit-locale.entry.ts` / `locales.spec.ts` BUG-068）已统一为 **`Orca 深度研究`** / **`Orca Deep Research`**（徽标 `研究助手` / `Research Assistant`）；
   - [packages/deep-research-pack/locale/zh.json](../../../../packages/deep-research-pack/locale/zh.json) 的 `meta.title` 仍残留旧名 `"Orca 深度搜索"`（[BrandMark.tsx](../../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 第 32 行注释同样残留 `Orca 深度搜索`）；
   - 顺带发现两处次级文案漂移：[demo-showcase.ts](../../../../tools/channel/demo-showcase.ts) 终端提示仍印旧 UI 词「研究工作台 / 透镜 / Runs」（现行 UI 已是「方法与档案 / 研究档案 / 方法库 / 开题默认」），以及 [locale-startup/zh.json](../../../../packages/deep-research-pack/locale-startup/zh.json) 仍含退役词「产品 profile」。
2. **图形母题脱节**：
   - 客户端主视觉是纯 `currentColor` 单路径 **Orca 虎鲸剪影（眼斑挖空）**（源自 2026-10-13 用户定调 `notes/archived/feature/2026-10-13-orca-brand.md`——声呐“以耳成像”+ 群体协作狩猎，与多角色研究同构）；
   - [packages/deep-research-pack/icon.svg](../../../../packages/deep-research-pack/icon.svg)（777 B）仍是深蓝圆角方块 + 折角白文档 + 放大镜，与 Orca 虎鲸母题完全割裂；
   - 仓内亦无明暗自适应的宽幅 Hero Banner。
3. **现有 2 张 README 截图过时且含安装误导**：
   - [docs/assets/readme-first-screen.png](../../../../docs/assets/readme-first-screen.png)（276 KiB，2026-11-28）左上角显示过时名 `Orca 深度搜索`，左栏展示已禁用的 `插件`、`自动化任务` 及旧入口 `研究工作台`，未能体现现行 V7 极薄研究侧栏壳（`ResearchSidebarShell`）、全屏三栏精读 + 150ms 悬停证据溯源、风险前置 Critic 核查、`研究状态 ↔ 推理脉络` 嵌入式 DAG、方法与档案与开题默认；
   - `docs/assets/readme-plugins.png`（275 KiB，2026-11-07）展示 DSH `Plugins` 页，但 [cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml) 已明确禁用 `ui-plugin-manager`（门禁 `surface-disabled-sync` 也禁止根 README 用 Plugins 页作装好标志），继续挂在根 README 会直接误导首次安装者。
4. **核心产品护城河表达偏平**：
   - 根 [README.md](../../../../README.md)（当前 6,401 B）虽已是面向用户的可读文档（而非纯开发便签），但缺少 30 秒高辨识度品牌首屏、缺少 `Why` 差异化对比表（对比普通单轮云端问答 / 默认单 Agent 编程壳）、缺少四角色独立预设 + 物理只读 Critic + `review_submit_readiness` 内容哈希绑定 + 正常路径零审批 UX 的机制流转图，也缺少诚实的 `Known Limitations` 与非官方社区免责声明。
5. **开源门面基础件盘点**：
   - 已具备仓根 [LICENSE](../../../../LICENSE)（MIT）、[SECURITY.md](../../../../SECURITY.md)、[CONTRIBUTING.md](../../../../CONTRIBUTING.md) 与 6 个 GitHub Workflows（[ci.yml](../../../../.github/workflows/ci.yml) 等），基础完整度高于从零起步仓库；
   - 主要缺高信号徽章行（DSH 兼容范围 / 版本 `0.4.25` / CI / MIT）、首屏锚点导航、非官方社区声明与 GitHub Topics（`dsh-plugin`）建议。
6. **可复现的零 Key 截图基础设施已现成**：
   - 本仓已有 `pnpm demo`（[demo-showcase.ts](../../../../tools/channel/demo-showcase.ts) + `tests/fixtures/showcase-home/`）与仓内 Playwright Chromium，可零 API Key 稳定拉起脱敏示范工作台用于采集实拍图；
   - 实施视觉资产切片时需核验 `showcase-home` 夹具是否覆盖现行 V7 终稿简报/核查视图与明暗双态主题，必要时在隔离夹具侧补齐后再拍。
7. **对外文档职责边界已成型**：
   - 根 [README.md](../../../../README.md)：对外门面、视觉展示、差异化与 5 分钟最短安装；
   - 包内 [packages/deep-research-pack/README.md](../../../../packages/deep-research-pack/README.md) & [README.zh.md](../../../../packages/deep-research-pack/README.zh.md)：随 tarball / npm 分发的自闭 `package-bundle` 契约；
   - [\_dist/安装手册.md](../../../../_dist/安装手册.md)（源模板 [product-manual.md](../../../../tools/release/product-manual.md)）：完整安装、升级、卸载、排障与安全手册；
   - [docs/guides/dsh-showcase.md](../../../../docs/guides/dsh-showcase.md)：`pnpm demo` 零 Key 示范与 DSH Seam 全景解剖；
   - [CONTRIBUTING.md](../../../../CONTRIBUTING.md) & [AGENTS.md](../../../../AGENTS.md)：源码贡献与 Agent 接手规范。

## 二、历史 ADR、否决边界与机械门禁硬约束

改造根部 README、品牌资产与包内元数据时必须同时守住以下约束：

| 约束 / 门禁 | 权威来源 | 对本次改造的硬要求 |
|---|---|---|
| `release-vocab` 与交付术语红线 | [release-model-terms Note](../../../../notes/implemented/process/2026-11-02-release-model-terms.md) · [run-forms.md](../../../../docs/contracts/run-forms.md) · [b-pack.ts](../../../../checks/verify/gates/b-pack.ts) | 交付模型 = `bundle + custom profile`；**禁自称“Harness 发行版”**，禁复活退役词（`插件即产品`、`产品 profile`、`产品形态`、`产品设置`、`产品用户`、`产品启动`、`产品面`、`产品化`、`产品包`、`产品账本`、`产品内(?!容)`、`P0–P4`） |
| `doc-budgets` 字节上限 + 5% 余量 | [checks/doc-budgets.json](../../../../checks/doc-budgets.json) · [doc-budget-margin Note](../../../../notes/implemented/process/2026-12-12-doc-budget-margin.md) · [docs/AGENTS.md](../../../../docs/AGENTS.md) | 根 `README.md` 当前硬上限 **`8192 B`**，强制留 ≥5% 余量（可用 ≤ **`7782 B`**）；若扩写 9 段门面须按处置序申请升顶至 `16384 B` 并在 `_raises` 登记理由，否则严格压缩至 ≤ `7782 B` |
| `root-layout` 根目录冻结 | [checks/root-layout.json](../../../../checks/root-layout.json) · [git-boundary.md](../../../../docs/contracts/git-boundary.md) · [root-layout Note](../../../../notes/implemented/process/2026-12-09-root-layout-gate.md) | 复用现有 `docs/assets/`（已在 [shipped-surface.ts](../../../../checks/lib/repo/shipped-surface.ts) 白名单内）可零结构债存放 Hero 与截图；若新增根文件（如 `README.en.md` / `README.zh.md`）或顶层 `assets/`，须人类批准 + 登记 `root-layout.json` + 写 `notes/implemented/` Note 同次暂存 |
| UI 皮肤否决与令牌纪律 | [ui-skin 否决 Note](../../../../notes/rejected/feature/2026-09-24-ui-skin.md) · `client-tokens` | 不引入客户端自定义主题皮肤层；品牌统一限定在 `icon.svg`、`locale/zh.json`、`docs/assets/` 与根 `README.md`（不破坏 `notes/archived/feature/2026-12-03-hero-headline-harness-branding.md` 已落地的 Hero 品牌槽位） |
| `readme-manual-commands` 逐字同源 | [readme-manual-commands.test.ts](../../../../tests/checks/repo/readme-manual-commands.test.ts) | 根 `README.md` 中每一条 `dsh ...` 命令行（剥行尾 `#` 注释）必须**逐字出现**在 `_dist/安装手册.md`，且总数 ≥ 3 条 |
| `install-copies` 顺序与版本新鲜度 | [install-copies.test.ts](../../../../tests/checks/repo/install-copies.test.ts) | `--from-default-profile web --dump-default-config` 必在 `dsh plugin --profile deep-research add` 之前；零旧版 `agent-team-profile`；零 `@latest`；只出现当前版本 `0.4.25` 与对应 tarball 名 |
| `engines.dsh` 与 `prereq-sync` | [b-pack.ts](../../../../checks/verify/gates/b-pack.ts) | 根 `README.md` 必含 `0.3.0-rc.4`、`0.4.0-0` 与精确 `engines.node` 串（`^24.22.3 \|\| >=26.13.1`，表格内须转义竖线 `\|`）；凡提及 `DSH x.y.z` 必与 `0.3.0` 基线对齐 |
| `surface-disabled-sync` 与 `product-invariants` | [pack-surface.ts](../../../../checks/lib/repo/pack-surface.ts) · [product-invariants.spec.ts](../../../../tests/contracts/product-invariants.spec.ts) | 根 `README.md` 不得写「装好的标志：…Plugins 页…Installed plugins」，且必须链接 `_dist/安装手册.md` |
| 文档卫生、`pack-manifest` 与发版锚 | [a-docs.ts](../../../../checks/verify/gates/a-docs.ts) · [b-pack.ts](../../../../checks/verify/gates/b-pack.ts) · [release.md](../../../../docs/contracts/release.md) | 遵守 `md-utf8-newline`、`md-links`、`md-anchors`、`doc-paths`、`count-free`、`doc-now-only`、`host-paths`；`icon.svg` 必为自包含 SVG 且 ≤ 256 KiB；因 `HEAD` 已打 `0.4.25` annotated tag，改动 `packages/deep-research-pack/` 须按 `release.md` 处理 `dist-tarball` 与重导出时序 |

## 三、风格选型落点与 4 项待人类拍板取舍

**推荐组合**：**风格 A 为骨**（居中 Orca Hero、首屏实拍全景、高信号徽章、非官方声明、源码开发折叠后置——严格守 `bundle + custom profile` 术语红线）+ **风格 C 为魂**（`Why` 对比表、四角色 + 物理只读 Critic 核查流转图、诚实 `Known Limitations`）+ **风格 B 补安装防坑**（前置 `engines.dsh` / Node、`pnpm demo` 零 Key 体验提示、重启与 doctor/`--dump-config` 验装提醒）。

**实施前需人类拍板的 4 项取舍**（详细对比与验收口径见消费者卡 [2026-12-28-public-readme-and-brand-showcase.md](../../settled_issues/2026-12-28-public-readme-and-brand-showcase.md)）：

1. **语言策略**：纯中文单语根 `README.md`（推荐：零漂移、不破 `root-layout.json`，包内已有 EN+ZH 双语） vs 根部中英双语（须增根文件并登记白名单）。
2. **根 `README.md` 字节预算**：将 `checks/doc-budgets.json` 中 `README.md` 从 `8192 B` 升顶至 `16384 B` 并登记 `_raises` 理由（推荐） vs 维持 `8192 B`（可用 ≤ `7782 B`）做极简版。
3. **风格与 Orca 视觉统一口径**：统一对外名「Orca 深度研究 / Orca Deep Research」、重绘 `icon.svg` 为 Orca 虎鲸母题、修 `locale/zh.json` 的 `"Orca 深度搜索"` 残留，并在 `docs/assets/` 替换明暗 Hero 与现行 V7 截图（移除过时 `readme-plugins.png`）。
4. **包内改动与 `0.4.25` tag / `_dist/` 刷新时序**：随 `0.4.26` patch bump 一并落地 `icon.svg`/`locale/zh.json` 并重导出 `_dist/`（推荐） vs 本轮仅改根 `README.md` + `docs/assets/`（不动 `packages/` 与 `_dist/`）。
