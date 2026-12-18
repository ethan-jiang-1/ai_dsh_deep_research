---
topic: vendor/dsh 升 0.3.0-rc.4 的安全路径与本仓适配面
intent: 只读比对 rc.2→rc.4 上游 diff，找出本仓真实兼容面与最小安全升级顺序；本轮不改 pin。
---

# vendor/dsh 升 0.3.0-rc.4 的安全路径

> 写于 2026-12-18。只读调研：未 checkout rc.4、未改 `vendor/dsh` 工作树、未改包代码。
> 调研前 `pnpm verify` 全绿（142 条 alignment source）。

## 0. 一页结论

- 目标 tag `0.3.0-rc.4`（上游前缀 `dsh-v`）指向短 sha `22a53e17f6`；当前 pin `0.3.0-rc.2` 短 sha `3c8592f541`。`git -C vendor/dsh ls-remote --tags origin` 与本地 fetch 的 tag 一致。
- rc.2 → rc.4：**102 个 commit、725 个文件变更**（6521+/1703-），其中大量是版本号 bump。新 upgrade guide 有 3 篇，挂在 `docs/upgrade-guide/v0.3.0-rc.2/` 目录下：`chat-tools`、`computer-use-skill`、`cua-default-enabled`。
- **唯一确定的运行时适配 = 关闭默认开启的 CUA**。rc.4 的 `ui-cua` 在 macOS/Windows 默认 `enabled: true`；本仓 profile 引了 web-app bundle（`cua.patch.yml` 无条件插入 `ui-cua`），而 pack 的 `cordis.patch.yml` 没有覆盖 `ui-cua`。不处理的话，macOS 上升级后会加载 CUA，`cua_run_code` 工具、CUA system prompt 段、`computer-use` skill 会进入我们 5 个 preset + 2 个 worker 的模型可见面。
- 最小修复：`packages/deep-research-pack/cordis.patch.yml` 增加 `ui-cua` 的 `config.enabled: false`（官方 upgrade guide 给的迁移第 1 步）。这一条把 `cuaEnabled` 关掉，`cua-runtime` 组（native provider / app-cast / animations / skill）都不加载。
- 加这条 override 还会带出两件机械事：`tests/vendor/bundle-composition.vendor.spec.ts` 的 `composeLayers()` 没加载 web-app 的 `cua.patch.yml`（新 `- id: ui-cua` 会落空，零跳过断言红），要把该 patch 加进层清单；`tools/record/research.overlay.yml` 是 pack patch 的渲染物，要重跑 `node tools/record/render-overlay.ts`。
- 其余全部是机械面：pin 常量、`engines.dsh` + 38 条 peer 范围、live docs 的版本复述、4 个测试的硬编码范围、snapshot 录制身份、`pnpm-lock.yaml`、生成物、`tsconfig.tests.json` 里 `cua-animations` 的旧 project 路径。
- 顺序：**钉身份 + 加 ui-cua opt-out → root `pnpm install` → `vendor-build.sh --clean` → docs/tsconfig 更新 → L0 → L1/L2/client-load → snapshot A/B（真模型重录）→ 毕业 Note**。`bumping-vendor-pin` 的 clean build、client-load.entry 和真模型快照重录都不能省。

## 1. rc.2 → rc.4 相关变更与影响判定

