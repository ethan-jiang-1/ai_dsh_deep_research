---
topic: 二次源码红队核验勘误与 Wave 0 可落地施工蓝图
intent: 在动代码前用 HEAD e210f35a 逐条证伪二轮假设，修正 1 处阈值口径偏差、确认 1 个死生产模块与 1 个隐蔽记账锁，并锁定 Wave 0 精确施工边界
---

# 二次源码红队核验勘误与 Wave 0 可落地施工蓝图

> 核验基线：HEAD `e210f35a`（2026-12-28）。在把二轮研究转入代码落地前，对全部高杠杆假设执行了二次源码红队核验，产出 **6 项一手修正与确认**，使 Wave 0 施工达到高置信度。

---

## §1 六项二次红队核验发现

| # | 核验对象 | 一手源码证据 | 对路线的精确修正 |
|---|---|---|---|
| 1 | **`content/manual.md` 阈值口径勘误** | `checks/lib/repo/content-budget.ts` 明确区分：`SKILL_MAX_CODEPOINTS = 8_192` **只管** `presets/*/skills/*/SKILL.md`；`content/manual.md`（`8,676 cp`）属 T0 常驻上下文，受 `T0_WARN_CHARS = 9_000` / `T0_TRIGGER_CHARS = 10_000` / `T0_HARD_MAX_CHARS = 12_288` 约束 | 修正材料 3/4 表述：`manual.md` 是**逼近 `9,000` T0 预警线**而非越过 `8,192 cp` 技能崖；Wave 3 仍以压至 `< 7,000 cp` 为瘦身目标 |
| 2 | **实锤 100% 死生产模块：`receipt-fold.ts`** | 全仓检索 `receipt-fold` / `foldReceipt`：生产、`checks/`、`mcp/`、`probes/`、`tools/` **零消费方**，仅 `tests/cockpit/shared/i18n.spec.ts:34,140-143` 测试引用 + `checks/type-escape-baseline.json:514` 残留豁免 | Wave 0 直接删除 `packages/deep-research-pack/src/lib/run/receipt-fold.ts`（122 L），同步清理测试引用与类型逃逸基线 |
| 3 | **`status-state.ts` 与规范测试台已存在** | `packages/deep-research-pack/src/client/research-status/status-state.ts`（326 L）已抽出纯 `reduceStatusFeed(state, action)`；`tests/pack/dsh-host-bench-helpers.ts`（264 L）与 `tests/cockpit/dsh-client-bench-helpers.ts`（333 L）已实现真 `Context` / `SessionStore` / `SlotRegistry` / `LayoutController` 装配台 | Wave 2 **不重复发明** reducer 或第 3 套测试台；改为攻克 `useStatusFeed.ts` 异步效应边界与把 54 份 `stubAs` 迁往既有两套真实 bench helpers |
| 4 | **发现 Rank-#6 隐蔽反减法锁** | `tests/checks/repo/navigability-contract.test.ts:69-88` 强求 `checks/README.md` 逐文件点名全部 185 个 `checks/lib/*.ts`，`L183-257` 更强制手写双向 `被谁消费` import 图镜像——纯 Environment Cache，正是 `checks/README.md` 历史 73 次 `fix/BUG-` 返工的根因 | 纳入 Wave 0 解锁：保留 `checks/` 顶层目录与入口检查，删除 185 行逐文件点名与 `被谁消费` 手抄 import 图对账 |
| 5 | **Wave 1 文档减法硬断言地图** | `tests/checks/repo/docs-consistency.test.ts`（622 L）与 `navigability-contract.test.ts` 锁住若干特定标题、关键词与单向依赖白名单（如 `docs/` 禁链接 `_backlog/_archived/` 或具体 `_backlog/methods/*.md`；`AGENTS.md` 须含 `搜索限定` / `notes/rejected/` / `## 布局` / 7 条直链；`docs/testing.md` 须含词汇对照五词与落家序七步） | Wave 1 压缩 `docs/testing.md`、`dev-loop.md` 与 `AGENTS.md` 前直接按该断言清单保真，零盲改炸门 |
| 6 | **Wave 3 真模型评测条件在场** | 本机存在 `runtime/harness-home/.credentials.yaml` 与 `research-workspace/` 下 5 个真实 `drt_*` bundle（`drt_cn-us-table-tennis`、`drt_dsh-0.3.0-projection-api`、`drt_industrial-automation-landscape`、`drt_sh-biopharma-aiagents`、`drt_thermo-fisher`） | Wave 3 具备去泄题真实脏语料采样与真模型实跑的完整物理条件（本机 `ENV_KEY` 未导出，跑探针按 `source tools/env.sh` 口径） |

