# Agent Note: 对外根部 README 门面、Orca 品牌识别统一与 16 KiB 预算

Status: implemented
Archived: 2026-12-30

## Problem

仓根 [README.md](../../../README.md) 此前仅 6,401 B，缺少 Orca 品牌视觉、差异化对比与现行 V7 实拍图，且存在品牌名与图标分裂（根 README 写 `Deep Research for DSH`，客户端 `BrandMark.tsx` 已是 `Orca 深度研究`，而 [locale/zh.json](../../../packages/deep-research-pack/locale/zh.json) 与 `BrandMark.tsx` 注释仍写 `Orca 深度搜索`，[icon.svg](../../../packages/deep-research-pack/icon.svg) 仍为蓝底文档放大镜）。此外，原有首屏图展示禁用菜单与旧名，原 Plugins 页截图对应已被禁用的 `ui-plugin-manager`，容易误导首次安装者；而 `checks/doc-budgets.json` 中 `README.md` 的 `8192 B` 上限沿用自 Agent 常驻指令规则，无法在不压成信息墙的前提下承载对外开源门面。

## Decision

1. **根部 README 仅维护纯中文单语**：不新增根级 `README.en.md` / `README.zh.md`，保持 [checks/root-layout.json](../../../checks/root-layout.json) 顶层结构冻结且零跨文件同步漂移；随包分发的 [packages/deep-research-pack/README.md](../../../packages/deep-research-pack/README.md) 与 [README.zh.md](../../../packages/deep-research-pack/README.zh.md) 继续保留双语契约。
2. **根 `README.md` 预算升顶至 `16384 B`（保留 ≥5% 余量门禁）**：在 [checks/doc-budgets.json](../../../checks/doc-budgets.json) 将 `"README.md"` 由 `8192 B` 升至 `16384 B` 并在 `_raises` 登记理由——根 README 面向外部人类读者而非 Agent 每轮常驻指令；完整安装运维、贡献流程与原生 Seam 解剖仍下放至 [_dist/安装手册.md](../../../_dist/安装手册.md)、[CONTRIBUTING.md](../../../CONTRIBUTING.md) 与 [docs/guides/dsh-showcase.md](../../../docs/guides/dsh-showcase.md)。
3. **单一真源 Orca 品牌与视觉资产落位**：对外统一为 **`Orca 深度研究` / `Orca Deep Research`**；[icon.svg](../../../packages/deep-research-pack/icon.svg) 与 `docs/assets/` 下的明暗双态宽幅 Hero SVG 统一复用 [BrandMark.tsx](../../../packages/deep-research-pack/src/client/contract/BrandMark.tsx) 中的虎鲸剪影路径；同步清理 [locale-startup/zh.json](../../../packages/deep-research-pack/locale-startup/zh.json) 与 [en.json](../../../packages/deep-research-pack/locale-startup/en.json) 的退役词及 [demo-showcase.ts](../../../tools/channel/demo-showcase.ts) 的旧 UI 提示词。继续严守 `bundle + custom profile` 口径（[run-forms.md](../../../docs/contracts/run-forms.md) 与 `release-vocab` 门禁），不自称“Harness 发行版”；视觉资产复用既有 `docs/assets/`，不新增顶层 `assets/`。
4. **以 `0.4.26` patch bump 交付包内品牌变更**：不篡改已推送的 `0.4.25` annotated tag；同步更新三处 `package.json` 及现行文档版本号，并通过 `node tools/release/export-dist.ts` 重导出 `_dist/`（遵守 [release.md](../../../docs/contracts/release.md) 的 tag ↔ 制品唯一配对规则）。

## Alternatives considered

- **在仓根新增 `README.en.md` / `README.zh.md` 双语文件**：违反根目录冻结（需额外审批与白名单登记），且引入双份门面同步漂移；包内已提供双语自闭契约，故否决。
- **维持 `README.md` `8192 B` 预算上限**：在留足 5% 余量后实际仅余 `7782 B`，无法清晰容纳 Hero、预览图说明、对比表、Mermaid 流转图与安装/边界信息，故否决。
- **仅改根 `README.md` 文案而保留旧 `icon.svg` / `locale/zh.json`**：会保留仓库门面与插件元数据的长期品牌分裂，故否决。
- **不升版本号直接修改 `packages/deep-research-pack/` 并覆盖 `0.4.25` 制品**：会破坏已推送 `0.4.25` tag 的制品指纹唯一性，违背发布合同，故否决。

## Consequences

- GitHub 门面、插件包元数据、`icon.svg` 与 V7 客户端工作台统一为 Orca 虎鲸母题与 `Orca 深度研究 / Orca Deep Research` 名称，移除误导性的 Plugins 页截图并在 `docs/assets/` 提供明暗自适应 Hero 与 5 张脱敏实拍图。
- 根 [README.md](../../../README.md) 现为 **13,554 B**（低于 5% 余量上限 `15,564 B`），保持与 `_dist/安装手册.md` 命令逐字同源（`readme-manual-commands`）、前置版本同步（`prereq-sync`）、零退役词（`release-vocab`）。
- 残余边界：对外仍以本地 tarball 交付（npm / Discover 为 staged），Windows 与完整 Desktop 路径未承诺；`mcp/` 仍为 source-only，未进入 `0.4.26` 发布链。

## Verification

- 对应归档问题卡：[2026-12-28-public-readme-and-brand-showcase.md](../../../_backlog/_archived/settled_issues/2026-12-28-public-readme-and-brand-showcase.md)（研究题：[public-readme-and-brand-showcase](../../../_backlog/_archived/research/public-readme-and-brand-showcase/README.md)）。
- 视觉与脱敏核验：对 `icon.svg`、`hero-light.svg`、`hero-dark.svg` 及 5 张 V7 实拍图逐张 `read_file` 目检（修复 `icon.svg` 光晕圆角裁切、Hero 标签宽度与 `preview-hub.png` 工作区路径脱敏）。
- 门禁与测试验证：`pnpm build`、`pnpm docs:gen`、`node tools/release/export-dist.ts`、`pnpm verify`、`pnpm test`（badge URL 修正后 `install-copies.test.ts` 3/3 复跑通过）、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`、`pnpm release:check`、`node checks/smoke/pack.e2e.ts`、`node checks/smoke/doctor.e2e.ts`、`node tools/channel/demo-showcase.ts --check` 全绿。
