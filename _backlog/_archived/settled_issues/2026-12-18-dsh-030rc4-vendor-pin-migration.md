---
status: 已结
opened: 2026-12-18
---

# 推敲：vendor/dsh 升 0.3.0-rc.4 — deep-research-pack 迁移适配

> 立卡：2026-12-18 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [2026-12-18-vendor-pin-bump-030rc4.md](../../../notes/implemented/process/2026-12-18-vendor-pin-bump-030rc4.md)（交付同变更落毕业 Note 并归档本卡）
> 研究：[dsh-vendor-030rc4-upgrade](../research/dsh-vendor-030rc4-upgrade/README.md)

**问题与期望结果：** `vendor/dsh` 从 `0.3.0-rc.2` 升到 `0.3.0-rc.4`（官方 tag，用户 2026-12-18 显性授权；
短 sha `22a53e17f6`）。期望本包在 rc.4 上仍能安装、挂载，
CUA 不因新默认值进入研究角色的模型面，全档证据与毕业 Note 落齐。

**当前情况（详见研究正文）：**

- rc.2 → rc.4 共 102 commits / 725 files。**唯一确定的运行时适配 = 关闭默认开启的 CUA**：rc.4 的
  `ui-cua.enabled` 默认 `true`（`packages/computer-use/cua/src/index.ts:637`），web-app 的 `cua.patch.yml`
  会插入 `ui-cua`，而本包 `cordis.patch.yml` 无覆盖。`offerSkill` 默认 `true`、`agentPreset` 默认
  `ptc`：5 preset + 2 worker 都不是 ptc → 会各得 `cua_run_code` + CUA prompt 段 + `computer-use` skill，
  `preset.e2e` 的 skills/list 与 snapshot B 会红。修法：pack `cordis.patch.yml` 加
  `- id: ui-cua` / `config: enabled: false`（不是 `disabled: true`）。
- 加这条 override 后，`tests/vendor/bundle-composition.vendor.spec.ts` 的 `composeLayers()` 必须补
  web-app `cua.patch.yml`（否则 `- id: ui-cua` 落空、零跳过断言红）；`tools/record/research.overlay.yml`
  要 `render-overlay` 重渲染。`tsconfig.tests.json:274` 的旧 `cua-animations` 路径要改指
  `tsconfig.host.json`，`tsconfig.tests.client.json:35` 旁补 `cua-animations/tsconfig.client.json`。
- 其余为机械更新：`PIN` / `VENDOR_TAG`、`AGENTS.md`、`engines.dsh` + 38 条 peer 范围
  （`>=0.3.0-rc.4 <0.4.0-0`）、人类副本（根/pack README、client-ui 合同、`_dist/安装手册.md`）、
  4 个测试硬编码、`pnpm-lock.yaml`、snapshot 的 `vendor`/`recordedAt`（真模型重录）、`docs:gen` 生成物。
- 复核后不改：`user-questions` blocking timeout（opt-in）、内置 `chat` preset、`working-directory-context.required`、
  `tool-registry-native.allow`、`tool-bash` 的 schema（模型面未变）、`ui-tool` terminal card。
- 对齐台账：142 条 source 在 rc.4 全部存在；无新增 AGENTS/技能/顶层 docs。三篇新 upgrade guide 在
  `docs/upgrade-guide/v0.3.0-rc.2/` 下（`chat-tools` / `computer-use-skill` / `cua-default-enabled`），
  改现有目录条目的 `owns`，按实际补 adapted/na 与 reReviewOn。

**未决问题：** 无阻塞项。

**下一步：** 已按本卡方案实施并交付（见毕业 Note）；本卡与研究题已归档。

## 已知与未决

- **历史 ADR 与否决边界核对：** 合同页 = [docs/contracts/release.md](../../../docs/contracts/release.md)、
  [docs/contracts/client-ui.md](../../../docs/contracts/client-ui.md)、[docs/reference/discipline-matrix.md](../../../docs/reference/discipline-matrix.md)
  （§重审触发路径）、[docs/reference/alignment-ledger.json](../../../docs/reference/alignment-ledger.json)；
  `notes/rejected/` 无与升 pin 冲突的否决（唯一相关条目是 browser-use 采纳，无关）；上一轮
  [2026-12-15 升 pin Note](../../../notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md) 是历史流程与理由，
  本轮新 Note 接替其「现行」身份；研究见 [dsh-vendor-030rc4-upgrade](../research/dsh-vendor-030rc4-upgrade/README.md)。

## 方案与取舍

1. **换 pin（用户显性授权）**：只走官方上游 tag `0.3.0-rc.4` → submodule 指 `22a53e17f6...`；
   `checks/verify/gates/d-vendor.ts` 的 `PIN`、`checks/verify/context.ts` 的 `VENDOR_TAG`、`AGENTS.md`
   两处 pin 复述同 diff 改；`pnpm docs:gen` 刷生成物。
2. **CUA 旧行为**：`packages/deep-research-pack/cordis.patch.yml` 增 `- id: ui-cua` + `config.enabled: false`；
   `tests/vendor/bundle-composition.vendor.spec.ts` 的 layer list 补 web-app `cua.patch.yml`，并加一条 guard 钉死
   pack 的 `ui-cua.enabled === false`；重渲染 `tools/record/research.overlay.yml`。
