---
status: 已结
opened: 2026-12-15
---

# 推敲：vendor/dsh 升 0.3.0-rc.2 — deep-research-pack 迁移适配

> 立卡：2026-12-15 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-15-vendor-pin-bump-030rc2.md](../../../notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md)（交付同变更落毕业 Note 并归档本卡）
> 研究：[dsh-vendor-030-migration](../research/dsh-vendor-030-migration/README.md)

**问题与期望结果：** `vendor/dsh` 从 `0.2.2-rc.5` 轮（旧 pin commit `"9c2670d3bc"`）升到 `dsh-v0.3.0-rc.2`（commit `3c8592f541`）。
本包（`engines.dsh: ">=0.2.2-rc.5 <=0.2.2"`）会被 0.3.0 启动预检判不兼容而**整包禁用**；另有 0.3.0 删掉的 Host 投影读面与迁移的设置页槽位。
期望：本包在 `dsh-v0.3.0-rc.2` 上**能安装、能挂载、驾驶舱与冷会话标题/广播不退化**，证据落在全档实跑。

**当前情况（研究已证，详见研究正文 §3–§7）：**

- **P0 引擎面**：0.3.0 预检只看 `engines.dsh`（`plugin-compatibility.ts` `unmetRequirements`）→ 本包范围不含 0.3.0 即被 `disabling profile plugin row`；30+ `@deepseek-ai/dsh-*` peer 必须与 `engines.dsh` 同串（`pack-deps` `peerRangeIssues`，既有契约）；Node 门槛 `^24.22.3 || >=26.13.1`；React 19.3 声明（`react`/`react-dom` `^19.3.1`、`@types/react` `~19.3`）。
- **P1 真破坏（静默降级）**：`src/index.ts:146/190/208/246/272` 的 `sessionProjectionCache.cachedSnapshot(header)` 与 `coldSnapshot(meta, inherited, events)` 在 0.3.0 **已删**（缓存只剩 `checkpointRowsFor(data)` / `checkpointRowsForHeader(header, options)` / `write(session)`，`session-projection-cache/src/index.ts:169,189,214`）。0.3.0 官方替代（`docs/upgrade-guide/v0.2.3-alpha.4/session-state-map/guide.md` 第 4/5 步）：零 I/O 读 = `ctx.sessionProjections.getProjectionsFromCache(header, keys?, { acceptLowerFormatVersion? })`（`session-projection/src/index.ts:649`）；冷读 = `ctx.sessionData.open(id, { mode: 'read' })` + `sessionProjections.getProjections(data)`。不改 = 冷会话对账每会话 `warnHost` 后跳过，BUG-514 补写标题 + `api-session/added` 整段失效。
- **P1′ 被删 API（研究 v1 漏报，本轮补齐）**：0.3.0 删了 `@deepseek-ai/dsh-client-ui-primitives` 的 `rankByName` 与 `popupSelect` spec 的 `searchMode`（`docs/upgrade-guide/v0.2.2-rc.2/shared-search-filter/guide.md`）。本仓命中：`src/client/start-and-chrome/research-commands.ts:16,187`（`rankByName`）、`:201,247,279`（`searchMode`）；测试 `tests/cockpit/shared/research-bugs-657-679.spec.ts:800,831`。替代 = `TextSearchIndex`（`@deepseek-ai/dsh-util-text-search`）+ 删 `searchMode`。
- **P2 设置遮蔽落空**：0.3.0 把 `developer-tools` 行从 `settings.general.item` 迁到 `settings.general.group.display.item`（`ui-settings-general/src/client/index.ts:89,153`）；本包 `preset-surface.ts:148-153` 的 `priority:-1` 遮蔽不再命中，开发者开关重现。`settings.action`/`open-document` 仍有效。
- **P2 组合/预设**：本包 `cordis.patch.yml` 禁用行 30+ 个 ID 在 0.3.0 全在；两个已删包的禁用行（`ui-settings-plugins`、`ui-settings-plugin-inventory`）在 0.3.0 会得到 `patch: entry … not found` warn；0.3.0 shipped presets 由 4 变 5（+`chat`；`cordis` 由 order 4 变 5）→ 本包 `lead` preset `order: 5` 与 cordis 撞档。
- **测试/门禁红面**：`tests/vendor/bundle-composition.vendor.spec.ts:268-269` 断言 0.2.2 的 `cachedSnapshot(`/`coldSnapshot(`（上游补偿退出契约）；`host-projection-plugin.spec.ts:37`、`method-library-tool-hmr.spec.ts:38`、`loader-composition.vendor.spec.ts:97` 用 0.3.0 已删的 `registry.restore(...)`；`host-session-titles.spec.ts` 多处 `sessionProjectionCache` 替身；`checks/verify/gates/d-vendor.ts:20` 的 `PIN` 与 `checks/verify/context.ts:54` 的 `VENDOR_TAG`；`docs/reference/alignment-ledger.json` 有 9 个 0.2.2-rc.5→0.3.0-rc.2 之间的 upgrade-guide 版本目录未登记（`align-ledger` 会红）。
- **复核过、零改动的面（误报清单）**：`@deepseek-ai/dsh-session` 全是 type import（`SessionId` 从 `/types` 仍在）；`ctx.tools.register/guard`、`tools/post-execute`、`systemPrompt.context/variable`、`sessionTitle.get/rename`、`sessionController.rename`、`sessionQuery.observeSession/listSessions`、`agentTeams.isEnabled/setEnabled`、`agentPresets` 全同签名；`dsh.client.inject` 14 个包 0.3.0 全在；`styles.ts` DOM 锚点仍在；9 个重述 config 行 schema 未变；`session.snapshotEvents()` 仍可用但 0.3.0 标 `@deprecated`（欠债，不在本卡改）。

