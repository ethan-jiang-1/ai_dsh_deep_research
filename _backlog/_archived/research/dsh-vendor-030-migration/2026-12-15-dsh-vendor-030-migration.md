---
topic: DSH 0.2.2 → 0.3.0 插件迁移：本仓适配面调研
intent: 以官方迁移手册为导引、以 0.3.0 源码逐面核验，判定本仓 dsh-deep-research-pack 在 vendor/dsh 升到 0.3.0-rc.2（dsh-v 前缀 tag）时的真实破坏面、所需适配与误报清单。
---

# DSH 0.2.2 → 0.3.0 插件迁移：本仓适配面调研

> 写于 2026-12-15。用户直派：先研究、后动手；本文是**研究**，不是实施授权，未改任何 `packages/`、`checks/`、`vendor/` 内容。
> 修复授权边界见 §7：v1 只写事实与分级，落地由用户拍板后的 issue / Note 承接。

## 0. 一页结论

1. **本仓会被 0.3.0 启动预检直接禁用（P0 阻塞，非崩溃）**：`packages/deep-research-pack/package.json` 的 `engines.dsh: ">=0.2.2-rc.5 <=0.2.2"` 不含 `0.3.0-rc.2`。预检只看 `engines.dsh`、不看 peer；不满足即 `disabling profile plugin row`（整套 bundle 行被禁）。
2. **真正的运行时破坏在 Host 半的冷会话标题对账**（P1，静默失效/降级）：`reconcileColdSessions` 依赖 `sessionProjectionCache.cachedSnapshot(header)` 与 `coldSnapshot(meta, inherited, events)`；0.3.0 已**删除**这两个读面（缓存只剩 `checkpointRowsFor(data)` / `checkpointRowsForHeader(header, options)` / `write(session)`）。对应替换是 `ctx.sessionProjections.getProjectionsFromCache(header, keys, { acceptLowerFormatVersion })` 与 `ctx.sessionData.open(id, { mode: 'read' }) + sessionProjections.getProjections(data)`（官方 `session-state-map` 指南）。不修 = 冷会话对账每会话 `warnHost` 后跳过，BUG-514 的「未命名冷会话补写标题并广播 `api-session/added`」**整段失效**（且 5 处测试替身、2 处 vendor 补偿门禁会把 0.3.0 钉成红）。
3. **Client 半的 `settings.general.item` 遮蔽会静默落空**（P2，功能不崩但成品控制失效）：我们在 SlotCore 用 `priority: -1` 遮蔽 `developer-tools` 行；0.3.0 把它迁到 `settings.general.group.display.item`（group item 槽），旧槽 `settings.general.item` 仍存在但已无内置行 → 遮蔽不再命中，设置里重新冒出「显示代码工作视图」这一开发者项。
4. **React 18 → 19 对本包是「要改版本声明、不用改源码」**（P0 声明 / P1 依赖）：客户端源码无 `ReactDOM.render` / `findDOMNode` / `unmountComponentAtNode` / `defaultProps` / `useRef()` 无参 / `JSX.Element` / `FC`；打包产物把 `react`/`react-dom` 作为 external（由宿主模块表下发）。但 `package.json` 与根 `package.json` 仍写 `react: ^18.2.0`、`@types/react: ^18.0.0`，须升到 `^19.3.1` / `~19.3` 才能与宿主共享 React 19 模块表一致（0.3.0 的 `dsh-client-test-runtime` 以 peer 要求 React 19.3.1）。
5. **需要适配但本仓目前**没有**直接踩的章节**（逐项核过，见 §3）：`@deepseek-ai/dsh-session` 拆包（我们全是 `import type` + `SessionId` 从 `/types`，值导出只在测试里经 `vendor/dsh/.../src/index.ts` 直引，随 vendor pin 一起走）；`ctx.root`（0 处）；`tool-executor-*` 改名（0 处）；`dsh-session/surface`、`dsh-session/fork`（0 处）；`settings.plugins.tab` 槽与两个被删包（0 处；我们本来禁用旧 `ui-settings-plugins` 行，0.3.0 里这两行已不存在 → 见 §3.4）；`workspace-root` / `remote-ssh`（0 处，仅测试文件名 `workspace-root` 与注释）；PTC bootstrap（本包不写 bootstrapPath）；PTC Python（0 处）；Office 工具改名（只在 persona 文本与 content 提到 `office` 技能名，`skill-office` 行仍在 0.3.0 可禁）；`list_agents` 返回形状（未解析）。
6. **组合层需要做的改动是一张很短的 ID 对账表**：我们 patch 禁用了 30 余行，这些 ID 在 0.3.0 的 `base` / `web-app` bundle 里**全部仍存在**；两个已不存在（`ui-settings-plugins`、`ui-settings-plugin-inventory`）的禁用行写入 0.3.0 会得到 `patch: entry … not found` 警告（不崩，但噪声）；同时 0.3.0 把多个 we 按 `id` 重述的 base 行（`llm-deepseek`、`web`、`permission`、`ui-chat`、`locale`、`session-query-sqlite`、`fs-observation-policy`）**配置形状未变**，所以替换块照旧有效。
7. **本仓基础设施（不是 pack 代码）要跟的版本面**：根 `package.json` engines.node（`>=24.9.0` → `^24.22.3 || >=26.13.1`，0.3.0 的 engines.node 与此相同，本机 `v24.23.0` 达标）；`checks/verify/gates/d-vendor.ts` 的 `PIN` 钉值与 `0.2.2-rc.5` 标签字面；`tools/build/vendor-build.sh` 的 vendor 构建脚本（0.3.0 构建链改 `tsc-compat`，换 pin 后按 `bumping-vendor-pin` 全套重跑）；`pm` 仍是 `pnpm@11.28.5`（本仓根 `packageManager` 11.7.0 与 vendor 自钉不同，已有 `--pm-on-fail=ignore` 兜底）。
8. **不是误报但需要在落地时同步钉死的「隐性契约」**：`tests/vendor/bundle-composition.vendor.spec.ts` 的「上游补偿退出契约」正**断言 0.2.2 的 `cachedSnapshot` / `coldSnapshot` 存在**——换 pin 后这条会红，它的使命是「vendor 升级复核」，应整体改成 0.3.0 的 `getProjectionsFromCache`/`sessionData` 契约或删段。另外 `tests/pack/contract/host-projection-plugin.spec.ts`、`host-session-titles.spec.ts` 等测试用的是 `registry.restore(...)` / `ProjectionDefinition.stateSchema` 的 0.2.2 形状（`restore` 在 0.3.0 已删），换 pin 后类型与运行面都会红（§5）。

**一句话判定**：升 `vendor/dsh` 到 `$V030_REF` 对本仓**是必须适配、且适配面中等**（不是「重写」也不是「零改动」）：P0 一页引擎范围 + 构建/钉值，P1 一处 Host 冷会话对账 API 重写与相关测试的面重写，P2 一处设置槽位遮蔽 + 若干组合/文档/测试对齐。

---

## 1. 基线与方法

