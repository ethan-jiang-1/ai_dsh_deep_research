---
status: 已定性
opened: 2026-12-14
---

# 单代理工程质量 Harness 双系统借鉴调研：Testing 策略启发 × DSH 原生深挖 × Git 缺陷考古

> 状态：已定性
> 归档：2026-12-14
> 问题：以（1）`ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering` 及其上游 9 卷一手实证的 Testing/Harness 策略启发、（2）`vendor/dsh/` 原生组件与测试/校验机制深挖、（3）本仓 Git 历史 799 张已归档缺陷卡（重点解剖最新穿透 `BUG-773..BUG-812` 共 40 张）为三大输入，系统梳理「生产态（开发态 Harness）」与「运行态（插件运行态 Harness）」两个质量把控系统的真实基线、先吃干原生后的极薄补位方案，以及明确不采纳边界。
> **交付定位**：本卷及配套 4 份论证文档已完成**6 组对 `HEAD` (`e34432f9`) 与 `vendor/dsh` (`dsh-v0.2.2-rc.5`) 的只读实证实验**及两轮对抗复审（消解 6 处 Blocker 与 9 处 Major 耦合/误读），已转立为 5 张 `_backlog/issues/` 实施卡。
> 消费者：用户 2026-12-14 拍板立卡并设定 Goal 自动落地（Issue 1–5 全部收口后整目录归档）
> 产出的卡：[Issue 1（止血/路由/合流）](../../settled_issues/2026-12-14-harness-p0-guard-routing-vendor-merge.md) · [Issue 2（槽位减负与台账生成）](../../settled_issues/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md) · [Issue 3（差分/矩阵/XSS/策展变异）](../../settled_issues/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md) · [Issue 4（压缩补挂/锚点/熔断）](../../settled_issues/2026-12-14-runtime-compaction-anchor-and-hard-guards.md) · [Issue 5（异步 PBT/探针/校准/重放）](../../settled_issues/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md)
> 结论：已定性（v2 复审修正后按 5 张垂直切片 Issue 卡落地：[实证深挖与落地蓝图](2026-12-14-empirical-experiments-and-landing-plan.md)）

## 1. 调研边界与阅读前提（给接手 Reviewer 的前置约定）

- **双系统划分**：
  1. **系统一 · 生产态（开发态 Harness）**：维护本仓代码的 Coding Agent + `checks/` + `tests/` + `probes/` + `tools/` + `notes/` + `_backlog/`；正本见 [testing.md](../../../../docs/testing.md)、[policy.md](../../../../docs/policy.md)、[code-discipline.md](../../../../docs/contracts/code-discipline.md) 与 [dev-loop.md](../../../../docs/guides/dev-loop.md)。
  2. **系统二 · 运行态（插件运行态 Harness）**：`packages/deep-research-pack` 在 DSH 会话中执行 `研究报告 = harness(bundle)` 的运行时质量把控；正本见 [architecture.md](../../../../docs/architecture.md)、[roles.md](../../../../docs/contracts/roles.md)、[presets.md](../../../../docs/contracts/presets.md)、[data-model.md](../../../../docs/contracts/data-model.md)。
- **写范围与状态约束**：本轮研究**仅停留在 `_backlog/research/` 调研层**，零改动业务源码、`checks/`、`tests/`、`probes/`、`tools/`、`docs/`、`notes/` 与 `vendor/dsh/`。
- **多代理系统切口**：多写者并行写工作树隔离、队友防串通与跨代理 Trace 归因归 `ai_dev_harness_testing/40-for-coding-agents/multi-agent-system/` 与 `re-22-*`；本研究停在单代理工程态与编排器插件接口层。

---

## 2. 三大信息源头总账（每条结论均可独立溯源核验）

> 下方列出本套调研全部真实读取并交叉核对过的一手源路径与钉版锚点。遵循 [external.md](../../../../docs/reference/external.md) 与跨仓/归档链接门禁规则，外部仓、`vendor/dsh/` 子模块内路径与冷归档路径一律使用反引号（不用 Markdown 相对链接）。

### 源头一 · 外部 Testing 与全 Harness 策略参考语料

