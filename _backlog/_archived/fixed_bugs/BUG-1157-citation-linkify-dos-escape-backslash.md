---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1157：citation-linkify 存在 O(N²) DoS、忽略转义反引号且放行反斜杠路径穿越

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 fuzz 与性能探索（Node v24.23.0 动态复现）

## 症状
20k 个 `[` 加 `](` 阻塞主线程 **550ms**；`\` 转义的反引号被当作行内代码开启吞掉合法引用；`` `[来源: evidence/a\..\b.md]` `` 通过穿越检查被链接化。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：pack lib / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-path-uri；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：pack lib / ② 行为
```ts
linkifyEvidenceCitations("[".repeat(20000) + "](") // 550 ms
linkifyEvidenceCitations("\\`[来源: evidence/a.md]\\`") // 未链接化
linkifyEvidenceCitations("[来源: evidence/a\\..\\b.md]") // 被错误链接化
```

## 根因（假设 → 已证）
`packages/deep-research-pack/src/lib/run/citation-linkify.ts:13,38,77`：`CITATION_RE` 未禁 `\` 与 `%2e`；括号扫描未记忆失败位置致 O(N²)；代码跨度检查未判断前导奇数 `\` 转义。
根因证据：Node v24.23.0 动态复现输出：
```json
{"ms":550,"esc":"\\`[来源: evidence/a.md]\\`","bs":"[来源: evidence/a\\..\\b.md](evidence/a\\..\\b.md)"}
```
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1016）｜处置：类修 — 线性扫描 + 统一路径穿越检查

## 修法
改线性单遍扫描（禁止无界 `indexOf("](")` 回扫），判断 `isEscapedAt` 跳过转义反引号，并在目标校验前归一化 `\` 并拒 `..` / `%2e`。

## 修复判据
100k `[` + `](` < 20ms；转义反引号内引用正常链接化；`a\..\b.md` 与 `%2e%2e` 均不链接化。

## 修复关联
none（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/citation-linkify.ts",
    "tests/contracts/round7-wave1.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1157\"",
    "exit": 1,
    "output": "AssertionError: ReDoS latency > 1s / backslash traversal"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave1.spec.ts -t \"BUG-1157\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave1.spec.ts"
  }
}
```