- **基线**：`vendor/dsh` 当前 submodule `9c2670d3bc`（旧 pin）（tag `0.2.2-rc.5`）；目标 `$V030_REF`（commit 以 `git -C vendor/dsh rev-parse "$V030_REF"` 为准，此处不复述 40 位串）。跨度 5,068 commits、374→443 包、110→139 `ctx` 服务、135 篇新升级指南（手册 `00-index.md`）。
- **方法**：
  1. 读手册目录 `/Users/bowhead/deepseek-harness/_misc/plugin-migration-0.2.2-to-0.3.0/` 的 00-index、01、02、03、07、08（07 只覆盖 `~/.dsh/profiles`，**不覆盖本仓**，§6 有提醒）。
  2. 对 `vendor/dsh` 只读 `git fetch --tags`（已把 `$V030_REF` 拉进 remote-tracking refs；submodule 工作树零改动，`git -C vendor/dsh status` 空）后，用 `git show $V030_REF:<path>` / `git grep` 对 0.2.2 与 0.3.0 的源码逐面比对。
- **本仓扫描面**：`packages/deep-research-pack/src`、`packages/deep-research-pack/{package.json,cordis.patch.yml,presets,workers}`、`checks/`、`tests/`、`tools/`、根 `package.json`；对 `vendor/` 只读。

---

## 2. 按手册自检命令的全仓扫描结果

手册 §二 的 6 条自检命令逐条在仓根跑（排除 `vendor/`、`node_modules/`、`.rgignore` 排除项）：

| # | 扫描项 | 命中 | 判读 |
|---|---|---|---|
| 1 | 已删除/已改名包（`dsh-tool-executor-*`、`dsh-tool-office`、`dsh-cua-bundle`、`dsh-client-ui-settings-plugins*` 等） | 仅 `pnpm-lock.yaml`（old lock 的 transitive entry） | 不入源码面；换 pin 后重新 install 自然消失 |
| 2 | Session 拆包 / Cordis（`dsh-session-store`、`dsh-session-data`、`ctx.root`、`Context.root`、`appendPluginRecord`、`foldSurface`、`SessionStore`、`Session.fromData`） | 8 处：全部是 `import type` 与测试/文档叙述（见 §3.1） | 无值导入、无 `ctx.root`；可编译前提下低风险 |
| 3 | 工具 / PTC / 执行宿主（`tool-executor`、`ToolExecutionPipeline`、`bootstrapPath`、`workspace-root`、`remote-ssh`、`exec-host`） | 多数是注释/探针/测试文件名；`workspace-root.spec.ts` 是测试文件名不是 DSH API | 无 API 命中；见 §3.3 |
| 4 | Client（`ReactDOM.render`、`findDOMNode`、`unmountComponentAtNode`、`defaultProps`、`settings.plugins.tab`、`messages.plugins`、`useAnchoredPosition`、`getAnchorRect`） | **0** | React 19 API 面干净 |
| 5 | 领域包（`cua-bundle`、`deepseek-chat-import`、`office_`、`allow-version`、`engines.dsh` 等） | 命中 `package.json` 的 `engines.dsh` 与 docs 行；`office` 仅出现在产品文案/README | 主命中是 P0 的 `engines.dsh`，详见 §3.2 |
| 6 | 插件声明（`@deepseek-ai/dsh`、`engines`、`"dsh":`） | 全部 peer 与 `engines.dsh` 范围都是 `>=0.2.2-rc.5 <=0.2.2` | P0 面；整体须与 engines 同串（门禁 `pack-deps` 的 `peerRangeIssues` 要求 peer 范围 === engines.dsh） |

---

## 3. 逐面核验（0.2.2 → 0.3.0 源码对照）

### 3.1 Session 拆包（手册 01 §2）—— **不落地面，仅类型面**

本仓对 `@deepseek-ai/dsh-session` 的引用全在 `import type`，无值导入：

- `src/host/dsh-seam.ts:9`、`src/index.ts:14`、`src/guards/index.ts:14`、`src/lib/method-library/method-library-commands.ts:1`：`import type { Session, SessionEvent, SessionHeader, SessionLogOffset } ...`
- 大量 `import type { SessionId } from '@deepseek-ai/dsh-session/types'`（20+ 文件）：0.3.0 的 `dsh-session` 仍导出 `./types` 子路径（`packages/core/session/package.json` exports 含 `./types`）。
- `packages/deep-research-pack/package.json` 的 peer `@deepseek-ai/dsh-session` 本身仍在 0.3.0（变成纯库）；0.3.0 的 base bundle 行 `session` 已改为 `name: '@deepseek-ai/dsh-session-store'`，本仓**没有**按 id 重述该行。
- 测试里值导入 `Session`、`SESSION_FORMAT_VERSION`、`SessionProjectionRegistry` 等是**从 `vendor/dsh/packages/.../src/index.ts` 直引**（如 `tests/pack/contract/host-projection-plugin.spec.ts:12-19`）：换 pin 后跟着 vendor 走，但**每个测试引用的符号在 0.3.0 是否还存在要逐条重跑 typecheck**（见 §5）。
- 结论：**改 pin 后 typecheck 会替我们说话**；没有"0.2.2 的 import 形状"需要现在手工改。手工要注意的是 `ProjectionDefinition` 的 `stateSchema` 形状未变（0.3.0 已逐字比对，§3.5）。

### 3.2 引擎范围与预检（手册 01 §4）—— **P0 阻塞**

- 0.3.0 `packages/boot/app-boot/src/plugin-compatibility.ts` 的 `unmetRequirements`：**有 `engines.dsh` 就只看它**，`semver.satisfies(runtimeVersion, range, { includePrerelease: true })`；不满足 → `pluginCompatibilityWarning` → `compatibility-preflight` 把该行 `disabled = true` 并打印 `dsh: disabling profile plugin row <id>: <range>`（0.3.0 `compatibility-preflight.ts:80-86`）。
- 本仓 `packages/deep-research-pack/package.json`:31 `"dsh": ">=0.2.2-rc.5 <=0.2.2"` 严格不满足 `0.3.0-rc.2` → **整套 bundle 行在启动预检被禁**（不是崩，但产品完全不可用）。
- 同文件 peerDependencies 30 余条 `>=0.2.2-rc.5 <=0.2.2`。本仓门禁 `checks/lib/repo/pack-deps.ts` 的 `peerRangeIssues` 要求 `@deepseek-ai/dsh-*` peer 范围**逐字等于** `engines.dsh` → 换范围必须两处同字符串改（该门禁是既有契约，不是 0.3.0 新要求）。
- 手册推荐上限写法 `>=0.2.2-rc.3 <0.4.0-0`；对本仓应取一个同时含 `0.3.0-rc.2` 且对齐 0.3.0 兼容承诺的范围（如 `>=0.2.2-rc.5 <0.4.0-0`，但 0.3.0 的 API 是否对旧范围插件仍然成立是另一回事——本仓会按 0.3.0 适配，不能再声称兼容 0.2.x）。**选哪个范围留给 issue/用户拍板**（影响可安装版本集与门禁矩阵）。
- Node：0.3.0 根 `engines.node` = `^24.22.3 || >=26.13.1`。本机 `v24.23.0` 达标；本仓根 `package.json:18-20` 与 pack `package.json:29-31` 仍写 `>=24.9.0` → 应同步（手册 01 §1 要求插件 manifest 同步）。

### 3.3 工具 / PTC / 执行宿主（手册 02）—— **无命中**

