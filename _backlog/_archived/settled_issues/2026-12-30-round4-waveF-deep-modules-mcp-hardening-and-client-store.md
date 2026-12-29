---
status: 已结
opened: 2026-12-30
---

# 推敲：Round 4 Wave F — 真 6 大深模块、MCP 安全与事件化、`mountCockpitBench` 与 Host 独占 Zod

> 立卡：2026-12-30 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [Wave F Agent Note](../../../notes/implemented/architecture/2026-12-30-round4-waveF-deep-modules-mcp-hardening-and-client-store.md)（业务验收 owner：用户；技术证据：本卡验收命令与 Fresh-Context 双轴审查）
> 来源：承接 [what-and-eval-not-how-round4](../research/what-and-eval-not-how-round4/README.md) 与 [Pass-2 四路红队核验与可执行蓝图](../research/what-and-eval-not-how-round4/2026-12-30-red-team-verification-and-deep-blueprint.md)（§1 暗雷 1/2/3/7 与 §3 真 6 大深模块）。

**问题与期望结果：** 当前 `mcp/src/bootstrap.ts:108` 存在含空格路径穿越绕过，`mcp/` 热路径存在 1 秒同步全盘扫描与无上限读盘；`lib/run/` 存在 3 个 `export *` 假 barrel 与 DOM `draftInProgress` 泄漏，`method-library/` 仍挂 46 个 `useRef`；客户端测试 55.8% 穿透 `.tsx`；`src/` 中仅 `method-library-commands.ts` 用了 Zod，其余仍以正则解析 `protocol`/`verdicts`/`credentials`；`type-escape-ledger` 漏拦 `unknown → NamedInterface` 单 `as`。本波消除这些结构隐患并收敛为 6 个真深模块。
**当前情况：** `HEAD eb66fdcd`；已实测 `lib/client.js` 为 `1,902 KB`（严禁引入 Zod/yaml），`tsdown@0.22.2` 支持 `nodeProtocol: true`，`src/client/index.ts` 由 `export-shape.spec.ts` 锁死只导 `{ inject, apply }`。
**未决问题：** Wave E 收口后再入场规划详细切片。
**下一步：** Wave E 归档后由 Planner 基于最新 `HEAD` 制定 Wave F 精确执行切片。

## 已知与未决

- **历史 ADR 与否决边界核对：** 核对 `docs/contracts/client-ui.md`、`docs/contracts/data-model.md`、`docs/contracts/release.md` 与 `docs/contracts/review-standards.md`；严格遵守暗雷 1（Zod 仅限 Host 独占 `protocol-schema.ts`、`verdicts-schema.ts`）、暗雷 2（`yaml@2.9.1` 仅作 `devDependencies` 且 `tsdown` host 加 `nodeProtocol: true`）、暗雷 3（先在 `readiness.json` 增绑 `reviewSha256` 再优化读路径）、暗雷 7（不扩 `src/client/index.ts`）。

## 方案与取舍

1. **MCP 安全与热路径加固**：修复 `mcp/src/bootstrap.ts:108` `/\s(\S+)$/` 空格路径穿越；消除 `service.ts:576`、`sdk-runner.ts:313` 1 秒同步全盘扫描改为事件唤醒；对 `artifacts.ts:493,516` 增加读取字节封顶；合并 `mcp/src/credential-status.ts` 至 `pack/src/doctor/`。
2. **真 6 大深模块与客户端收敛**：按 Pass-2 §3 重构 `guards/`、`lib/review/`、`lib/run/`（删 3 假 barrel，迁出 `draftInProgress`）、`fetch-fallback/`+`doctor/`、`mcp/src/jobs/`、`mcp/src/bundle/`+`runtime/`（`domain.ts` `1,180L → <350L`）；建 `mountCockpitBench` W1 seam 并将客户端 `.tsx` 迁入 `src/client/<domain>/internal/`（Gate #45 自动锁死）；消除 `method-library/` 46 `useRef` 建 Layer-0 `MethodLibraryStore`；移除 `useGraphFeed` 5s 轮询并修 `useEvidencePreview` 缓存/`AbortSignal`。
3. **Schema 单源与类型防线**：`protocol-schema.ts` / `verdicts-schema.ts`（Host 独占）迁 Zod，`credentials-parse` 迁 `yaml@2.9.1` + `nodeProtocol: true`（`attachDebugInfo: 'none'` 提至 `shared`）；`readiness.json` 增绑可选 `reviewSha256` 防 `BUG-1254` 裂脑；退役 30 条非 seam `src/` 逃逸豁免并封口 `unknown → NamedInterface` 单 `as` 盲区。

