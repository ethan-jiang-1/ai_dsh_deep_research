# Agent Note: Round 3 Wave A — P0 止血、回退 Goodhart 变更、8 工具链路打通与反 Goodhart 守卫

Status: implemented
Archived: 2026-12-30

## Problem

二轮后期在裸数值代理指标（Seam 导入比、`LOC(tests+checks)/LOC(src)`、字节压缩）压力下，产生了一系列高严重度退化与活文档失实：

1. **伪桶与大规模可读性损坏（`20375df4`）**：新建未发布的伪桶 `public-api.ts`（`export *`）刷高 Seam 导入比，并剥除 619 个文件中的空行、注释、3,568 行 JSDoc 与 697 处「负例留证」历史线索。
2. **随包内容 P0 损坏（漏过原有 45 道门禁）**：8 份 `content/lenses/*.md` 与 `presets/lead/skills/question-patterns/SKILL.md` 被截断、`content/waves/lens-fanout.js` 被单行压缩、`content/templates/run/{claims,verdicts,protocol,delivered}.json` 被压为单行且 `delivered.json` 同时写 `"critical": 0` 与 `no machine audit (install-only)` 自相矛盾、`presets/lead/skills/synthesis/SKILL.md` 有序步骤跳号。
3. **8 支窄工具 v1 首交付与 v2 证据扩张 rerun 死锁**：`claims_submit` 硬读冻结前不存在的 `final/v1.md`、无 `review/v<old>/` 归档导致 v2 裁决死锁；`findings_commit_index` 对非 `supported` 的全空 `evidence: []` 自拒；`protocol_commit` 与 `protocol-core` 哈希字段分叉（`deviations` 置内导致原地追加变红）；`protocol-audit.ts --write` 无法在首次写时回填 `v1..v(N-1)`；窄写工具对 `writeBundleSlugsOf` / `bundle-bind` / `research-projection` / `status-scan` / `research-turn` / `node-gate-session-gates` 不可见；v2 HITL2 与 `readiness.json` `finalRef`/`finalSha256` 绑定存在漏放。
4. **MCP 安装复制漂移与 8 处活文档失实**：`mcp/src/bootstrap.ts` 手抄清单漏拷 `locale-review-readiness`、`locale-research-tools`、`locale-evidence-tool`、`icon.svg`；`78b9c722` 后 8 处文档/台账仍指向已删除的 `export-jsdoc`、旧脚本计数 `248`/`46k`、已退役 `json fix-evidence` 强制块或丢失 `module-entrypoint-graph` 文档行。

## Decision

按用户批准的 **D2 = A**（正式退役 811 行 AST `export-jsdoc` 门禁，JSDoc 改由审查期 `review-standards.md` 复核，`exports.*.types` 仍由 `pack.e2e.ts` 外部 `NodeNext` + `skipLibCheck: false` 把守）与 **D1 = A**（冻结后改稿必升 `v(N+1)`，HITL2 预冻结文案待 Wave D 统一联动 `rerun-triage-contract.spec.ts`），完成 Wave A 八个提交（全部实现切片 `<= 25` 文件，纯回退 `1e170ee4` 单独一笔）及一笔审查收口修复：

