---
status: 已结
opened: 2026-12-28
---

# 推敲：Wave 0 解开反减法锁、立 AST 深模块入口门、删死代码并沉淀 HostToolBoundary

> 立卡：2026-12-28 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 来源研究：[what-and-eval-not-how-round2](../../research/what-and-eval-not-how-round2/README.md)（含 [二次红队核验蓝图](../../research/what-and-eval-not-how-round2/2026-12-28-red-team-verification-and-wave0-blueprint.md)）
> 去向：implemented — [wave0-unlock-subtraction-and-host-boundary Note](../../../notes/implemented/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md)（业务验收 owner：用户）

**问题与期望结果：** 二轮实证表明，盘上存在多把重复且阻挠「先减后加 / Replace-Don't-Layer」的反减法锁（逐文件直引锁、双账本刚性下限与标题绑定、`.agents/skills/` 字节哈希锁、`checks/README.md` 185 行手抄 import 图镜像），同时 `src/lib/` 与 `src/host/` 缺乏深模块入口边界守卫，`receipt-fold.ts` 已沦为零生产消费死代码，`evidence-tool.ts` / `review-readiness-tool.ts` / `research-tools.ts` 仍在重复手写会话鉴权、日志、errno 提取与 YAML 标量防注入。本卡作为 Wave 0 交付，解开反减法锁、立零新依赖 AST 入口门、删死模块，并沉淀共享深模块 `src/host/tool-tx.ts`。
**当前情况：** 用户已审阅二轮调研并授权「再挖掘一遍确认高置信后即推进」；二次红队已完成 6 项一手源码核验。
**未决问题：** 无（Wave 1–3 留待后续独立推进）。
**下一步：** 按本卡验收标准完成 Wave 0 实施、生成物刷新、全量机械验证、Fresh-Context 双轴审查、Note 毕业与同变更归档。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/contracts/review-standards.md` RS1–RS6 · `docs/contracts/git-boundary.md`（不触碰 `root-layout.json`）· `vendor/dsh/` 绝对只读铁律；
  - `notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md`（不改主键为机制键，只增加 `superseded` 终态允许安全退役被替代的逐卡绑定）· `notes/rejected/process/2026-10-23-gate-registry.md`（不做全量 descriptor registry 重写）；
  - 推翻旧 `test-surface` / `client-surface` 逐文件直引锁的依据 = 已归档一轮 `what-and-eval-not-how` 与二轮 `2026-12-28-round1-postmortem-and-anti-subtraction-ratchets.md` 实测（93.6% 内部穿透 + 100% 传递可达性已重复保护）。

## 方案与取舍

1. **解锁反减法锁（保留真防线，删重复/环境缓存）：**
   - `tests/checks/test-infra/test-surface.test.ts` 删除冗余 `pack/src/lib` 直引断言，将 `checks/lib` 覆盖升级为传递可达性（保留 `pack/src/**` 与 `mcp/src/**` 传递可达性，防空下限调至 `>=15`）；退役冗余 `tests/checks/test-infra/client-surface.test.ts` 并改路由至 `test-surface.test`。
   - `tests/checks/repo/navigability-contract.test.ts` 删除 `checks/README.md` 的 `checks/lib/` 逐文件点名与 `被谁消费` 双向 import 图镜像锁，保留顶层目录与入口覆盖。
   - `skill-golden` 仅锁随包运行态 `presets/*/skills/*/SKILL.md`，移出开发态 `.agents/skills/` 并在 `change-scope-route.ts` 分流。
   - `asset-ledger.test.ts` 将 `SELF_REFERENTIAL_BUDGET` 改为只降不升上界（`<=`），防空下限调至 `>=80`；`guard-ledger.test.ts` 支持 `status: 'superseded'`（须带在盘 `supersededBy` + `reason`，配负控）并将 `BUG-290`/`BUG-293` 迁出 `skill-golden`。
2. **零新依赖 AST 深模块入口门（选方案 A，不引 `dependency-cruiser`）：**
   - 复用 `checks/lib/repo/client-domain-graph.ts#extractRelativeSpecifiers` 新建 `checks/lib/repo/module-entrypoint-graph.ts`，禁止外部/测试穿进 `<mod>/internal/` 与深模块内环依赖，拒绝 symlink；配 `tests/checks/repo/module-entrypoint-graph.test.ts` 实证 `Pass → Fail → Pass`。
3. **删除 100% 死生产模块 `receipt-fold.ts`：**
   - 删除 `packages/deep-research-pack/src/lib/run/receipt-fold.ts`（122 L），同步清理 `tests/cockpit/shared/i18n.spec.ts` 与 `checks/type-escape-baseline.json`。
4. **沉淀 `HostToolBoundary` 深模块（`packages/deep-research-pack/src/host/tool-tx.ts`）：**
   - 提供 `logHostTool`、`errnoCodeOf`、`assertSafeYamlScalar`、`requireAuthorizedToolCaller`、`readAuthorizedToolSession`（默认返回已过 `ownSessionEventsOf` 裁切的 `ownEvents`），重导出 `commitFrozenFiles`；接入 `evidence-tool.ts`、`review-readiness-tool.ts`、`research-tools.ts`（严格保留全部 `[EV_*]`/`[RR_*]`/`[RT_*]` 错误码契约），补 `tests/pack/contract/host-tool-boundary.spec.ts`（零 `stubAs`）并更新 `docs/contracts/review-standards.md` RS6。

## 失败路径与预约定 Seam

- **失败路径**：未授权 preset / subagent 越权调用、缺失 `cwd`、seeded/forked 会话继承前缀伪造凭证、YAML 控制字符 / 危险头部 / `#` 注入、`superseded` 缺 `supersededBy` 或指向不存在文件、跨模块/测试直插 `internal/`、深模块内循环依赖、symlink 逃逸。
- **预约定 Seam**：`module-entrypoint-graph.ts#collectModuleEntrypointViolations`（抓跨边界/环/symlink；零新包毫秒级；不替未建 `internal/` 的存量目录补约束）与 `src/host/tool-tx.ts`（抓鉴权/继承前缀/YAML 注入/日志/错误码；不替代各工具独有业务校验）。
- **Out of Scope**：不修改 `vendor/dsh/`、`checks/root-layout.json`、运行态提示词（`presets/`/`content/`/`workers/`）；不做 Wave 1 大规模文档与 Tier-C L0 门禁退役，不做 Wave 2 `src/lib/run/` 大搬迁与 `stubAs` 全量迁移，不做 Wave 3 真模型 Eval 重建。

## 验收标准

- [x] `test-surface.test.ts` 已升级 `checks/lib` 为传递可达性并删除冗余 `pack/src/lib` 直引断言；`client-surface.test.ts` 已退役；`change-scope-route.ts` 与其单测同步更新。
- [x] `navigability-contract.test.ts` 已不再强求 `checks/README.md` 逐文件镜像 `checks/lib/` 与 `被谁消费` 列。
- [x] `skill-golden` 已仅锁随包运行态 `presets/*/skills/*/SKILL.md`；`asset-ledger.test.ts` 已改为 `<=` 上界；`guard-ledger.test.ts` 支持 `superseded` 且带负控，`BUG-290`/`BUG-293` 已迁出。
- [x] `checks/lib/repo/module-entrypoint-graph.ts` 与 `tests/checks/repo/module-entrypoint-graph.test.ts` 通过真实仓校验与 `mkdtemp` `Pass → Fail → Pass` 三类违例 + symlink 负控。
- [x] `packages/deep-research-pack/src/lib/run/receipt-fold.ts` 已删除且无悬空引用与类型逃逸基线残留。
- [x] `packages/deep-research-pack/src/host/tool-tx.ts` 已接入 `evidence-tool.ts`、`review-readiness-tool.ts` 与 `research-tools.ts`，并由 `tests/pack/contract/host-tool-boundary.spec.ts`（零 `stubAs`）验证。
- [x] `record-skill-golden`、`record-asset-ledger`、`render-test-index`、`pnpm docs:gen` 与 `dsh-deep-research-pack build` 已刷新；`node checks/verify/verify.ts`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm release:check` 全绿。
- [x] 完成 Fresh-Context `Spec` / `Standards` 双轴审查并闭环 blocker，毕业 `notes/implemented/architecture/2026-12-28-wave0-unlock-subtraction-and-host-boundary.md` 并同变更归档本卡。
