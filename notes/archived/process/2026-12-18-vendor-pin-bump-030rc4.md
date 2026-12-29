# Agent Note: vendor pin 升至 dsh-v0.3.0-rc.4 与 CUA 默认开启适配

Status: implemented
Archived: 2026-12-30

归宿：`vendor/dsh` submodule 升至官方 tag `dsh-v0.3.0-rc.4`（`22a53e17f6b4c38096bfa655da76c46f2f9887b3`）；本包
`engines.dsh: ">=0.3.0-rc.4 <0.4.0-0"` 与全部 `@deepseek-ai/dsh-*` peer 同串。同轮 pack 版本 0.4.19 → 0.4.20（root/pack 同版，`_dist` 同步）。上一轮 pin 决定见
[030rc2 Note](2026-12-15-vendor-pin-bump-030rc2.md)（保留原文，不再作为现行 pin 事实）。

## Problem

0.3.0-rc.3/rc.4 把 Computer Use 改成**默认开启**：`ui-cua.Config.enabled` 默认 `true`
（`vendor/dsh/packages/computer-use/cua/src/index.ts`），native provider 的 `offerSkill` 默认 `true`、
`agentPreset` 默认 `ptc`（`cua/src/config.ts`）。本仓运行 profile 的 bundle 链 = base → web-app → pack；
web-app 的 `cua.patch.yml` 会无条件插入 `ui-cua` / `cua-runtime` 组，而本包 `cordis.patch.yml` 此前没有
`ui-cua` 覆盖。升级后 macOS/Windows 上 `ui-cua` 会加载：5 个研究 preset + 2 个 worker 都不是 ptc，
`tool-registration.ts` 的 `modeOf` 会把它们判为 program → 每个 Agent 获得 `cua_run_code` 工具与 CUA
system prompt 段，`offerSkill` 再注册 `computer-use` skill。`checks/smoke/preset.e2e.ts` 的 skills/list
是严格 expectedSkills 对账，snapshot B 的 skill-catalog/system prompt/tool 列表也会漂。其余改动是机械面：
pin 身份、engines/peer 范围、tsconfig 引用、文档副本与测试硬编码；新 upgrade guide 三篇。

## Decision

1. **钉身份**：`vendor/dsh` checkout 官方 tag `dsh-v0.3.0-rc.4`（工作树零改动）；`checks/verify/gates/d-vendor.ts`
   的 `PIN`、`checks/verify/context.ts` 的 `VENDOR_TAG`、`AGENTS.md` 两处复述、`docs/policy.md` 的升 pin Note
   链接同 diff 更新。`pin-agreement` 扫出的 live 面（`_backlog/methods/class-level-guards.md`、discipline-matrix、
   testing、alignment-ledger `_note`、生成物）一并同步；`docs:gen` 刷新生成参考。
2. **版本合同**：`packages/deep-research-pack/package.json` 的 `engines.dsh` + 38 条 peer 改
   `>=0.3.0-rc.4 <0.4.0-0`；根/pack README、`docs/contracts/client-ui.md`、`_dist/安装手册.md` 同步；
   `tests/checks/repo/pack-deps.test.ts`、`tests/pack/contract/host-compat.spec.ts`、
   `tests/pack/scripts/presets.spec.ts`、`tests/pack/scripts/version-range.spec.ts` 与 README 版本测试的
   基线字面改 rc.4；`pnpm-workspace.yaml` 注释、`pnpm-lock.yaml` 随 install 刷新。
3. **CUA 旧行为**：`packages/deep-research-pack/cordis.patch.yml` 在 replace 区加
   `- id: ui-cua` + `config.enabled: false`（官方 upgrade guide 第 1 步；**不用 `disabled: true`**——会连
   插件与设置入口一起移除，偏离 rc.2 的「插件在、开关默认关」）。这一条把 `cuaEnabled` 关掉，
   `cua-runtime` 组（native provider / app-cast / animations / skill）都不加载。
4. **组合测试/生成物**：`tests/vendor/bundle-composition.vendor.spec.ts` 的 `composeLayers()` 补
   `vendor/dsh/packages/bundle/web-app/cua.patch.yml`（此前只组合 base cordis + web-app cordis + pack，
   新 override 会落空、零跳过断言红）；同测试加一条 guard 钉死 pack 的 `ui-cua.enabled === false`。
   `tools/record/research.overlay.yml` 由 `node tools/record/render-overlay.ts` 重渲染。