| 上游变更（rc.4 源） | 本仓影响 | 处置 |
|---|---|---|
| `ui-cua` 默认 `enabled: true`（`packages/computer-use/cua/src/index.ts` 第 637 行）；web-app `cua.patch.yml` 在 darwin/win32 插入它 | **必须改**：见 §2 | 加 `ui-cua.enabled: false` |
| `offerSkill` 默认 `true`（`packages/computer-use/cua/src/config.ts` 第 50 行；`index.ts` 第 301 行） | 同上：会在 skill 目录新增 `computer-use` | 同上 |
| `agentPreset` 默认 `'ptc'`（`config.ts` 第 49 行） | 我们的 preset 都不是 ptc → 走 program 模式，给每个 Agent 装 `cua_run_code` | 同上 |
| 内置 `chat` preset 工具收窄到 web_search/web_fetch、省 working-directory（web-app 与 sdk-preset 的 `presets/chat.patch.yml`） | 本仓 registry default 是 `lead`，自持 5 preset + 2 worker，`ui-agent-preset` 已禁，`allowedAgentPresets` 无 chat | 无动作 |
| `user-questions` 新增 blocking timeout（`timeoutMs`）+ `watchTimeout`/`holdTimeout`；ui-user-questions / ui-approval 新倒计时字段 | 是**新增 opt-in** 的 blocking 通道；`tool-ask-user` 源未变，我们用的 `mode: timed, timeout: 600` 走原 `askTimed` 协议 | 不改；smoke 复核 |
| `working-directory-context` 新增 `required` 配置，默认 `true`；chat 用 `required: false` | 我们没设 `includeRuntimeContext: false`，默认 `required: true` 行为不变 | 无动作 |
| `tool-registry-native` 新增 `allow` 配置 | 本仓不用 `cordis:native`，未 import 该包 | 无动作 |
| `tool-bash` 的 `description` 执行期可省略，但模型 schema 仍 required（rc.4 末尾把 required 数组补回） | 预期模型可见 schema 不变；`ui-tool` 的 terminal card 判定随 `cwd` meta 改 | snapshot B/C 复核 |
| `cua-animations` 拆出 `tsconfig.host.json` + 新 `tsconfig.client.json`；`tsconfig.base.json` 新增 `@deepseek-ai/dsh-cua-animations/client` 别名；`tsconfig.host.json` 改 ref | **本仓 `tsconfig.tests.json` 第 274 行还指旧 `./vendor/dsh/packages/computer-use/cua-animations`**；`tsconfig.tests.client.json` 无 cua-animations ref（rc.4 root client refs 的唯一缺口） | host 改指 `tsconfig.host.json`；在 `tsconfig.tests.client.json` 第 35 行 app-cast ref 旁补 `cua-animations/tsconfig.client.json` |
| 新增的 `ui-cua` override 需要 web-app 的 `cua.patch.yml` 在组合树里 | `tests/vendor/bundle-composition.vendor.spec.ts` 的 `composeLayers()` 只含 base `cordis.patch.yml` + web-app `cordis.patch.yml` + pack → 新 override 落空、零跳过断言红 | 把 `vendor/dsh/packages/bundle/web-app/cua.patch.yml` 加入 layer list（同真实 profile 的 bundle patch 顺序）；`assembled-client-boot.spec.ts` 同样没含，建议顺手加 |
| client slot catalog 只新增 `app-cast.overlay` | 无槽位删除；slot-parity 仍绿 | 无动作 |
| `docs/capability-seams.md` 只增 `appCastOverlays`；`docs/config-catalog.md` 为生成物 | 无本仓约定变化 | 无动作 |
| `.agents/notes` 新增 2 篇（blocking-question-deadlines / app-cast-post-effects） | 机制说明，不是本仓义务 | 记录为已读 |
| 3 篇新 upgrade guide（都在 `docs/upgrade-guide/v0.3.0-rc.2/`） | ledger 的目录级条目已存在（旧 `cua-native-cleanup`），结构门禁不会红；但 `owns` 只写了旧篇 | 更新 ledger：`owns` 覆盖 3 篇；`cua-default-enabled` 记 adapted（落点 cordis.patch.yml），`computer-use-skill` 与 `chat-tools` 记 na（provider 不运行 / 不消费内置 chat）；补 reReviewOn |

## 2. 为什么 CUA 是真正的坑（链路证据）