- **参考仓与钉版 SHA**：同级本地参考仓 `ai_dev_harness_testing` @ `72271ad15c`（`2026-12-14`）。
- **核心入口与总纲**：
  - `ai_dev_harness_testing/MODEL.md`（四轴模型 × 七破假设 × 三条张力 × §1.5 对象平移禁令 × §1.6 适配五问 × §1.8 Repo-as-Quality-Harness 六不变量）
  - `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/README.md`
  - `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/BRIEF.md`
  - `ai_dev_harness_testing/40-for-coding-agents/single-agent-engineering/probes-and-gates-map.md`（§1–§4 全手段图谱 × §5 五项深度思考追问）
- **上游 9 卷已核对一手交付章（按卷目录精确列出）**：
  - `re-01-test-strategy`：`20-deliverables-traditional/re-01-test-strategy/07-agent-native-verification.md`
  - `re-02-harness-engineering`：`20-deliverables-traditional/re-02-harness-engineering/03-linter-deep-dive/{02-capability-ladder.md,03-ai-era-playbook.md,04-operating-model.md}`、`.../05-lifecycle-gates-and-workflows.md`、`.../06-retrospect-compound-and-gc.md`、`.../07-adaptive-growth-and-hygiene.md`
  - `re-03-e2e-and-exploratory`：`20-deliverables-traditional/re-03-e2e-and-exploratory/05-human-vs-agent-exploratory.md`
  - `re-11-agent-eval-engineering`：`20-deliverables-single-agent/re-11-agent-eval-engineering/{02-trajectory-tool-and-mcp-oracles.md,03-llm-judge-calibration-and-meta-eval.md,04-eval-harness-internals-and-sandboxes.md,05-eval-economics-and-subset-routing.md,06-model-drift-regression-and-rollout.md}`
  - `re-12-agent-runtime-contracts-and-simulation-testing`：`20-deliverables-single-agent/re-12-agent-runtime-contracts-and-simulation-testing/{01-mcp-contracts-and-conformance.md,02-compaction-cliff-and-governance-decay.md,03-synthetic-user-simulator-validity.md,04-adversarial-and-multilingual-simulation.md,05-process-compliance-and-runtime-monitors.md,06-skill-regressions-and-state-testing.md,07-agent-artifact-linters.md}`
  - `re-21-multi-agent-orchestration-and-resilience-testing`：`20-deliverables-multi-agent/re-21-multi-agent-orchestration-and-resilience-testing/01-single-vs-multi-agent/{01-equal-budget-evidence-and-single-agent-ceiling.md,03-system-boundaries-and-five-architectures.md}`、`.../03-agent-chaos-and-fault-injection.md`、`.../04-orchestration-harness-internals.md`、`.../05-test-economics-replay-and-idempotency.md`、`.../06-attribution-observability-and-circuit-breakers.md`
  - `re-31-dynamic-verification-weapons`：`20-deliverables-classics-dynamic/re-31-dynamic-verification-weapons/{01-mutation-testing-in-practice.md,02-differential-and-metamorphic-oracles.md,03-property-based-testing-and-generators.md,05-characterization-snapshots-and-ratchets.md,06-triage-factory-and-stack-economics.md,07-agent-layer-transfer-and-anti-gaming.md}`
  - `re-41-formal-sim-and-analysis`：`20-deliverables-classics-formal/re-41-formal-sim-and-analysis/{01-model-checking-and-trace-validation.md,06-spec-gaming-and-three-surface-audit.md,08-agent-era-formal-loop.md}`
  - `re-51-tests-as-data-and-constrained-dsls`：`20-deliverables-classics-craft/re-51-tests-as-data-and-constrained-dsls/{03-projection-approval-and-side-channels.md,05-three-zone-protection-and-runner-meta-eval.md,06-anti-surrender-refactoring-and-agent-boundary.md}`

### 源头二 · `vendor/dsh/` 原生组件与测试/校验机制权威（只读子模块）

