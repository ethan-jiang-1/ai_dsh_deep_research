---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1201：bundle-date-sanity 静默跳过 evidence 下 symlink 子目录，未来日期证据逃过日期门（BUG-1186 邻接）

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 特征化邻接变异（临时 bundle 实测，Node v24.23.0）

## 症状
`evidence/sub -> 外部目录`（其中 e1.md `retrieved_at: 2099-12-31T12:00:00Z`）时 `futureDateFindings(bundle) === []`；而 `evidence` 本身是 symlink 时会被跟随并报出 finding（root 与 nested 行为不一致）。`walkMd` 只把「名以 .md 结尾的 symlink」收集为证据。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：run-gates / pure（checks/lib/gates/bundle-date-sanity.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — futureDateFindings 被 run-accept 预检消费
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-date-sanity — 同源：symlink 证据树（承接 BUG-1186）；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：run-gates / pure（checks/lib/gates/bundle-date-sanity.ts）
```
node --import tsx/esm runtime/bughunt8/pack-lib/probe-date-symlinkdir.mts
-> nested symlink dir: []      （期望：finding 或显式 symlink 证卡）
-> evidence root symlink: [finding]
```

## 根因（假设 → 已证）
`checks/lib/gates/bundle-date-sanity.ts:31-42` 的 `walkMd`：`if (entry.isSymbolicLink() && entry.name.toLowerCase().endsWith(".md")) symlinks.push(p)`，symlink 目录既非 isDirectory 也非 isFile → 直接丢弃；`existsSync`+`readdirSync` 又会跟随 evidence 根 symlink。BUG-1186 加的 symlink 证卡只覆盖 .md 叶。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1186）｜处置：类修 — 扫描时任何 symlink 子项都进入证卡，不应静默跳过

## 修法
walkMd 对任意 `entry.isSymbolicLink()` 都产出 finding（file 或 dir），并决定是否允许 following（至少不得静默跳过）；可用 lstat 递归实现 containment。

## 修复判据
evidence 嵌套 symlink 目录产生 finding（不再空数组）；`evidence/e1.md` symlink 仍报；regular 目录/文件正控不变；无未来日期时也不误红（只是 symlink finding）。

## 修复关联
none — 机械/局部修复（round8-wave2）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/bundle-date-sanity.ts",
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