1. 运行期 profile 的 `dsh.profile.bundles` = `@deepseek-ai/dsh-base` → `@deepseek-ai/dsh-web-app` → `dsh-deep-research-pack`（见 `runtime/harness-home/profiles/deep-research/package.json`，以及 `tools/channel/run-driver.ts` 的生成路径）。
2. web-app 的 `dsh.bundle.patch` 包含 `./cua.patch.yml`；它 `- insert:` 了 `ui-cua`（平台为 darwin/win32 时）和 `cua-runtime` 组（`cua-provider-registry` / `cua-macos` / `cua-windows` / `frame-forwarding` / `app-cast` / `cua-animations`，全部 `inject: [cuaEnabled]`）。
3. rc.4 的 `ui-cua.Config.enabled` 默认 `true`（`index.ts` 第 637 行），并 `ctx.reflect.provide('cuaEnabled', true, () => config.enabled.get())`；rc.2 的同一行默认是 `false`。
4. 我们的 `packages/deep-research-pack/cordis.patch.yml` 没有任何 `ui-cua` 行；`runtime/.../cordis.patch.yml` 也没有。默认值直接生效。
5. CUA 加载后：`packages/computer-use/cua/src/tool-registration.ts` 的 `modeOf` 会把非 `agentPreset`（默认 `ptc`）的 Agent 判为 `program` → 给它注册 `cua_run_code` 和 CUA prompt 段；`offerSkill: true` 再注册 `computer-use` skill（`index.ts` 第 301 行）。本仓 5 个 preset + 2 个 worker 全部不是 ptc。
6. 这会改变模型可见面：`checks/smoke/preset.e2e.ts` 的 `skills/list` 是严格 expectedSkills 对账，会多出 `computer-use`；snapshot B 的 skill catalog / system prompt / tool 列表会漂。还可能带来 first-use notice 等客户端面。

**最小修复（推荐，官方迁移第 1 步）**：在 `packages/deep-research-pack/cordis.patch.yml` 增加：

```yaml
- id: ui-cua
  config:
    enabled: false
```

- 不是 `disabled: true`（也可关，但官方指南明确用 `enabled: false`，且与「插件在、开关默认关」的旧行为一致）。其它 config 字段走 schema 默认。
- `ui-cua` 这个 entry 在 rc.2 也存在（web-app cua.patch.yml 有 `- id: ui-cua`），所以这条 patch 不是落空行。
- **同 diff 的测试/生成物**：`tests/vendor/bundle-composition.vendor.spec.ts` 的 `composeLayers()` 目前只组合 base `cordis.patch.yml` + web-app `cordis.patch.yml` + pack，不含 web-app 的 `cua.patch.yml` → 新 `- id: ui-cua` 会落空、①「零跳过」断言红。把 `vendor/dsh/packages/bundle/web-app/cua.patch.yml` 加入 layer list（真实 profile 的 bundle patch 顺序）。`tools/record/research.overlay.yml` 是 pack patch 的渲染物，要跑 `node tools/record/render-overlay.ts`（否则 `overlay-fresh` 红）。`tests/cockpit/client/assembled-client-boot.spec.ts` 也没含 cua.patch、但它吞警告，建议顺手对齐。
- 加完应在 `tests/vendor/bundle-composition.vendor.spec.ts` 或等价 guard 钉住「pack patch 必须把 ui-cua.enabled 钉为 false」，防未来又回到默认 true。
- 复核：`preset.e2e` 的 skill 隔离应绿（无 `computer-use`）；snapshot B 的 skill catalog 不应出现它。

## 3. 钉身份、版本合同与 live 文档

`pin-agreement` 会扫描所有 tracked live 文件里的 40 位 hex 和 `dsh-v*` tag（`notes/`（除 README/AGENTS）、`_backlog/_archived/`、`snapshots/replay/`、`tests/fixtures/run-state/`、`vendor/`、`pnpm-lock.yaml` 豁免）。所以以下每个 live 面都要同 diff 改，**历史 Note 和归档不碰**：