- **子模块钉位**：`vendor/dsh/` @ tag `dsh-v0.2.2-rc.5`（commit `9c2670d3bce5275e0d1610272958121af87787bb`），绝对只读。
- **运行态核心文档与包**：
  - 架构管线与子系统契约：`vendor/dsh/docs/tool-execution-pipeline.md`、`vendor/dsh/docs/subsystems/{system-prompt.md,compaction.md,otel.md,session-telemetry.md,sandbox.md}`
  - 组合基座与压缩：`vendor/dsh/packages/bundle/base/cordis.patch.yml`、`vendor/dsh/packages/compaction/compaction/README.md`、`vendor/dsh/packages/compaction/compaction-basic/{README.md,src/index.ts,src/summarizer.ts}`、`vendor/dsh/packages/compaction/compaction-tool-result-pruner/README.md`
  - 护栏/计量/持久/边界：`vendor/dsh/packages/guard/{repeat-tool-reminder/src/index.ts,timeout-policy/README.md}`、`vendor/dsh/packages/llm/token-meter/README.md`、`vendor/dsh/packages/session/{session-stats/README.md,session-checkpoint-policy/README.md}`、`vendor/dsh/packages/fs/{fs-observation-policy/README.md,fs-patch/src/parse.ts}`、`vendor/dsh/packages/spill/spill-policy/README.md`、`vendor/dsh/packages/deliverables/workspace-changes/README.md`、`vendor/dsh/packages/web/web-fetch-http/README.md`
  - 委派与实验面：`vendor/dsh/packages/subagent/subagent/README.md`、`vendor/dsh/packages/team/agent-team/README.md`、`vendor/dsh/packages/workflow/workflow-ptc/README.md`、`vendor/dsh/packages/experimental/{auto-review/README.md,hook-protocol/README.md,inspector/README.md,session-inspector/README.md}`
  - **Reviewer 防踩坑提示**：`vendor/dsh/packages/runtime-diagnostics/invariants/` 与 `vendor/dsh/packages/hooks/` 仅剩旧版 `node_modules` 残骸无源码；现行 Hook 包位于 `vendor/dsh/packages/experimental/{hook-protocol,hooks-claude-code,hooks-codex}`。
- **开发态原生支撑套件与校验脚本**：
  - 8 大测试支撑包（`vendor/dsh/packages/test-support/README.md`）：`agent-loop-testkit`、`client-runtime`、`llm-mock-server`、`llm-replay`、`loader-smoke`、`remote-mock`、`session-snapshot`、`tool-testkit`
  - 代表性校验/隔离脚本（`vendor/dsh/scripts/`）：`verify-no-bare-dispatcher.ts`、`verify-config-source-ownership.ts`、`verify-cordis-config.ts`、`verify-v3-event-vocabulary.ts`、`verify-skill-invocation-metadata.ts`、`test-proxy-environment.ts`、`test-non-loopback-address.ts`、`session-snapshot-corpus-policy.ts`
  - CI 可靠性技能：`vendor/dsh/.agents/skills/dsh-ci-test-reliability/SKILL.md`

### 源头三 · 本仓现行控制面、已决 ADR 与 Git 缺陷逃逸史

- **仓库基线**：`ai_dsh_deep_research` `v0.4.16`，`HEAD = b6d0f480`（`1,425` 次 Git 提交，统计基线日期 `2026-12-14`）。
- **核心契约与生产/检查入口**：
  - 合同与参考：`docs/{architecture,testing,policy}.md`、`docs/contracts/{roles,presets,data-model,client-ui,run-forms,code-discipline}.md`、`docs/guides/dev-loop.md`、`docs/reference/{external,discipline-matrix,escape-rate-ledger}.md`
  - 包运行边界：[cordis.patch.yml](../../../../packages/deep-research-pack/cordis.patch.yml)、[content/index.ts](../../../../packages/deep-research-pack/src/content/index.ts)、[defaults/index.ts](../../../../packages/deep-research-pack/src/defaults/index.ts)、[guards/index.ts](../../../../packages/deep-research-pack/src/guards/index.ts)、[guards/policy.ts](../../../../packages/deep-research-pack/src/guards/policy.ts)、[fetch-fallback/orchestrate.ts](../../../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts)、[fetch-fallback/policy.ts](../../../../packages/deep-research-pack/src/fetch-fallback/policy.ts)
  - 验证、门禁与探针：[context.ts](../../../../checks/verify/context.ts)、[b-pack-lint.ts](../../../../checks/verify/gates/b-pack-lint.ts)、[wide-suppress.ts](../../../../checks/lib/repo/wide-suppress.ts)、[escape-ledger.ts](../../../../checks/lib/repo/escape-ledger.ts)、[collateral-check.ts](../../../../checks/lib/probes/collateral-check.ts)、[judge-calibration.ts](../../../../checks/lib/probes/judge-calibration.ts)、[semantic-guardrails.test.ts](../../../../tests/checks/repo/semantic-guardrails.test.ts)、[asset-ledger.test.ts](../../../../tests/checks/test-infra/asset-ledger.test.ts)、[patch-targets-parity.vendor.spec.ts](../../../../tests/vendor/patch-targets-parity.vendor.spec.ts)、[bundle-composition.vendor.spec.ts](../../../../tests/vendor/bundle-composition.vendor.spec.ts)、[stream-fault.e2e.ts](../../../../checks/smoke/stream-fault.e2e.ts)、[fetch-fallback.e2e.ts](../../../../checks/smoke/fetch-fallback.e2e.ts)、[method-library-tool.e2e.ts](../../../../checks/smoke/method-library-tool.e2e.ts)
