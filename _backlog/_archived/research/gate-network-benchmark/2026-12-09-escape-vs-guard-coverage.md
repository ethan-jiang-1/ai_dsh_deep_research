---
topic: gate-network-benchmark
intent: 把 11 月逃逸波次与守卫覆盖做一次机械对照，判断「资产效率」问题还是「门禁没接上」问题。
---

# 11 月逃逸 × 守卫覆盖：115 张「无账」卡里没有真缺口，账本的键选错了

> 材料性质：归因分析（2026-12-09）。回答 [门禁网络对标](2026-12-09-gate-network-benchmark.md) §6.3 留下的问题——**11 月 95.8% 的逃逸率，是因为门禁没接上吗？**
> 结论先行：**不是。** 115 张「守卫账本里没有条目」的卡片中，抽查到的每一类都已有类级守卫；问题在于 `guard-ledger` 的**主键是「测试标题里的 `BUG-nnn`」**，于是类级守卫（正确形态）与只写在注释里的守卫都不可见。

---

## 1. 方法与复算

```sh
# 逃逸卡（按 opened 月份、severity）
node --input-type=module -e "
import { readdirSync, readFileSync } from 'node:fs'
const dir='_backlog/_archived/fixed_bugs'
const recs = readdirSync(dir).filter(f=>/^BUG-\d{3}-.*\.md$/.test(f)).map(f=>{const t=readFileSync(dir+'/'+f,'utf8');
  return {id:f.slice(0,7), opened:/^opened:\s*(\d{4}-\d{2})/m.exec(t)?.[1]??'unknown',
          sev:/^severity:\s*(P\d)/m.exec(t)?.[1]??'P?', title:/^# (.+)$/m.exec(t)?.[1]??''}})
const g=new Set(JSON.parse(readFileSync('tests/fixtures/guard-ledger/ledger.json','utf8')).bugs.map(b=>b.id))
const nov=recs.filter(r=>r.opened==='2026-11')
console.log('nov', nov.length, 'guarded', nov.filter(r=>g.has(r.id)).length)
console.log('unguarded by severity', nov.filter(r=>!g.has(r.id)).reduce((m,r)=>(m[r.sev]=(m[r.sev]??0)+1,m),{}))
"
```

## 2. 结果

| 口径 | 数 |
|---|---|
| 已修缺陷卡总量 | 758 |
| 按月分布 | 2026-10 = 28 · **2026-11 = 434** · 2026-12 = 279 · 未标注 = 17 |
| 11 月严重级 | P0 5 · P1 77 · P2 352 |
| 11 月**在** `guard-ledger` 里 | 319 / 434（73.5%） |
| 11 月**不在** `guard-ledger` 里 | **115**（P1 16 · P2 99） |
| 全期有账 | 619 / 758（81.7%） |

有账部分的 `oracleType` 分布：canonical 185 · structured 79 · external 38 · self-referential 12 · none 5——即 11 月这批守卫**多数不是自证裁判**，异源比例为 96%（302/314 有效条目）。

## 3. 抽样核验：115 张「无账」卡里有什么

### 3.1 readiness / HITL2 判词族（7 张 P1，全部无账）

`BUG-046 / 074 / 140 / 141 / 149 / 150 / 156` 是同一机制的连续六次返修（门③ 的 `isHitl2Row` 词表与 readiness 行内引用仲裁，逐个洞补）。它们在账本里**没有**条目，但 [node-gate-witness.spec.ts](../../../../tests/run/gates/node-gate-witness.spec.ts) 里有两处类级守卫，注释明确写着红配方：

> `// 红配方：把门③ 的决策退回 isHitl2Row 行判 → 本例的 pending 行会被判 RED，或旧答复被当拍板。`
> `// 红配方：恢复 isHitl2Row + HITL2_PENDING/HITL2_DECISION → 本组 pending 行会被判成拍板或误杀。`

——即「这一类问题有永久守卫」，只是守卫的**标题**不带 BUG 号（类级不变量本来也不该按单张事故命名）。

### 3.2 run-gate CLI 壳崩溃族（2 张 P1，全部无账）