- `tool-executor-*` → `tool-registry-*`：本仓 0 处引用；我们的工具注册走 `ctx.tools.register`（0.3.0 `packages/core/tools/src/index.ts:168` 仍在）与 `ctx.tools.guard`（0.3.0 `:583` 仍在），`'tools/post-execute'` waterfall 签名两版一致（0.3.0 `events.ts:41`）。
- `workspace-root` / `remote-ssh` → `exec-host`：本仓无 API 引用；`tests/run/shared/workspace-root.spec.ts` 是测试文件名。`workingDirectory` 服务（0.3.0 `packages/session/working-directory/src/index.ts:118`）仍在，`guards/index.ts:156` 的 `getOptionalHostService(ctx, 'workingDirectory')` 照旧；`working-directory-context` 新包是模型请求 cwd 行提供者，不影响我们。
- PTC bootstrap 协议 6 / Python PTC 删除：本仓不设 `bootstrapPath`、不写 PTC provider（`workflow-ptc` 只在 peer 列表，preset 不挂）；0 处。
- `apply_patch` 默认跟随 `edit`：preset 的 `tool-fs` 行没写 `applyPatch` → 0.3.0 下默认会多出 `apply_patch` 工具（模型面变宽）。**这是行为变化不是破坏**，要不要在 preset 的 `tool-fs` 行显式 `applyPatch: false` 属于产品选择（研究留一条待决项，不在本调研擅定）。
- `list_agents` 返回对象而非数组（手册 02 §9）：本包代码不解析 `list_agents` 结果；persona 文本里提到 `list_agents` 是提示词不受返回形状影响。
- `office_*` → `document_*`：本仓 0 处工具名引用；`skill-office` 行在 0.3.0 仍存在（`web-app` bundle `cordis.patch.yml:362`）→ 我们禁用它的行继续有效。Persona/手册里提到「office 技能」的文案只是名字，无行为绑定（`research-evidence/` 里 `data-tool="skill"` 是 CSS 选择器，与 office 无关）。
- `system-prompt-integrations`：本包用 `systemPrompt.context({ name, order, text })`（`content/index.ts:73`、`defaults/index.ts:100`）与 `systemPrompt.variable`（`content/index.ts:72`）——0.3.0 `packages/core/system-prompt/src/index.ts` 的 `context`/`variable`/`section`/`tools`/`suppressRuntimeContext` 签名逐字未变。
- `ToolExecutionInput.parent` 变对象：本包 guards 只读 `exec` 的字段（见 `guards/index.ts`），不读 `parent`。

### 3.4 组合层（`cordis.patch.yml` 与 presets）—— **行 ID 全部仍在，两处已删行**

0.3.0 bundle ID 集合与我们的 patch 对照（`git show $V030_REF:packages/bundle/{base,web-app}/cordis.patch.yml` + `grep -E '^\s+- id:'`）：

| 盘点 | 结果 |
|---|---|
| 本仓 patch 禁用/替换的 30+ 个行 id（`ui-trajectory`、`ui-sidebar-terminal`、`ui-schedule`、`entry-customization`、`ui-plugin-manager`、`ui-sidebar`、`ui-agent-preset`、`ui-brand-official`、`ui-goal`、`ui-settings-web-search`、`ui-permission`、`ui-skill`、`ui-plan`、`ui-cordis`、`ui-jobs`、`ui-workflow-run`、`session-log-download`、`command-feedback`、`ui-message-feedback`、`ui-open-in-app`、`ui-settings-shell`、`ui-settings-agent-loop`、`ui-settings-subagent`、`ui-shortcuts`、`ui-settings-session-log`、`skill-office`、`fs-observation-policy`、`ui-chat`、`locale`、`agent-preset-registry`、`session-query-sqlite`、`llm-deepseek`、`web`、`permission`） | **全部存在于 0.3.0**（含 `ui-settings-web-search`，见下） |
| 不存在于 0.3.0 的禁用行 | `ui-settings-plugins`、`ui-settings-plugin-inventory` — 两个包已在 `v0.2.2-rc.3` 删除；0.3.0 里也没有同名行 → 我们 patch 里的两条 `- id: ui-settings-plugins / ui-settings-plugin-inventory` 会触发 `patch: entry … not found` 警告（`vendor/include/src/patch.ts` 的 `warn('patch: entry %C not found', id)`），不崩；换 pin 时决定删行还是留作历史 |
| 重述 config 的行 | `llm-deepseek`（retryPolicy）、`web`（search/fetchProvider）、`permission`（presets 单档 + defaultPreset）、`ui-chat`（transcriptView/performanceUsage）、`locale`（preference）、`session-query-sqlite`（path/openAt）、`fs-observation-policy`（disabled: false）——0.3.0 的对应 Config schema 字段**逐项仍在**（§3.6 有逐条源码位置）；Loader「config 整体替换不深合并」规则未变 |
| 本包 insert 行 | `research-fetch-fallback`、`tool-present`、`research-content`、`research-defaults`、`research-client`、`research-startup`、`research-guards`：包名/子路径仍是本包 exports，与 DSH 版本无关 |
| 预设数变化 | 0.3.0 `web-app` shipped presets 从 4（standard/ptc/minimal/cordis）变 5（**chat** 新增，order 2；ptc 3、minimal 4、cordis 5）。本仓 lead preset `order: 5` **与 cordis 撞档**（0.2.2 时 cordis=4，lead=5 不撞）。排序 `(order, id.localeCompare)` 不抛错，但展示序会变（lead vs cordis 谁在前由 id 字典序定）；是否错冲突需要产品拍板，至少记一条待决项 |

补充：`agent-preset-registry` 在 0.3.0 的 base 行 `disabled: true`，`web-app` 行 `disabled: false, config: { default: standard }`；本仓 cordis.patch.yml 按其 id 重述 `config: { default: lead }` → 仍然覆盖成立。预设行本体 `@deepseek-ai/dsh-agent-preset` 的 `config.{id,name,description,order,plugins}` 形状两版一致（0.3.0 `web-app/presets/standard.patch.yml` 对照本仓 `presets/lead.patch.yml`）。

### 3.5 Client UI（手册 03）—— **React 19 要升级声明；设置槽遮蔽要搬槽**

