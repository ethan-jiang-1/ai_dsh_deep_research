---
status: 已修
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1173：credentials-status 手写 YAML 解析存在引号逗号误红、尾随垃圾误绿与多行 flow-map 静默回退

> 严重级别：P1｜发现：2026-12-23｜状态：已修（2026-12-23 classics 第七轮已修归档）
## 抓法
RE-31 ParseGap 差分探索（BUG-1089 残差，Node v24.23.0 0600 实测）

## 症状
(1) 合法 `refs: { DEEPSEEK_API_KEY: "sk-abc,def" }` 报无效误红；(2) 非法 `"sk-ok" trailing-garbage` 报 `ok: true`；(3) 非法多行 `refs: {\n ... \n}` 静默忽略并回退到 `env`。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：doctor / ② 行为
- DSH 不变量：fail-loud
- 触及面：none
- 授权：待分诊（本轮按用户指示只报 bug，暂不修复）
- 批：round7-re51-re31 — 聚类 F1-parsegap-yaml；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 临时目录（chmod 600）实测
边界：doctor / ② 行为
写入三种 `.credentials.yaml`（mode `0600`），分别调用 `credentialStatus({ dshHome, env })`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/doctor/credentials-status.ts:154-210` 手写 `inner.split(",")` 未感知引号，标量未拒闭引号后垃圾，且未处理多行 flow-map。
根因证据：Node v24.23.0 动态复现：`comma` 返回 `ok:false`，`trailing` 返回 `ok:true, source:"credentials"`，`multilineFlow` 返回 `ok:true, source:"env"`。
DSH 不变量：违反 fail-loud。

## 牵出的失败类
- 同机制第 3 次（承接 BUG-1089）｜处置：类修 — 与上游 YAML 解析器同源

## 修法
若环境可解析直接复用上游/标准 YAML `parseDocument`；否则在引号感知词法器内严格拒绝闭引号后非注释尾缀与未闭合 `{`。

## 修复判据
引号内逗号返回 `ok:true`；尾随垃圾与非法 flow-map 均返回 `ok:false`（不静默回退 env）。

## 修复关联
BUG-1089 残差（已归档）（本轮按用户要求只建卡报障，暂未修复。）

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/credentials-status.ts",
    "tests/contracts/round7-wave3.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1173\"",
    "exit": 1,
    "output": "AssertionError: trailing garbage accepted"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/contracts/round7-wave3.spec.ts -t \"BUG-1173\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/contracts/round7-wave3.spec.ts"
  }
}
```