`BUG-077 / 340`（protocol-audit 壳缺 import、null 解引用与「未跑路径」）。实测九支 `checks/run-gates/*` 壳在坏输入下均为 **exit 2 + 零栈崩**（`acceptance-check` / `secret-scan` / `path-hygiene` / `schema-scan` / `protocol-audit` / `run-accept` / `node-gate` / `evidence-audit` / `verdict-audit`）。这一族的永久守卫**不是新加的运行测试，而是 ts-03 落地的严格 TypeScript 墙**——`pnpm test` 经 `tests/checks/repo/scripts-typecheck.test.ts` 对维护脚本面跑全量 `tsc`，缺 import 与可空解引用在那里就红了。补一条 spawn 型运行守卫属于重复投保（见 §5 的否决记录）。

### 3.3 P2 抽样（3 张，全部无账）

| 卡 | 机制 | 现役守卫 |
|---|---|---|
| `BUG-058` plan 图成环无判据 | `planIssuesOf` 静默跳过 | [plan-gate.spec.ts](../../../../tests/run/gates/plan-gate.spec.ts)（含环/悬空/重号/自依赖矩阵） |
| `BUG-057` acceptance-check 退出码与 verdict 契约相反 | CLI 无条件 `exit 0` | [acceptance-check.spec.ts](../../../../tests/run/gates/acceptance-check.spec.ts) 第 108 行起，**并带「负例留证 2026-11-11：BUG-057」注释** |
| `BUG-048` 协议审计深度投影只解析首对深度 | 投影解析 | [protocol-core.spec.ts](../../../../tests/run/gates/protocol-core.spec.ts) / `protocol-audit-core` 家族 |

`BUG-057` 是最干净的反例：**守卫在场、红配方在场、BUG 号在场**——唯独不在测试**标题**里，于是 `guard-ledger` 记「无守卫」。

## 4. 结论

1. **115 张「无账」不等于 115 处覆盖缺口。** 抽样到的三族都已有类级守卫（含红配方）。
2. **账本的键选错了。** `guard-ledger` 以「测试标题声称 `BUG-nnn`」为入账键（`guard-red-record` 门禁的同一条键）。这有三个必然后果：
   - **类级守卫不可见**：抓一整族输入的不变量测试，标题通常写机制而不写事故号——而这正是本仓测试宪章推荐的形态（`docs/testing.md` §2.1「类级三判据」）。**做对的事反而记不上账**。
   - **注释里的 BUG 号不算**：`// 负例留证 … BUG-057` 这类留证块被 `guard-red-record` 认可，却不进 `guard-ledger`。
   - **守卫被删不可发现**：账本里没有它的条目，自然也不会因它消失而红。
3. **因此「守卫覆盖率」这一类读数当前系统性偏低**，而 `escape-ledger` 的 `byFailureClass` 拆解（基于 `guard-ledger` `oracleType` + 关键词）也继承同一偏差。11 月 95.8% 的逃逸率**不能**被当作「门禁没接上」的证据；它更像是**清债节奏**的读数（11 月两周内清掉 434 张卡）。
4. **真正值得改的是账本形状**，不是再加门禁。见 [守卫账本主键卡](../../settled_issues/2026-12-09-guard-ledger-mechanism-key.md)。

## 5. 显式未覆盖与已否决的补救

- **未做全量逐卡核验**：115 张只抽查了 3 族 12 张。剩余 103 张的归属**未验证**，不能据本材料声称「全部已覆盖」。
- **已否决：给 `checks/run-gates/*` 加 spawn 型运行守卫**（`checks/smoke/run-gate-cli.e2e.ts`）。理由三条：① 该类已由严格 TS 墙覆盖，属重复投保；② 它要占 `nightly` 预算（当前 13/13 已满），只能落 `dev-only` = 一条永不进 CI 的门禁；③ 本仓宪章要求慢资产先证明「进程内绝对不可观测」——而「缺 import」在类型面就可见。
- **已否决：把 115 张一次性补成 `BUG-nnn` 标题**。标题是「我在守一条具体不变量」的正式声明（`guard-red-record` 头注原文）；为了刷覆盖率回头改历史守卫标题，等于把声明变成记账动作。
