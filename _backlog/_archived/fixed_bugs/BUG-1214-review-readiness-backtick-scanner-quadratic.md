---
status: 已修
severity: P1
opened: 2026-12-25
source: audit
---

# BUG-1214：review-readiness 的「线性」反引号扫描器实际 O(N²)：不同长度反引号 run 321KB 需 ~9.4s，整条 verdictAnalysisOf ~38s

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 性能/算力变异（scaling 探针，Node v24.23.0）

## 症状
一行由长度 1..800 的反引号 run（每段后跟 a）组成，新扫描器 k=400 约 2131ms、k=800 约 9365ms；旧正则 k=800 约 0.4ms。升到 HEAD 后 verdictAnalysisOf 对同输入 ~38s（mdast 遮罩占另一部）。review.md 每行都会过它（状态页投影 + run gates），单行即可阻塞事件循环。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib（review-readiness.ts） / ② 行为
- DSH 不变量：fail-loud
- 触及面：pack 公共行为 — review 判定与状态投影
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-r7-audit — 同源：反引号 span 解析（承接 BUG-1153）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：pack lib（review-readiness.ts） / ② 行为
```
node --import tsx/esm runtime/bughunt8/round7-audit/probe-scanner-scaling.mts
k=100 4.6ms ; k=200 130ms ; k=400 2131ms ; k=800 9365ms
```

## 根因（假设 → 已证）
review-readiness.ts:95-117：每个未匹配 opener 用 `indexOf("`", search)` 从头扫到行尾；互不相同的 run 长度让每轮都重新扫完剩余。BUG-1153 的修法说「线性扫描器按精确连续反引号长度匹配」，实现是超线性。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1153）｜处置：类修 — 单遍建 run 索引（位置/长度）后 O(1) 匹配，禁止嵌套重扫

## 修法
一次遍历记录所有 backtick run 的 (start,length)，按长度查最近闭合 run；或整体用 mdast 的 inlineCode 区间。

## 修复判据
k=800 输入在毫秒级完成（小几个数量级）；快照/判定语义不变（用现有 conformance 回归）。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/contracts/round8-wave2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 10 failed (10)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave2.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave2.spec.ts"
  }
}
```
