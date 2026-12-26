---
status: 已结
opened: 2026-12-26
---

# 推敲：[2/7] 五类工件纯校验核下沉 `src/lib/` 与运行期写后纠偏口径全对齐（M1.2d）

> 立卡：2026-12-26 ｜ 状态：已结（2026-12-26 交付闭环全绿） ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — [artifact-guard-single-source-schemas Note](../../../notes/implemented/architecture/2026-12-26-artifact-guard-single-source-schemas.md)（业务验收 owner：用户；已同变更归档）

**问题与期望结果：** 现网 `src/guards/policy.ts#inspectWrittenArtifact` 存在运行期与事后审计严重双标：`protocol.json` 仅查 `schema` 数字与 `status` 非空（放过枚举/预算/批准链错）；`review/verdicts-r<N>.json`、`final/readable*.md`、`topics.md`、`plan.md` 四类核心工件在写后完全未检，错误拖到交付验收才炸。期望把这 5 类工件的无 IO 纯校验核统一下沉至 `packages/deep-research-pack/src/lib/`，由 `guards/policy.ts` 与 `checks/lib/gates/*` 单源共用，彻底消灭双份代码并实现写后当步纠偏。
**当前情况：** 源码深研已定性（含 `plan-index.ts` 因引 `i18n.ts` 属 client-only 须拆出 `plan-core.ts` 的编译面关键发现），见 [agent-schema-and-levers.md §二](../../research/shape-data-and-evals-adoption/2026-12-26-agent-schema-and-levers.md)（研究题：[shape-data-and-evals-adoption](../../research/shape-data-and-evals-adoption/README.md)）。
**未决问题：** 无。
**下一步：** 已关闭归档，推进执行序 3/7。

## 已知与未决

- **历史 ADR 与否决边界核对：**
  - `docs/testing.md §2.5`（工具流水线硬边界与写后即时纠偏优先于散文）、`docs/contracts/code-discipline.md`（`faces.json` 双面隔离 + 零克隆）；
  - `notes/rejected/`：无冲突（不加新 L0 门禁、不碰 `vendor/dsh`）。
- **排除项：** 保留 `protocol-fold.ts#decodeProtocol` 宽读面给驾驶舱兼容历史 bundle；不改动模型可见 persona/skill/manual（零 `snapshot-replay` 影响）。

## 方案与取舍

1. **5 个无 IO / 无 `node:crypto` 纯核下沉 `src/lib/`（`faces.json` 全记 `shared`）**：
   - `src/lib/run/protocol-schema.ts`（自 `protocol-core.ts` 迁 `validateProtocol`）：`checks/lib/gates/protocol-core.ts` 直接 re-export；`policy.ts` 仅对 `level === 'red'` 发 `[guard:protocol-schema]`（warning 不打扰）；
   - `src/lib/run/verdicts-schema.ts`（自 `verdict-audit-core.ts` 迁 `parseVerdicts`/`parseRawVerdicts` 及 `raw↔verdicts` 一致性核）：校验文件名 `r<N>` 与 `round` 一致、`round <= 2`、`batches[].preset === 'critic'`，发 `[guard:verdicts-schema]`；
   - `src/lib/run/readable-schema.ts`（自 `node-gate-reader-gate.ts` 迁门 C 六节/4500 字/180 行/禁 `[来源:`/`evidence/`/`drt_/`/首段指针校验）：区分 `readable.md`（指 `final.md`）vs `readable-vN.md`（指 `final/vN.md`），发 `[guard:readable-format]`；
   - `src/lib/run/topics-schema.ts`（自 `findings-core.ts` 迁 `parseTopicsReport`）：校验 `scope_role`/`lens`/`must_answer`/`depends_on` 环，发 `[guard:topics-format]`；
   - `src/lib/plan/plan-core.ts` + `plan-validate.ts`（从 `plan-index.ts` 抽离无 `i18n.ts` 纯解析核进 `shared` + `tsconfig.host.json`，迁入 `plan-gate.ts` 无 fs 校验；`plan-index.ts` 薄包装 i18n 并 re-export）：初写 `task_id: —` 合法放行，只纠表畸形/环/悬空 dep/非法 `kind`/`depth`/缺图版本/缺 `## 剩余工作`，发 `[guard:plan-format]`。
2. **模板豁免保护**：`content/templates/run/{protocol.json,topics.md,plan.md}` 等随包模板写入不触发纠偏。

## 判据形状

- 权威事实：5 个 `src/lib/*-schema.ts` / `plan-validate.ts` 单源纯函数。
- 读取方：`packages/deep-research-pack/src/guards/policy.ts`（运行期 `post-execute`）与 `checks/lib/gates/{protocol-core,verdict-audit-core,node-gate-reader-gate,findings-core,plan-gate}.ts`（事后离线门禁）。
- 坏输入：5 类工件的枚举/字段/结构/环/门 C 违约在写后立即注入对应 `[guard:*]` `additionalContexts`；合规件及初写 `task_id: —` 均返回 `undefined`（零噪音）。
- 旧形态：驾驶舱宽读面保持兼容历史 bundle；离线门禁结果与改造前逐例一致。
- 反证：`tests/pack/guards/guards-effect.spec.ts` + `tests/pack/contract/host-tool-pipeline.spec.ts` 覆盖 5 类红/绿矩阵与同源一致断言。

## 验收标准

1. 先红后绿覆盖 5 类工件全部红/绿用例与模板豁免负控（含初写 `plan.md` `task_id: —` 放行负控），并断言运行期 `inspectWrittenArtifact` 与离线 `checks/lib/gates/*` 对同一组样本判定同源一致。
2. `tests/pack/contract/src-lib-faces.spec.ts`（`faces.json` 双面边界）、`pnpm verify`、`pnpm test`、`pnpm typecheck:noemit`、`pnpm lint`、`pnpm dup`（0 clones）全部通过。

## 关闭条件

上述验收标准全部满足，同变更落 `notes/implemented/architecture/2026-12-26-artifact-guard-single-source-schemas.md` 并原地挂链至 `docs/contracts/data-model.md`，归档本卡并更新研究题 `产出的卡`。