5. **类型面**：`tsconfig.tests.json` 的 `cua-animations` 旧 project 路径改 `…/tsconfig.host.json`；
   `tsconfig.tests.client.json` 补 `cua-animations/tsconfig.client.json`（rc.4 root client refs 唯一缺口）。
6. **对齐台账**：`docs/reference/alignment-ledger.json` 的 `_note` 改 rc.4 轮；更新
   `docs/upgrade-guide/v0.3.0-rc.2` 目录条目的 `owns`，并新增 3 条子目录条目：
   `cua-default-enabled` = adapted（落点 cordis.patch.yml + bundle-composition guard）；
   `computer-use-skill` = na（ui-cua 关闭使 provider 不运行）；`chat-tools` = na（本仓不消费内置 chat preset）。
   共 145 条源面。
7. **快照证据**：按 `snapshots/README.md` 真模型重录 `research-face` 五个角色（`record-role-fixture.ts`），
   更新 `snapshot.json` 的 `source.vendor` / `recordedAt` / `codeAnchor` / `note` 与 `lastRewrite.why`；
   重录后 C5 金标准由 `snapshot-replay.entry --update-expected --why <本 Note>` 重写并人审。
8. **安装顺序（本轮实证）**：根 `pnpm install` 后 vendor 内部 `mdast-util-from-markdown` 等链接被重解析
   到根版本（2.0.3），`vendor-build.sh --clean` 的 host tsc 报重复类型错误（vendor lock 是 2.1.0）。在
   `vendor/dsh` 内跑 `pnpm install --frozen-lockfile --ignore-scripts --pm-on-fail=ignore` 恢复 vendor lock
   解析后，clean build 成功。换 pin 后必须补这一步（脚本在 vendor node_modules 已存在时会跳过安装）。

9. **dup 存量门禁**：`pnpm dup` 在 HEAD 已有 1 个 clone（`probes/behavior/defaults-probe.ts` 与
   `method-library-probe.ts` 共享 import 样板）。在 defaults-probe 的 import 段加 `jscpd:ignore-start/end`
   （带理由注释）使 `pnpm dup` 归零；这是换 pin 验证时发现的存量项，不改逻辑。

## Alternatives considered

- **用 `disabled: true` 关 ui-cua**：也消掉 CUA 工具，但连插件与设置入口一起移除，偏离 rc.2 的「插件在、
  开关默认关」→ 用官方 `enabled: false`，拒绝 disabled。
- **只关 `offerSkill` 或只把 `computer-use` 加进 `excludedSkills`**：`cua_run_code` 工具与 CUA prompt 段
  仍会进入非 ptc preset → 拒绝；关闭 `ui-cua` 才同时关掉 provider 与 skill。
- **接受 CUA 默认开启**：会把 CUA 工具面暴露给每个研究角色，破坏 skill 隔离与产品面收窄 → 拒绝。
- **不重录、只改 snapshot.json 的 `vendor` 字段**：录制身份会失真；按快照规则用真模型重录五角色
  （尽管本轮 CUA opt-out 后 A/B 的模型可见面实际无漂移）→ 拒绝只改字段。
- **改 vendor CUA 代码**：vendor 只读铁律，只走上游同步 → 拒绝。

## Consequences

- 本包按 `>=0.3.0-rc.4 <0.4.0-0` 工作；rc.2/rc.3 宿主需回退旧包版本。`ui-cua.enabled: false` 是 pack 的
  profile 级 replace 行，README 已披露。
- 研究角色与 Method Editor 的 skill 目录不混入 `computer-use`；CUA 后续若要在本包启用，需同时重估
  `ui-cua` / `offerSkill` / `agentPreset` 三项与快照基线。
- 快照五角色按 rc.4 重新录制（`recordedAt` 更新、`codeAnchor = 18a69e19…`、`vendor = 22a53e17f6…`），
  A/B/C 全绿；`ui.expected.md` 随 scout 重录刷新。
