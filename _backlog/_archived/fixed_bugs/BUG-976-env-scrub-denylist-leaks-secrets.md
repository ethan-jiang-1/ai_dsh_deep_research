---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-976：buildScrubbedChildEnv 是 denylist 而非声明的白名单：DATABASE_URL / SSH_AUTH_SOCK / GOOGLE_APPLICATION_CREDENTIALS / KUBECONFIG 全透传给 SDK worker 子进程

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/sdk-client.ts:12-30` 的 SECRET_ENV_RE /(KEY|SECRET|TOKEN|PASSWORD)/i + 4 个代理名 → 只挡命名匹配的变量；V2 声明「仅透传显式白名单」。PoC：`runtime/classics-round4/mcp-http-boot/explore-sdk-client.ts`。

## 症状

构造的父环境含 DATABASE_URL, REDIS_URL, SSH_AUTH_SOCK, GOOGLE_APPLICATION_CREDENTIALS, KUBECONFIG, AWS_PROFILE → buildScrubbedChildEnv 的输出里全部 present（只有 DEEPSEEK_API_KEY 没留）。

## 分诊与授权

- 严重级：P1 — 凭据隔离红线靠名字正则而不是白名单；漏名字的密钥/凭据指针大量进入子进程环境，worker 内工具或错误日志可读到。
- 表面 / 边界：mcp/sdk-client / ② 行为
- DSH 不变量：fail-loud — 凭据隔离要白名单（只保留 PATH/显式项），不能 denylist
- 触及面：none — `mcp/src/sdk-client.ts:12-30` 的 buildScrubbedChildEnv
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/explore-sdk-client.ts`

```text
scrubbed env keys: AWS_PROFILE,DATABASE_URL,DSH_HOME,GOOGLE_APPLICATION_CREDENTIALS,KUBECONFIG,PATH,REDIS_URL,SSH_AUTH_SOCK
DATABASE_URL present? true | REDIS_URL? true
SSH_AUTH_SOCK? true | GOOGLE_APPLICATION_CREDENTIALS? true
KUBECONFIG? true | AWS_PROFILE? true
```

## 根因（假设 → 已证）

已证：buildScrubbedChildEnv 遍历 parentEnv，仅当 key 命中 SECRET_ENV_RE 或 PROXY_ENV_RE 时跳过（sdk-client.ts:21-25），然后把 explicit 叠上去；这是 denylist。mcp/AGENTS.md 与 V2 note 写「清洗父进程环境变量仅透传白名单」。DATABASE_URL 等不含 KEY/SECRET/TOKEN/PASSWORD 就漏。

## 牵出的失败类

- 同机制第 1 次（C6 凭据边界 / 安全默认）｜处置：类修 — 改成白名单：PATH/HOME/TMPDIR + DSH_HOME + 显式 apiKey/baseUrl。

## 修法

建显式 allowlist（PATH, HOME, TMPDIR, LANG/LC_*, TERM, DSH_HOME, DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL 等）后只复制这些；其余一律丢弃。加 DATABASE_URL/SSH_AUTH_SOCK/GOOGLE_APPLICATION_CREDENTIALS 负控。

## 修复判据

- 上述 leak 变量全部不在 child env。
- 必需变量（PATH、DSH_HOME、显式 API key）仍到达。
- 代理变量按现有意图被剥离。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-976 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/sdk-client.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-976\"",
    "exit": 1,
    "output": "AssertionError: DATABASE_URL 不应透传给 SDK 子进程\nTests  1 failed | 13 skipped (14)"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/deals-guard-compat.spec.ts -t \"BUG-976\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