**未决问题：** 无阻塞项。产品取舍已按本卡拍定：新范围 `>=0.3.0-rc.2 <0.4.0-0`；`apply_patch` 默认跟随 `edit`（接受，不显式关）；`INVALID_TOOL_ARGUMENTS` 不进本卡 `retryableCodes`（另议）；预设 order 重排（`lead` 6 / `scout` 7 / `analyst` 8 / `critic` 9 / `method-editor` 10 / worker 20、21 不动）。

**下一步：** 按本卡「方案与取舍 + 验收标准」实施；`set up goal` 自动推进；完成写毕业 Note 并归档本卡。

## 已知与未决

- **历史 ADR 与否决边界核对：** 合同页 = [docs/contracts/release.md](../../../docs/contracts/release.md)（版本合同只有 `engines.dsh`）、[docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)（client 面构成）、[docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)（§重审触发路径）、[docs/reference/alignment-ledger.json](../../../docs/reference/alignment-ledger.json)；`notes/rejected/` 无与升 pin 冲突的否决；活跃 `notes/implemented/process/2026-12-06-vendor-pin-bump-022rc5.md` 是上一轮 pin 流程（本卡的毕业 Note 将取代其「现行」身份，不重写其正文）。
- **研究 v1 的漏报**：`rankByName`/`searchMode` 由本轮补充挖掘发现（v1 只扫手册自检 pattern，未扫 `ui-primitives` 导出面）——已补进研究正文并纳入本卡验收。

## 方案与取舍

