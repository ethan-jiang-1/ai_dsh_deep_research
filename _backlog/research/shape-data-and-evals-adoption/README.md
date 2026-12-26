---
status: 已定性
opened: 2026-12-26
---

# shape-data-and-evals-adoption：对照 pstack 05 的全仓深研与全项定性拍板

> 状态：已定性（2026-12-26；已完成全仓 14 个子项源码级深研、上游 `vendor/dsh` 核验与实跑校验，全部子项已给出明确拍板结论与完整先红后绿测试/实施计划；Wave 0 两张窄卡已交付归档，其余卡待按序 promote 执行）
> 问题：对照 pstack `05-shape-data-and-evals`（左头 Data/Schema、中间确定性脚本底座、右头防作弊验收与零泄题 Eval，放手中间 How），结合本仓真实源码与历史 ADR，全部候选子项应如何明确拍板（做 / 局部做 / 不做 / 延后+触发），每项的精确技术设计、防误伤边界、完整测试与流程计划是什么？
> 消费者：用户 2026-12-26 直派「对照 pstack 05 研究透并按序 promote 有信心的 issue 推进落地」；活跃消费 = 下方 1 张有序待落地 issue 卡
> 产出的卡：已结 8 张（[E3.1 Critic 校准去污染](../../_archived/settled_issues/2026-12-26-critic-calibration-decontamination.md) · [C4.1b MCP 类型逃逸清零与 `job.json` 边界校验](../../_archived/settled_issues/2026-12-26-mcp-type-escape-and-job-boundary-closure.md) · [1/7 M1.1 哈希绑定](../../_archived/settled_issues/2026-12-26-readiness-content-hash-binding.md) · [2/7 M1.2d 五纯核下沉](../../_archived/settled_issues/2026-12-26-artifact-guard-single-source-schemas.md) · [3/7 M1.2a+c 硬守卫](../../_archived/settled_issues/2026-12-26-ask-user-and-lead-owner-guards.md) · [4/7 M1.3+M1.4 Lead 双窄工具与日志对齐](../../_archived/settled_issues/2026-12-26-lead-narrow-tools-and-journal-alignment.md) · [5/7 E3.2–E3.4 探针去考场痕与噪底](../../_archived/settled_issues/2026-12-26-eval-decontamination-and-noise-floor.md) · [6/7 C4.2+C4.3 MCP 单源与原子写](../../_archived/settled_issues/2026-12-26-mcp-single-source-schema-and-atomic-io.md)）；活跃待落地 1 张（[7/7 C4.4+C4.5 测试减负与终稿状态机](../../issues/2026-12-26-test-diet-and-final-tab-state-machine.md)）
> 结论：全仓 14 个候选子项已全部源码级研究透并拍板——**2 项已交付（E3.1 / C4.1b）、6 项全做（M1.1 路径 β / M1.2d / M1.3 `review_record_verdicts`+`bundle_freeze_delivery` / E3.2 落 `os.tmpdir()` / E3.3 / E3.4c / C4.2 / C4.5）、5 项局部做（M1.2a / M1.2c / M1.4 方案 ② / E3.4a / E3.4d / C4.3 / C4.4 修正诚实指标）、3 项明确不做或否决（M1.2b `subagent` 前置拦 / M1.3 `bundle_append_log` / E3.4b 自动消融脚本）、2 项延后（M1.3 `bundle_stats` / C4.1a 12 月逃逸率月末记实）**。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-baseline-and-non-goals.md](2026-12-26-baseline-and-non-goals.md) | 全仓实时基线（精确 LOC 与比值）、6 大既有领先资产、明确不借项与 11 篇 `notes/rejected/` 红线对账 | 2026-12-26 |
| [2026-12-26-agent-schema-and-levers.md](2026-12-26-agent-schema-and-levers.md) | 主线 1 & 2 全项深研拍板：M1.1 路径 β（`review_submit_readiness` + v3 哈希绑定）、M1.2(a–d) 防误伤裁决、M1.3 4 工具 ROI 与 12 处同步面、M1.4 方案 ②（`owner: lead` + 尾部追加）及完整测试/迁移计划 | 2026-12-26 |
| [2026-12-26-eval-anti-contamination.md](2026-12-26-eval-anti-contamination.md) | 主线 3 全项深研拍板：E3.1 实测坐实天花板、E3.2 落 `os.tmpdir()` + 8 探针逐行改写 + `transcript-audit.ts`、E3.3 Newcombe-Wilson 噪底、E3.4(a–d) 过触发负控/消融协议/仓外盲集/`cap-01..10` 逐条分诊 | 2026-12-26 |
| [2026-12-26-code-schema-and-test-diet.md](2026-12-26-code-schema-and-test-diet.md) | 主线 4 全项深研拍板：C4.2 `zodToDshWireSchema()` 实跑验证 + V1 清理、C4.3 4 组重复解析与 5+2 处原子写、C4.4 `ResearchFinalTab` 判别联合状态机 + 测试减负真实 LOC 账本（证伪 `≤2.63` 伪目标）、C4.5 研发轻流程精确行锚 | 2026-12-26 |