- **已落地演进决策 Note（防重复造轮子 / 防误判缺口）**：
  - [2026-11-29-agent-eval-and-harness-evolution](../../../../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md)（D61 `R0–R4`）
  - [2026-12-05-quality-architecture-v2](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) 与 [2026-12-05-ui-ux-invariant-defense-v3](../../../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)
  - [2026-12-07-dsh-022-dev-tooling-adoption](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) 与 [2026-12-07-dsh-022-dev-tooling-round2](../../../../notes/implemented/testing/2026-12-07-dsh-022-dev-tooling-round2.md)
  - [2026-12-09-gate-entry-exit-scale](../../../../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md)（`dfae1dd2`：已落地 `.oxlintrc.json` 指纹、窄抑制 ≥12 字符理由、`SELF_REFERENTIAL_BUDGET = 47` 双向棘轮、`escape-ledger` 45 天新鲜度）
  - [2026-12-09-gate-observability-and-attribution](../../../../notes/implemented/testing/2026-12-09-gate-observability-and-attribution.md) 与 [2026-12-09-daily-entry-cost-caliber](../../../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)
- **不可静默推翻的 4 份既有否决件**：
  - [floor-gates](../../../../notes/rejected/process/2026-09-24-floor-gates.md) · [gate-registry](../../../../notes/rejected/process/2026-10-23-gate-registry.md) · [guard-ledger-mechanism-key](../../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md) · [workflow-adoption](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)
- **Git 缺陷考古数据与历史复盘冷指针**：
  - `_backlog/_archived/ledger.json`（`epoch-001-2026-12-13` `699` + `epoch-002-2026-12-14` `40`）+ `_backlog/_archived/fixed_bugs/`（树内 `BUG-753..812` 共 `60` 张），累计去重 **`799` 张已归档有效缺陷卡**（另有 `BUG-748` P2 挂起与 `12` 个历史空号）。
  - 前四轮历史复盘：`_backlog/_archived/research/exploratory-bug-escape-postmortem/2026-12-05-escape-anatomy-and-data.md`、`_backlog/_archived/research/dsh-022-dev-tooling-round2/2026-12-07-escaped-bugs-forensics-714.md`、`_backlog/_archived/research/gate-network-benchmark/2026-12-09-gate-network-benchmark.md`、`_backlog/_archived/research/post-pilot-bug-prevention-and-discovery/README.md`。
  - 第 5 代最新穿透样本：`git log` 提交区间 `6cf96da2..b6d0f480`（`2026-12-13..14`，`BUG-773..BUG-812` 共 **`40` 张 = `7 P0 + 33 P1`**）。

---

## 3. 经 2026-12-14 实测验证的精准基线与一键复算命令

Reviewer 可直接执行下列只读命令复核本目录全部量化数字：

