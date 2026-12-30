# Agent Note: V7 终局 UX 架构收口——方法与档案、统一方法索引与状态容错闭环

Status: implemented

## Problem

在 0.4.17 中，首屏右上角保留了混合的「自动托管 · 偏好」下拉菜单，输入框旁又常驻「研究默认」胶囊，并会整页跳到混杂了开题默认、方法库与页底 8 视角抽屉的工作台；协议已锁定的运行期会话仍暴露下一场默认控件，造成「改这次还是改下次」的歧义。用户面还残留「研究工作台 / 研究打法 / 研究透镜 / 研究智库 / 研究资料 / 研究偏好」等旧词。与此同时，底层存在 8 项机制和方法组织缺口（M6–M13）：`defaults/index.ts` 在协议锁定后仍重注默认、2B `hitl1_plan` 被误判为 `hitl_other` 且控制文件写盘依赖 30s 扫描、`protocol.json` 缺少 `lenses` 事实源、停机或 8 连败熔断后仍亮起脉冲假绿灯、`orphan` 半截档案缺乏可靠续跑出口且 `bindingTrust` 误抑制、`protocol.json`/`readiness.json` 缺少写后自修提示，以及内置与自建方法不同构、缺少路由头，方法规模增至 10–30 条后无法按题推荐 Top-3，同时在「开题默认」残留只读方法行。

## Decision

在严守 `vendor/dsh/` 只读、两道 HITL 上限、`research-defaults.json` 3 轴 schema、`protocol.json` `method.fields` 4 字段与 `library_fields_sha256` 不变、老四字段 `method-library.md` 向后兼容、`flock` 写锁与 D18 草稿预填边界的前提下，按 Slice 1–5 一次性收口 V7 驾驶舱交互、方法组织与状态容错（上游定稿与原型见 [V7 UX 架构收口](../../../_backlog/_archived/settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)）：

1. **Slice 1 · 首屏减法 + 协议未锁弹窗 + 协议快照隔离（M2/M4/M6/M13）**：
   - 删除 `HeroResearchOptions` 及其样式，空白首屏右上角不再出现混合配置菜单；`DefaultsButton.tsx` 仅在协议未锁且输入栏活跃（`writeSlug === null && !hitl.pending`）时按条件显性化（纯自动隐身、设过 3 轴默认显示直读摘要、配置异常显示「开题默认需检查」）；
   - 新增 `shell.overlay` 原生 [DefaultsModal.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsModal.tsx)，与「方法与档案 › 开题默认」共用 [DefaultsPanel.tsx](../../../packages/deep-research-pack/src/client/defaults/internal/DefaultsPanel.tsx) 与 [store.ts](../../../packages/deep-research-pack/src/client/defaults/store.ts)，打开后若会话协议锁定则自动关闭并清理弹窗态；弹窗跳方法库前按 D7 对齐工作区；`DefaultsPanel.tsx` 移除只读方法行，`defaultsButtonState` 退役 `kind: 'method'`；
   - [defaults/index.ts](../../../packages/deep-research-pack/src/defaults/index.ts) 以 [isSessionProtocolLocked](../../../packages/deep-research-pack/src/lib/events/research-projection.ts) 停用协议锁定后的动态工作区默认注入；[context.ts](../../../packages/deep-research-pack/src/defaults/context.ts) 对损坏配置、未知字段、方法库读错与多默认冲突显性注入诊断，不再静默返回空串。