1. **换 pin（human 显性授权已给）**：`git -C vendor/dsh checkout dsh-v0.3.0-rc.2`（submodule 指新 commit；只走上游官方 tag）；四处身份同 diff：`.gitmodules` checkout、[AGENTS.md](../../../AGENTS.md) 复述、`checks/verify/gates/d-vendor.ts` 的 `PIN` + 注释标签、`checks/verify/context.ts` 的 `VENDOR_TAG`；`docs/reference/*.generated.md` 由 `pnpm docs:gen` 刷新。**取 `dsh-v0.3.0-rc.2` tag 而非 master。**
2. **版本/声明面**：`packages/deep-research-pack/package.json` 的 `engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer 同串改 `>=0.3.0-rc.2 <0.4.0-0`；`engines.node` 改 `^24.22.3 || >=26.13.1`（pack 与根两处）；`react`/`react-dom` 改 `^19.3.1`（pack peer + 根 dev），根 `@types/react` `~19.3`；新增 peer `@deepseek-ai/dsh-util-text-search`（client 源码将 import 它 → `pack-deps` 正向要求）；人类副本（README ×2、根 README、`docs/contracts/client-ui.md`、`_dist/安装手册.md`、`tools/release/product-manual.md` 的 `{{dshEngine}}` 模板只查占位）同步。
3. **P1 重写 `reconcileColdSessions`**：`cachedSnapshot(header)` → `sessionProjections.getProjectionsFromCache(header, undefined, {})`（先当前格式，`undefined` 即全键；等价 0.2.2 默认 keys 行为——实现时以 0.3.0 类型为准）；`coldSnapshot(meta, inherited, events)` → `sessionData.open(header.id, { mode: 'read' })` → `sessionProjections.getProjections(data)`，`finally { data.close() }`；注入依赖 `ctx.inject(['sessionQuery','sessionProjectionCache','sessionController'], …)` 改为 `['sessionQuery','sessionProjections','sessionData','sessionController']`（`sessionProjectionCache` 不再被 Host 半读）；`ProjectionSnapshotLike` 收窄为 `{ asOfSeq, values }` 以兼容 `ProjectionSnapshot` 新 `meta`/`error?` 字段；BUG-514 的三条 fallback 路径（safe event prefix 重折 / raw fallback / 继续跳过）语义逐条保留并测试。
4. **P1′ 搜索面**：`research-commands.ts` 删 `rankByName` 导入与 `searchMode` 字段，非空查询分支改 `new TextSearchIndex(localized, item => ({ fuzzy: [item.name, item.label] })).search(query)`（`label/name` 缺失按指南给 `substring: [item.description]` 可选，按行为断言定）；测试替身 `research-bugs-657-679.spec.ts` 的 `rankByName` 同样迁走。
5. **P2 设置/组合/预设**：`preset-surface.ts` 的 `developer-tools` 遮蔽目标槽改 `settings.general.group.display.item`（keys.ts 新增 `SETTINGS_GENERAL_DISPLAY_ITEM_SLOT`，`keys.ts` 是 keyed 字面量唯一正本）；`cordis.patch.yml` 删 `ui-settings-plugins`/`ui-settings-plugin-inventory` 两行死禁用；预设 order 重排（见上未决）；`ui-chat`/`llm-deepseek`/`web`/`permission` 等重述行保持不动（schema 未变）。
6. **测试/门禁面**：按「验收标准」逐条改；`bundle-composition.vendor.spec.ts` ④ 改断言 0.3.0 契约（`getProjectionsFromCache(` / `checkpointRowsFor(` / `sessionData`），`host-projection-plugin`/`method-library-tool-hmr`/`loader-composition` 的注册探测改 `sessionData`/`sessionProjections` 现 API（`registry.restore` 0.3.0 无）；`host-session-titles.spec.ts` 替身改新方法。
7. **台账/文档面**：`docs/reference/alignment-ledger.json` 增 9 条 upgrade-guide 版本目录（verdict 依本仓实际：`adapted` + 落点，或 `na` + `reReviewOn`）；`docs/reference/discipline-matrix.md` §重审触发路径照 §3 逐源重审后改结论行（有变才改）；README/contracts 的 0.2.2 字面随 pin 同步；升级 Note 写进 `notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md`（骨架见 notes/README）。
8. **验证 L0–L2/浏览器**：`pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm lint:type-aware`、`pnpm build`、`bash tools/build/vendor-build.sh --clean`、`node tools/record/render-overlay.ts`、L1 `preset.e2e`（`DSH_SMOKE_REAL=1`）、L2 `release.entry --install-only`、`lifecycle.entry`、`client-load.entry --seed …`（真 Chromium）、`snapshot-replay --read-only --layers a,b`（预期 B 面真红：处置 = 真模型重录 scenario 或按 docture 分流；无凭据时如实记未跑）；`docs:gen` 刷新生成物。L4-lite 需 `DEEPSEEK_API_KEY`：实际看 `runtime/harness-home/.credentials.yaml` 是否在场；不在场则记「未跑」不冒充通过。

**输掉的方案**：① 把 `engines.dsh` 放宽到 `>=0.2.2-rc.5 <0.4.0-0` 试图同时兼容两代——0.3.0 适配后的代码在 0.2.2 上跑不了（`getProjectionsFromCache`/`TextSearchIndex` 在 0.2.2 不存在），不诚实地声称兼容 → 拒。② 给 `apply_patch` 显式 `applyPatch: false` 保旧模型面——多一个工具不破坏本仓方法论，接受默认（更省 diff 也更贴上游）→ 拒。③ 把 `INVALID_TOOL_ARGUMENTS` 并入 `retryableCodes`——改变 BUG-022 缓解的闭集行为，无实证需求，另议 → 拒。④ 用 `allow-version` 豁免代替改 `engines.dsh`——豁免是精确对且每次运行时升级都失效，且包内 API 真依赖 0.3.0 新面 → 拒。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：`packages/deep-research-pack/package.json` 的 `engines.dsh`（单串范围，`pack-bundle-compat` 对 vendor tag 判覆盖、`pack-deps` 判 peer 同串）；`docs/reference/alignment-ledger.json`（`align-ledger` 判源存在性 + na 活性）；`checks/verify/gates/d-vendor.ts` PIN + `context.ts` VENDOR_TAG（`vendor-pin`/`pin-agreement`）。
- 读取方：`checks/verify/verify.ts`（全部门禁）、`pnpm test` 的 vendor/contract 面、`client-load.entry`（真浏览器断言锚点与遮蔽效果）。
- 坏输入：`engines.dsh` 缺/不含 vendor tag → `pack-bundle-compat` 红；peer 与 engines 不同串 → `pack-deps` 红；PIN/tag 漂移 → `vendor-pin`/`pin-agreement` 红；ledger 缺源 → `align-ledger` 红；na 无 `liveness`/`reReviewOn` → 红。
- 旧形态：本卡**不保留** 0.2.2 兼容分支；升级后旧 `0.2.2` 用户需回退本包版本（release Note 说明）；`ProjectionSnapshotLike` 与 `sessionProjectionCache` 替身旧面由测试同 diff 改走新 API（旧替身删除）。
- 反证：`gates.e2e --gate=pack-deps|align-ledger`（既有矩阵）；`bundle-composition.vendor.spec.ts` ④ 改为 0.3.0 契约后仍能咬住（注入回到旧断言/删行 → 红，实施时留红证）；`host-session-titles.spec.ts` 的 fallback 链（safe event prefix 抛错 → 继续下一个会话）为行为负例。

## 验收标准

1. `vendor/dsh` = `dsh-v0.3.0-rc.2`（commit `3c8592f541`，以 `git -C vendor/dsh rev-parse dsh-v0.3.0-rc.2` 为准），工作树零改动；`vendor-pin`、`vendor-clean`、`pin-agreement` 绿；四处身份与人类副本一致。
2. `packages/deep-research-pack/package.json`：`engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer = `>=0.3.0-rc.2 <0.4.0-0`；`engines.node` = `^24.22.3 || >=26.13.1`；`react`/`react-dom` `^19.3.1`；根 `package.json` 与人类副本同步。
3. `src/index.ts` 的 `reconcileColdSessions` 走 0.3.0 投影/会话数据 API（无 `cachedSnapshot`/`coldSnapshot` 调用）；`host-session-titles` 等对应测试全绿且覆盖三条 fallback 路径。
4. `src/client/start-and-chrome/research-commands.ts` 无 `rankByName`/`searchMode`；非空查询按 `TextSearchIndex` 行为有测试（含 `/研究` 等非 ASCII 命中）；`research-bugs-657-679` 测试同步。
5. `preset-surface.ts` 的 `developer-tools` 遮蔽目标 = `settings.general.group.display.item`（`keys.ts` 有常量），`settings.action`/`open-document` 保持；`cordis.patch.yml` 无已删包死行；预设 order 无撞档。
6. `pnpm verify` 全绿（含 `align-ledger` 9 条新 upgrade-guide 已登记）；`pnpm test` 全绿；`pnpm typecheck` 绿；`pnpm lint` 绿。
7. `bash tools/build/vendor-build.sh --clean` exit 0；`pnpm build` exit 0；`node tools/record/render-overlay.ts` 产物新鲜（`overlay-fresh`）。
8. L1 `preset.e2e`（`DSH_SMOKE_REAL=1`）全绿；L2 `release.entry --install-only` ALL PASS；`client-load.entry --seed tests/fixtures/client-load-home` 全绿（含页面无 `pageerror`）；`snapshot-replay --read-only --layers a,b` 结果如实记录（B 层红时按面处置并留证）。
9. 毕业 Note `notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md` 写就（逐源重审结论、破坏面、实际跑过的证据与未跑项分列）；本卡归档 + 研究题转 `已定性`（若结论成立）；研究题与卡互相链接。
10. 提交（`ALLOW_VENDOR_PIN_BUMP=1` 仅随换 pin 的最终 commit；`git status` 暂存集与改动一致），未提交运行区/凭据。

## 关闭条件

- 验收标准 1–10 逐项有实测证据（L0/L1/L2/浏览器分列；未跑项写明原因，不冒充通过）；毕业 Note 与归档同变更；研究题结论写进 `> 结论：`。技术证据归 agent，业务验收归用户（最终用户确认由交付报告承载）。
