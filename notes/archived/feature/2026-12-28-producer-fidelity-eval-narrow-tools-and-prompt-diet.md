# Agent Note: Layer-3 离线 Producer 忠实度评测、双窄工具与运行态 Prompt 瘦身

Status: implemented
Archived: 2026-12-30

## Problem

此前模型行为评测只有 Critic 端 24 题公开校准集（已达 `J=1.0` 天花板），Producer 端（Analyst 摘录与实体边界、Lead 综合与反证限定，对应 `cap-03/04/05/07/08/09`）全部停留在 `headroom` 零真模型覆盖；同时 `protocol.json` + `question.md` 同步与 `evidence/*.md` 八字段/URL 核真（历史 60/75 场出错簇）长期依赖提示词散文约束，导致 `research-brief/SKILL.md` 逼近 `8,192 cp` 截断崖。关联已结卡：[2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet](../../../_backlog/_archived/settled_issues/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)。

## Decision

1. **先立 Layer-3 离线冻结 Producer 评测尺子**：新增 `checks/lib/probes/producer-fidelity.ts`、6 条冻结夹具 `tests/fixtures/producer-fidelity/cases.json` 与真模型探针 `probes/behavior/producer-fidelity-probe.ts`（登记于 [probes/INDEX.generated.md](../../../probes/INDEX.generated.md) 与 [docs/guides/probe-playbook.md](../../../docs/guides/probe-playbook.md)）；正文复用共享 `checks/lib/shared/frontmatter.ts`（零重复拆分），盲审抽检包将自动判定沉底至 Appendix 以防锚定人工判断。
2. **两支类型化窄 Host 工具接管高错记账**（同步登记 [docs/contracts/roles.md](../../../docs/contracts/roles.md) 与 [docs/contracts/data-model.md](../../../docs/contracts/data-model.md)）：
   - `protocol_commit`（挂入 `research-tools.ts`，仅顶层 Lead）：自动填充 `BAND_TABLE`、时间戳与真实 `library_fields_sha256`，校验完整 Schema 与审批门；禁止 `approved` 协议在未传 `bump_version: true` 时原地修改设计正文或回退 `draft`；升版归档 `protocol/v<old>.json`、更新 `protocol.json` 与同步 `question.md` 失败时执行逆序回滚并告警记录。
   - `evidence_write_card`（独立子路径 `dsh-deep-research-pack/evidence-tool`，严格隔离挂载于 `analyst` / `research-worker` / `research-wave`，绝不进根 `cordis.patch.yml`）：`extractFetchedUrlsFromEvents` 先经 `ownSessionEventsOf` 裁除 seeded/forked 继承前缀，并与 `evidence-audit-core` 对齐要求 `web_fetch` 响应包含 `Fetched ` 头（或工作区内 `file://` 已成功 `read`）；对 `title`、`source_url`、`found_by` 等 frontmatter 标量强制拒绝换行/控制字符与 YAML 结构符注入，戳写本地日期 `retrieved_at`（与工具描述一致），并在落盘前通过八字段 `parseEvidenceMeta` 精确往返一致性自检。
3. **改前/改后评测护航下的 Prompt 减法**：精简 `research-brief/SKILL.md`（`7,773 → 6,478 cp`）、`adversarial-review/SKILL.md`、`question-patterns/SKILL.md` 与 `evidence-extraction/SKILL.md` 冗余散文并接线新窄工具，单次窗口同步派生面与隔离临时 home 回放侧车（`lead` 与 `analyst`）。

## Alternatives considered

### Why not 继续纯靠散文约束模型手写 `protocol.json` 与八字段证据卡？

历史 60/75 场出错实证说明纯散文 Policing 无法可靠阻断字段与未抓取 URL 伪造，同时把 `research-brief/SKILL.md` 推向截断崖。

### Why not 把 `evidence_write_card` 挂入根 `cordis.patch.yml`？

跨角色共享工具行违反 [docs/contracts/roles.md](../../../docs/contracts/roles.md) 组合层物理隔离红线，会导致 Lead / Critic / Scout / Method-Editor 越权可见写卡工具。

### Why not 为 `cap-06`（主动反搜）或 `cap-10`（多轮收敛）造假离线搜索？

离线假搜索违背 verify the world 原则，仍保留在真模型/live 评测面；本次离线冻结语料仅覆盖来源已冻结且可确定性核验的 `cap-03/04/05/07/08/09`。

## Consequences

- **所得**：Producer 端 6 个核心能力桶首次具备离线可复跑真模型评测与盲审包；两类最高错结构化写入迁入带鉴权、会话边界隔离、防注入与回滚保护的确定性 Host 工具；`research-brief/SKILL.md` 脱离 `8,192 cp` 截断崖。
- **代价与局限**：`producer-fidelity-probe.ts` 仅 6 题公开冻结样本，单轮 `n=1` 时 Wilson 噪底宽（±39.7%），不可解读为长尾质量百分百保证，须配合 `--runs 3+` 与人工盲审抽检使用；同时新增子路径导出需同步 `type-closure.json`、`research.overlay.yml` 与 `snapshot-replay` 侧车。

## Verification

- 契约与负控回归覆盖 `tests/run/probes/producer-fidelity.spec.ts`、`tests/pack/contract/evidence-tool.spec.ts`（含 YAML 注入、缺 `Fetched ` 头、seeded/forked 会话继承凭证拒收）、`tests/pack/contract/research-tools.spec.ts`（含 `approved → draft` 回退拒收）与 `tests/pack/contract/freeze-transaction.spec.ts`（升版第 2/3 步失败回滚并可重试）。
- 真挂载/安装/回放面由 `preset.e2e.ts`、`pack.e2e.ts`（单源对齐 `type-closure.json` 的 `13` 个公开类型入口）、`release.entry.ts`（干净室安装 + `doctor` + 安装域 `preset.e2e`）、`snapshot-replay.entry.ts --read-only --layers a,b,c`（5/5 角色 + `scout` C0–C5 渲染金标准，未改动角色零侧车漂移）与规范种子 `client-load.entry.ts --seed tests/fixtures/client-load-home` 核验；真模型行为面由 `producer-fidelity-probe.ts`（6/6 场景得分 `1.00`；`n=1` 时 `eval-compare --mode non-inferiority` 诚实报 `UNDERPOWERED`，`minN=11`、`NW95=[-79.3%, 79.3%]`）与回归对照探针 `discipline-probe.ts`（6/6）/ `entry-chain-probe.ts` 实跑核验。