2. **Slice 2 · 统一 6 字段方法 Meta / Top-3 推荐 + HITL1 2B 闭环（M1/M2/M7/M8/M11/M13）**：
   - [library-fold.ts](../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts) 将 `LibraryEntry` 保持纯 4 字段执行体 `sections` 并新增 `meta: { summary, whenToUse }` 路由头（「一句话 / 何时用」），老 4 字段条目兼容回退 `summaryOfEntry`；双写路径、Method Editor 访谈/表单与 [method-interview/SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-interview/SKILL.md)/[method-from-run/SKILL.md](../../../packages/deep-research-pack/presets/method-editor/skills/method-from-run/SKILL.md) 同步支持 6 字段；
   - 新增 [method-index.ts](../../../packages/deep-research-pack/src/lib/method-library/method-index.ts)（`research:method-index`，`order: 207`，30 条规模 <1,000 tokens）合并内置 5 条与工作区条目；`research-brief` skill 按题型精简 Top-3 并在 Q1 保留自由补充框；
   - [research-projection.ts](../../../packages/deep-research-pack/src/lib/events/research-projection.ts) 与 [hitl-fold.ts](../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts) 将 `hitl1_plan` 归为 `hitl1` 并保留中文/英文选项兜底；[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 在控制文件写入完成与挂起状态翻转时防抖补扫；[evidence-matrix.ts](../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts) 新增 `resolveRunLenses` 驱动 [ProtocolCard.tsx](../../../packages/deep-research-pack/src/client/research-status/internal/ProtocolCard.tsx) 与 [InheritedBaselineCard.tsx](../../../packages/deep-research-pack/src/client/research-status/internal/InheritedBaselineCard.tsx) 的表面方法、视角可解释展示与异常告警；[guards/policy.ts](../../../packages/deep-research-pack/src/guards/policy.ts) 新增 `[guard:protocol-schema]` / `[guard:readiness-schema]` 写后自修。
3. **Slice 3 · 运行态诚实性 + 熔断记忆 + 孤儿续跑（M9/M10/M12）**：
   - [health.ts](../../../packages/deep-research-pack/src/lib/run/health.ts) 与 [ResearchStatusTab.tsx](../../../packages/deep-research-pack/src/client/research-status/internal/ResearchStatusTab.tsx) 将 `activityRunning` 绑定真实 `sessionRunning`/活跃队员，停机或熔断时熄灭假绿灯，输出 `pausedIdle`、`circuit_open`、`present_prereq` 对应恢复条与 D18 草稿预填；`criticHealingStateOf` 在停止运行时返回 `none`，避免「自愈中」掩盖暂停恢复；
   - [binding-trust.ts](../../../packages/deep-research-pack/src/lib/run/internal/binding-trust.ts) 仅对 `kickoffSeen` 挂起期抑制 read 绑定，保留无 kickoff 的恢复态；`RunsView.tsx`（后随导航腾挪下沉为 [SidebarArchiveSection.tsx](../../../packages/deep-research-pack/src/client/sidebar/internal/SidebarArchiveSection.tsx)）为未完成孤儿 Run 提供「在新会话中续跑 →」预填草稿入口。
4. **Slice 4 · 左栏直达、三分单责 Hub 与视角参考弹窗（M3/M4）**：
   - 左栏「研究报告」旁新增 `全部档案 ›` 直达「方法与档案」；
   - [ResearchHubPanel.tsx](../../../packages/deep-research-pack/src/client/research-hub/internal/ResearchHubPanel.tsx) 重构为平铺 3 单职页签（`研究档案` / `方法库` / `开题默认`）；8 种内置分析视角退出一级导航，收口为 `方法库` 右上角只读弹窗 [LensesView.tsx](../../../packages/deep-research-pack/src/client/research-hub/internal/LensesView.tsx)（复制使用提示不自动启会话）；
   - 保持 V6.0 S4 挂起不抢跳契约，[useStatusFeed.ts](../../../packages/deep-research-pack/src/client/research-status/useStatusFeed.ts) 不因挂起自动 `revealStatusTab`；[client-hitl.entry.ts](../../../checks/smoke/client-hitl.entry.ts) 验证顶栏胶囊亮起「等你确认」与按需展开横幅。
5. **Slice 5 · 路由修正 + 锁定双语词表 + L0 禁词门禁（M5）**：
   - 修复 `/research-defaults` 路由与 `openDefaults` 入口，统一用户面双语词表（方法与档案 / 开题默认 / 同题默认偏好 / 方法库 / 研究方法 / 分析视角 / 研究报告 / 研究档案）；
   - 新增零外部依赖 [client-vocab.ts](../../../checks/lib/repo/client-vocab.ts) 与 [b-pack-vocab.ts](../../../checks/verify/gates/b-pack-vocab.ts)（`client-vocab` L0 门禁覆盖 zh/en 词典与 client `.tsx` 模板），并在 `gates.e2e` 登记 `client-vocab-banned-zh` 注入案例；
   - 快照回放隔离 `workspace` cwd（更新 [snapshot-replay.entry.ts](../../../checks/smoke/snapshot-replay.entry.ts) 与 [record-role-fixture.ts](../../../tools/record/record-role-fixture.ts)）并重录 `lead` / `method-editor` 夹具；修复 [hitl-answer.ts](../../../tools/channel/hitl-answer.ts) 在 `tsx keepNames` 下缺少 `globalThis.__name` 垫片导致的页面 `ReferenceError`（同 BUG-727）。

## Alternatives considered

- **在 `开题默认` 保留只读方法行，或靠单一 `〔默认偏好〕` 跨题型硬推**：条目增至 10–30 条后无法按题型召回 Top-3；改为 6 字段 Meta + Tier 1 索引 + Top-3，同时移除只读方法行并把 `〔默认偏好〕` 收紧为同题排序加权。
- **修改 `vendor/dsh/` 为 `QuestionComposer` 注入自定义按钮**：违背 `vendor/dsh/` 只读铁律；扩展信息由右栏 `ResearchStatusTab` 与发题前原生 `/` 菜单承接，且保持 V6.0 S4 不打断阅读。
- **恢复 V5.5 挂起自动跳转右栏**：会破坏 V6.0 S4 用户主权；改为顶栏胶囊亮起「等你确认」、按需展开并显示横幅。
- **为 `client-vocab` 依赖 TypeScript 编译器在隔离副本中解析源码**：`gates.e2e` 在无 `node_modules` 临时副本中执行 `verify.ts`，改为零依赖字符串字面量/模板扫描器（跳过注释）。

## Verification

- **L0 静态 / 类型 / 测试 / 门禁**：`pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm lint:type-aware`、`pnpm dup`（0 clones）、`pnpm test`（392/392 文件、2997/2997 用例 PASS）、`pnpm verify`（67/67 门禁全绿，含 `client-vocab`、`guard-red-record`、`dist-tarball`、`note-owner`、`skill-golden`）。
- **`client-vocab` 先红后绿实测**：向 `packages/deep-research-pack/src/client/locales/zh-cockpit.ts:146` 注入 `'研究工作台'` 后 `pnpm verify --only=client-vocab` 输出 `FAIL  client-vocab`（`zh-cockpit.ts:146:18: 禁止出现 V7 已退役词汇「研究工作台」`）并退出 1；还原后 `PASS  client-vocab`，`node checks/smoke/gates.e2e.ts --gate=client-vocab` 注入案例与对照全绿。
- **L1/L2 keyless 冒烟**：`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` ALL PASS（5 角色 + 2 worker）、`method-library-tool.e2e.ts` PASS、`cockpit-locale.entry.ts` 8/8 PASS、`product-boot.entry.ts` GREEN、`client-load.entry.ts --seed tests/fixtures/client-load-home` 全绿、`release.entry.ts --install-only` ALL PASS、`lifecycle.entry.ts` ALL PASS、`snapshot-replay.entry.ts --read-only --layers a,b` 5/5 PASS。
- **L4 真模型探针**：`l4-lite.e2e.ts` ALL PASS（5 角色响应 + scout `web_search` + 前缀缓存命中）、`client-hitl.entry.ts` ALL PASS（含 V6.0 S4 胶囊唤醒）、`defaults-probe.ts` ALL PASS（seeded/auto + 3 问 + 7/7 标记 + Mb=0）、`method-library-probe.ts` ALL PASS（C4 Mb=0 + Q1–Q3 诚实空库/未命中）。

## Consequences

- **所得**：用户面收敛为两对象心智（方法与档案 + 我的研究）与锁定词表；方法库支持 6 字段路由头与 Tier 1 Top-3 召回并保持 4 字段执行体/`library_fields_sha256` 不变；协议锁定后彻底隔离本场与下场默认，状态页在熔断/停机/孤儿档案下给出诚实告警与草稿预填恢复；`client-vocab` 门禁永久拦截旧词回流。
- **代价与维护面**：新增 `DefaultsModal.tsx`、`method-index.ts`、`client-vocab.ts` 与 `b-pack-vocab.ts` 常驻维护面；真浏览器与真模型冒烟仍依赖主机健康与凭据；本仓继续遵守 `docs/contracts/` 合同与 `snapshots/` 回放隔离纪律。

## Related

- 现行合同：[client-ui.md](../../../docs/contracts/client-ui.md) · [data-model.md](../../../docs/contracts/data-model.md) · [presets.md](../../../docs/contracts/presets.md) · [dsh-showcase.md](../../../docs/guides/dsh-showcase.md)
- 部分取代与互链：[project-research-defaults](./2026-11-12-project-research-defaults.md) · [v55-zero-confusion-native-research-ux](./2026-12-06-v55-zero-confusion-native-research-ux.md) · [v60-calm-return-experience](./2026-12-09-v60-calm-return-experience.md) · [runtime-customization-closure](./2026-12-13-runtime-customization-closure.md)
- 归档卡与调研：[V7 最终 UX 架构收口卡](../../../_backlog/_archived/settled_issues/2026-12-15-v7-final-ux-architecture-closure.md)
