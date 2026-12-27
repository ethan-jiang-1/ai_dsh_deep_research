---
status: 已结
opened: 2026-12-28
---

# 推敲：对外发布级根部 README、Orca 品牌识别统一与开源门面重塑

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Note](../../../notes/implemented/process/2026-12-28-public-readme-and-orca-brand-showcase.md)；业务验收：用户

**问题与期望结果：** 当前仓根 [README.md](../../../README.md) 缺少统一 Orca 品牌视觉、高辨识度首屏、差异化论证与现行 V7 界面实拍，且与包内元数据存在品牌名/图形母题分裂（`Orca 深度搜索` 残留、非 Orca `icon.svg`、含禁用项的过时截图）。期望基于五类外部风格样板与本仓门禁审计，确立最适合 `dsh-deep-research-pack` 的对外根部 README 与 Orca 品牌统一方案，并完成视觉资产与门面落地。
**当前情况：** 2026-12-28 人类维护者拍板并授权 owner 决策落地：① 根部 `README.md` 仅中文单语；② `checks/doc-budgets.json` 中 `README.md` 升顶至 `16384 B` 并登记理由；③ 采纳「风格 A 为骨（守 `bundle + custom profile` 术语红线）+ 风格 C 为魂 + 风格 B 补安装防坑」并全量统一 Orca 品牌、`icon.svg`、明暗 Hero 与 V7 脱敏截图（移除过时 `docs/assets/readme-plugins.png`）；④ 随 `0.4.26` patch bump 一并落地包内改动并重导出 `_dist/`，绝不篡改已推送的 `0.4.25` annotated tag。研究题 [public-readme-and-brand-showcase](../research/public-readme-and-brand-showcase/README.md) 已定性。
**未决问题：** 实施后待人类维护者做最终视觉与文案走查，确认后提交并打 `0.4.26` annotated tag、跑 `release-check --handoff`，再写 `implemented` Note 并同变更归档。
**下一步：** 按下方 `## 切片台账` 执行 S1–S4 并通过全量本地验证。

## 外部结果三要素

- **触发**：仓库准备以更具辨识度与专业信任感的开源面貌对外展示，同时现存 `Orca 深度搜索` 旧名、文档放大镜 `icon.svg`、旧侧栏截图与展示已禁用 `Plugins` 页的截图已与现行 V7 实态脱节。
- **用户得到**：一份达到 DSH 生态标杆水准且严守本仓术语红线的对外根部 [README.md](../../../README.md)（居中 Orca 明暗双态 Hero、现行 V7 脱敏实拍图、`Why` 差异化对比表、四角色与物理只读核查流转图、`pnpm demo` 零 Key 体验与逐字对齐手册的安装命令、诚实已知边界、折叠源码开发指南）、统一的 **Orca 深度研究 / Orca Deep Research** 虎鲸母题识别（`icon.svg` + `locale/zh.json`），以及去除过时误导图的 `docs/assets/`。
- **完成条件**：人类拍板 4 项决策 → 落地全部验收项并满足 `## 验收标准` 中每条门禁与回归契约 → 经人类视觉与文案走查 → 按选定发版时序完成 `_dist/` 刷新 → 同变更自归档本卡与关联研究目录。

## 候选风格库与本仓审计依据

