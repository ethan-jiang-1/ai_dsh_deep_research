---
status: 已修
severity: P1
opened: 2026-12-25
source: contract
---

# BUG-1226：mcp doctor 手写凭据解析与 canonical DSH credentials-local 加载链漂移：支持 .env 层被判 FAIL，version:2/重复键/644 文件却被判 OK

> 严重级别：P1｜发现：2026-12-25｜状态：已修（2026-12-25 classics 第八轮已修归档）

## 抓法
RE-51 双投影（mcp doctor vs pack doctor）+ 真实 CLI，Node v24.23.0

## 症状
`$DSH_HOME/.env` 有 DEEPSEEK_API_KEY（无 env / .credentials.yaml）时 `runDoctor` → `{ok:false, detail:"Neither DEEPSEEK_API_KEY nor DSH_HOME/.credentials.yaml is configured"}`, exitCode 2，而 pack `credentialStatus` → `{ok:true, source:"user-env"}`。反之 credentials 文件 version:2、重复 DEEPSEEK_API_KEY 键、仅在 records: 下、mode 644 → mcp doctor ok:true，canonical 判 invalid。

## 分诊与授权
- 严重级：P1 — 高影响逻辑/竞态/安全/门禁失真或数据损毁风险
- 表面 / 边界：mcp / CLI gate（doctor.ts vs pack doctor/credentials-status.ts）
- DSH 不变量：fail-loud
- 触及面：门禁与验收合同 — doctor 凭据口径（run-forms.md）
- 授权：等人拍板（本轮只报 bug，暂不修复）
- 批：round8-re51-re31 — 聚类 round8-mcp — 同源：doctor 凭据链单一正本；批 Note：待补

## 复现
复现状态：稳定 — Node v24.23.0 直调（命令见下）
边界：mcp / CLI gate（doctor.ts vs pack doctor/credentials-status.ts）
```
node --import tsx/esm runtime/bughunt8/mcp/probe-doctor-credentials.ts
node --import tsx/esm runtime/bughunt8/mcp/probe-doctor-credentials-version.ts
version2 | mcp doctor ok=true | canonical ok=false
```

## 根因（假设 → 已证）
`mcp/src/doctor.ts:269-312` 只扫任意 `^\s*DEEPSEEK_API_KEY:` 行且只检 symlink/non-file/>64KB；:449-476 只看 env + .credentials.yaml。canonical `packages/deep-research-pack/src/doctor/credentials-status.ts:297-350` 有 .credentials.yaml > env > cwd .env > $DSH_HOME/.env 分层 + version:1/重复键/0600 校验。

## 牵出的失败类
- 同机制第 2 次（承接 BUG-1173 / 1174 / 1180 的 YAML/凭据漂移）｜处置：类修 — mcp doctor 复用 canonical credentialStatus，不要手写第二份

## 修法
直接 import/复用 pack 的 credentialStatus（或抽共享模块）并把相同输入传给两者做对账；不保留手写 miniparser。

## 修复判据
.env 层与 flow-map/version 校验两种 doctor 同判；version2/重复键/644/records-only 都 invalid；合法 version1 refs 正常 ok；输出字段兼容。

## 修复关联
none — 机械/局部修复（round8-wave4）。

## 修复落地（2026-12-25）

```json fix-evidence
{
  "changes": [
    "mcp/src/doctor.ts",
    "mcp/src/credential-status.ts",
    "mcp/tests/unit/round8-wave4.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 1,
    "output": "Test Files 1 failed (1); Tests 8 failed (8)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/round8-wave4.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/round8-wave4.spec.ts"
  }
}
```