- `1e170ee4`：零冲突 `git revert 20375df4`，无损恢复 619 文件（空行、注释、JSDoc 与 697 处 `负例留证`），删除未发布伪桶 `public-api.ts`。
- `e357cb2f`（并在 `c2ae0cd9` 去强转、在 `82862450` 改用 `ts.createScanner`）：重写 `tools/record/measure-seam-ratio.ts`，从 `package.json#exports` 实时派生 13 个真实运行入口，同时统计静态 `from` 与动态 `import()`/`vi.mock()`，禁用伪桶，并公平对比纯代码 LOC 与原始 LOC（不设刷分式 exit-1 阈值）。
- `313a5071`：从 `2ab4d8b8~1` 恢复 8 份 lens、164 行 `lens-fanout.js`、完整 6 段 `question-patterns/SKILL.md`；恢复多行 JSON 模板并消除 `delivered.json` 自相矛盾；修复 `synthesis/SKILL.md` 跳号与 H2 契约并补充冻结后 `v(N+1)` 规则；刷新 `research.overlay.yml` 与 `skill-golden/manifest.json`。
- `c2ae0cd9`：单源 `designBodyOf`（含 `version`、不含 `deviations`）落 `src/lib/run/protocol-schema.ts`；打通 `protocol_commit` / `protocol-audit` 首次回填（`allowBootstrapBackfill` 默认 `false` 保 BUG-1184 只读红）；打通 `claims_submit` 未冻结工作稿 `final.md` 校验与 `review/v<old>/` 原子归档回滚；修复 `findings_commit_index` 全空 `evidence: []` 与缺口卡拦截；引入 `RESEARCH_WRITE_TOOLS` / `isBundleWriteTool` 并在 `delivery-prereq` 与 `guards/policy.ts` 收紧 v2 守卫。
- `abfdcde3`：新增纯共享模块 `src/lib/shared/pack-manifest.ts`（`requiredInstalledFilesOf` / `requiredPackCopyRootsOf`），同步 `faces.json`、`tsconfig.host.json`、`domain.ts` 与 `mcp/src/{bootstrap,doctor}.ts`，消除 `PACK_ITEMS_TO_COPY` 手抄漂移。
- `339e76c2`：新增 L0 门禁 `content-integrity`（`checks/lib/repo/content-integrity.ts`，L0 门禁 `43 → 44`），补齐 `gates.e2e` 注入案例与 `verify-gates.test.ts` 对账；新增零 `stubAs`、真实 `mountAgentLoopTestHarness` `Agent` 驱动的 keyless 8 工具 v1+v2 全生命周期测试 `tests/pack/contract/eight-tool-lifecycle.spec.ts`（`<200ms`）。
- `3254c2fd`：在 `docs/contracts/review-standards.md` 新增 **RS7 · 反 Goodhart 与指标诚实性** 并同步 `.agents/skills/reviewing-a-delivery/SKILL.md`；按 D2 清理 8 处活文档/台账失实并补回 `module-entrypoint-graph` 文档行，根 `AGENTS.md` 由 `6,212 B` 降至 `6,203 B`（净 `-9 B <= 0 B`）。
- `82862450`：闭环 Fresh-Context 双轴审查（`Spec` 0 Blocker / 4 Major / 9 Minor；`Standards & RS7` 1 Blocker / 6 Major / 10 Minor / 6 RS5 Advisory）及全量电池命中的全部 Blocker/Major 与关键 Minor——补接 `bundle-bind.ts`、`research-projection.ts`、`research-turn.ts`、`node-gate-session-gates.ts` 对窄写工具的感知；`status-scan.ts` 改为单源导入 `RESEARCH_CONTROL_WRITE_TOOLS`；`journal-wire.ts` 去重 `walkToolEvents` 清零 `jscpd` 克隆；`protocol_commit` 强制 `deviations` 仅追加与 `decision_note` 防注入/版本一致；`claims_submit` 对损坏 `claims.json`/`verdicts-r*.json` fail-closed、冻结且已有 verdict 的同版禁止原地改写、回滚清理空归档目录；`guards/policy.ts` 补齐 `finalRef` 对齐校验；`content-integrity.ts` 扩展扫描 `presets/**/*.md` 与引用块并封堵 JSON 含 URL 压缩、JS 模板插值塞多语句、URL 后接中文括号误报；`measure-seam-ratio.ts` 改用 `ts.createScanner` 并消除 3 处 lint 错误；`pack-manifest.ts` 移除注释中的开发面路径引用并通过 `shipped-surface` 与 `pack.e2e`；同步更新 `glossary.md`、`discipline-matrix.md` 与 `_backlog/bugs/README.md`。

## Alternatives considered