---

## 全项拍板总表（14 子项，零含糊）

| 编号 | 子项 | 最终拍板 | 关键源码级依据（详证见对应材料） | 归属交付批次 |
|---|---|---|---|---|
| **E3.1** | `critic-calibration` 去顺序/同会话污染 + 中性 ID + 接通 `evaluateRubricInversion` | **✅ 已交付** | 真模型 8 独立会话实跑 `J=1.0 / rubricInversion=PASS`，坐实公开集天花板 | Wave 0（已结） |
| **C4.1b** | 清零 `mcp/src/` 9 处类型逃逸 + 永久零豁免守卫 + `job.json` 边界解析 | **✅ 已交付** | `type-escape-ledger` 零 waiver 纳管 `mcp/src/`；`parsePersistedJobRecord` 编译期穷举 | Wave 0（已结） |
| **M1.1** | `review/readiness.json` 内容哈希绑定（`finalSha256` / `finalRef`） | **✅ 做（路径 β）** | Critic 窄工具 `review_submit_readiness` + `readiness.json` v3 + `[guard:readiness-tool-only]`；`READINESS_BINDING_CONTRACT_DATE` 断代保历史 v2；**不改 `manual.md` 可 100% keyless 交付** | **Batch 1**（Issue #3） |
| **M1.2(d)** | `inspectWrittenArtifact` 补齐 5 类工件 + 口径同源下沉 | **✅ 全做** | 5 个无 IO 纯核下沉 `src/lib/`（拆 `plan-core.ts` 进 `shared`），`checks/lib/gates/*` 直接复用零双份代码 | **Batch 2**（Issue #4） |
| **M1.2(a)** | `ask_user_question` 运行期硬守卫 | **🟡 局部做（仅 4 条零误伤）** | 仅拦 `wait` 错参 / HITL2 缺 `timeout:-1` / 计划卡与 HITL2 缺结构化 `id` / 非 `quick_factual` 连 `review.md`+`readiness.json` 全缺发 HITL2；**绝不拦 `FAIL` 3 轮超界升级或 200 字** | **Batch 3**（Issue #5） |
| **M1.2(b)** | `subagent` 派发前置拉停 | **❌ 不做（否决）** | 必炸 `team-preflight.e2e`、`subagent-team-orchestration.spec` 并误伤 `quick_factual` / `wave-execution-probe` | — |
| **M1.2(c)** | `artifactOwnerRestriction` 补齐 | **🟡 局部做** | 仅把 `topics.md`/`plan.md`/`plan/**`/`findings.md`（+ M1.4 协同后的 `journal.md`）并入顶层 `lead`；**不锁 `leads.md`/`evidence/*.md`**（多合法写者 + `critic`/`method-editor` 已全拦） | **Batch 3**（Issue #5） |
| **M1.3** | 确定性窄 Host 工具（4 候选） | **🟡 2 做 / 1 延后 / 1 否决** | **做**：`review_record_verdicts`（复用 `ctx.sessionQuery.observeSession`）+ `bundle_freeze_delivery`（自动修 `readable-vN.md` 指针并排序 `presentFiles`），同 diff 净删 ~900 字散文；**延后**：`bundle_stats`（待 M1.1 落地后再评）；**否决**：`bundle_append_log` | **Batch 4**（Issue #6） |
| **M1.4** | `journal.md` / `## Decisions` 与 Critic 白名单冲突 | **🟡 局部做（方案 ②）** | 实证非 Lead 零写 `journal.md`、前端零消费、`CRITIC_ALLOWED` 排除是有意设计（BUG-569/776）、代码已全为尾部追加 → 正式定性 `owner: lead` + 统一尾部追加；**与 `content/manual.md` 唯一改动窗口合批**做单次 5 角色快照重录 | **Batch 4**（合批 Issue #6） |
| **E3.2 + E3.3** | 去考场痕（`os.tmpdir()` `neutralWorkspace`）+ 8 探针净化 + `transcript-audit.ts` + `explain-the-number` | **✅ 全做** | 实证 `vendor/dsh` 注入完整绝对 `cwd` 且 `standard` preset 向上爬 `.git`，必须落 `os.tmpdir()`；`discipline-probe` 切原生 `skill` 工具、`entry-chain-probe` 切只读最小文档投影；E3.3 用闭式 Newcombe-Wilson 差值 CI | **Batch 5**（Issue #7） |
| **E3.4(a–d)** | 过触发负控 / 消融 / 仓外盲集+异源 / `cap-01..10` 分诊 | **🟡 精准分层** | **a 局部做**：3 既有探针各加 1 条负控（零新探针文件）；**b 否决脚本**：15 行协议入 `probe-playbook.md`；**c 做**：20–24 题仓外 `~/.dsh-eval-holdout/critic-v1` + `pi-ai` 异源；**d 分流**：`cap-01/02` 转 keyless 审计单测，`cap-03/08/09` 可选合 1 支无网冻结探针，**`cap-06`/`cap-10` 明确留 `headroom`** | **Batch 5–6**（Issue #7 / #8） |
| **C4.1a** | `escape-rate-ledger` 2026-12 月度窗口续记 | **⏸ 延后至 12 月末** | 当前为 12-26 尚未结月，月末收口一次记实（门禁 2027-01-14 才过期） | 月末例行 |
| **C4.2 + C4.3** | MCP 三头漂移收口 + V1 清理 + 4 组重复解析 + 5+2 处原子写 | **✅ 做 / 局部做** | 45 行 `zodToDshWireSchema()` 实测 100% 过真 `assertSupportedJsonSchema`（净删 ~400 行）；一波删 V1 `getReport()`（留 BUG-951/956 守卫）；Zstd/Evidence(`supports` 多 topic bug)/Semver/`isRecord` 按域收口 + 7 处原子写补齐 | **Batch 7**（Issue #9） |
| **C4.4 + C4.5** | 测试抗脆减负（**先于 UI 重构**）+ `ResearchFinalTab` 状态机 + 研发轻流程 | **🟡 局部做（修正指标）** | 数学证伪单靠删脆测达 `≤2.63`（需砍 31.9k LOC，真实天花板 ~2.3–3.1k LOC）；诚实目标 = **0 脆 CSS 正则 + 0 波次堆叠文件（19→0）+ 净减 ≥2,200 LOC**；先清脆正则再将 `ResearchFinalTab` 24 个耦合态收进 `FinalBundleState` reducer；C4.5 增 3 处轻文案（~1.1 KiB，零新门禁） | **Batch 8**（Issue #10） |