- **精确盘面基线（`v0.4.16`）**：
  - 产品包源码（`packages/deep-research-pack/{src,scripts}`）：`234` 文件 / `48,938` LOC；
  - 测试与验证基建（`tests/` `382` 文件 `85,441` LOC + `checks/` `214` 文件 `50,063` LOC）：`596` 文件 / `135,504` LOC（产品代码的 **`2.77×`**）；
  - L0 门禁 `66` 道、`gates.e2e` 自测条目 `236` 条、`asset-ledger` `375` 条（`SELF_REFERENTIAL_BUDGET = 47`）、`guard-ledger` `660` 条、`semantic-guardrails.test.ts` `18` 条 TypeChecker 规则、`stream-fault.e2e.ts` 覆 `8/24` 种故障行为、行为探针 `7` 支仅 `1/7`（`wave-execution-probe`）接 `collateral-check`；
  - 第 5 代后 v2/v3 穿透样本 `BUG-773..812`（`40` 张 = **`7 P0 + 33 P1`**）：Shadow 漂移 `12`（30.0%）· 跨面遗漏 `10`（25.0%）· 异步竞态 `5`（12.5%）· 门禁/审计器自身 `10`（25.0%）· 对抗输入/安全独立主因 `3`（7.5%，横切 `11+` 卡）；
  - **6 组只读实证实验实测（`HEAD e34432f9`，详见卷 5）**：
    - `src-coverage` 均值 line `91.75%` / branch `82.27%`，但内存 Vitest 变异 `28` 题仅杀 **`20/28`（`71.4%`，中位 `677ms`）**，抓出 `verdict-audit.spec.ts:375` 标题写 `bash` 实未传参、`fetch-fallback` 99.08% 行覆盖下仍漏 `172.16–31` 上界与 `nat64`、`guards/policy.ts:486` 死分支；
    - `pre-commit` 路由黑洞导致 **`186/375`（`49.6%`）** 测试从未被改动触发，`BUG-773..812` 期 `23` 笔修补提交仅 **`9/23`（`39.1%`）** 全命中（`5/23` 零命中），而 `pnpm test:vendor` 实测仅耗 **`5.01s`**（Vitest `1.22s`）；
    - `verify.ts` 直调 66 门全量仅 **`1.86s`**；元治理占验证总行 **`22.0%`（`30,008` LOC）**；`asset-ledger` **`25/47`（`53.2%`）** 自指测试实为真测 `src/`；`CAP.nightly = 13/13` 锁死；
    - `vendor/dsh` 对拍在 **`HEAD` 直接抓出 2 个活缺陷**：`validatePresentGuard` 在 symlink 工作区（如 macOS `/var -> /private/var`）误杀合法绝对路径交付，且合法 v2 `readiness.json`（`PASS`）放行未审 `v2`；同时确认 `isFallbackSafePublicUrl` 已拦截 `27/27` 非公网 SSRF 字面量向量；
    - `token-meter` 低估本包中文文本 **`1.49×–2.01×`**（纯中文 `2.56×`），实测原生 `RuntimeContextProjection` 压缩后自动重发且稳态 `0` 字节增量，并验过 `compaction-basic` (`0.58`) + `pruner` (`4096/1536/1536`) 配置合并 `0` 跳过；
    - **`27/41`（`65.9%`）** 含异步/订阅/落盘锁源码文件尚无 `fast-check` 交错状态机测试。

```sh
git log --oneline 6cf96da2..b6d0f480                                        # 复核 BUG-773..812 提交史
ls _backlog/_archived/fixed_bugs/BUG-{773..812}*.md | wc -l                 # 复核 40 张实案卡
rg -n "^severity:" _backlog/_archived/fixed_bugs/BUG-{773..812}*.md        # 复核 7 P0 + 33 P1 分布
rg -n "collateral-check" probes/behavior/                                   # 复核 1/7 行为探针覆盖现状
source tools/env.sh && node tools/test/src-coverage.ts --top=15             # 复核 91.75% / 82.27% 与 0% 覆盖热点
pnpm test:vendor                                                            # 复核 8 件 vendor 契约仅 ~5s
```

---

## 4. 给独立 Reviewer Agent 的 5 项重点审阅清单