| 入口 | 定位与特点 |
|---|---|
| [总览与 DSH 共性规范](../research/public-readme-and-brand-showcase/2026-12-28-00-overview-and-dsh-conventions.md) | 五类风格横向对比表 + 不挑风格的 DSH 生态 7 条共性底线 + 跨仓 5 分钟选型决策树 |
| [风格 A：开源桌面产品 / DSH 插件门面型](../research/public-readme-and-brand-showcase/2026-12-28-style-a-distribution-product-landing.md) | 宽幅 Hero + 首屏 UI 全景 + 安全专节 + 开发命令后置（附本仓 `bundle + custom profile` 术语边界） |
| [风格 B：DSH 工作台 / 能力增强插件直给型](../research/public-readme-and-brand-showcase/2026-12-28-style-b-workbench-plugin-direct.md) | 兼容门槛与安装命令前置 + 重启/硬刷新与验装防坑 |
| [风格 C：概念隐喻 + `Why` 叙事转化漏斗型](../research/public-readme-and-brand-showcase/2026-12-28-style-c-concept-metaphor-funnel.md) | Orca 隐喻头图 + `Why` 对比表 + 四角色流转图 + 诚实局限 |
| [风格 D：轻消费 / 伴生应用痛点故事型](../research/public-readme-and-brand-showcase/2026-12-28-style-d-consumer-companion-story.md) | 独立品牌名与 Slogan + 痛点开场 + 极简 4 步上手 |
| [风格 E：极简硬核工程 / 方法论极客型](../research/public-readme-and-brand-showcase/2026-12-28-style-e-minimalist-engineering-harness.md) | 纯文字/架构图/目录树/矩阵表 |
| [本仓现状与门禁审计](../research/public-readme-and-brand-showcase/2026-12-28-repo-brand-readme-and-gate-audit.md) | 本仓品牌分裂、过时截图、历史 ADR 与多道机械门禁约束全量盘点 |

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - [release-model-terms Note](../../../notes/implemented/process/2026-11-02-release-model-terms.md) 与 [run-forms.md](../../../docs/contracts/run-forms.md)：交付模型为 `bundle + custom profile`（`deep-research`），不得自称“Harness 发行版”或复活 `release-vocab` 退役词。
  - [doc-budget-margin Note](../../../notes/implemented/process/2026-12-12-doc-budget-margin.md) 与 [checks/doc-budgets.json](../../../checks/doc-budgets.json)：根 `README.md` 当前硬上限 `8192 B`（强制留 ≥5% 余量，实际可用 ≤ `7782 B`）；升顶须走 [docs/AGENTS.md](../../../docs/AGENTS.md) 处置序并在 `_raises` 登记理由。
  - [root-layout Note](../../../notes/implemented/process/2026-12-09-root-layout-gate.md) 与 [git-boundary.md](../../../docs/contracts/git-boundary.md)：根目录白名单冻结；复用现有 `docs/assets/`（已在 [shipped-surface.ts](../../../checks/lib/repo/shipped-surface.ts) 白名单内）免改根目录；若新增根级 `README.en.md` / `README.zh.md` 或顶层 `assets/`，须人类批准 + 登记 [checks/root-layout.json](../../../checks/root-layout.json) + 写 `notes/implemented/` Note 同次暂存。
  - [ui-skin 否决 Note](../../../notes/rejected/feature/2026-09-24-ui-skin.md)：不引入客户端自定义主题皮肤层；品牌统一限定于 `icon.svg`、`locale/zh.json`、`docs/assets/` 与根 `README.md`，保留 `notes/archived/feature/2026-10-13-orca-brand.md` 与 `notes/archived/feature/2026-12-03-hero-headline-harness-branding.md` 已落地的虎鲸品牌槽位。
  - 已查 [triggers.md](../../triggers.md)，无冲突或已触发重启项。
