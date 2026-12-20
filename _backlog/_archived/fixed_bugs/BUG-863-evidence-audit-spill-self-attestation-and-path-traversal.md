---
status: 已修
severity: P0
opened: 2026-12-20
source: contract
---

# BUG-863：`evidence-audit` 三重击穿：Spill 自证 + 引用路径穿越/目录冒充 + 跨 run 语料污染

> 严重级别：P0｜发现：2026-12-20｜状态：已修（2026-12-20；spill 路径限 dsh-spill locator、final 引用 containment+realpath+isFile、slug 窗 token 边界；去向：none — 机械修复；审查：通过 — agent 自审，evidence-audit.spec 27 passed）

## 抓法
读 `checks/lib/gates/evidence-audit-core.ts` 的 `extractSpillPaths`、`buildCorpus` 的 `text.includes(slug)`、`final.md` 链检查；用临时 node 脚本构造三个 bundle / 会话夹具分别跑 `auditBundle`，观察 CRITICAL 0。

## 症状
1. **spill 自证**：`extractSpillPaths` 从 web/mcp 结果抽任意 `Full formatted result stored at: <path>. Use read` 进 `spillPaths`（不限定 DSH spill 目录），后续 `read` 代理自写 `evidence/e1.md` 直接进 `webUrls` / `webChunks` 完成自证。
2. **final.md 引用路径穿越 / 目录冒充**：`existsSync(join(evDir,path))` 无包含检查、无 `isFile()`；`[来源: evidence/../question.md]`、`[来源: evidence/.]`、`[来源: evidence/../../.../etc/hosts]` 全部 0 CRITICAL；`.replace(/`[^`]*`/g,'')` 还会因不成对反引号吞正文。
3. **跨 run 前缀污染**：`text.includes(slug)` 无边界，`drt_ai` 会吸入 `drt_ai_safety` 的会话。

## 分诊与授权
- 严重级：P0 — 证据审计是交付门 CRITICAL=0 的唯一溯源依据；自证 / 穿越 / 跨 run 污染均可让伪造报告过审。
- 表面 / 边界：run gates（`checks/lib/gates/evidence-audit-core.ts`） / ② 行为
- DSH 不变量：verify the world, not the self-report — 审计语料不能自证
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`auditBundle`）

```text
E2b_SPILL_SELF_ATTEST_CRITICALS: 0
4b_CRITICAL_COUNT: 0
E2a_CONTAM_CRITICALS: 0
```

## 根因（假设 → 已证）
`extractSpillPaths` 不限定 spill 根；final 引用不 resolve、不验 isFile；语料窗用裸 substring。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「审计可被被测对象自写的内容自证；路径与语料归属无边界」。

## 修法
spill 路径只认 DSH spill 目录（并 canonicalize / 限制在允许根）；final 引用必须 resolve 后落在 `bundle/evidence` 内且为普通文件；语料窗用边界匹配（`\bdrt_<slug>\b` 或 session cwd + bundle 精确匹配）而非裸 substring。

## 修复判据
上述三夹具各出 CRITICAL；负控：正常证据卡、正常 read spill 通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`tests/run/gates/evidence-audit.spec.ts` 27 passed）

```json fix-evidence
{
  "changes": ["checks/lib/gates/evidence-audit-core.ts", "tests/run/gates/evidence-audit.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-863", "exit": 1, "output": "Tests 3 failed | 24 skipped (27)" },
  "green": { "command": "pnpm exec vitest run tests/run/gates/evidence-audit.spec.ts -t BUG-863", "exit": 0, "output": "Tests 3 passed | 24 skipped (27)" },
  "guard": { "path": "tests/run/gates/evidence-audit.spec.ts" }
}
```
