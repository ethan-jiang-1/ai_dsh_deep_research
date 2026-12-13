# Agent Note: run 门判据要 total、边界锚定、单源（BUG-805..808）

Status: implemented

## Problem

一次审计在同一类失败上抓出四处 run 门 fail-open：

1. **slug 文法与写入识别漂移（BUG-805）**：`auditCriticalCount` 的标题正则写死
   `[a-z0-9][a-z0-9_-]*`，合法含点号 slug（`drt_gpt-5.2-eval`）被判标识不符；
   `hitlAskGate` 只认 `write`，并用整段 `arguments` 字符串 `includes(bindMark)` 判 writer——
   `apply_patch`/`edit` 写 `question.md` 被误杀，无关会话在 `content` 正文提到该路径却被当成 writer。
2. **缺失/未知值被当成通过（BUG-806）**：`checkMethodLibrary` 缺 `protocol.method` 直接
   `TypeError`；有 `library_fields_sha256` 时提前 `return []`，跳过同文件的明文 `method.fields`；
   `checkEvidenceThreshold` 把 `qRank === undefined`（空/乱填 quality）与达标记为同类跳过；
   `deviations` 用子串匹配，`evidence/e10.md` 能豁免 `evidence/e1.md`。
3. **条件豁免没有贯穿生命周期（BUG-807）**：`quick_factual` 已豁免 `review.md` 缺席，但交付段
   仍无条件要求其 readiness；`splitFrontmatter` 只认单行标量，标准 YAML 块列表
   `supports:\n  - T1` 被丢成空串，证据卡被判缺字段。
4. **空值/角色前提可被绕过（BUG-808）**：纯 `[来源: ...]` 的 claim 去引用后为空串，
   `haystack.includes('')` 恒真；`batch.preset`/`facts.preset` 同报 `lead` 也能通过；
   `required` 交付态缺终稿只给 warning。

共同根因不是四个函数，而是四条判据纪律缺失：**缺失/未知不是通过；匹配必须有边界；条件与
单源必须在全生命周期复用；角色前提要白名单**。

## Decision

1. **total**：缺失、空、未知或非法值一律 `red`，不再 `continue`/提前返回/降级 warning；只有显式
   `deviations`/豁免分支可降级，且豁免本身要精确。
2. **边界锚定**：路径、BUG 编号、claim 文本、`deviations` 都用整 token/路径/字符边界匹配；
   禁止 `includes(substring)` 判身份。claim 去引用后为空 = 不可核对的红。
3. **单源**：
   - 写入识别统一 `WRITE_TOOLS` + `toolWritePathsOf`（`write`/`edit`/`apply_patch`/`multiedit`）；
   - slug 文法与 `RUN_SLUG_RE` 同 charset（允许 `.`）；gate 标题/目录/编号不再各抄一份；
   - YAML frontmatter 块列表由 `splitFrontmatter` 唯一解析并折叠为标量，消费方不另写 parser。
4. **条件贯穿**：`quick_factual` 等编制豁免从“文件缺席”延伸到交付段一致性判断；豁免不在中途丢失。
5. **角色白名单**：独立验证批只接受 `critic`；`lead`/`scout`/`analyst` 自审即使自称一致也红。

## Alternatives considered

- **在四个消费方分别打补丁**：下一道 gate 仍会发明第五套判断；本批四张卡本身就是四种同族
  漂移。否决。
- **把缺失/未知当 warning**：交付门是 fail-closed 面，warning 会被流水线读成通过。否决。
- **用更宽的正则/子串兼容历史数据**：正是 `e10` 豁免 `e1`、正文提及冒充 writer 的来源。
  历史数据要修数据或走显式 deviations，不放宽判据。否决。
- **给 `hitlAskGate` 单独手抄 write 工具表**：`BUG-774` 已证明会漏 `apply_patch`；
  统一消费 `WRITE_TOOLS`/`toolWritePathsOf`。否决。

## Consequences

- 四个 run 门对缺失/未知/非法输入不再静默通过；错误信息点名具体字段/路径/卡。
- 带点号 slug、`apply_patch`/`edit` 写 question.md 的合法 run 恢复正常；无关会话正文不再冒充。
- 标准 YAML 块列表证据卡不再被判缺 `supports`；`quick_factual` 交付不再假红。
- 验证者必须是 `critic`；空壳 claim 与缺终稿的交付态必红，非交付态仍只 warning。
- 后续新增 run 门判据复用 `WRITE_TOOLS`/`RUN_SLUG_RE`/`splitFrontmatter`，不新增影子表。

## Verification

- `node_modules/.bin/vitest run --project spec tests/run/gates/node-gate-delivery.spec.ts tests/run/gates/node-gate-session.spec.ts tests/run/gates/protocol-core.spec.ts tests/run/gates/schema-scan.spec.ts tests/run/shared/frontmatter.spec.ts tests/run/gates/verdict-audit.spec.ts`
  （200 tests；四处注入旧行为后各自用例转红，还原后绿）。
- `node checks/smoke/gates.e2e.ts` 相关案例与 `node checks/verify/verify.ts`；`pnpm test`。

## Related

- [BUG-805](../../../_backlog/_archived/fixed_bugs/BUG-805-node-gates-reject-dotted-slug-and-hitl-ask-gate-misses-apply-patch-or-cross-session.md)
- [BUG-806](../../../_backlog/_archived/fixed_bugs/BUG-806-protocol-audit-crashes-on-missing-method-and-skips-tampered-fields-or-blank-quality.md)
- [BUG-807](../../../_backlog/_archived/fixed_bugs/BUG-807-schema-scan-fails-delivered-quick-factual-and-frontmatter-drops-yaml-list.md)
- [BUG-808](../../../_backlog/_archived/fixed_bugs/BUG-808-verdict-audit-accepts-citation-only-claim-non-critic-preset-and-missing-final.md)