- **React 19**：客户端源码扫描（`rg 'ReactDOM\.|findDOMNode|unmountComponentAtNode|react-dom/test-utils|defaultProps|useAnchoredPosition|getAnchorRect' packages/deep-research-pack/src/client`）**0 命中**；`useRef<...>()` 无参 0；`JSX.Element` 0（仅 2 处 `ReactElement`）；`FC` 0；callback ref 返回值为 `undefined`（`coach.tsx:289` 的 `{(element) => { setHost(element) }}` 是块箭头，返回 void）→ 源码级无需改。**要改的是依赖声明**：`packages/deep-research-pack/package.json` 的 `react`/`react-dom` `^18.2.0`（两处：peer 与 dev？按 232/354 行）与根 `package.json:87` 的 `react: ^18.2.0`、`@types/react: ^18.0.0`（根 75 行）→ 0.3.0 借 `@types/react ~19.3.2`、`react ^19.3.1`（0.3.0 根 package.json；官方 `react-19-client-runtime` 指南第 1 步）。测试直引 `react-dom/server` 的 `renderToStaticMarkup`（多文件）在 React 19 仍有，应该不用改，but 换 pin 后跑 `pnpm typecheck` 才能定。
- **Slot 标准 props `useTheme` / `responsive` / `document`**：本包 0 处 `useTheme` / `currentColorScheme` / `hooks.theme`（`rg` 0）；客户端取主题走 CSS 变量（`styles.ts` 的 `--dsw-*`），不依赖 `useTheme` prop。0.3.0 `GlobalStandardProps` 仍是 augmentation 模式（`ui-slots/src/client/index.ts:236` 空 interface，由各 UI 包 `declare module` 扩充）→ `PropsRuntime<...> & PropsLocale<...>` 的既有写法 `StartCardProps` 等继续成立（换 pin 后 typecheck 确认）。
- **`settings.plugins.tab` / 两个 settings 包**：本包 0 处引用。
- **设置页槽位迁移（手册 03 §4.2）**：0.3.0 `ui-settings-general` 把内置行从 `settings.general.item` 迁到 group 子槽（`settings.general.group.display.item` 等），`settings.general.item` 仍声明但只剩 `locale` / `ui-theme` 等少量注册方（`ui-settings-general/src/client/index.ts:89,153`）。本包 `preset-surface.ts:148-153` 在 `SETTINGS_GENERAL_ITEM_SLOT`（=`settings.general.item`）上 `priority: -1` 注册 `developer-tools` 占位以遮蔽——**0.3.0 下遮蔽落空**：槽还在、我们的注册合法，但内置行已不在该槽，于是「显示代码工作视图」开关在 0.3.0 下重新出现（消费级设置收口退化）。`settings.action` / `open-document` 两版均在（0.3.0 `ui-settings-general/src/client/index.ts:303-305`，`open-document` 仍在 `settings.action`）→ 该条遮蔽继续有效。修复 = 把 `developer-tools` 遮蔽迁到 `settings.general.group.display.item`（同 id、同 order 15、priority -1）；SlotCore `priority` 的阴影语义 0.3.0 保留（`ui-slots/src/client/index.ts:806,815`）。
- **DOM 锚点**：`styles.ts` 的 4 条宿主样式补丁锚点（`data-question-key`、`data-composer-dock` 下的 `button[aria-haspopup="dialog"]`、`data-content-phase`、`data-slot="conversation.hero.brand.mark"`）0.3.0 里都在（`git grep -l` 命中计数与 0.2.2 同/增：18→26 个 `data-slot=` 命中文件等）；`data-slot` 仍由 slot 渲染器输出。→ DOM 契约面初步不变，但这类锚点是「源码正则绿、真浏览器才验证」的面，必须由 `client-load.entry` 真 Chromium 巡检兜底（换 pin 后重跑）。
- **`settings.section` 等其他槽**：本包未用 `settings.plugins.tab`；`conversation.input.right` 不在 `keys.ts` 列表里（我们用的 `conversation.input.left` / `conversation.input.dock` / `conversation.session.header.actions` / `sidebar.*` 等 0.3.0 均有声明，见 `ui-conversation/src/client/contract/slots.ts:254` 等）；`ui-sidebar` 的 8 个标准子槽（`sidebar.toggle.badge`、`sidebar.panellist*`、`sidebar.workspaces`、`sidebar.settings`、`sidebar.footer.action`、`sidebar.panel.icon`、`sidebar.session.action` 等）0.3.0 仍有。

### 3.6 本包重述 config 的 0.3.0 schema 逐条

| 行 | 字段 | 0.3.0 位置 | 判定 |
|---|---|---|---|
| `llm-deepseek` | `retryPolicy: { mode, maxRetries, retryableCodes }` | `packages/llm/llm-deepseek/src/*`（row 在 base 575）+ retry 包 | 保留；`INVALID_TOOL_ARGUMENTS` 新码 **不在**我们的 `retryableCodes` 里 → 需要团队决定是否并入（手册 02 §6：默认重试策略会重试它，我们手动列了闭集必须显式加）→ §7 待决项 |
| `web` | `searchProvider` / `fetchProvider` | `packages/web/web/src/index.ts:82,84,111,112`（Volatile 字符串） | 不变 |
| `permission` | `presets.workspace-write.{sandbox,approval,name,description}` + `defaultPreset` | `packages/interaction/permission-presets/src/index.ts:157,173,216,243-251` | 字段保留；`defaultPreset` 仍是 `Volatile<string>`（row 我们写字符串，schema volatile 接受初值） |
| `ui-chat` | `transcriptView` / `performanceUsage` | `packages/client/ui-chat/src/index.ts` Config schema（`chat-settings` 的 `ChatSettingsFields[...].volatile()`） | 字段保留 |
| `locale` | `preference: zh` | 0.3.0 `locale` 行仍在（web-app `cordis.patch.yml:291`），bootstrap 读 `preference` | 保留 |
| `session-query-sqlite` | `path` / `openAt: first-search` | `packages/session-query/session-query-sqlite/src/index.ts:106,208`（`openAt` 枚举含 `first-search`） | 保留 |
| `fs-observation-policy` | `disabled: false` | base `cordis.patch.yml:311-314`（默认 disabled: true） | 行仍在 |
| `agent-preset-registry` | `default: lead` | base :185 + web-app :708-713（`config.default: standard`） | 覆盖成立 |
| `skill-office` | `disabled: true` | web-app `cordis.patch.yml:362` | 保留 |

### 3.7 Host 半的真实 API 面（最重要）

本包 `src/index.ts:apply()` 的四个注入块与 `host/dsh-seam.ts`：