1. **防过时 / 防重复造轮子核查**：核验 [2026-12-14-dual-system-gap-and-borrowing-map.md](2026-12-14-dual-system-gap-and-borrowing-map.md) 与 [2026-12-14-dev-harness-deep-dive.md](2026-12-14-dev-harness-deep-dive.md) 是否严格区分了 `2026-12-09`（`dfae1dd2`）**已落地机制**与**真实剩余缺口**，无一处把已落地能力误报成“待建”。
2. **DSH 原生穷尽度审视**：核对 `R1–R6` 与 `D1–D6` 中每一处建议的自写代码（尤其是 `R1` `research:run-anchor`、`R2` 交付新鲜度、`R3` 非同参连败熔断、`R4` `200 OK` 空壳检测、`D2` 4 条差分家族），是否存在 `vendor/dsh` 原生已能配置解决或扩写反而带来新的 Shadow 风险。
3. **对第 5 代 40 卡（`7 P0 + 33 P1`）的实际拦截力**：抽查具体的 `BUG-773`、`BUG-789`、`BUG-790`、`BUG-791`、`BUG-792`、`BUG-793`、`BUG-794`（7 个 P0）及代表性 P1（`BUG-780/795/797/798/805/806/808/810/811/812`），审视 `D1/D2/D3/R2/R4/R5` 能否**真正在合入前拦截**，而非事后解释。
4. **ROI 与性能边界挑战**：重点拷问三处工程权衡——① `D1` 改为**零 Stryker 依赖的 Vitest 内存 Diff 变异**（Exp 1 实测中位 `677ms`/变异体）是否彻底绕开了 `2026-12-09-gate-network-benchmark.md` §5 对全仓 Stryker 的否决前提；② `R1` `research:run-anchor` 的离散化是否守住 `RuntimeContextProjection` KV 缓存；③ Exp 3 提出的 `T1/T2` Smoke 合并腾出 `CAP.nightly = 13` 名额后，优先晋升 `gates-git-env` 与浏览器几何断言的顺序。
5. **门禁自洽与可落地切片审查**：核验 [2026-12-14-empirical-experiments-and-landing-plan.md](2026-12-14-empirical-experiments-and-landing-plan.md) 的「剔除 / 更新 / 补充」三表与 5 张候选 Issue 草案是否已具备直接转立 `_backlog/issues/` 的颗粒度（85–95% 可行），以及 `node checks/verify/verify.ts` 除预期的 `release-version`（HEAD 领先 `0.4.16` tag）外是否无新门禁错误。

---

## 5. 材料（按推荐审阅顺序）

| 顺序 | 文件 | 作用 | 日期 |
|---|---|---|---|
| **1** | [2026-12-14-git-bug-archaeology-and-dsh-native-audit.md](2026-12-14-git-bug-archaeology-and-dsh-native-audit.md) | 实证与宿主底座卷（输入二+三）：5 代 ~800 缺陷考古（重点 `BUG-773..812` `7 P0 + 33 P1` 五大逃逸机理）与 `vendor/dsh/` 运行态/开发态原生能力全盘审计及三元交叉矩阵 | 2026-12-14 |
| **2** | [2026-12-14-dual-system-gap-and-borrowing-map.md](2026-12-14-dual-system-gap-and-borrowing-map.md) | 总控决策卷（三源合一）：双系统精准基线（含 `dfae1dd2` 已落地机制纠偏）、DSH 原生优先三阶判据、`R1–R6` × `D1–D6` 映射矩阵、7 项明确不采纳清单与 Pilot 路线 | 2026-12-14 |
| **3** | [2026-12-14-runtime-harness-deep-dive.md](2026-12-14-runtime-harness-deep-dive.md) | 系统二（插件运行态 Harness）深潜卷：`R1–R6` 历史实证、`vendor/dsh` 原生最大化方案（`systemPrompt.context` 离散态重锚、CJK 阈值调优、`dsh-workspace-changes`/`token-meter`/`llm-mock-server`）与极薄自研补位 | 2026-12-14 |
| **4** | [2026-12-14-dev-harness-deep-dive.md](2026-12-14-dev-harness-deep-dive.md) | 系统一（生产态开发 Harness）深潜卷：`D1–D6` 手术式借鉴设计，以零 Stryker 内存 Diff 变异、DSH 真源差分家族、闭集完备矩阵、三域高亮审验、物理神谕反退化锁与 `$0` Cut-Point 重放直击五大逃逸机理 | 2026-12-14 |
| **5** | [2026-12-14-empirical-experiments-and-landing-plan.md](2026-12-14-empirical-experiments-and-landing-plan.md) | **实证总收口与落地蓝图（先看此卷拍板）**：6 组只读实验（Exp 1–6）一手实测数据、现行 `HEAD` 新抓 2 个活 Bug、「剔除 / 更新 / 补充」三张落地决策表与 5 张候选 Issue 拆分草案 | 2026-12-14 |