- 子模块 gitlink：当前 `3c8592f541` → `22a53e17f6`（只走官方上游 tag，不本地提交）。
- `checks/verify/gates/d-vendor.ts` 的 `PIN` 与两处 tag 文案；`checks/verify/context.ts` 的 `VENDOR_TAG`。
- `AGENTS.md` 2 处 pin 复述（布局表 + 硬红线）。
- `packages/deep-research-pack/package.json`：`engines.dsh` + 38 处 `>=0.3.0-rc.2 <0.4.0-0`（含 peerDependencies）→ 建议同串改为 `>=0.3.0-rc.4 <0.4.0-0`。`pack-deps` 要求 peer 范围逐字等于 engines；`pack-bundle-compat` 要求覆盖当前 vendor tag。
- 人类副本（`pack-bundle-compat` 会逐字对账）：根 `README.md`、`packages/deep-research-pack/README.md`、`README.zh.md`、`docs/contracts/client-ui.md`、`_dist/安装手册.md`、`tools/release/product-manual.md`（`{{dshEngine}}` 占位）。
- 其它 live pin 复述：`docs/policy.md`、`docs/reference/discipline-matrix.md`（tag）、`docs/testing.md`、`docs/reference/alignment-ledger.json` 的 `_note`、`_backlog/methods/class-level-guards.md`。
- 生成物：`docs/reference/gates-ledger.generated.md`、`docs/reference/package-catalog.generated.md` —— 改完源后跑 `pnpm docs:gen`，别手改。
- 测试硬编码：`tests/checks/repo/pack-deps.test.ts`、`tests/pack/contract/host-compat.spec.ts`、`tests/pack/scripts/presets.spec.ts`、`tests/pack/scripts/version-range.spec.ts`（rc.2 字样与范围断言）。
- `pnpm-lock.yaml`（25 处旧范围）会在 root `pnpm install` 后刷新；`pnpm-workspace.yaml` 的注释里有旧版本字样，顺手同步。
- `snapshots/replay/research-face/snapshot.json` 的 `vendor` 40 位串和 `recordedAt` 要在真模型重录时更新（它被 pin-agreement 豁免，但 `tests/run/harness/replay-fixtures.spec.ts` 会从 d-vendor 的 `PIN` 反推并核对 `source.vendor`，不改就红；必须按快照流程更新）。
- **不要改** `notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md`、`_backlog/_archived/**` 等历史记录。

## 4. 构建与类型面

1. 子模块 checkout 到官方 tag 后（只 `git -C vendor/dsh checkout <tag>` + `git add vendor/dsh`），确认 `git -C vendor/dsh status --porcelain` 为空。
2. 根 `pnpm install`：更新 workspace 链接与 root lockfile（rc.4 的 vendor lockfile 只改了 workspace 依赖链接，未动 `pi-ai`/`vitest` 固定版本；`pnpm-workspace.yaml` 的 overrides 预计仍对齐）。
3. **`bash tools/build/vendor-build.sh --clean`**：换 pin 必做（旧 lib / tsbuildinfo 会让 tsc 跳过 emit 或留旧产物）；随后 `pnpm build`。
4. `tsconfig.tests.json` 第 274 行的 `./vendor/dsh/packages/computer-use/cua-animations` 是旧 project 路径（rc.4 该目录是 solution-style tsconfig，不再 composite）：改指 `cua-animations/tsconfig.host.json`；`tsconfig.tests.client.json` 第 35 行 app-cast ref 旁补 `cua-animations/tsconfig.client.json`（这是对照 rc.4 root client refs 唯一缺的 vendor ref）。`tsconfig.base.json` 已新增 `@deepseek-ai/dsh-cua-animations/client` 别名（继承而来）。
5. `pnpm docs:gen` 刷新生成参考；`node tools/record/render-overlay.ts`、`node tools/release/export-dist.ts`（若本轮同时 bump pack 版本与 `_dist`）重生成重叠面与发行物。

## 5. 验证矩阵（bumping-vendor-pin 必跑档）

- **L0**：`pnpm verify`（vendor-pin / vendor-clean / pin-agreement / pack-bundle-compat / pack-deps / align-ledger / overlay-fresh / dist-manual-version / dist-tarball / md-links / note-format 等）、`pnpm typecheck`、`pnpm lint`、`pnpm lint:type-aware`、`pnpm dup`、`pnpm test`、`pnpm docs:check`、`pnpm release:check`。
- **L1**：`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` —— CUA 漏关会在 skills/list 立刻报红；必须真挂载 5 角色 + 2 worker。
- **L2**：`node checks/smoke/release.entry.ts --install-only`、`node checks/smoke/lifecycle.entry.ts`。
- **真浏览器**：`node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home` —— 上一轮 0.3.0 的 build-time externals 漏网就是它抓到的，不能省。
- **快照 A/B**：`node --import tsx/esm checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b`。B·headers 随 pin 变是预期真红；按规则用真模型重录 `research-face` 五个角色并更新 `snapshot.json` 的 `recordedAt` / `vendor` / `codeAnchor`，**不许削减判据集或降档**；必要时同轮刷新 C 的 `ui.expected.md`。
- **L4-lite**：需要真模型凭据；上一轮（rc.2）未跑，本轮若未跑要如实写未跑，不算通过。
- **门禁自测**：`node checks/smoke/gates.e2e.ts --gate=pack-deps,align-ledger,pin-agreement`。

