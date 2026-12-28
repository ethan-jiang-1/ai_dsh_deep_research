---
name: bumping-vendor-pin
description: Use when upgrading the vendored DSH pin (vendor/dsh submodule tag/commit) — covering the identity re-pin, clean build, per-source re-review, compatibility matrix, full evidence tiers, and the graduation Note.
---

# 换 vendor pin（升基线）

> **绝对前置（宪章红线）**：
> 1. **人类确定性显性授权**：严禁任何 Agent 主动、顺手或推理性触发本技能；只有当**人类发出确定性、显性化的明确要求**时才可执行。
> 2. **唯一合法手段 = 同步官方上游**：只允许同步官方上游 `https://github.com/deepseek-ai/deepseek-harness.git` 的上游 tag/commit（严禁任何本地修改、自建 commit、fork 分叉、私有补丁或改指非上游源）。
> 3. **受控提交开关**：`pre-commit` 写边界默认拦截一切 `vendor/dsh` 与 `.gitmodules` 暂存改动；仅在确认满足上述两条前置且 `vendor/dsh` 工作树零未提交修改时，最终 `git commit` 才显式带 `ALLOW_VENDOR_PIN_BUMP=1`。

本技能是 **guidance，不是 checklist**：按实际 diff 与风险选择动作，完成判据在各步末。相关：
[guides/dev-loop.md §2 换 vendor pin 路由行](../../../docs/guides/dev-loop.md)（必跑面正本）、
[discipline-matrix §重审触发路径](../../../docs/reference/discipline-matrix.md)（逐源重审清单正本）。
两次实操的教训已固化进本流程；历史轮次见归档
[017rc2](../../../notes/archived/process/2026-09-25-vendor-pin-bump-017rc2.md) /
[020rc2](../../../notes/archived/process/2026-09-30-vendor-pin-bump-020rc2.md)（历史出处，不是现行流程）；流程缺口按"缺什么再加"补进本页。

## 1. 钉身份（四处同 diff）

新 tag/commit 落四处，缺一即漂移：`.gitmodules` 正源（submodule checkout 到新 commit）→
[AGENTS §硬红线](../../../AGENTS.md)（tag @ short-sha 复述）→
`checks/verify/gates/d-vendor.ts`（`vendor-pin` 的 PIN commit 常量，改完跑 `pnpm docs:gen` 刷新 [gates-ledger.generated.md](../../../docs/reference/gates-ledger.generated.md)）→
pack `engines.dsh` 范围（`packages/deep-research-pack/package.json`）。**版本合同只有
`engines.dsh`**：已删除的 `dsh.compatibility.*` 不要再写回（`pack-manifest` 判自造键）。
改完 `pnpm verify`：`vendor-pin` / `pack-bundle-compat` 应绿（并核对 `AGENTS.md` / `package.json` / `d-vendor.ts` 四处版本一致）——`pack-bundle-compat` 会把
根 README、包 README（中英）、contracts/client-ui.md、手册源、生成手册里的人类副本一起点名。

## 2. 干净构建

`bash tools/build/vendor-build.sh --clean`——**--clean 必做，不是可选项**：旧 typert 产物与前端壳
build-time externals 会把新 host 半的改动静默稀释（020rc2 轮实证：浏览器模块表报
"build-time externals drift"，根因 = 陈旧产物）。顺序铁律已固化进脚本注释（host 半补建
先于 tsdown client），不要调整。

## 3. 逐源重审（重审清单的正本在 discipline-matrix.md）

按 [§重审触发路径](../../../docs/reference/discipline-matrix.md) 清单**逐条重读**我们赖以立论的 vendor
源（根/子树 AGENTS、testing、architecture、notes 约定、skills 约定……），三态结论有变的
更新 `docs/reference/discipline-matrix.md` 对应行。外部材料登记同步对账：钉版语料/参考仓若自钉旧 DSH 版本，
其结论标记"待复核"（[reference/external.md](../../../docs/reference/external.md) 的钉版纪律）。

**破坏面清单（升 pin 的交付物，不是可选项）**：新版本可能让本包的既有写法失效，而 L0 只证结构。
逐条判定并写进毕业 Note：