---

## §2 Wave 0 精确施工边界（已转为实施卡）

Wave 0 聚焦「**解开反减法锁 + 立零新依赖 AST 入口门 + 删死模块 + 沉淀 `HostToolBoundary` 深模块**」，严格排除 Wave 1–3 与任何 `vendor/dsh/`、`root-layout.json`、`presets/`/`content/` 运行态提示词改动：

1. **解锁 5 把反减法锁**：
   - `test-surface.test.ts`：删除冗余的 `pack/src/lib` 逐文件直引断言（保留 `pack/src/**` 与 `mcp/src/**` 传递静态可达性）；把 `checks/lib` 覆盖对账升级为传递可达性并把防空下限降至 `>=15`。
   - 退役冗余 `tests/checks/test-infra/client-surface.test.ts`（`src/client/**` 已 100% 受传递可达性覆盖）。
   - `navigability-contract.test.ts`：取消 `checks/README.md` 的 `checks/lib/` 逐文件点名与 `被谁消费` 双向 import 图镜像锁。
   - `skill-golden`：把仓内开发技能 `.agents/skills/` 移出运行态随包技能 SHA-256 哈希锁（`change-scope-route.ts` 同步分流），仅锁随包 `presets/*/skills/*/SKILL.md`。
   - `asset-ledger.test.ts` 与 `guard-ledger.test.ts`：将 `SELF_REFERENTIAL_BUDGET` 由精确相等改为只降不升上界（`<=`），防空下限由 `150` 降至 `80`；给 `guard-ledger` 增加 `status: 'superseded'`（须带在盘 `supersededBy` + `reason`，且配负控），先把 `BUG-290` / `BUG-293` 平稳迁出 `skill-golden` 绑定。
2. **零新依赖 AST 深模块入口门**：新建 `checks/lib/repo/module-entrypoint-graph.ts`（复用 `client-domain-graph.ts#extractRelativeSpecifiers`），在 `tests/checks/repo/module-entrypoint-graph.test.ts` 用 `mkdtempSync` 实证 `Pass → Fail → Pass`（覆盖 `entrypoint-boundary-outside`、`tests-through-entrypoints`、`no-circular-deep-module` 与 symlink fail-loud）。
3. **删死代码**：删除 `packages/deep-research-pack/src/lib/run/receipt-fold.ts`（122 L），清理 `tests/cockpit/shared/i18n.spec.ts` 与 `checks/type-escape-baseline.json`。
4. **沉淀 `HostToolBoundary` 深模块**：新建 `packages/deep-research-pack/src/host/tool-tx.ts`（统一 `logHostTool`、`errnoCodeOf`、`assertSafeYamlScalar`、同步鉴权 `requireAuthorizedToolCaller` / 异步带 `ownEvents` 裁切的 `readAuthorizedToolSession`，并重导 `commitFrozenFiles`），接入 `evidence-tool.ts`、`review-readiness-tool.ts` 与 `research-tools.ts`（保留全部 `[EV_*]` / `[RR_*]` / `[RT_*]` 错误码契约），补 `tests/pack/contract/host-tool-boundary.spec.ts`（零 `stubAs`）并更新 `docs/contracts/review-standards.md` RS6。

> **注**：`src/lib/run/` 10 文件 fan-in 实测亦确认：`run-context.ts`（18 生产 + 20 测试）、`final-target.ts`（17 生产 + 10 测试）、`artifact-read.ts`（14 生产 + 7 测试）是高扇入枢纽，`receipt-fold.ts` 是唯一零生产消费孤岛；Wave 2 收拢 `src/lib/run/` 时可优先将低扇入内部件迁入 `internal/`。