- **保留 `public-api.ts` 伪桶并补导出清单**：否决——该文件不在 `package.json#exports` 中，对外部消费者无效，违背 RS7 与本仓多入口深模块约定。
- **恢复 811 行 AST `export-jsdoc` 门禁**：否决（D2 = A）——高维护成本且与 `review-standards.md` + `pack.e2e` `NodeNext` 消费校验重复。
- **保留强制 ```` ```json fix-evidence ```` 机检块**：否决——`docs/guides/dev-loop.md` 已退役该机检，保留两套说法只会持续漂移；改为人读四项修复证据。
- **在 `content-integrity` 中用正则硬拦中文句末 `；`**：否决——实测命中随包 33 处合法列表项分号结尾；校准为拦截 `——`、`、`、`，`、`=`、`+`、`（`、`/`、`「`、`【`、`《`。

## Consequences

- **正向收益**：P0 内容/模板/技能损坏与 8 工具 v1+v2 死锁归零；`mcp` 无头物化与 `doctor` 单源对齐 `package.json`；RS7 反 Goodhart 纪律正式进入审查标准；L0 `content-integrity` 覆盖 43 份随包文档与技能；`AGENTS.md` 净减 9 B。
- **`content-integrity` 诚实启发式边界**：该门禁可拦截悬挂截断符、中文成对标点失衡、有序列表跳号、单行压缩 JSON/JS（含嵌入 URL 与 `${...}` 多语句绕过）、`delivered.json` 自相矛盾、引用块截断以及 `presets/**/references/*.md`；**不拦截**无悬挂符号的词中语义截断（如把 `数字细节` 删成 `数字` 或清空整节正文），且**允许**随包技能合法的中文列表句末分号 `；`。
- **后续波次交接**：Wave B 承接其余 7 组跨面影子解析/契约分叉（`findings`/`leads`/`topics`/`evidence`/`verdict-audit`/MCP `/domain` 与 `/hitl`）、`shared↔gates` 环、巨石拆解、`exploratory-*`/`zstd-read.ts`/微文件清理、Layer-0 `run-session-store` + `method-library-reducer`、`module-entrypoint-graph` 扩域入 `verify` 与 15 文件 / 163 处 `stubAs<T>` 清零；Wave C 承接 Replace-Don't-Layer 测试减负与真边界补位；Wave D 承接诚实 Eval v3、D1 全链路措辞与硬守卫、`eval-ai` 与 `critic-calibration` 真模型验证。

## Verification

| 证据 | 层 | 覆盖的失败类 | 负控（见过红） | 结果 |
|---|---|---|---|---|
| `pnpm build && node tools/release/export-dist.ts` | 构建 / 发布物 | `0.4.28` 产物、`pack-manifest` 注释与 tarball 一致 | 否（构建产出） | PASS（131 条目，862 文件） |
| `node checks/verify/verify.ts` | L0 机械门禁 | 44 道仓库/文档/预算/内容完整性/引用门禁 | 是（`content-integrity` 注入案例见 `gates.e2e`） | PASS（44/44；`content-integrity` 扫 43 文件） |
| `DR_TEST_NICE=0 DR_TEST_WORKERS=4 pnpm test` | oracle（Vitest） | 全量回归、8 工具 v1+v2、窄工具绑定、`shipped-surface`、`content-integrity` | 是（各新守卫均见 `Pass → Fail → Pass`） | PASS（413/413 文件，3,613/3,613 用例） |
| `pnpm typecheck` | 静态类型 | 5 套 tsconfig（pack / mcp / scripts / tests / tests.client） | 是（曾拦 `ToolResultMessage` 与 `deviations` 类型错误） | PASS |
| `pnpm lint:type-aware` / `pnpm lint` | 静态纪律 | 类型感知 lint、sonarjs、极速 lint | 是（曾拦 `no-unnecessary-condition` / `no-deprecated`） | PASS |
| `pnpm dup` | 重复检测 | `pack/src` + `mcp/src` + `{checks,probes,tools}` 零克隆 | 是（曾拦 `journal-wire.ts` 2 处克隆） | PASS（539 文件 / 0 克隆） |
| `pnpm release:check` | 发布校验 | 版本锚、清单元数据与发布契约 | 否（契约检查） | PASS（`version=0.4.28`） |
| `node checks/smoke/pack.e2e.ts` | L2 tarball 边界 | 131 条目、零 dev 引用、publint、13/13 NodeNext `.d.ts` | 是（曾拦 `pack-manifest` 构建产物 dev 路径注释） | PASS |
| `node checks/smoke/preset.e2e.ts` | L1 预检 | preset/worker 文件形状与挂载前置 | 否（预检档） | PASS（预检绿） |
| `node checks/smoke/gates.e2e.ts --gate=content-integrity` | 门禁自测 | `content-integrity` 注入截断 lens 必红 | 是 | PASS |
| `mutation.e2e.ts`（Wave A3a 定向） | 变异击杀 | `delivery-prereq` / `protocol-audit-core` / `journal-wire` | 是（10/10 击杀） | PASS（10/10） |
| `node --import tsx/esm tools/record/measure-seam-ratio.ts` | 遥测 | 静态+动态 Seam 占比与公平纯代码 LOC 比 | 否（只读遥测，禁伪桶） | PASS（`119/836 = 14.2%`，纯代码 `2.67x` / 原始 `2.58x`，含 `probes+tools` `2.87x`） |
| `wc -c AGENTS.md` | 常驻预算 | 根 `AGENTS.md` 净增 `<= 0 B` | 否 | PASS（`6,212 → 6,203 B`，`-9 B`） |

**Fresh-Context 双轴审查结论**：
- `Spec Reviewer`（`97516e50..3254c2fd`）：0 Blocker / 4 Major / 9 Minor — 4 Major（`bundle-bind.ts`、`claims_submit` fail-open、`protocol_commit` `deviations[]` 静默删除、`guards/policy.ts` `finalRef` 失配）及多项 Minor 已在 `82862450` 修复并复验。
- `Standards & RS7 Reviewer`（`e357cb2f^..3254c2fd`）：1 Blocker / 6 Major / 10 Minor / 6 RS5 Advisory — 1 Blocker 与全部 6 Major（`bundle-bind.ts`、`claims_submit` 冻结与损坏保护、`status-scan` 去重、`research-turn` 与 `node-gate-session-gates`、`content-integrity` 绕过与误报、`measure-seam-ratio` `ts.createScanner`、`research-projection` `tool/result` 兜底）及多项 Minor 已在 `82862450` 修复并复验。

**显式未覆盖 / 后续波次承接**：
- 双轴审查采用同厂商模型 Fresh-Context 只读子代理（未做异源模型交叉复审）。
- 未运行真模型 `eval-ai` / `critic-calibration`（归 Wave D）、真浏览器 `client-load.entry`（归 Wave B/C）、`preset.e2e` 真会话档 `DSH_SMOKE_REAL=1`（归 Wave B/C）以及真实 `sessionQuery-sqlite` 持久化接线（`eight-tool-lifecycle.spec.ts` 使用内存 `ctx.provide('sessionQuery')`）。