- `engines.dsh` 必须覆盖新 tag（`pack-bundle-compat` 会红；上界 = 当前 pin 意味着每次升 pin 都必须同 diff 放宽）；
- 上游新增 `vendor/dsh/docs/upgrade-guide/v*` 版本目录必须逐篇审阅并登记进 `docs/reference/alignment-ledger.json`（随本技能人工核对，Wave 1 已将 `align-ledger` 从日常 L0 移至升 pin 流程）；
- 被本包 `replace` 的 base 行（`web` / `llm-deepseek` / `session-query-sqlite` / `locale` /
  `agent-preset-registry` / 两个 UI 行）若新增 config 键，必须同 diff 重述——
  `tests/pack/contract/package-contract.spec.ts` 的「replace 行不得丢键」会红；
- client build-time externals / 模块表变化：跑 `client-load.entry`（020rc2 的漏网就是只跑 L0/L1）；
- 被删除/改名的 vendor API 或 package：`discipline-matrix.md` 三态结论与 `row-deps` 会现形。
- 上游补偿退出契约：`pnpm test:vendor`（`bundle-composition.vendor.spec.ts` ④）会复核 `shortcuts`（`session.new` 接管）、`ui-conversation`（Hero 槽位补丁）与 `session-projection-cache`（冷会话补偿）的前置是否仍在；一旦上游提供官方 API 并导致该例报红，即删包内补偿并迁回上游原语。

## 4. 全档证据（漏一档 = 有实证的漏网形态）

按路由行：**L0 + L1 + L2 + client-load.entry + L4-lite**。client-load.entry 不是可选——
020rc2 轮的漏网直接原因 = 必跑面不含它（build-time externals 漂移只有浏览器模块表能抓）。
L4-lite 需凭据（真模型档）；未跑项如实分列，不算通过。

## 5. run 通道与镜像

`tools/channel/boot-run.sh` 漂移检测会红（**预期态**——agent-team-profile 层版本随兼容矩阵变了）：
按其处方删旧 profile 重建，别手改镜像。

## 5-bis. 证据层（升 pin 必红，不许降档凑绿）

`snapshots/` 场景证据随模型可见输入漂移：升 pin 后 `snapshot-replay` 的 **B·headers 面必红**
（组装请求头随新 vendor 变），这是**预期真红**，不是噪声。处置 = 真模型重录 `research-face`
整组 + 同步 `snapshot.json` 的场景身份（recordedAt / 钉版）；**不许**为凑绿削减判据集或降档——
判据集由消费者固定不可削减（BUG-018 教训）。判定日期与 recordedAt 是两件事。
见 [snapshots/README](../../../snapshots/README.md)、[guides/dev-loop.md §2](../../../docs/guides/dev-loop.md)。

## 6. 毕业

升 pin 毕业 Note（`notes/implemented/`）= 重审结论的正本：四处身份落点、逐源重审结论、
全档证据实跑清单、环境状态（profile 重建等）。按实际授权与验收范围收尾。

## 已知边界

- 构建产物 gitignored（vendor-clean 不受影响），但根 node_modules 全 workspace 重解析
  （锁条目千级）——install 时长预期要给够。
- `--clean` 会清 vendored cordis 全家（vendor/cordis、cosmokit、schemastery）——重装走
  workspace 解析，不需要手工补救。
- **017 轮的 vendor 根构建待查**：`pnpm run build` 的 `tsc -b tsconfig.host.json` 缺根包
  `lib/types`；本仓启动走 tsx 源码，vendor 产物由 `tools/build/vendor-build.sh` 产出。再遇 vendor
  根构建红时按 [归档 017](../../../notes/archived/process/2026-09-25-vendor-pin-bump-017rc2.md) 的待查项复查。
- **双层安装类型可命名性偏差（020 轮登记，未立项）**：root workspace 与 vendor 内部安装并存，
  聚合 client typecheck 的 tests 夹具 TS2883；`tools/build/vendor-build.sh` ④ 步金丝雀守门容忍。
  根治 = 合并单层安装（动作大）；触发 = 下次升 pin 或 vendor-build 痛点再现（见
  `_backlog/triggers.md`）。
