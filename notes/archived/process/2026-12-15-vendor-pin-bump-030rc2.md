# Agent Note: vendor pin 升至 dsh-v0.3.0-rc.2 与 0.3.0 迁移适配

Status: implemented
Archived: 2026-12-30

归宿：`vendor/dsh` submodule 升至官方 tag `dsh-v0.3.0-rc.2`（`3c8592f5417a5cb74e52832ac656260f3a3b58ee`）；本包 `engines.dsh: ">=0.3.0-rc.2 <0.4.0-0"`、`engines.node: "^24.22.3 || >=26.13.1"`，客户端运行面升至 React 19.3。上一轮 pin 决定见 [022rc5](2026-12-06-vendor-pin-bump-022rc5.md)（保留原文，不再作为现行 pin 事实）。

## Problem

DSH `0.3.0` 的启动预检只认 `engines.dsh`（`plugin-compatibility.ts`），本包旧范围 `>=0.2.2-rc.5 <=0.2.2` 会被判不兼容而整包禁用。0.3.0 同时删除/改写了本包当前依赖的宿主与客户端立面：`sessionProjectionCache.cachedSnapshot/coldSnapshot` 与其注入依赖已删；`DeepSeekFetchApiOptions.auth.sources` 改成 `DeepSeekAuthCandidate`（完整 `endpoint` + `configured()/resolve()` 头）；客户端包根入口变成 Host 空壳（值导入与类型必须走 `/client`），`UseSessionStatus` 迁到 `@deepseek-ai/dsh-client-ui-session-status`，`ConversationContentInputProps` 新增必填 `onWorkspaceSelected`；`settings.general.item` 的 `developer-tools` 迁到 `settings.general.group.display.item`；两个设置包（`ui-settings-plugins` / `ui-settings-plugin-inventory`）已删，web-app 新增默认 preset（`cordis` order 5）与 `sidebar.panel.trailing` 工厂槽；模型可见面改为多 section 文本块的 `system/message`、新的 `<system-reminder>` time-context 形状，并在每个角色的 skill 目录里新增两条全局技能（`official-plugins` / `personalized-pages`）。原调研与卡见 `_backlog/_archived/research/dsh-vendor-030-migration/` 与 `_backlog/_archived/settled_issues/2026-12-15-dsh-030-vendor-pin-migration.md`（冷历史指针）。

## Decision

