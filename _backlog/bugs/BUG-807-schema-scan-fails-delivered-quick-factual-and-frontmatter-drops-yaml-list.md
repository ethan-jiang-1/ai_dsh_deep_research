---
status: 排查中
severity: P1
opened: 2026-12-13
---

# BUG-807：`schema-scan` 在已交付 `quick_factual` 场仍强求 `review.md` 判红，且 `splitFrontmatter` 丢弃多行 YAML `supports:` 列表

> 严重级别：P1｜发现：2026-12-13｜状态：排查中

## 症状
在节点契约扫描与证据元数据解析共用的静态门禁中存在两处结构假红：
1. **已交付的合法 `quick_factual` run 被 `schema-scan` 误报核心违约（`checks/lib/gates/schema-scan-core.ts` L237–L247 与 L294–L301）**：L238–L247 依据 `quick_factual` 编制条件明确豁免了 `leads.md` 与 `review.md` 缺席；但随后在 L294–L298，只要 `run.md` 推进到 `phase: delivery` 或 `phase: accepted`，逻辑无视 `type === 'quick_factual'` 无条件断言 `if (rv === null || !hasReadinessVerdict(rv)) core.push('run.md phase=delivery 但 review.md 终局 readiness 不可解析（D28 交付段）')`，导致每一场正常走完交付的 `quick_factual` 均假红；
2. **`splitFrontmatter` 把多行 YAML 块列表值截成空串（`checks/lib/shared/frontmatter.ts` L36–L39）**：`splitFrontmatter` 仅识别单行 `key: value` 标量；当证据卡采用标准 YAML 多行列表写 `supports:\n  - T1\n  - T2`（`checks/lib/gates/evidence-audit-core.ts` 硬六字段之一）时，`fm.supports` 被写成 `''`，下游把它当成缺填 `supports` 报 MAJOR。

## 分诊与授权
- 严重级：P1 — 每一场推进到交付/验收态的 `quick_factual` run 在 `schema-scan` 必红；标准 YAML 多行 `supports:` 证据卡被判缺字段
- 表面 / 边界：run-gates (`schema-scan-core.ts`, `frontmatter.ts`) / 纯函数调用边界（`node --import tsx/esm`）
- DSH 不变量：条件豁免契约贯穿全流程一致生效，常见标准 YAML 块列表结构不应被当成空字段
- 触及面：门禁与验收合同（`checks/lib/gates/schema-scan-core.ts`、`checks/lib/shared/frontmatter.ts`）
- 授权：等人拍板（触及门禁与验收合同；按 P1 建卡待确认）
- 批：none

## 复现
复现状态：稳定 — 已交付（`phase: delivery`）的合法 `quick_factual` bundle 被 `scanBundle` 报红；多行 `supports:` 经 `splitFrontmatter` 折出 `fm.supports === ''`
边界：run-gates 纯函数入口边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { splitFrontmatter } from './checks/lib/shared/frontmatter.ts';
import { scanBundle } from './checks/lib/gates/schema-scan-core.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-807-'));
try {
  const evText = '---\nsource_url: https://example.com\nretrieved_at: 2026-12-13\nquality: A\nfound_by: scout\nsupports:\n  - T1\n  - T2\nlens: factual\n---\nQuote body\n';
  const b = join(sb, 'drt_qf');
  mkdirSync(join(b, 'evidence'), { recursive: true }); mkdirSync(join(b, 'final'), { recursive: true });
  writeFileSync(join(b, 'question.md'), '# Q\n\n## 研究类型\n\n- quick_factual\n\n## Decisions\n- protocol: v1\n');
  writeFileSync(join(b, 'run.md'), 'schema: 2\ncreated: 2026-12-13\nphase: delivery\nnext: none\ndelivered: drt_qf/final/v1.md\nparked: none\n');
  writeFileSync(join(b, 'topics.md'), '# T\n## T1\n');
  writeFileSync(join(b, 'plan.md'), 'protocol: v1\n# P\n');
  writeFileSync(join(b, 'findings.md'), '# F\n');
  writeFileSync(join(b, 'final.md'), '# Final\n');
  writeFileSync(join(b, 'final/v1.md'), '# Final v1\n');
  writeFileSync(join(b, 'evidence/e1.md'), evText);
  console.log({ fmSupports: splitFrontmatter(evText).fm?.supports, qfCore: scanBundle(b).core });
} finally { rmSync(sb, { recursive: true, force: true }); }
"
```

实测输出：
- `fmSupports`: `''`；
- `qfCore`: `[ 'run.md phase=delivery 但 review.md 终局 readiness 不可解析（D28 交付段）' ]`。

## 根因（假设 → 已证）
已证：1）`schema-scan-core.ts` L294–L301 在判断交付段一致性时直接检查 `rv === null || !hasReadinessVerdict(rv)`，忘记同步消费 L237 算出的 `type === 'quick_factual'` 条件编制豁免；2）`frontmatter.ts` L36–L39 的逐行匹配只解析同一行冒号后的标量 `kv[2]`，完全忽略缩进 `- item` 续行，使块列表键的值丢失成 `''`。

根因证据：`checks/lib/gates/schema-scan-core.ts` L237–L247 & L294–L301、`checks/lib/shared/frontmatter.ts` L30–L40，以及上方复现输出。
DSH 不变量：条件豁免必须覆盖整条交付生命周期；元数据解析不能静默吞并多行 YAML 列表成空值。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（统一 `schema-scan-core` 交付段 `review.md` 豁免并与 `CONDITIONAL` 保持同源；在 `frontmatter.ts` 合并缩进 `- ` 列表项为逗号拼接标量）

## 修法
1. 在 `checks/lib/gates/schema-scan-core.ts` L298 仅当 `type !== 'quick_factual'`（或 `rv !== null`）时才强制 `review.md` 终局 readiness，使已豁免 `review.md` 缺席的 `quick_factual` 交付 run 不再自相矛盾；
2. 在 `checks/lib/shared/frontmatter.ts` 的 `splitFrontmatter` 收集紧随空值 `key:` 后的缩进 `- <item>` 列表行并折叠（如用 `, ` 连接），保持 `Record<string, string>` 返回类型同时不丢失列表内容。

## 修复判据
- 报告例：`phase: delivery` 与 `phase: accepted` 的合法 `quick_factual` bundle 通过 `scanBundle` 零 `core` 违约；`supports:\n  - T1\n  - T2` 经 `splitFrontmatter` 后 `fm.supports` 非空且包含 `T1`、`T2`；
- 邻接变体：非 `quick_factual` 交付 run 缺失 `review.md` 仍触发 `review.md 缺席（节点6）` 与 `交付段` 报错；`quick_factual` 若在场写了格式损坏的 `review.md` 仍报错；
- 负控/互补态：单行 `supports: T1, T2` 保持原有行为不变，空列表 `supports:` 无列表项仍返回 `''`。

## 修复关联
待排查确认并经用户拍板（涉及门禁合同）后安排修复。