- **仓内现有机械门禁约束**：全表见审计材料 [§二](../research/public-readme-and-brand-showcase/2026-12-28-repo-brand-readme-and-gate-audit.md#二历史-adr否决边界与机械门禁硬约束)，涵盖 `release-vocab`、`doc-budgets`、`root-layout`、`readme-manual-commands`（根 README 每条 `dsh ...` 命令须逐字出现在 `_dist/安装手册.md` 且 ≥3 条）、`install-copies`（profile 初始化先于 add、零 `@latest`、零旧 team-profile、只写当前版本）、`engines.dsh` / `prereq-sync`、`surface-disabled-sync`（禁写 Plugins 页作装好标志）、`product-invariants`（必链 `_dist/安装手册.md`）、`pack-manifest`（`icon.svg` 自包含 ≤ 256 KiB）及 `dist-tarball` / [release.md](../../../docs/contracts/release.md)。
- **本仓现状实查摘要（7 项事实，详证见审计材料）**：① 品牌名分裂（根 README `Deep Research for DSH` / 客户端 `Orca 深度研究` / `locale/zh.json` 与 `BrandMark.tsx` 注释残留 `Orca 深度搜索`），另有 [demo-showcase.ts](../../../tools/channel/demo-showcase.ts) 旧 UI 词与 [locale-startup/zh.json](../../../packages/deep-research-pack/locale-startup/zh.json) 退役词「产品 profile」次级漂移；② `icon.svg` 仍是蓝底白文档放大镜，与 Orca 虎鲸母题脱节且缺明暗 Hero Banner；③ [readme-first-screen.png](../../../docs/assets/readme-first-screen.png) 过时且 `docs/assets/readme-plugins.png` 展示已被禁用的 `Plugins` 页；④ 缺差异化对比表、四角色核查流转图、诚实已知边界与非官方社区声明；⑤ 仓根已齐备 `LICENSE`（MIT）、`SECURITY.md`、`CONTRIBUTING.md` 与 GitHub Workflows（[ci.yml](../../../.github/workflows/ci.yml) 等），仅缺高信号徽章与 `dsh-plugin` Topic 建议；⑥ `pnpm demo` + Playwright Chromium 截图基建已现成；⑦ 五份对外文档职责边界清晰。
- **已定案 4 项决策（2026-12-28）**：

| 决策项 | 定案 | 依据 |
|---|---|---|
| **1. 语言策略** | 仅维护中文单语根 `README.md`（包内保留 `README.md` EN + `README.zh.md` ZH） | 人类拍板；零双份漂移，不扩 `root-layout.json` |
| **2. 根 `README.md` 字节预算** | 在 [checks/doc-budgets.json](../../../checks/doc-budgets.json) 将 `"README.md"` 由 `8192 B` 升顶至 `16384 B` 并在 `_raises` 登记理由 | 面向外部人类的门面而非 Agent 常驻指令，长教程继续下放至手册与指南 |
| **3. 风格与 Orca 视觉统一口径** | 采纳「风格 A 为骨（不自称“发行版”）+ 风格 C 为魂 + 风格 B 补安装防坑」；统一 `Orca 深度研究 / Orca Deep Research`、重绘 `icon.svg` 为 Orca 虎鲸母题、修 `locale/zh.json`、`BrandMark.tsx` 注释、`locale-startup/{zh,en}.json` 退役词与 `demo-showcase.ts` 旧 UI 词，在 `docs/assets/` 产出明暗 Hero 与 5 张现行 V7 截图（移除 `docs/assets/readme-plugins.png`） | 一次消除品牌名/图标/截图/终端引导四处分裂，避免长期双标维护 |
| **4. 包内改动与发版时序** | 随 `0.4.26` patch bump 一并落地 `icon.svg`、`locale/zh.json` 与 `locale-startup/{zh,en}.json`，重导出 `_dist/` | `HEAD` 已打 `0.4.25` annotated tag；不篡改历史 tag，保持同版本制品指纹唯一 |

## 方案与取舍（推荐定案，待人类拍板）

### 1. 风格选型：A 为骨 + C 为魂 + B 补安装防坑

- 单选 **风格 B** 会把完整多角色研究工作台与三栏精读体验压扁成普通功能清单；
- 单选 **风格 D** 会削弱物理只读核查、内容哈希绑定与确定性审计的严肃信任感；
- 单选 **风格 E** 会藏起投入最重的桌面工作台 UI 与 150ms 悬停证据溯源体验；
- 推荐以 **风格 A 为骨**（居中 Orca Hero、首屏实拍全景、高信号徽章、非官方社区声明、源码开发折叠后置——严格守 `bundle + custom profile` 术语红线）+ **风格 C 为魂**（`Why` 差异化对比表、四角色与物理只读 Critic 流转图、诚实 `Known Limitations`）+ **风格 B 补安装防坑**（前置 `engines.dsh` / Node、`pnpm demo` 零 Key 体验提示、重启与 doctor/`--dump-config` 验装提醒）。

### 2. Orca 品牌三层解耦与视觉母题

- **对外展示名**：中文 **`Orca 深度研究`** / 英文 **`Orca Deep Research`**（徽标 `研究助手` / `Research Assistant`），修正 [locale/zh.json](../../../packages/deep-research-pack/locale/zh.json) 与 [BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 注释中的 `Orca 深度搜索` 残留；
- **npm 包名**：保持 **`dsh-deep-research-pack`** 不变（零破坏性变更）；
- **视觉母题单一真源**：复用客户端 [BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 中已定调的 **Orca 虎鲸剪影（眼斑挖空）**，重绘自包含 `packages/deep-research-pack/icon.svg`（≤ 256 KiB）并派生明暗自适应宽幅 Hero（`docs/assets/hero-light.svg`、`docs/assets/hero-dark.svg`），淘汰蓝底白文档放大镜旧图标。

### 3. 建议的根部 `README.md` 9 段骨架

1. **居中 Hero 首屏**：明暗自适应 Orca 宽幅 SVG Banner + 一句话定位 + 4 枚高信号徽章（DSH 兼容范围 / 版本 / CI 工作流 [ci.yml](../../../.github/workflows/ci.yml) / MIT [LICENSE](../../../LICENSE)）+ 锚点导航 + 非官方社区声明；
2. **界面预览（30 秒看懂）**：现行 V7 主工作台明暗实拍全景图 + 核心场景图（全屏三栏精读与 150ms 悬停溯源 / `研究状态 ↔ 推理脉络` 嵌入式 DAG / 全局方法与档案），移除过时 `readme-plugins.png` 与旧名首屏图；
3. **为什么是它？（对比表）**：客观对比「普通单轮云端问答 vs 默认单 Agent 编程壳 vs Orca 深度研究」；
4. **四角色协作与核查闭环**：紧凑 Mermaid 流转图（Lead 立项 HITL1 → Scout 侦察 / Analyst 深挖 → 物理只读 Critic 核查与哈希绑定 → HITL2 交付审计版/读者版）+ 角色职责与隔离边界简表；
5. **核心体验亮点**：全屏三栏精读与悬停溯源、全域状态标与质量雷达、`/` 与 `@` 指令流、本地 `drt_<slug>/` 工件与方法库复用；
6. **3 分钟零 Key 体验与 5 分钟安装**：`pnpm demo` 零 Key 导览（外链 [dsh-showcase.md](../../../docs/guides/dsh-showcase.md)）+ 前置版本要求（`engines.dsh`、`engines.node`、`pnpm`）+ 与 `_dist/安装手册.md` **逐字同源**的三条 `dsh` 命令 + doctor/`--dump-config`/真启动验装标志（禁用 `ui-plugin-manager`，不提 Plugins 页验收）；
7. **产物结构与定制入口**：`drt_<slug>/`、`method-library.md`、`archive/` 精简目录树，外链 [research-customization.md](../../../docs/guides/research-customization.md) 与 [mcp/README.md](../../../mcp/README.md)（注明 source-only）；
8. **安全、隐私、零审批 UX 与已知边界**：本地数据落点与卸载保留、工作区写入边界与正常路径零审批 UX（[approval-ux.md](../../../docs/contracts/approval-ux.md)）、诚实边界清单（API Key 需求、macOS 已验证 / Linux 预期 / Windows 未承诺、npm staged 现状）；
9. **源码开发、文档地图、致谢与 MIT License**：`<details>` 折叠源码构建与验证命令，链接 [CONTRIBUTING.md](../../../CONTRIBUTING.md)、[AGENTS.md](../../../AGENTS.md)、[docs/README.md](../../../docs/README.md)、[\_dist/安装手册.md](../../../_dist/安装手册.md)、[SECURITY.md](../../../SECURITY.md) 与 [LICENSE](../../../LICENSE)，致谢 DeepSeek Harness。

### 4. 五份对外文档职责分工（零重复、不破现有门禁）

- **仓根 [README.md](../../../README.md)**：对外品牌门面、视觉展示、差异化与最短安装入口；
- **包内 [packages/deep-research-pack/README.md](../../../packages/deep-research-pack/README.md) & [README.zh.md](../../../packages/deep-research-pack/README.zh.md)**：随包分发的自闭 `package-bundle` 契约（守 `readme-shape`）；
- **[\_dist/安装手册.md](../../../_dist/安装手册.md)**：由 `tools/release/export-dist.ts` 从 [product-manual.md](../../../tools/release/product-manual.md) 生成的权威安装/升级/卸载/排障/安全手册；
- **[docs/guides/dsh-showcase.md](../../../docs/guides/dsh-showcase.md)**：`pnpm demo` 零 Key 示范与 DSH 原生 Seam 全景解剖；
- **[CONTRIBUTING.md](../../../CONTRIBUTING.md) & [AGENTS.md](../../../AGENTS.md)**：贡献者开发规范与 Agent 常驻入口。

### 5. 候选切片台账（拍板后排期执行）

| 片 | 目标 | 依赖 | 状态与说明 |
|---|---|---|---|
| S1 | 预算/文档基座、`0.4.26` 升版、`icon.svg` + `locale/zh.json` 品牌统一 | 已定案 | 已完成：`doc-budgets.json` 升顶 `16384 B`、三处 `package.json` 及文档升至 `0.4.26`、重绘 Orca `icon.svg`、清理 `Orca 深度搜索` / `产品 profile` / `demo-showcase.ts` 旧 UI 词，`pnpm build && pnpm docs:gen` 绿 |
| S2 | 视觉资产产出与真机目检 | S1 | 已完成：产出 `hero-light.svg` / `hero-dark.svg` 与 5 张脱敏现行 V7 截图（逐张 `read_file` 目检，修复 `icon.svg` 光晕裁切、Hero 标签宽度与 `preview-hub.png` 路径脱敏），已删 `docs/assets/readme-plugins.png` |
| S3 | 重写纯中文根部 `README.md` | S1 + S2 | 已完成：落地 9 段骨架（13.5 KiB，留足 5% 预算余量），严格对齐 `_dist/安装手册.md` 命令与 `release-vocab` / `surface-disabled-sync` 口径 |
| S4 | `_dist/` 重导出、全量本地验证与待走查交接 | S3 | 已完成：`export-dist` 已产出 `0.4.26` 制品；`pnpm verify`、`pnpm test`（badge 修正后 `install-copies` 3/3 复跑绿）、`typecheck:noemit`、`lint`、`dup`、`release:check`、`pack.e2e`、`doctor.e2e`、`demo-showcase --check` 全绿，待人类视觉与文案走查 |

## 判据形状

不适用——本卡改造品牌视觉与对外根部 README，不引入或修改判据逻辑；全程复用仓内既有机械门禁与回归契约（详列于 `## 验收标准`）。

## 验收标准

| Behavior | Class | Input / State | Pass / Fail Signal | Negative / Recovery | Evidence Owner | Human Judgment |
|---|---|---|---|---|---|---|
| 品牌名与图形母题统一（若采纳决策 3 选项 A） | Deterministic logic + Orchestration | 根 `README.md`、`packages/deep-research-pack/icon.svg`、`locale/zh.json`、`BrandMark.tsx` 注释 | 四处统一为 `Orca 深度研究 / Orca Deep Research` 与虎鲸剪影母题；`icon.svg` 为自包含 SVG 且 ≤ 256 KiB | 残余 `Orca 深度搜索`、蓝底白文档放大镜旧图标或非法 SVG → 红 | `rg` 全仓核对 + `pack-manifest`（`pnpm verify`）+ `tests/cockpit/client/method-library/locales.spec.ts` | 虎鲸 `icon.svg` 与 Hero 审美、构图与清晰度由人类视觉走查拍板 |
| 根 `README.md` 术语、预算、结构与跨文档命令一致性 | Deterministic logic | 更新后的 `README.md`（及若升顶后的 `checks/doc-budgets.json`） | `pnpm verify` 中 `release-vocab`、`doc-budgets`（留 ≥5% 余量）、`md-utf8-newline`、`md-links`、`md-anchors`、`doc-paths`、`count-free`、`doc-now-only`、`host-paths`、`engines.dsh`、`prereq-sync`、`surface-disabled-sync` 全绿；`readme-manual-commands`、`install-copies`、`product-invariants` 全绿 | 出现「发行版」/退役词、命令与 `_dist/安装手册.md` 任一字不符、顺序倒置、出现 `@latest`、误写 Plugins 页验收、超预算或余量 <5% → 对应门禁必红 | `pnpm verify && pnpm test`（重点：`tests/checks/repo/readme-manual-commands.test.ts`、`tests/checks/repo/install-copies.test.ts`、`tests/contracts/product-invariants.spec.ts`） | 叙事质感、差异化对比是否克制准确、是否清晰易读由人类走查 |
| 视觉资产脱敏、现行一致与明暗兼容 | Orchestration | `docs/assets/` 下明暗 Hero SVG 与新拍 V7 截图；移除过时 `readme-plugins.png` | 所有图片均为 GitHub 可直接渲染的相对路径、单图轻量（目标 ≤ 300 KiB）、明暗模式可见、不含本机绝对路径/token URL/禁用菜单或旧名 `Orca 深度搜索` | 截图含禁用项（`插件`/`自动化任务`）、旧入口词、token/秘密信息或未脱敏路径 → 打回重拍 | 逐张视觉目检（`read_file`）+ `host-paths` / `md-links` | 最终视觉品质与构图取舍归人类维护者 |
| 根目录布局与发布锚合规 | Deterministic logic | 暂存面全部文件与 `HEAD` tag（`0.4.25`） | `root-layout` 绿（无未登记顶层条目）；若包含包内改动，按决策 4 走 `0.4.26` bump + `export-dist.ts` + `release-check` | 未登记新增根文件 → `root-layout` 红；同 `0.4.25` tag 下改包导致源指纹失配 → `dist-tarball` / `release-check` 红 | `root-layout` / `dist-tarball` / `pnpm release:check` | 决策 1（是否加根双语文件）与决策 4（发版时序）归人类维护者 |

## 归档说明

- 2026-12-28 人类维护者验收并发出 `GIT TAG COMMIT PUSH` 指令；已完成 `notes/implemented/process/2026-12-28-public-readme-and-orca-brand-showcase.md` 落盘、`docs/AGENTS.md` 入链登记、本卡与研究目录 `git mv` 归档，随后提交并打 `0.4.26` annotated tag、`release-check --handoff` 与推送。

## 关闭条件

4 项待拍板决策获人类确认 → 按定案更新本卡并完成 S1–S4 → `## 验收标准` 全部通过（`pnpm verify && pnpm test` 全绿；若含包内改动则另过 `pnpm release:check` 与 `_dist/` 刷新）→ 人类视觉与文案走查通过 → 按 [issue-to-note](../../methods/issue-to-note.md) 判定 `去向`（若升顶预算或改根目录结构，对应 Note 同步成立；纯文案/资产默认 `none`）→ 置 `可关闭：是`、`status: 已结`，同变更 `git mv` 归档本卡至 `_backlog/_archived/settled_issues/` 并随迁无其他活跃消费者的研究目录 `public-readme-and-brand-showcase/` 至 `_backlog/_archived/research/`。