## 判据形状

- **权威事实：** `readiness.json` 可选 `reviewSha256`（绑定 `review.md` 原始字节）、Host 独占 Zod Schema、Layer-0 `MethodLibraryStore`、`src/client/<domain>/internal/` 物理入口边界。
- **读取方：** `mcp/`、`guards/`、`lib/review/`、`mountCockpitBench`、`pack-deps`、`module-entrypoint-graph`、`type-escape-ledger`。
- **坏输入：** 含空格 `../evil dir/file.txt` tarball 路径 → 拒收；`reviewSha256` 失配或缺失 → 回退冻结散文校验或拒收；超上限文件读盘 → 截断/拒绝；`lib/client.js` 或 `.d.ts` 出现 `zod`/`yaml` → 红；`unknown → NamedInterface` 单 `as` → 豁免基线拦红。
- **旧形态：** 删 `mcp/src/credential-status.ts` 克隆与 3 个 `export *` 假 barrel；冻结 220L `legacy-prose-verdict` 仅供提交期与无 `reviewSha256` 历史包兼容。
- **反证：** 空格路径穿越负控、事件唤醒/读取封顶单测、`reviewSha256` 裂脑负控、W1 `mountCockpitBench` 接线回归与 `pack.e2e` / `export-shape.spec.ts` 打包验证。

## 验收标准

- [x] `mcp/src/bootstrap.ts:108` 含空格路径穿越漏洞修复并附负控测试；`mcp/` 1 秒同步全盘扫描与无上限读盘消除，重复 `credential-status` 收敛（`8fb1e8ab`、`09ffd4fa`、`03476c83` 改为 tar allowlist 与 `BUG-977`/`BUG-978` 修复）。
- [x] 6 大深模块完成收敛，删除 3 个假 barrel、`draftInProgress` 迁回 client、`domain.ts` **250L**（`48d6b4d8`–`780553b4`、`09ffd4fa`、`ad95a6f0`、`b21d5555`）。
- [x] `mountCockpitBench` W1 seam 与 `cockpit-w1-seam.spec.ts` 落地（存量 ~32–35 份旧组件单测批量迁入延后为渐进跟进，如实登记于 Note）；客户端 **51/52 `.tsx`** 移入 `src/client/<domain>/internal/` 过 Gate #45；`MethodLibraryStore` 落地替换 `useRef` 泥潭（`46 → 1`）；`useGraphFeed` 5s 轮询与 `useEvidencePreview` 缺陷修复（`79b1cdea`、`b21d5555`）。
- [x] Host 独占 `protocol`/`verdicts` 迁 Zod v4、`credentials-parse` 迁 `yaml@2.9.1` + `nodeProtocol: true`，`lib/client.js` **`1,960,050 B`**（零 `zod`/`yaml`）、20 份 `.d.ts` 零泄露；`readiness.json` 增绑 `reviewSha256`（`48d6b4d8`、`03476c83`、`b21d5555`）。
- [x] `src/` 非 seam 豁免 **52 → 4**（总豁免 **107 条**，`seamCaps` 客户端 5 / 宿主 6）并落地 `Rule 7b`（`unknownToNamedCast`）与虚拟程序负控（`79b1cdea`、`03476c83`）。
- [x] Fresh-Context 双轴审查与全量验证（`verify` **39/39**、`test` **382/382 / 3,541**、`test:mcp` **5/5 / 121**、`typecheck`、`lint:type-aware`、`lint`、`dup` **0 克隆**、`release:check`、`pack.e2e`、`run-accept.e2e`、`snapshot-replay`、`client-load.entry.ts --seed`、`mutation.e2e` **40/40 KILLED**）全绿（按加速拍板合并内聚子系统提交，无 `--no-verify`）；Note 落地并同变更归档本卡。

## 关闭条件

全部验收标准满足、Note 落地并完成双轴审查与全量验证后，更新 `status: 已结`、`可关闭：是`、`去向` 换 live link，并用 `git mv` 归档至 `_backlog/_archived/settled_issues/`。
