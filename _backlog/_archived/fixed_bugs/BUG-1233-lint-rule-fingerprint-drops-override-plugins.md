---
status: 已修
severity: P1
opened: 2026-12-25
source: gate
---

# BUG-1233：lint-rule-fingerprint 丢弃 override 级 plugins/jsPlugins：关掉 typescript/unicorn/oxc 插件规则后指纹仍绿、pack-lint 也绿

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-31 变异（真实 .oxlintrc.json + oxlint 实跑，Node v24.23.0）

## 症状
把 `.oxlintrc.json` 的 `overrides[0].plugins` 从 `['react','typescript','unicorn','oxc']` 改成 `['react']`（或删每个 override 的 jsPlugins / 换插件集）后 `lintRuleFingerprintOf(cfg) === EXPECTED_LINT_RULE_FINGERPRINT` 仍为 true；此时 L0 pack-lint 用的 `.oxlintrc.staged.json` 对 `export const x: any = 1` 退出 0，而 base 配置退 1 并报 typescript(no-explicit-any)。整组插件规则可被静默撤掉。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：gate / pure + CLI（checks/lib/repo/lint-rule-fingerprint.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — lint-rule-fingerprint（pack-lint 规则集入口）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-repo-audit — 同源：lint 规则指纹语义面；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调
边界：gate / pure + CLI（checks/lib/repo/lint-rule-fingerprint.ts）
```
node --import tsx/esm runtime/bughunt8/repo-audit/probe-lint-fingerprint.mts
base fingerprint matches: true
weakened fingerprint still matches constant: true
base oxlint exit: 1 ...
weakened oxlint exit: 0
```

## 根因（假设 → 已证）
`checks/lib/repo/lint-rule-fingerprint.ts:120-129` 的 normalizedOverrides 只返回 `{files, rules}`，把 override 级 `plugins` / `jsPlugins`（以及其它 override 字段）在哈希前丢掉；b-pack-lint.ts:101-129 只比这个 hash。真实 `.oxlintrc.json` 的 overrides 0/1 都带 `plugins` + `jsPlugins`；lintConfigProblems 也接受它们。头注却说「语义面全部入指纹——包括 plugins」。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 指纹必须覆盖 config 实际能被 oxlint 消费的全部语义面（override.plugins/jsPlugins/其他键）

## 修法
对 override 做完整规范化（至少保留 plugins/jsPlugins/未知键），或改为对整份按 oxlint 语义生效的配置做规范化哈希；对新增字段默认纳入而非丢弃。

## 修复判据
改任何 override 的 plugins/jsPlugins/未知语义字段都会改变指纹或 lintConfigProblems 报红；既有 EXPECTED 常量同步更新为当前真实配置；合法同义重排仍同指纹。

## 修复关联
none — 机械/局部修复（round8-wave6）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "checks/lib/repo/lint-rule-fingerprint.ts",
    "tests/contracts/round8-wave6.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 9 failed (9)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round8-wave6.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round8-wave6.spec.ts"
  }
}
```