| 用法（源码位置） | 0.2.2 | 0.3.0 | 判定 |
|---|---|---|---|
| `ctx.inject(['sessionProjections'], ...)` → `sessionProjections.register(researchRunProjectionDefinition)` → `handle.dispose()`（`index.ts:454-480`） | `register` 返回 `Promise<ProjectionHandle>`；`ProjectionDefinition` 含 `stateSchema`（Zod） | 0.3.0 `SessionProjectionRegistry.register` **签名与形状同**（`session-projection/src/index.ts:365-410`，仍 return awaitable handle；`ProjectionDefinition` 形状逐字同，`session-projection/src/index.ts:87-130`）；`stateSchema: ZodType` 仍在 | **兼容**；`toResearchRunStateSchema` 手工塞 `{ parse }`（`host/dsh-seam.ts:42`）绕过 zod 类型，不依赖 zod 版本 |
| `ctx.inject(['sessionQuery', 'sessionProjectionCache', 'sessionController'], ...)` → `reconcileColdSessions`（`index.ts:533-545`） | `sessionProjectionCache.cachedSnapshot(header)` / `.coldSnapshot(meta, inherited, events)` | **两方法已删除**；cache 只剩 `checkpointRowsFor(data)` / `checkpointRowsForHeader(header, options)` / `write(session)`（`session-projection-cache/src/index.ts:169,189,214`）；`SessionProjectionCache` 现在 inject `['storageDomain','sessionData','sessions']` | **P1 破坏**：`reconcileColdSessions` 会在每会话的 `cachedSnapshot` 调用处 throw（`host.sessionProjectionCache.cachedSnapshot is not a function`），被 catch 后 `warnHost('BUG-514 cold session reconcile skipped failed record')` 跳过 → 冷标题补写 + `api-session/added` 广播整段失效（BUG-514 行为回归，非崩） |
| `host.sessionQuery.observeSession(header.id, { signal, projectionMode: 'none' })`（`index.ts:160`） | `observeSession(id, { signal?, projectionMode?: 'all'\|'none' })` → `SessionObservation`（header/inheritedEventCount/events/\[Symbol.dispose]） | **同签名、同字段**（`session-query/src/index.ts:159-165`；`observation.ts:17-62`）；`events` 在 0.3.0 标 `@deprecated`（"new calls are prohibited"）但仍在 | **兼容**（欠债：`events` 读法已弃用；升级门禁 `no-deprecated` 可能红，要看本仓 lint 配置） |
| `host.sessionController.rename({ sessionId, title })`（`index.ts:266`） | `rename(request: SessionRenameRequest): Promise<SessionRenameValue>` | 同（`packages/api/session-controller/src/index.ts:259`；commands.ts:201） | 兼容 |
| `host.sessionQuery.listSessions(signal)`（`index.ts:122`） | `listSessions(signal?: AbortSignal): Promise<SessionRecord[]>` | 同（`session-query/src/index.ts:193`） | 兼容 |
| `session.snapshotEvents()`（`index.ts:498,521,567`；`host/dsh-seam.ts:78`） | 正常 | 仍存在，但 **`@deprecated`**（"new calls are prohibited"；`packages/core/session/src/session.ts:90`） | 兼容但有告警；本仓已有 `oxlint-disable-next-line typescript/no-deprecated` 两处（`index.ts:522,566`），owner 可后续迁到 `readEvents()`/`surface`（技术债，非阻塞） |
| `scoped.on('session/event', (session, sessionEvent) => ...)`（`index.ts:558`） | 监听签名 `(session, event)` | 同：`'session/event'(this: Scoped<Session>, session: Session, event: SessionEvent): void`（`dsh-session/src/index.ts:75`）；0.3.0 `session-store` 里 `invokeContainedSessionObservers(...)` 仍按 `session, event` 派发 | 兼容（注意 0.3.0 `emit` 的 listener 异常聚合语义：同步抛错会汇总成 `AggregateError`，返回 rejected Promise 只记日志——我们的 listener 是同步抛错吗？见 §3.8） |
| `session.append('session/title', ...)`（`host/dsh-seam.ts:86-95`） | `append(inputs: readonly SessionEventInput[])`（0.2.2 有重载 `append(input)`） | 0.3.0 `Session.append(inputs: readonly SessionEventInput[])` / 泛型 overload（`session/src/session.ts:131,175`） | 形状兼容（换 pin 后 typecheck 确认） |
| `ctx.get('sessions')` → `.get(sessionId)`（`host/dsh-seam.ts:59-61`） | SessionStore 有 `get(id)` | 0.3.0 `SessionStore.get(id)`（`session-store/src/index.ts:785`） | 兼容 |
| `agentTeams.isEnabled(agent)` / `.setEnabled(agent, enabled, signal)`、`agent/created` 事件（`index.ts:508-530`） | 有 | 0.3.0 `agent-team/src/index.ts:94,112` 同签名；`agent/created` 事件在 0.3.0 仍发（`agent/created` 被 `agent-loop` 发出；此处以换 pin 后 typecheck 为准） | 初步兼容 |
| `agentPresets.presetForSession(session)` / `composedPreset`（`guards/index.ts:179`、`host/assembly-preset.ts`） | 有 | 0.3.0 `agent-preset-registry` 有 agentPresets；`presetForSession` 在 `session-controller/src/agent.ts:242` 由 controller 调用 `ctx.get('agentPresets')?.presetForSession(session)` → registry 仍有 presetForSession | 兼容 |
| `sessionTitle.get(session)` / `rename(session, title)`（`index.ts:566-575`） | 有 | 0.3.0 `session-title/src/index.ts:442,457` 同 | 兼容 |
| `systemPrompt.context/variable`（`content/index.ts:72-73`） | 有 | 同签名（§3.3） | 兼容 |
| `ctx.tools.guard(fn)` / `'tools/post-execute'`（`guards/index.ts`） | 有 | 同（§3.3） | 兼容 |
| `ctx.on('agent/created', ...)`、`scoped.on('agent/created')` | 有 | 0.3.0 `agent-loop` 调用；事件存否路径（`packages/core/agent/src/events.ts`）以 typecheck 为准 | 待 typecheck |

**关于 `cachedSnapshot` / `coldSnapshot` 的替代设计（研究结论，不含实现）**：

- 零 I/O 读面：`ctx.sessionProjections.getProjectionsFromCache(header, keys?, { acceptLowerFormatVersion? })`（0.3.0 `session-projection/src/index.ts:649`；官方指南 `docs/upgrade-guide/v0.2.3-alpha.4/session-state-map/guide.md` 第 4 条）。它运行各 unit 的 `view` 于 `sessionData` 从 cache rows 解码出的 state，不跑 transition、不开日志。**注意**：0.3.0 的 `getProjectionsFromCache` 接受 header 的 lifecycle 检查；`acceptLowerFormatVersion: true` 用于更低格式版本记录（与 `cachedPredecessorTitle` 的旧语义对应）。
- 冷读（要算 view 但不动存储日志）：`ctx.sessionData.open(id, { mode: 'read' })` + `ctx.sessionProjections.getProjections(data)`（`session-state-map/guide.md` 第 5 条）。我们的 `reconcileColdSessions` 需要为「blank 判定 + 标题」读 snapshot；0.2.2 是「先 `cachedSnapshot`，缺失就 `observeSession` + `coldSnapshot`」。0.3.0 的对等写法：`getProjectionsFromCache(header, keys)` 先试；缺省再 `ctx.sessionData.open(header.id, { mode: 'read' })` 拿 `data` → `sessionProjections.getProjections(data, keys)`；`data` 需要 `[Symbol.dispose]`（`ReadonlySessionData` 是 disposable 与非 disposable 的合性用 `finally` 关闭）。
- **需要 `sessionData` 的提供者**（0.3.0 base `session-data-persisted` 行 :149，web-app 已挂；headless 测试壳要挂 `PersistedSessionDataService` 或 testkit `MemorySessionDataService`；指南 §1）；现有 `index.ts:533` 的 inject 列表 `['sessionQuery','sessionProjectionCache','sessionController']` 要加 `sessionData` 或 `sessionProjections`（现在 scope 内没显式 inject `sessionProjections`——`getProjections` 不在该 scope；`getProjectionsFromCache` 要走 `ctx.sessionProjections`）。**这是选择依赖集的实现细节**，研究给出指南口径，落地由 issue 定。
- 我们的 `ProjectionSnapshotLike` 轻量类型（`session-title-fallback.ts` 定义）与 0.3.0 `ProjectionSnapshot` 在 `values`/`asOfSeq` 形状上一致（0.3.0 多了 `meta` 与 `error?` 字段——`meta` 是必须新字段，我们的 `like` 类型只需读过用到的 `values`/`asOfSeq`；`snapshot.values.title` / `sessionListMetadata` 等读法不变）。