---

## 推荐执行顺序（为什么这么排，不踩返工坑）

1. **Batch 1（Issue #3：M1.1）**：先封死 P0 审后改稿漏洞，且 100% keyless 交付（不动 `content/manual.md`），同时为后续窄 Host 工具提供标杆实现。
2. **Batch 2 → Batch 3（Issue #4/#5：M1.2d → M1.2a+c）**：先把 5 个纯核下沉三方共用（零双份代码），再补 4 条零误伤 `ask_user_question` 守卫与 Lead 独占工件，均无需重录 5 角色快照。
3. **Batch 4（Issue #6：M1.3 + M1.4 合批）**：落地 Lead 双窄工具（`review_record_verdicts` + `bundle_freeze_delivery`）同 diff 删 ~900 字重复散文，同时一次性收口 M1.4 对 `content/manual.md` 的 3 行修改并统一做单次快照更新。
4. **Batch 5 → Batch 6（Issue #7/#8：E3.2+E3.3+E3.4a/b → E3.4c/d）**：先把 Eval 仪器本身净化到位（`os.tmpdir()` + `transcript-audit` + Newcombe-Wilson 噪底），再跑仓外盲集与 `pi-ai` 异源交叉验证。
5. **Batch 7 → Batch 8（Issue #9 → Issue #10：C4.2+C4.3 → C4.4+C4.5）**：代码单源与原子写先收口；Batch 8 **严格先清脆正则测试、再重构 `ResearchFinalTab.tsx`**（防 `exploratory-round5-ui-contracts.spec.ts:178` 假红），最后补 C4.5 轻流程文案；若后续仍需压降总 LOC 比，另立 Wave 3 专题治理 `checks/` 56.3k LOC 与公共测试工厂。