- 安装顺序新增一条环境事实：根 install 后需 vendor 内 frozen install，否则 vendor build 的 host tsc 会因
  根 workspace 的重解析命中 mdast 2.0.3 而红（vendor lock 是 2.1.0）。
- 本轮使用隔离 dev home `runtime/harness-home-rc4` 取证（默认 `runtime/harness-home` 被 2026-12-16 启动的
  旧 run-driver 持锁占用，port 3083）。`DSH_DEV_HOME` / `DSH_RUN_STATE_DIR` / `DSH_RUN_PORT=3090` 为隔离三件套。

## 重审结论（discipline-matrix §重审触发路径）

- 根 `AGENTS.md`、`docs/AGENTS.md`、`docs/testing.md`、`docs/architecture.md`、`scripts/AGENTS.md`、
  `scripts/doc-budgets.manifest.json`、`scripts/run-gates.ts`、`packages/AGENTS.md`、`packages/README.md`、
  `.agents/notes` 的 AGENTS、`.agents/skills/**`、`snapshots/AGENTS.md` 在 rc.2→rc.4 **没有变更**；
  team/subagent 只有 package.json 版本号/README bump、无 src 变更。`.agents/notes` 新增 2 篇
  （blocking-question-deadlines / app-cast-post-effects），`docs/subsystems/*` 有更新，`scripts/` 有生成器与
  python 冒烟小改——均无本仓落点。
- 142 条 ledger source 在 rc.4 全部存在；must-cover 集合无新增/删除；新增 3 篇 upgrade guide（见 Decision 6）。
- 逐条重读无结论变化；本轮没有新增本仓自定纪律或否决件。
- 旧立卡 vendor seam（BUG-007 逐帧/逐 turn flush + SIGTERM finalizer；BUG-009 boot turnOpen 对账）在
  rc.2→rc.4 无对应修复 commit，保留原记录。

## 实际跑过的验证

- `pnpm install`：root lockfile 刷新；vendor 内补 `pnpm install --frozen-lockfile --ignore-scripts --pm-on-fail=ignore`
  （恢复 vendor lock 的 mdast 2.1.0，见 Decision 8）。
- `bash tools/build/vendor-build.sh --clean`：exit 0；`pnpm build`：exit 0。
- `pnpm typecheck`：exit 0；`pnpm lint` / `pnpm lint:type-aware`：exit 0；`pnpm dup`：0 clones。
- `pnpm verify`：全绿（含 `vendor-pin` / `vendor-clean` / `pin-agreement` / `pack-bundle-compat` / `pack-deps` /
  `align-ledger` 145 / `overlay-fresh` / `docs:check` 等）。
- `pnpm test`：397 files / 3033 tests 全绿（spec + checks + vendor）。
- L1 `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts --port 3091`：ALL PASS（5 角色 + 2 worker 真挂载；
  skills/list 无 `computer-use`）。
- L2 `node checks/smoke/release.entry.ts --install-only`：ALL PASS；`node checks/smoke/lifecycle.entry.ts`：ALL PASS。
- `node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home`：ALL PASS
  （真 Chromium；零 pageerror / console.error / 非预期 HTTP）。
- 快照：`snapshot-replay.entry.ts --read-only --layers a,b`：ALL PASS（五角色）；重录后
  `--layers c --scenario scout --update-expected` 刷新 C5，再 `--read-only --layers c --scenario scout`：ALL PASS。
- 真模型重录：`node --import tsx/esm tools/record/record-role-fixture.ts --role <lead|scout|analyst|critic|method-editor>`
  五个 exit 0（哨兵在场 + 日志静默）；`snapshot.json` 的 `vendor` / `recordedAt` / `codeAnchor` / `note` 与
  `lastRewrite.why` 已更新。
- `node tools/release/export-dist.ts`：全绿（`_dist` 三件 0.4.20）；`pnpm docs:gen` / `docs:check` 新鲜。
- 未跑/边界：`l4-lite.e2e.ts` / `team-preflight.e2e.ts` 的真模型档未跑（按既有「真模型档证据」路由另补，不冒充
  通过）；默认 dev home 的旧 run-driver（2026-12-16 启动，pid 48572）未停，本轮证据用隔离 home
  `runtime/harness-home-rc4` / `runtime/smoke-workspace-rc4` / port 3090。