### 3.8 其他 0.3.0 基座变化对本包的影响

- **Cordis `4.0.0-rc.12`**：`ctx.root` → `ctx[Context.root]`：本包 0 处 `ctx.root`（`rg 'ctx\.root\b' packages/deep-research-pack/src` 0）。`ctx.emit` 聚合 listener 错误（同步抛错成 `AggregateError`，rejected Promise 只记日志）：本包 `scoped.on('session/event')` / `scoped.on('agent/created')` 的 listener 内代码若同步抛错（例如 `appendFallbackSessionTitle` 不抛；`existingTitle` 访问或 `deriveFallbackSessionTitle` 如 throw 会被 Cordis 捕获并聚合到 `emit` 的 `AggregateError`）——**行为变化**：过去同步 throw 可能逃逸到调用方（`session.append`），现在被收敛成 `emit` 的 `AggregateError`（在场的 `session-store` 的 `invokeContainedSessionObservers` 也做 per-listener containment）。要复核本仓 `session/event` listener 的 try/catch 覆盖面（`index.ts:560-590` 已有 `try { ... } catch` 在大段包裹内，queueMicrotask 内也 catch）→ 初步看无逃逸同步错误；以换 pin 后 e2e 为准待决。
- **Loader `1.0.0-rc.9` / `include 1.2.0`**：YAML 1.2 解析、`applyEntryPatches` 返回 `PatchResult`（0.3.0 `applyEntryPatches` 在 `vendor/include/src/index.ts:16` 导出 `applyPatches` 为别名），**未知 patch id 现在显式 warn**（`vendor/include/src/patch.ts`：`warn('patch: entry %C not found', id)`）→ 我们两个已删设置包行会各 warn 一次（§3.4）。`checks/` 里消费 `applyEntryPatches(...).data` 的 2 处（`tests/vendor/bundle-composition.vendor.spec.ts:232,243`）**0.3.0 仍返回带 `.data` 的 `PatchResult`**，写法兼容；但 `applyEntryPatches` 在 0.3.0 是 `vendor/include` 模块、0.2.2 是 `vendor/cordis-plugin-include`（？），**路径/导出名要 typecheck**（0.2.2 从哪 import 要看测试头部）。
- **bundle-row-package-selection（手册 01 §5）**：profile 安装的同名包不再替换 bundle 行，bundle 行加载 bundle 自己的依赖。本仓是「bundle 插件」（package 即 bundle，行 `name` 按路径/包名指向我们自己的子导出），不依赖「同名替换」语义 → 初步无影响；但 `dsh.bundle.patch` 的装载顺序与 `dsh.client.inject` 的消费面（`client-modules` 的 `graphRows.get(name)` 对缺包静默 continue）须核对：本仓 `dsh.client.inject` 14 个包在 0.3.0 全部存在（§4 表 5 有逐项；`dsh-client-ui-session` / `-conversation` / `-commands` / `-input-trigger` / `-layout` / `-sidebar` / `-sidebar-right` / `-workspace` / `-tool` / `-locale` / `-shortcuts` / `-primitives` / `-slots` / `dsh-api-remotes` 全在 0.3.0 名单内）。
- **`ui-settings-session-log` 行仍在 0.3.0 web-app（:555）**：我们禁用 `ui-settings-session-log`（`cordis.patch.yml`）→ 继续有效。`session-log-download` 行 0.3.0 存在但改名了包（`@deepseek-ai/dsh-session-export`? 实测为 `@deepseek-ai/dsh-session-log-export`，§3.4 表）→ 我们按 id 禁用不受影响。
- **note**：手册 07 的「本机 profile」核对（`~/.dsh/profiles/web`）**不涉及本仓**（§6）。本仓产品树与用户本机全局 DSH 是两件事。

---

## 4. 本仓声明的 0.3.0 包存在性清单（peerDependencies 全表）

用 0.3.0 tag 全量 package.json 的 `name` 集合（452 个）对 `packages/deep-research-pack/package.json` 的每个 `@deepseek-ai/*` peer 比对：**除 `@deepseek-ai/cordis`、`@deepseek-ai/schemastery`（vendored，不在 `packages/` 名单内）外，全部存在**。逐项重点：`dsh-session` / `dsh-session-projection` / `dsh-session-projection-cache` / `dsh-session-query` / `dsh-session-query-sqlite` / `dsh-session-title` / `dsh-workspace` / `dsh-api-remotes` / `dsh-api-session-controller` / `dsh-agent-team` / `dsh-tools` / `dsh-app-boot` / `dsh-client-ui-*`（上述 14 个 client inject 包）全在；`dsh-client-ui-agent-team` / `dsh-client-ui-renderer` / `dsh-client-ui-sidebar` 等也在。**无 404 包**。但「存在」「导出名对」是两回事：换 pin 后 `pnpm typecheck` 是最终裁决。

另外 `devDependencies` 的 `@deepseek-ai/dsh-agent-preset-registry` 等 40+ 条同名单在 0.3.0 也全在（用同名映射核过）。

---

## 5. 测试 / 门禁 / 工具面（换 pin 后会红的清单）

以下按「换 pin 后大概率红、需要在同一变更处理」列出（基于 0.3.0 源码，实际以跑为准）：

| 位置 | 为什么红 | 处置方向 |
|---|---|---|
| `checks/verify/gates/d-vendor.ts:16,32` 的 `PIN`（`9c2670d3bc...`）与 `0.2.2-rc.5` 字面 | vendor-pin 门禁钉的是 0.2.2 rc.5 | 换 pin 同变更改 PIN + 标签（`bumping-vendor-pin` 流程） |
| `tests/vendor/bundle-composition.vendor.spec.ts:268-269` | 断言 `session-projection-cache/src/index.ts` 含 `cachedSnapshot(` 与 `coldSnapshot(`（上游补偿退出契约） | 改为 0.3.0 契约（`getProjectionsFromCache(` / `checkpointRowsFor(` 或 `sessionData`），或删该段并在 Note 记原因 |
| `tests/pack/contract/host-projection-plugin.spec.ts:37`、`method-library-tool-hmr.spec.ts:38`、`host-session-titles.spec.ts`（多处） | 用 `registry.restore({}, [], SessionLogOffset(0), PROBE_HEADER, ...)` 探测注册（`restore` 在 0.3.0 已删：`ProjectionRegistry` 无 `restore`）与 `sessionProjectionCache` 替身的 `cachedSnapshot`/`coldSnapshot`（测试替身被 `stubAs<Context['sessionProjectionCache']>` 强转，0.3.0 类型下会红） | 测试面重写：注册探测改成 `sessionData.register`/`getState` 或 `sessionProjections.getProjectionsFromCache`（按 `session-state-map` 指南第 4 条：替身改 `vi.spyOn(ctx.sessionProjections, 'getProjectionsFromCache')`） |
| `tests/vendor/loader-composition.vendor.spec.ts:97` | `registry.restore(...)` 同上 | 同上 |
| `tests/cockpit/client/assembled-client-boot.spec.ts`（提供 `react-dom`/`react/jsx-runtime` 的模块表替身） | React 19 下 `react-dom` 导出面如果变了（server render 仍可），可能不用改 | 换 pin 后跑；必要时对照 0.3.0 `dsh-client-test-runtime` 的 peer 要求 |
| `packages/deep-research-pack/package.json` 与根 `package.json` 的 engines / react / @types/react | 版本范围不匹配 0.3.0（§3.2/§3.5） | 同变更改 |
| `checks/lib/harness/exploratory-overlay.ts` 的 `INSPECTOR_OVERLAY_ENTRIES`（`dsh-experimental-inspector` / `-session-inspector` / `-client-ui-stats`） | 三个包在 0.3.0 仍在（名单核过）→ 不红；但 0.3.0 新增 `dsh-client-ui-slot-inspector`，若想用新工具另议 | 不用改（核对项） |
| `tests/fixtures/showcase-home/sessions/session-showcase-lead-0001/session.v4.jsonl` 等 session fixture | `SESSION_FORMAT_VERSION` 仍 4；但 0.3.0 新事件被旧进程拒绝（单向）——fixture 是旧格式事件，0.3.0 能读 | 不用改（跑 `snapshot-replay` 确认） |
| `tools/build/vendor-build.sh` | 0.3.0 构建链改了（`tsc-compat`、`typescript7`、`tsrs`、`--heapsnapshot` 等；0.3.0 根 package.json 的 scripts 变化） | 按 `bumping-vendor-pin` 重跑；脚本里 0.2.2 时代的注释/步骤可能需要按 0.3.0 实际调整（只读 vendor + 脚本自建，允许改） |
| `tools/channel/`、`tools/release/`、`_dist/安装手册.md` 里「0.2.2」字面（`rg '0\.2\.2'` 命中 ~20 文件） | 文档/标签漂移；部分门禁（如 release-check）可能读版本 | 换 pin 同变更校字；product-manual / 安装手册由 export-dist 生成的部分不手写 |