1. **钉身份与版本合同**：submodule 只走官方上游 tag `dsh-v0.3.0-rc.2`（工作树零改动）；[AGENTS.md](../../../AGENTS.md) 复述、[d-vendor.ts](../../../checks/verify/gates/d-vendor.ts) 的 PIN、[context.ts](../../../checks/verify/context.ts) 的 `VENDOR_TAG`、[package.json](../../../packages/deep-research-pack/package.json) 的 `engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 同串改为 `>=0.3.0-rc.2 <0.4.0-0`；根与包 `engines.node` 改 `^24.22.3 || >=26.13.1`；`react`/`react-dom` 与类型改 19.3（根 dev 与包 peer）。
2. **冷会话投影读面迁到 0.3.0 官方替代**：[index.ts](../../../packages/deep-research-pack/src/index.ts) 的零 I/O 读改 `sessionProjections.getProjectionsFromCache(header, undefined, {})`，冷读改 `sessionData.open(id, { mode: 'read' })` + `getProjections(data, undefined)`；注入依赖改 `['sessionQuery','sessionProjections','sessionData','sessionController']`；`observation.events` 弃用改走 `observation.data.readEvents()`；BUG-514 的 observation / raw-log / safe-prefix 三条 fallback 语义与测试全部保留。
3. **抓取回退 provider 迁到 deepseek-auth 候选源**：[fetch-fallback/index.ts](../../../packages/deep-research-pack/src/fetch-fallback/index.ts) 自建 `DeepSeekAuthCandidate`（`kind: 'api-key'`、完整 `endpoint = baseURL + '/fetch'`、`configured()/resolve()` 返回 Bearer 头；构造前复刻 vendor `baseURL` 解析与零 userinfo 守卫），凭据解析对齐 0.3.0「credentials 服务在场即权威、空值不回落环境，仅无服务时读 `apiKeyEnv`」（BUG-828/829 补齐）。
4. **客户端迁移**：所有 `@deepseek-ai/dsh-client-ui-primitives` / `ui-slots` 的运行时与类型入口改 `/client`（根入口在 0.3.0 是 Host 空壳）；搜索过滤改 `TextSearchIndex`（[research-commands.ts](../../../packages/deep-research-pack/src/client/start-and-chrome/research-commands.ts)），删 `rankByName`/`searchMode`；`UseSessionStatus` 改从 `ui-session-status/client` 导入；coach 嵌入会话补 `onWorkspaceSelected` 空操作；React 19 `RefObject<T | null>` 与 ref callback 类型对齐；`sidebar` 壳同步注册新增的 `sidebar.panel.trailing` 工厂槽并把面板行尾随内容渲染出来（[research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/sidebar/research-sidebar-wiring.ts) · [ResearchSidebarShell.tsx](../../../packages/deep-research-pack/src/client/sidebar/ResearchSidebarShell.tsx)）。
5. **模型可见面保真与隔离**：所有 5 个 preset + 2 个 worker 的 `tool-skill` 加 `excludedSkills: [official-plugins, personalized-pages]`（对齐上游 cordis preset 的做法），保持研究角色只看见自己的技能；快照 pin 侧车扩展为按 text 块序保存（块间 `<!-- system/message block N -->` 标记，块正文逐字节保真），fixture 每块一个 `{{system}}` 令牌；time-context 投影保留 0.3.0 `<system-reminder>` 静态文案、只把 `{{time}}`/`{{elapsed}}` 令牌化；重新用真模型录制 `research-face` 五个角色并更新 `snapshot.json` 的录制身份（`codeAnchor = bf0a3432…`、`vendor = 3c8592f541…`、各角色 `recordedAt`）。
6. **设置/组合/预设**：`preset-surface.ts` 的 `developer-tools` 遮蔽目标改 `settings.general.group.display.item`（[keys.ts](../../../packages/deep-research-pack/src/client/contract/keys.ts) 新增常量）；`cordis.patch.yml` 删两条已删包的禁用行；预设 order 改 `lead 6 / scout 7 / analyst 8 / critic 9 / method-editor 10`，避开 0.3.0 新增 `cordis` preset order 5。
7. **测试/门禁/生成物**：[bundle-composition](../../../tests/vendor/bundle-composition.vendor.spec.ts) ④ 改断言 0.3.0 契约；`loader-composition` / `host-projection-plugin` / `method-library-tool-hmr` 用新注册探测；`host-session-titles` 替身改新读面；`client-primitives` / `slot-parity` / `assembled-client-boot` / `host-compat` / `version-range` / `presets` / `doctor-core` / `pack-deps` / `ci-jobs` / `readme-bilingual` / `install-copies` / `no-unused-code` 等逐条按新行为更新；`tsconfig.tests{,.client}.json` 的 vendor 项目引用按 0.3.0 根 `tsconfig.{host,client}.json` 重生成；`docs:gen` 刷新生成参考；`node tools/record/render-overlay.ts` 与 `node tools/release/export-dist.ts` 重生成重叠面与发行物。
8. **测试基础设施**：根 devDependencies 增 `use-sync-external-store@1.6.0` 并在 `vitest.config.ts` 把三个子路径别名锚回根副本（否则 externalized CJS 的 `require('react')` 解析到 vendor 的 React 副本，构成双 React）；`checks/lib/test-infra/keyless-imports.ts` 不再按调用名拦 `fork`（0.3.0 `SessionData.fork` 是合法 API；真 fork 仍由 `child_process` 模块禁入拦住）；client 源码新增值导入 `@deepseek-ai/dsh-util-text-search` 需在 peer 契约内，声明 optional peer + `semantic-guardrails` 审计 allowlist + `pack-deps` 已消费 allowlist，并用 tsdown `deps.alwaysBundle` 强制内联（浏览器模块表不提供它）；`checks/lib/shared/web-ui-nav.ts` 修掉 Preview Notice 探测在 0.3.0 下的回归：① 标题不再靠「叶子文本」单判，加 `role=dialog[aria-label]` 回退；② `page.evaluate` 回调里的具名箭头被 tsx/esbuild keepNames 注入浏览器不可见的 `__name`，ReferenceError 被 `.catch` 吞成「无模态」，可见性判定改为内联——这是 0.3.0 首访 Modal 的 mask 吞掉侧栏点击、C 层连续失败的根因；[preset.e2e](../../../checks/smoke/preset.e2e.ts) 提高 schema 输出缓冲并精确豁免 0.3.0 上游 `cua-runtime` 的已知 carrier 诊断；`client-load` 的设置审计允许 0.3.0 General Settings 的「交互与快捷键」空分组标题，但仍禁止任何快捷键设置页/控件。
9. **台账与文档**：`docs/reference/alignment-ledger.json` 更新 pin 注释、删除 0.3.0 已不存在的 3 条 vendor docs 条目、补 11 条结构源（9 个 upgrade-guide 版本目录 + 新 `dsh-public-content-check` 技能 + `contributing-system-messages` cookbook），并把 `v0.2.2-rc.3` 条目补上落地后才出现的 `deepseek-request-auth` 指南；`docs/reference/discipline-matrix.md` 按 §重审触发路径更新 3 行（core-guidelines 新层、链接禁行号缺口、defensive-patterns 新层）；`docs/contracts/client-ui.md`、`docs/architecture.md`、`docs/contracts/roles.md`、pack 双语 README 与手写人类副本同步。

## Alternatives considered

- **把 `engines.dsh` 放宽到 `>=0.2.2-rc.5 <0.4.0-0` 兼容两代**：0.3.0 适配后的代码在 0.2.2 上跑不了（`getProjectionsFromCache` / `TextSearchIndex` / 新 client 入口不存在），拒绝。
- **保留 `sessionProjectionCache` 替身或自己重折 snapshot 缓存**：0.3.0 已删除该服务与 API，且官方迁移指南给出 `sessionProjections` + `sessionData.open` 读面；自造缓存会绕过 Host 投影所有权，拒绝（保留的 `coldSnapshotFromEvents` 仅用于损坏日志 fallback 的内部最小快照）。
- **用 `allow-version` 豁免绕过引擎范围**：豁免只对精确版本且每次运行时升级都失效，且包内 API 真依赖 0.3.0 新面，拒绝。
- **为 `official-plugins` / `personalized-pages` 禁用整个推荐器行**：会连原生推荐/卡片面一起牺牲，且不合上游 cordis preset 的隔离方式；改为在 7 个角色/worker 的 `tool-skill` 上 `excludedSkills`，拒绝改行。
- **不重录、只用 `--refresh-sidecars` 刷新 persona/工具表**：skill catalog 与 time-context 变化住在 fixture 正文，keyless refresh 刷不出；不重录会把漂移留在 B 层，拒绝。
- **把 system pin 压成单块/丢掉块边界**：会丢 model-visible section 边界与 `source.sections` 一致性（且 `--refresh-sidecars` 的 restore→pin 守卫会失效）；改为块标记保真 sidecar，拒绝压平。

## Consequences

- 本包按 `>=0.3.0-rc.2 <0.4.0-0` 工作在 0.3.0 宿主上；0.2.2 用户需回退本包旧版本。该范围与 30+ DSH peer 同串、`engines.node` 双分支（24.22.3 / 26.13.1）由 `pack-deps` / `pack-bundle-compat` / `host-compat` / `version-range` / `doctor-core` 共同把守。
- 研究角色与 Method Editor 的技能目录不混入上游全局技能（`excludedSkills` 把守；`preset.e2e` 与重录后的 B·skill-catalog 双重证明）。
- 快照 sidecar 格式扩展为多块（单块旧形态仍兼容）；`snapshot-replay --read-only --layers a,b` 在真模型重录后的 5 角色上全绿；`ui.expected.md`（C 层）本轮未刷新（不在 CI 面）。
- 设置页保留消费级双栏；0.3.0 General Settings 的分组标题（含 `交互与快捷键`）由上游固定渲染，禁用 `ui-shortcuts` 后该组为空标题；`client-load` 审计按此已知标题调整，仍禁任何快捷键设置页/控件。
- 上游已知 schema 诊断：`cua-runtime`（`Group` 子类）在 0.3.0 `--dump-config-schema` 报 `unrecognized Loader tree carrier`；**本包条目与该行之外的 error 诊断仍为零**，在 `preset.e2e` 里精确豁免，并记录为上游缺陷（不在 vendor 上打补丁）。
- 双 React 安装是仓库两层 node_modules 的固有形态：测试环境已通过根 `use-sync-external-store` + Vite 别名收敛 React；运行/安装形态 (`release.entry` / `lifecycle.entry`) 不受影响。
- 外部语料（`_digested/` 的 test-strategy 与二代插件仓语料）自钉旧 DSH 基线，按 `docs/reference/external.md` 既有「重议条件」继续标记待复核；本轮未发现与迁移结论冲突的语料结论，未改语料正文。

## 重审结论（discipline-matrix §重审触发路径）

逐条重读的结论（无结论变化的条目只记复核结果）：

- 根 `AGENTS.md`（Conventions / Editing these instructions / Vendoring policy）：0.3.0 新增 `docs/core-guidelines/` 与 `docs/defensive-patterns/` 必读层、增 `dsh-public-content-check` 提交前技能、措辞收紧；本仓自定指令与 pin 复述已同步，原结论成立。上游根目录已不含 `packages/` 组地图（改由 `packages/README.md` 拥有），本仓布局说明不复制该表。
- `docs/AGENTS.md`：新增 `core-guidelines/` 设计规则层；doc-budgets manifest 改 `{target, ceiling}`；链接规则新增「禁行号」。本仓 `docs/AGENTS.md` / `doc-budgets` 结论不变（预算单位仍 UTF-8 字节）；链接禁行号与禁 commit-id 同属未落缺口，已在 discipline-matrix 对应行登记并写重估触发。
- `docs/testing.md`：真 API e2e 链接、性能门禁分片与 test subprocess launch modes 措辞更新；本仓「keyless/source-plane/双通道」结论不变。
- `docs/architecture.md` + `packages/README.md`：包组地图现由 `packages/README.md` 拥有，新增 account / im / computer-use / shared-texture 等组；逐包组增量审阅后，本仓没有新的研究产品面需要纳入 preset（`account/deepseek-auth` 与 `session/session-store` 等只影响已适配的依赖面）。
- `scripts/AGENTS.md`、`scripts/doc-budgets.manifest.json`、`scripts/run-gates.ts`：编译器调用改走 `typescript-compiler.ts`；本仓脚本不直接调供应商编译器（仅根 `pnpm typecheck`/构建），无代码适配；预算文件结构差异不改变本仓自有预算。
- `packages/AGENTS.md` / `packages/README.md`：包级导出/face/测试约定复核通过；本仓 `AGENTS` 与双叶 tsconfig 结论不变。
- `.agents/notes/{README,AGENTS,implemented/AGENTS,archived/AGENTS}.md`：归档状态措辞加入「中译状态行规范化」，与归档冻结纪律不冲突；本仓 Note 目录/状态机结论不变。
- `.agents/skills/**`：新增 `dsh-public-content-check`（公开内容准确性/披露检查），本仓当前本地 tarball 交付与最小开源治理未建立该流程 → 台账记 `na` + 重估条件；其余技能清单复核无迁移面。
- `snapshots/AGENTS.md`：normalization fixed point 原则不变；0.3.0 `scrubSystemPrompts` 对每条 `system/message` 的每个文本块各自令牌化，本仓同步扩展多块 pin 侧车（见 Decision 5）。
- `.agents/notes` 以外的 `.agents` 约定与根参考文件：`.github/AGENTS.md`、`vendor/dsh/README.md`、`snapshots/AGENTS.md` 复核无与本仓结论冲突的新规则。
- `packages/team/` 三包与 `packages/subagent/` 三包：`team/mode`、`subagentCatalog`、`ROOT_AGENT_NAME` 合同复核未变；`preset.e2e` 的角色/worker 真挂载与 Agent Teams 合同全绿。
- 上游 compensation 退出契约：`bundle-composition` ④ 的 `shortcuts`（`session.new` 接管）与 `ui-conversation` Hero 槽位前置仍成立；`session-projection-cache` 前置改为 `getProjectionsFromCache` + `sessionData.getStatesFromCache` 契约断言，原补偿面（冷会话标题 reconciliation）按新 API 迁移而非删除。
- 外部材料钉版：`docs/reference/external.md` 中自钉旧基线的 `_digested/` 语料（test-strategy 0.2.1-rc.5；二代插件仓语料 0.2.0-rc.2）按既有「下次 pin bump 必重跑/待复核」条目继续待复核，本轮结论未被推翻，未改外部语料条目。
- 本仓立卡的 vendor seam 缺口（BUG-007 逐帧/逐 turn flush 与 SIGTERM finalizer；BUG-009 boot 时 turnOpen 中断对账）：本轮逐源复查未见上游消除这两条缺口的直接证据，保留原记录。

## 实际跑过的验证

- **L0 静态、构建与回归（全绿）**：
  - `bash tools/build/vendor-build.sh --clean`：exit 0（换 pin 后干净构建；vendor 工作树零改动）
  - `pnpm build`：exit 0
  - `pnpm typecheck`：exit 0
  - `pnpm lint` / `pnpm lint:type-aware`：exit 0
  - `pnpm dup`：exit 0（0 clones）
  - `pnpm verify`：全部门禁绿（含 `vendor-pin` / `vendor-clean` / `pin-agreement` / `pack-bundle-compat` / `pack-deps` / `align-ledger` / `overlay-fresh` / `dist-manual-version` / `dist-tarball` / `md-links` / `note-format` / `pack-lint`）
  - `pnpm test`：`spec + checks + vendor` 单进程全绿（392 files / 2999 tests）
  - `node tools/record/render-overlay.ts`、`node tools/release/export-dist.ts`：产物新鲜；`pnpm docs:gen` / `pnpm docs:check`：up to date
- **L1 / L2 / 真浏览器 / 快照证据（全绿）**：
  - `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`：ALL PASS（5 角色 + 2 worker 真挂载，schema 条目齐、本包零错误诊断）
  - `node checks/smoke/release.entry.ts --install-only`：ALL PASS（真实 tarball 干净室安装/卸载/端口释放）
  - `node checks/smoke/lifecycle.entry.ts`：ALL PASS（装起贡献/dispose/卸载留文件）
  - `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home`：ALL PASS（真 Chromium，零 pageerror/零 console.error/零异常 HTTP；一次方法库页签 6s 等待窗在全绿链路上迟到红，同命令只复跑一次即绿，记为时序 flake，未放宽断言）
  - `node --import tsx/esm checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b`：ALL PASS（5 场景 A 回放通路 + A·spine + B 组装请求 diff；真模型重录后用新 `snapshot.json` 身份）
  - `node --import tsx/esm checks/smoke/snapshot-replay.entry.ts --layers c --scenario scout --face research-face --update-expected --why notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md`：A 回放 + C 渲染金标准刷新全绿（web_search 卡片随真模型重录变化，`ui.expected.md` 更新并人审）；随后同命令 `--read-only --layers c` 复核 C5 逐字一致
  - `node tools/record/record-role-fixture.ts --role <lead|scout|analyst|critic|method-editor>`：5 角色真模型重录全部 exit 0（哨兵在场 + 日志静默）
  - `node checks/smoke/gates.e2e.ts --gate=pack-deps,align-ledger,pin-agreement`：8 个注入案例 + 0 个对照 + git-env 两态真 CLI 全绿
- **未跑 / 边界**：
  - `l4-lite.e2e.ts` / `team-preflight.e2e.ts` 的真模型档未在本轮跑（凭据在场但本卡验收面为 L0 + L1 + L2 + client-load + snapshot A/B/C）；按既有「真模型档证据」路由另行补跑，不冒充通过。
  - 上游 `cua-runtime` schema 诊断（非本包行）仍在；需上游修复 Group 子类 carrier 识别，本仓只做精确豁免并留证。