3. **版本/声明**：`engines.dsh` 与 38 处 peer 同串改 `>=0.3.0-rc.4 <0.4.0-0`；人类副本同步。
4. **类型面**：tests tsconfig 的 `cua-animations` project refs 按 rc.4 root tsconfig 改（host + client）。
5. **测试/文档**：4 个硬编码范围测试、`snapshot.json` 的身份、`docs/reference/alignment-ledger.json` 的 `_note`
   与 upgrade-guide `owns` 同 diff 更新；按 `bumping-vendor-pin` 重审清单逐条重读并把结论写进毕业 Note。
6. **证据**：`bash tools/build/vendor-build.sh --clean` → `pnpm install`/`pnpm build` → L0（verify/typecheck/lint/dup/test）
   → L1 `preset.e2e` → L2 `release.entry --install-only` / `lifecycle.entry` → `client-load.entry` →
   `snapshot-replay --layers a,b`（B 漂移按规则真模型重录，不削层）→ L4-lite（如实记未跑）。
7. **收口**：毕业 Note `notes/implemented/process/2026-12-18-vendor-pin-bump-030rc4.md`；issue `已结` + 归档、
   research `已定性` + 归档（或按消费者离开处置）；版本 bump 与 `_dist` 导出；commit + annotated tag + push。

**输掉的方案：** ① 用 `disabled: true` 关 ui-cua——会连插件与设置入口一起移除，偏离 rc.2 的「插件在、开关默认关」→ 用官方
`enabled: false`；② 只关 `offerSkill` 或只排除 `computer-use` skill——`cua_run_code` 工具与 prompt 段仍漏 → 拒；
③ 不重录 snapshot 只改 `vendor` 字段——判据集/模型可见面会漂 → 拒。

## 判据形状（引入/修改判据时必填；否则写「不适用」）

- 权威事实：pack `package.json` 的 `engines.dsh`（单串范围）、`checks/verify/gates/d-vendor.ts` PIN + `context.ts` VENDOR_TAG、
  `docs/reference/alignment-ledger.json`。
- 读取方：`pnpm verify` 全部门禁、`pnpm test` 的 vendor/contract 面、`preset.e2e` 的 skills/list 严格对账、snapshot B。
- 坏输入：engine 不覆盖 vendor tag → `pack-bundle-compat` 红；peer 与 engines 不同串 → `pack-deps` 红；PIN/tag 漂移 → `vendor-pin`/`pin-agreement` 红；
  CUA 漏关 → `preset.e2e` skills/list 多 `computer-use`；`ui-cua` 落空 → bundle-composition 零跳过红。
- 旧形态：不保留 rc.2 兼容分支（本包按新范围工作）；历史 Note/归档不回写。
- 反证：`bundle-composition.vendor.spec.ts` 的零跳过 + 新 `ui-cua.enabled` guard；`preset.e2e` 的 skills 隔离；gate 注入矩阵既有。

## 验收标准

1. `vendor/dsh` = 官方 `0.3.0-rc.4`（短 sha `22a53e17f6`），工作树零改动；`vendor-pin` / `vendor-clean` / `pin-agreement` 绿。
2. `engines.dsh` 与全部 `@deepseek-ai/dsh-*` peer = `>=0.3.0-rc.4 <0.4.0-0`，人类副本与 lockfile 同步；4 个范围测试同步。
3. `cordis.patch.yml` 含 `ui-cua.enabled: false`；`bundle-composition` 加载 web-app `cua.patch.yml` 且零跳过；有 guard 咬住；
   `research.overlay.yml` 新鲜。
4. `tsconfig.tests{,.client}.json` 的 cua-animations refs 已按 rc.4 修；`pnpm typecheck` 绿。
5. `bash tools/build/vendor-build.sh --clean` 与 `pnpm build` exit 0；`pnpm verify` / `pnpm test` / `pnpm lint` / `pnpm lint:type-aware` / `pnpm dup` 绿；
   `pnpm docs:gen` / `docs:check` 新鲜。
6. L1 `preset.e2e`（`DSH_SMOKE_REAL=1`）全绿，skills/list 无 `computer-use`；L2 `release.entry --install-only`、`lifecycle.entry` 全绿；
   `client-load.entry --seed tests/fixtures/client-load-home` 全绿。
7. `snapshot-replay --read-only --layers a,b` 结果如实记录；B 漂移按规则真模型重录 5 角色并更新 snapshot 身份；L4-lite 未跑如实说明。
8. 毕业 Note 写就（逐源重审、破坏面、证据、未跑项）；issue 归档、research 结论/归档、ledger 更新同变更。
9. 版本 bump（root/pack 同版）→ `node tools/release/export-dist.ts` / `render-overlay.ts` / `release:check` 通过；
   commit 带 `ALLOW_VENDOR_PIN_BUMP=1`，annotated tag 指向该 commit，push 到 origin。

## 关闭条件

- 验收标准 1–9 逐项有实测证据或如实标注未跑；毕业 Note 与归档同变更；业务验收归用户，技术证据归 agent。