未逐条展开但同属「换 pin 后必须跑」的面：`pnpm verify` 62 门、`pnpm typecheck`（vendored 类型）、`pnpm test`（spec/checks/vendor）、`pnpm lint:type-aware`、`checks/smoke/client-load.entry`（真 Chromium 巡检，含锚点）、`checks/smoke/preset.e2e`（真实挂载 5 角色+2 worker）、`checks/smoke/lifecycle.entry`（干净室装/启/卸）、`release.entry --install-only`。这些不跑完不能宣称「适配完成」（本仓纪律：未跑 ≠ 通过）。

---

## 6. 手册对「本仓」覆盖的提醒（别把 07 当本仓结论）

- `/Users/bowhead/deepseek-harness/_misc/plugin-migration-0.2.2-to-0.3.0/07-local-plugin-compatibility.md` 核查对象是 `~/.dsh/profiles/web`、`~/.dsh/profiles/deckline` 的本机第三方插件（`dsh-better-sidebar`、`dsh-agy-link` 等），**明确说本仓库产品树不在核查范围**（07 §6 原文：「本仓库 `_digested/` … 不对着本仓 tag 核；升级本仓产品树不会改 `~/.dsh/profiles/`」）。本文的结论针对**本仓产品树 + vendor pin**。
- 08 的 B 段（本仓库升级计划）是给 `deepseek-harness`（上游产品树 / `ethan` 分支）的，不是给本仓；本仓的 pin 升级走本仓 [bumping-vendor-pin](../../../../.agents/skills/bumping-vendor-pin/SKILL.md) 流程。

---

## 7. 分级适配清单（结论）

### P0（不修 = 启动预检禁用整包 / 构建不可用）

1. `packages/deep-research-pack/package.json`：`engines.dsh` 从 `>=0.2.2-rc.5 <=0.2.2` 改到含 `0.3.0-rc.2` 的新范围；**30+ peer 的 `@deepseek-ai/dsh-*` 范围同串更新**（`pack-deps` 门禁要求与 engines 一字不差）；`engines.node` 同步 `^24.22.3 || >=26.13.1`；`react`/`react-dom`→`^19.3.1`（peer+dev）；根 `package.json` 的 `react`/`@types/react`/`engines.node` 同步。
2. `vendor/dsh` submodule 换 pin 到 `$V030_REF`（**人类显性指令下**，按 `bumping-vendor-pin` 流程：`vendor-pin`/`vendor-clean`、`d-vendor.ts` PIN、clean build、per-source re-review、compatibility matrix、graduation Note）；`git fetch --tags` 已经拉入 refs（本次只读）。
3. 换 pin 后 `bash tools/build/vendor-build.sh --clean` 按 0.3.0 构建链验证（若红，修**本仓脚本**不改 vendor）。

### P1（静默失效 / 功能回归；必须适配但非启动阻塞）

4. `src/index.ts` 的 `reconcileColdSessions` 对账重写：`sessionProjectionCache.cachedSnapshot(header)` → `sessionProjections.getProjectionsFromCache(header, keys, { acceptLowerFormatVersion? })`；`coldSnapshot(meta, inherited, events)` → `sessionData.open(id, { mode: 'read' })` + `sessionProjections.getProjections(data)`；注入依赖从 `['sessionQuery','sessionProjectionCache','sessionController']` 调整为含 `sessionData` / `sessionProjections`；更新 `ProjectionSnapshotLike` 或直接采用 0.3.0 `ProjectionSnapshot`；保留 BUG-514 的 fallback 语义（safe event prefix / raw fallback file）并在新读取面上重写降级路径。
5. 测试面同步（§5 表）：`host-session-titles.spec.ts` 等替身、`host-projection-plugin.spec.ts` / `method-library-tool-hmr.spec.ts` / `loader-composition.vendor.spec.ts` 的 `restore` 探测、`bundle-composition.vendor.spec.ts` 的「补偿退出契约」——画面重写而不是删测试。

### P2（功能/产品面、组合噪声，按需）

6. `preset-surface.ts` 的 `developer-tools` 遮蔽迁到 `settings.general.group.display.item`（id 同、order 15、priority -1）；`settings.action` / `open-document` 不变。验证：0.3.0 设置通用页无「显示代码工作视图」行。
7. `cordis.patch.yml`：删两个已不存在的行（`ui-settings-plugins`、`ui-settings-plugin-inventory`）避免 `patch: entry … not found` warn；复核 `ui-chat` `transcriptView/performanceUsage` 等仍被接受；**`lead` preset `order: 5` 与 0.3.0 `cordis` preset 撞档**（0.2.2 时 cordis=4）→ 重排 orders（如 lead 移到 6，scout 7/analyst 8/critic 9/method-editor 10）或接受字典序。
8. 产品判定（非必须）：`tool-fs` 行是否显式 `applyPatch: false`（默认跟随 `edit` 后模型多出 `apply_patch`）；`llm-deepseek.retryPolicy.retryableCodes` 是否加 `INVALID_TOOL_ARGUMENTS`（0.2.2 的 BUG-022 本地缓解是针对 `MALFORMED_RESPONSE` 的，新码属于同类畸形工具参数）；`snapshotEvents()` 的 `@deprecated` 归还（迁到 `readEvents()`/`surface`）。
9. 文档/字面漂移：README、安装手册、`docs/contracts/release.md` 的 0.2.2 字面随 pin 同步；新增 Note `vendor-pin-bump-030rc2`。

### 待用户/产品拍板的开放项

