---
status: 已结
opened: 2026-12-30
---

# 推敲：Sousa 品牌更名与侧栏/全局工作台导航腾挪（方案 A）

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Sousa 品牌更名与侧栏/全局工作台导航腾挪 Note](../../../notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md)（业务验收 owner = 用户）

**问题与期望结果：**
1. 品牌更名：原品牌名 `Orca` 与多款知名软件冲突，用户拍板更名为 **`Sousa`**（中华白海豚属，中 `Sousa 深度研究` / 英 `Sousa Deep Research`），须全量切换用户可见品牌、词典、SVG Hero 与文档合同，消除活面 `Orca` 残留。
2. 界面腾挪（方案 A）：将原本藏在全局「方法与档案」第一个二级 Tab 里的「研究档案」下沉至左栏底部浏览区（紧凑目录行 + 补位/全量切换 + 原生 `HoverCard` + 行菜单，零大卡片重复噪音）；利用左栏顶部红框区域平铺一级入口「方法库」+「开题默认」，彻底移除主区蓝框 3-Tab 栏与 `RunsView.tsx`；「方法库」直达全幅双栏工作台，「开题默认」全产品收口为唯一轻量弹窗 `DefaultsModal`（支持协议已锁全局编辑下一场默认）。

**当前情况：** Slice 1–4 全部落地，经双轴隔离审查（Spec 6 项 + Standards 8 项全部闭环）、L0 全量门禁/单测、3 套真 Chromium 浏览器冒烟（`client-load` / `cockpit-locale` / `product-boot`）与实机重启复验全部通过，已沉淀 `implemented` Note 并同变更归档本卡与研究题 [sidebar-hub-navigation-reorg](../research/sidebar-hub-navigation-reorg/README.md)。
**未决问题：** 无（业务体验验收待用户实机抽查）。
**下一步：** 无（已结归档）。

## 已知与未决

- **历史 ADR 与否决边界核对：** 已核对 [client-ui.md](../../../docs/contracts/client-ui.md)、[data-model.md](../../../docs/contracts/data-model.md)、[V7 收口 Note](../../../notes/implemented/feature/2026-12-15-v7-final-ux-architecture-closure.md)、`notes/rejected/`（无冲突）与 `checks/lib/repo/client-vocab.ts`（继续严守锁定词表：方法库 / 开题默认 / 研究档案 / 研究报告 / 分析视角）。

## 方案与取舍

完整工程设计见 [2026-12-30-scheme-a-deep-design.md](../research/sidebar-hub-navigation-reorg/2026-12-30-scheme-a-deep-design.md)：
- **Slice 1 · 纯核与契约**：`src/lib/workspace/runs-catalog.ts` 新增 `partitionSidebarArchives` 纯函数（4 条补位铁律 + 排序 + 搜索全量匹配）；`contract/defaults-contract.ts` 与 `DefaultsModal.tsx` 扩展 `scope: 'kickoff-capsule' | 'workspace-global'`；`contract/rightbar-nav.ts` 退役 `requestedHubTab` / `HubTab`。
- **Slice 2 · 绿框左栏「研究档案」抽屉**：新增 `sidebar/useSidebarArchives.ts`（多工作区锚点 + 低频指纹刷新 + AbortController）与 `sidebar/internal/SidebarArchiveSection.tsx`（紧凑行 + `补位/全部` 切换 + 原生 `HoverCard` 三重避让 + 行菜单），接入 `ResearchSidebarBrowser.tsx` 并移除「研究报告」旁 `全部档案 ›`。
- **Slice 3 · 红框双入口 + 全幅方法库 + Sousa 品牌更名**：`ResearchSidebarShell.tsx` 在「新研究」下平铺「方法库」+「开题默认」（带简洁计数/异常尾标，兼容窄栏 Rail 与 Windows 标题栏）；`ResearchHubPanel.tsx` 瘦身为全幅「方法库」面板并删除 `RunsView.tsx`；12 处旧入口（`StartCard`、右栏菜单、`/hub`、`/research-defaults`、`Primary+Shift+D`）全量重路由；全量活面完成 `Orca` → `Sousa` 更名。
- **Slice 4 · 验证、文档与实机重启**：同步单测、`client-load.entry.ts`、`cockpit-locale.entry.ts`、`product-boot.entry.ts`、`docs/contracts/client-ui.md`、`README.md` 与 `docs:gen`，跑全套门禁/冒烟并重启 run 通道验证。

## 判据形状

- 权威事实：左栏补位集合由纯函数 `partitionSidebarArchives(runs, matches, coveredSessionIds)` 确定性折算；盘上异常/损坏继续走 `run-bundle.ts` 五态读面（`ok / absent / unreadable / empty / invalid`）。
- 读取方：`SidebarArchiveSection.tsx`、`useSidebarArchives.ts`、`DefaultsModal.tsx`。
- 坏输入：目录读失败 → `dirErrors` 显性告警带重试；`delivered.json` / `readiness.json` 非法 → `status: 'unreadable'` 必入 `delta` 强露头；0 会话工作区 → 诚实提示无法扫盘/需发起新研究。
- 旧形态：`RunsView.tsx`、Hub 3-Tab `SegmentedTabs`、`requestedHubTab`、`全部档案 ›` 直接退役，不留影子兼容层。
- 反证：keyless 单测覆盖 4 条补位判据、空/干净/损坏/孤儿/归档/停放/搜索全量、`DefaultsModal` 双 scope 锁定边界、`client-vocab` 禁词与 en 零 CJK、`client-load.entry.ts --seed` 真 Chromium 端到端断言。

## 验收标准

1. `Orca` 在活跃源码、中英文词典、包 `locale/*.json`、`README.md`、`docs/assets/hero-*.svg` 与活跃文档合同中全量切换为 `Sousa`（`Sousa 深度研究` / `Sousa Deep Research`），无漏改。
2. 红框在「新研究」下方平铺「方法库」+「开题默认」；点「方法库」直达全幅双栏方法库（零蓝框 3-Tab）；点「开题默认」在任意会话态弹出 `DefaultsModal`（协议已锁时展示琥珀作用域提示），输入框胶囊仍守协议锁定自动退场纪律。
3. 绿框「研究档案」在左栏底部正确呈现补位/全量切换、异常强露头、原生 `HoverCard`、行菜单与点击直达（终稿并排/会话/孤儿预填续跑），空工作区隐藏、干净工作区默认折叠、搜索时自动全量展开。
4. `pnpm build && pnpm docs:gen && pnpm docs:check && pnpm verify && pnpm test && pnpm typecheck && pnpm lint:type-aware && pnpm lint && pnpm dup && pnpm release:check` 全部通过。
5. 真浏览器冒烟 `client-load.entry.ts --seed tests/fixtures/client-load-home`、`cockpit-locale.entry.ts`、`product-boot.entry.ts` 全绿，且重启 run 通道 `run-driver.ts up --force-probe` 全绿。

## 关闭条件

全部验收标准实跑全绿，双轴自审通过，`notes/implemented/feature/2026-12-30-sousa-rebrand-and-sidebar-hub-reorg.md` 落盘后，将本卡与关联研究题同变更归档。