## 6. 建议执行顺序

1. 确认本轮人类授权仍有效（用户已直派调研；正式 bump 前先确认）。
2. `git -C vendor/dsh fetch origin --tags`；`git -C vendor/dsh checkout` 到官方 `0.3.0-rc.4` tag；确认 submodule 工作树干净。
3. 先改 pack 的 `cordis.patch.yml`（ui-cua opt-out）+ 所有 pin 常量 / engines / peer 范围 / live docs / 测试硬编码。
4. 更新 `docs/reference/alignment-ledger.json` 的 `_note` 与 `v0.3.0-rc.2` upgrade-guide 条目；逐条重审结论写进毕业 Note（`docs/reference/discipline-matrix.md` §重审触发路径）。
5. 根 `pnpm install` → `bash tools/build/vendor-build.sh --clean` → 更新 tests tsconfig refs → `pnpm build` → `pnpm docs:gen`。
6. 按 §5 跑 L0 → L1 → L2 → client-load → snapshot A/B（重录）→ 必要时 C；记录未跑项。
7. 若发布新版本：同 diff 改根与 pack 版本、`node tools/release/export-dist.ts`、`node tools/record/render-overlay.ts`、`node checks/release/release-check.ts`；写 `notes/implemented/process/<date>-vendor-pin-bump-030rc4.md`（升 pin 毕业 Note = 重审结论正本）。
8. 最终 `git commit` 需显式 `ALLOW_VENDOR_PIN_BUMP=1`（pre-commit 写边界默认拦截 vendor 改动），确认 `vendor/dsh` 工作树零未提交修改。

## 7. 逐源重审与未做边界

- `docs/reference/discipline-matrix.md` §重审触发路径点名的那些 vendor 源（根 `AGENTS.md`、`docs/AGENTS.md`、`docs/testing.md`、`docs/architecture.md`、`scripts/AGENTS.md`、`scripts/doc-budgets.manifest.json`、`scripts/run-gates.ts`、`packages/AGENTS.md`、`packages/README.md`、`.agents/notes` 的 AGENTS、`.agents/skills/**`、`snapshots/AGENTS.md`）在 rc.2→rc.4 **没有变更**（逐路径 `git diff --name-only` 为空）。team/subagent 只有 package.json 版本号/README 的 bump、无 src 变更；`.agents/notes` 新增 2 篇、`docs/subsystems/*` 有更新。另 `scripts/gen-cordis-catalog.ts` / `gen-doc-graphs.ts` / `type-equiv.manifest.json` / `smoke-python-runtime.py` 有少量生成器与冒烟更新（新 API/slot 目录），与本仓落点无关。逐条重读后结论不变，只记复核。
- `docs/reference/alignment-ledger.json` 的 142 条 source 在 rc.4 树上全部存在；必须覆盖集合（AGENTS / skills / docs 顶层 / upgrade-guide 目录 / 根文件）无新增或删除。唯一语义更新是 upgrade-guide 的三篇新指南（见 §1 最后一行）。
- 本轮**未做**：未 checkout/构建/测试 rc.4；未改任何 pin 或源码；未重录 snapshot；未跑 L4-lite。上面的「必须改」来自源码 diff 与静态核验，尚需实施时按 §5 实跑确认（尤其 `pnpm typecheck` 在 rc.4 上的全部诊断）。
- 调研前 `pnpm verify` 为全绿（142 条 source 对账），本文件按「不写 40 位 hex、不写 `dsh-v*` 字面 tag」写成，避免把当前 pin-agreement 门禁弄红；目标是 rc.4 的短 sha `22a53e17f6`、当前 pin 短 sha `3c8592f541`。
