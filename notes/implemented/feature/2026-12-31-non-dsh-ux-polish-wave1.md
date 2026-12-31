# Agent Note: 面向非 DSH 用户的 UX 细节打磨（Wave 1）

Status: implemented

## Problem

Sousa 深度研究整体信息架构与品牌成型后，2026-12-31 实机逐屏巡检与红蓝对抗审查定位出三处面向不熟悉 DSH 的用户最高频、最高 ROI 的低风险体验痛点：

1. **上游宿主工程面漏出**：对话顶栏默认露出「隐藏会话面板」（`ui-session-panel`），展开即浮出本地工作区绝对路径与开发向子智能体/任务卡片；DSH 0.3.0 新增的「个性化推荐」6 行（`action-cards` + `creation/plugin-recommendations`）不仅在通用设置页直呼「针对你对 DSH 的个性化需求」，还向模型技能目录注入指向已禁用插件管理页的 `official-plugins` 技能。
2. **方法库顶栏排版破版与双标题重复**：[hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css) 的 `.workspaceSwitch` 缺少不换行约束，在长工作区绝对路径挤压下折行成两行（「切换工作 / 区」），且外层 `ResearchHubPanel` 与内层 `MethodLibraryView` 上下重复渲染「方法库」标题。
3. **右栏 `🧭 开始` 引导页无上下文感知**：因profile 同时保留 `research-status` 与 `ui-sidebar-files` 两个 guide 入口，上游 `defaultSeed` 空白右栏默认落到 `🧭 开始`；但原 `ResearchGuideTab` 完全静态，即使当前研究已交付报告或正在推进，仍死板展示“直接在左侧对话提出研究问题即可”的三步入门说明。

## Decision

在严守 `vendor/dsh/` 只读、三层单向客户端依赖、day-one 双语与既有防撒谎/门禁契约前提下落地 Wave 1（实机巡检与红蓝对抗过程见归档研究题 `_backlog/_archived/research/non-dsh-ux-polish/` 与归档卡 [2026-12-31-non-dsh-ux-polish-wave1](../../../_backlog/_archived/settled_issues/2026-12-31-non-dsh-ux-polish-wave1.md)）：

1. **上游工程面清零（7 行 `disabled: true` + 四方同步）**：
   - 在 [cordis.patch.yml](../../../packages/deep-research-pack/cordis.patch.yml) 禁用 `ui-session-panel` 与 `action-cards` / `client-ui-action-cards` / `creation-recommendations` / `client-ui-creation-recommendations` / `plugin-recommendations` / `client-ui-plugin-recommendations` 共 7 行；
   - 四方同步 [bundle-composition.vendor.spec.ts](../../../tests/vendor/bundle-composition.vendor.spec.ts)（`SURFACE_HIDDEN`）、[client-ui.md](../../../docs/contracts/client-ui.md) §2.0、[pack README](../../../packages/deep-research-pack/README.md) / [README.zh.md](../../../packages/deep-research-pack/README.zh.md)，并更新 [run-ops.md](../../../docs/guides/run-ops.md) §3、[boot-run-body.sh](../../../tools/channel/boot-run-body.sh) 与 [preset-surface.ts](../../../packages/deep-research-pack/src/client/start-and-chrome/preset-surface.ts) 注释（明确原生 `TeamBoard` 随 `ui-session-panel` 退役，由驾驶舱「研究状态 › 推理脉络 / 队员动态」唯一承接）。
2. **方法库顶栏破版修复与标题去重**：
   - [hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css) 为 `.workspaceSwitch` 补 `white-space: nowrap; flex-shrink: 0;`；
   - [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx) 新增纯函数 `workspaceDisplayNameOf` 展示目录短名（支持 POSIX/Windows 尾斜杠与根路径），完整路径保留在 `title` 与 `data-workspace-path`；
   - 通过 `HubMethodLibrarySlotProps.hideTitle` 经 [apply.ts](../../../packages/deep-research-pack/src/client/apply.ts) 透传至 [MethodLibraryView.tsx](../../../packages/deep-research-pack/src/client/method-library/internal/MethodLibraryView.tsx) 隐藏内层重复标题，零兄弟域直接引用。
3. **右栏 `🧭 开始` 升级为上下文聪明卡片（方案 B，零自动抢跳）**：
   - [rightbar-nav.ts](../../../packages/deep-research-pack/src/client/contract/rightbar-nav.ts) 新增 `openGuideReplacementResource(tab, address)` 唯一门面；
   - [ResearchGuideTab.tsx](../../../packages/deep-research-pack/src/client/research-status/internal/ResearchGuideTab.tsx) 接入 `useObservedSessionId`（与 `ResearchStatusTab` 同源支持队员子会话观测父 Lead）、窄 `useSessions` 选择器、`deliveredPathOf` 与 `finalAvailability` 单一事实源，分 `delivered` / `final_missing` / `hitl` / `active` / `idle` 五态渲染，全态保留 `guide-open-status` 与 `guide-open-files`；中英文 13 键同步落 [zh-v55.ts](../../../packages/deep-research-pack/src/client/locales/zh-v55.ts) 与 [en-v55.ts](../../../packages/deep-research-pack/src/client/locales/en-v55.ts)。