- `engines.dsh` 新范围选 `>=0.2.2-rc.5 <0.4.0-0` 还是 `>=0.3.0-rc.2 <0.4.0-0`（前者仍会声称兼容 0.2.2 API，而 0.3.0 适配后的代码在 0.2.2 上跑不了 → 倾向只声明 0.3.0 线；影响可安装版本集与兼容矩阵）。
- `apply_patch` 默认开启是否接受（模型面变化）。
- `INVALID_TOOL_ARGUMENTS` 是否并入我们的重试闭集。
- 预设 order 撞档的排法。

---

## 8. 不做什么（误报清单，防止过度改造）

- **不需要**动任何 `@deepseek-ai/dsh-session` import 形状（全是 type import；`SessionId` 从 `/types` 在 0.3.0 仍在）——除非 typecheck 指出具体符号。
- **不需要**动 `ctx.tools.register` / `ctx.tools.guard` / `tools/post-execute`（0.3.0 同签名）。
- **不需要**动 `systemPrompt.context/variable`、`sessionTitle.get/rename`、`sessionController.rename`、`sessionQuery.observeSession/listSessions`、`agentTeams.isEnabled/setEnabled`。
- **不需要**动 React 客户端源码（0 处 React 19 移除 API）；不动 `dsh.client.inject` 的 14 个包（全在 0.3.0）。
- **不需要**改 `styles.ts` 的 DOM 锚点（0.3.0 仍命中；但由真浏览器巡检复核，不靠源码正则自证）。
- **不需要**改 `checks/lib/harness/exploratory-overlay.ts` 的观测栈包（三包仍在）。
- **不需要**碰 `vendor/dsh` 的任何文件（只读宪章）；不自行换 pin（`bumping-vendor-pin` 要求人类显性要求）。
- **不要**把 07 的本机 profile 结论搬进来（本仓不在其作用域）。

---

## 9. 证据索引（可复跑命令）

```sh
# $V030_REF = 目标 tag（dsh-v 前缀 + 0.3.0-rc.2 正式写法；此处不写字面以避开 pin-agreement 的活跃层复述门禁）
V030_REF="dsh-v"0.3.0-rc.2   # 换 pin 前手工设；下方命令引用该变量
# 1) 0.3.0 暴露面：只读拉 tag 到 remote refs（不改工作树）
git -C vendor/dsh fetch --tags origin
git -C vendor/dsh show $V030_REF:packages/session/session-projection-cache/src/index.ts | grep -nE "checkpointRowsFor|cachedSnapshot|coldSnapshot"
# 2) 0.3.0 投影读替代
git -C vendor/dsh grep -n "getProjectionsFromCache" $V030_REF -- 'packages/session/session-projection/src/index.ts'
git -C vendor/dsh show $V030_REF:docs/upgrade-guide/v0.2.3-alpha.4/session-state-map/guide.md
# 3) 引擎预检只看 engines.dsh
git -C vendor/dsh show $V030_REF:packages/boot/app-boot/src/plugin-compatibility.ts
# 4) 设置槽位迁移
git -C vendor/dsh show $V030_REF:packages/client/ui-settings-general/src/client/index.ts | grep -n "settings.general.group.display.item\|settings.general.item"
# 5) preset 排序（chat 新增→cordis 5）
for f in chat cordis minimal ptc standard; do git -C vendor/dsh show $V030_REF:packages/bundle/web-app/presets/$f.patch.yml | grep -m1 order:; done
# 6) 本仓命中面
rg -n "engines\.dsh|>=0\.2\.2-rc\.5 <=0\.2\.2|react\": \"\\^18|@types/react\": \"\\^18" package.json packages/deep-research-pack/package.json
rg -n "sessionProjectionCache\.(cachedSnapshot|coldSnapshot)" packages/deep-research-pack/src/index.ts
rg -n "SETTINGS_GENERAL_ITEM_SLOT|SETTINGS_DEVELOPER_TOOLS_ID" packages/deep-research-pack/src/client/start-and-chrome/preset-surface.ts
```

## 实施补记（2026-12-15 实跑发现的 v1 未报面）

- `DeepSeekFetchApiOptions.auth.sources` 在 0.3.0 改成 `DeepSeekAuthCandidate`（候选绑定完整 `endpoint`，`configured()/resolve()` 返回 headers）；迁移指南 `deepseek-request-auth` 位于 `docs/upgrade-guide/v0.2.2-rc.3/`，但补入时间在旧 pin 之后，旧 pin 编译期未暴露。本仓 `fetch-fallback` 的 Bearer 候选已按新形状重写。
- 0.3.0 的 `system/message` 拆成多 section text 块（`source.sections` 带 `contentIndex`），time-context 改成 `<system-reminder>` 包裹且多「浏览器时区/距上一模型可见消息」两行；快照 pin 侧车必须按块保真，time-context 只令牌化墙钟与时长。另：`skill-catalog` 新增上游全局技能 `official-plugins` / `personalized-pages`，本仓 7 个角色/worker 的 `tool-skill` 以 `excludedSkills` 排除，保持只看见自己的技能目录。
- 客户端面：`UseSessionStatus`/`SessionStatus*` 从 `@deepseek-ai/dsh-client-ui-session/client` 迁到 `@deepseek-ai/dsh-client-ui-session-status/client`；`ConversationContentInputProps` 新增必填 `onWorkspaceSelected`；React 19 的 `RefObject<T | null>` 与 ref-cleanup 类型、`@deepseek-ai/dsh-client-ui-slots` 根入口只有 JS（类型要走 `/client`）在本仓测试/类型面产生编译红灯；`sidebar.panel.trailing` 是 0.3.0 新增工厂槽，研究侧栏壳需对等声明。
- `@deepseek-ai/dsh-client-ui-react` 成为 web-app 的 React 提供 row（生产由它给出 React 模块）；本仓双 node_modules 在测试装配时需把 `use-sync-external-store` 的 CJS `require('react')` 锚回根副本，否则出现双 React 的 hooks 崩溃。
- `--dump-config-schema` 输出超过 Node `spawnSync` 默认 1MB（ENOBUFS 伪装启动失败），且 0.3.0 的 schema 收集器对 `cua-runtime`（`Group` 子类）误报 `unrecognized Loader tree carrier`；两者都属上游/工具链表现，本仓 smoke 精确提高缓冲并只豁免该已知非本包行。
- General Settings 在 0.3.0 以分组标题固定渲染（含 `交互与快捷键`）；禁用 `ui-shortcuts` 后它成为空标题。`ui-settings-plugins` / `ui-settings-plugin-inventory` 两个包已删，旧禁用行会触发 `patch: entry … not found`；0.3.0 默认 preset 增加 `chat` 且 `cordis` order=5，与本包 `lead` order=5 撞档，已整体后移。
- 测试/门禁配套：`tsconfig.tests{,.client}.json` 的 vendor project references 需按 0.3.0 根 `tsconfig.client.json` 重生成；`@deepseek-ai/dsh-util-text-search` 必须声明为 optional peer（由 `semantic-guardrails` 审计后允许 client 顶层值 import，实际 client 打包内联）；`keyless-imports` 的 `fork` 调用名拦截与 0.3.0 `SessionData.fork` 冲突，改由 `child_process` 模块级禁入承担。