## Alternatives considered

红蓝对抗审查实证否决了以下诱人但带隐性破坏的方案，明确留档防复犯：

- **禁用 `workspace-changes`（#05）**：实查 `vendor/dsh/packages/client/ui-deliverables/src/index.ts:12` 存在对 `workspaceChanges` 的硬 `inject`，禁用会导致 `ui-deliverables` 后端挂不上并使每张终稿交付卡报红；且普通用户默认 `developerTools.enabled = false` 根本不会触发 `api/changes.summary` 404，禁用还会弄瞎 `collateral-check.ts:124`。
- **`ResearchGuideTab` 挂载自动 `replaceTab` 抢跳（#01 方案 A）**：上游 `ui-sidebar-right/src/client/stores.ts:70-72` 在用户手动关闭最后一个页签时会以相同 `revision === 0` 重新 seed `GUIDE_KIND`，自动抢跳会导致“关不掉”死循环与异步 `finalAvailability` 闪屏，并打红 `snapshot-replay.entry.ts:752` 等 7 处现有探针。
- **修改 `reader-final/SKILL.md` 去除 `canonical` 声明（#10）**：`readable-schema.ts`、`freeze-tool.ts`、`domain-projection.ts` 与 Gate C 均硬解析 `对应 canonical:` 与 `以 canonical 为准`，修改 Skill 会击穿原子交付冻结；未来若需美化只允许在前端渲染层转译。
- **强删 `当前工作稿` / 禁用 `remote-connection` / 填充顶栏 `⋯` 菜单（#09/#11/#12）**：分别违背 `final.md ≠ final/v1.md` 防撒谎不变量、推翻 2026-12-30 `D1=A` 裁决、以及与 `ResearchHeaderPill` 重复。

## Verification

- **双轴隔离审查（Fresh-Context Spec + Standards）**：发现 `0 Blocker / 2+2 Major / 3+3 Minor` 并全量修复闭环——补齐 `ResearchGuideTab` 对 `useObservedSessionId` 的 BUG-653 同源接线、去除单测预热改用 RTL `waitFor` 直测 `useEffect` 触发链路 + `try/finally` + `unknown`/子会话/`running` 覆盖、在 [client-load-audit.support.ts](../../../checks/smoke/client-load-audit.support.ts) 落地 3 项真 Chromium 活 DOM 断言（`ui-session-panel` 零残留、Settings 无个性化推荐、方法库「切换工作区」`white-space: nowrap` 单行不折行 + 无重复内层标题），并同步 5 处注释/文档/横幅细节。
- **L0 静态 / 测试 / 门禁**：`pnpm build`、`pnpm docs:gen && pnpm docs:check`、`node tools/release/export-dist.ts`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`（0 clones）、`pnpm verify`（39/39 全绿）、`pnpm test`（全量 keyless 单测 + `pnpm test:vendor` 14/14 文件 41/41 用例全绿）、`pnpm release:check` 全绿。
- **L1/L2 真挂载与真浏览器冒烟**：`preset.e2e.ts` ALL PASS（5 角色 + 2 worker 真挂载与技能隔离）、`client-load.entry.ts --seed tests/fixtures/client-load-home` ALL PASS（含新增 3 项 Wave 1 活 DOM 断言）、`cockpit-locale.entry.ts` 9/9 PASS、`release.entry.ts --install-only` ALL PASS、`snapshot-replay.entry.ts --read-only --layers a,b` PASS 与重启后 `run-driver.ts up --force-probe` GREEN。

## Consequences

- **所得**：非 DSH 用户不再在顶栏看到开发向会话浮层或在设置页看到「针对你对 DSH 的个性化需求」，模型技能不再混入指向已禁用插件管理页的 `official-plugins`；方法库顶栏彻底消除折行破版与重复标题；右栏 `🧭 开始` 在已交付/进行中/待确认及队员子会话下都能给出准确动作入口且零关闭死循环。
- **代价与后续**：`ui-agent-team` 原生共享任务板浮层随 `ui-session-panel` 退役，团队任务观察统一归驾驶舱「研究状态 › 推理脉络 / 队员动态」；原候选的「首屏收件台『全部已看』」已于同日由 [方案 3A Note](./2026-12-31-blank-start-screen-subtraction-and-collapsed-hitl.md) 升级为完整退役首屏收件台与最近研究条，其余 Wave 2 纯文案净化留档于归档研究题供按需单立新卡。

## Related

- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md) · [run-ops.md](../../../docs/guides/run-ops.md)
- 承接：[sousa-rebrand-and-sidebar-hub-reorg](./2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md) · [v55-zero-confusion-native-research-ux](./2026-12-06-v55-zero-confusion-native-research-ux.md)
- 归档卡与研究题：[2026-12-31-non-dsh-ux-polish-wave1](../../../_backlog/_archived/settled_issues/2026-12-31-non-dsh-ux-polish-wave1.md) · `_backlog/_archived/research/non-dsh-ux-polish/`
