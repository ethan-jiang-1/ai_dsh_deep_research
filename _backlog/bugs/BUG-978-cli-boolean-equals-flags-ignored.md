---
status: 排查中
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-978：`--http=true` / `--probe-mock=true` / `--fake-runner=true` 被静默忽略（parseArgs 存成字符串，代码用 === true）

> 严重级别：P1｜发现：2026-12-22｜状态：排查中

## 抓法

读 `mcp/src/index.ts:89-101` 的 parseArgs（--k=v → 字符串）、:119/140/186/210-211 的 === true 比较；PoC：`runtime/classics-round4/mcp-http-boot/poc-cli-boolean-equals.ts`。

## 症状

serve --http --port 0 → 起 HTTP（listening true）；serve --http=true --port 0 → listening false 且 exit 0（悄悄退回 stdio）；--http=1 同。doctor --probe-mock=true → probe-mock 检查不在输出中。

## 分诊与授权

- 严重级：P1 — 标准 --flag=value 拼法下布尔 flag 静默失效：操作员以为开了 HTTP/探针/假 runner，实际跑的是 stdio 或没跑 probe。
- 表面 / 边界：mcp/cli / ② 行为
- DSH 不变量：fail-loud — flag 的等号形式要么按布尔语义接受，要么显式报错，不能静默当未给
- 触及面：none — `mcp/src/index.ts:85-102` 的 parseArgs
- 授权：用户 2026-12-22 直派探索（只报不修）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-http-boot/poc-cli-boolean-equals.ts`

```text
["serve","--http",...] => listening? true | timedOut: true
["serve","--http=true",...] => listening? false | timedOut: false | code: 0
["serve","--http=1",...] => listening? false | timedOut: false | code: 0
doctor --probe-mock=true => probe-mock check present? false | code: 2
```

## 根因（假设 → 已证）

已证：parseArgs 对 --k=v 直接 flags[token.slice(2,eq)]=token.slice(eq+1)（字符串）；而 useHttp = flags.http === true（index.ts:210）、probeMock: flags['probe-mock'] === true（:186）、fake runner 也 === true 判断。--k=true 永远 false，静默走另一分支。

## 牵出的失败类

- 同机制第 1 次（C4 CLI 参数解析）｜处置：类修 — parseArgs 统一把 boolean 名称的 =true/=false 归一成 boolean；不认识的 =value 报错。

## 修法

维护 boolean flag 集合并把 =true|1|false|0 归一为 boolean；或对布尔 flag 见到 = 就 usage error；同时让 --http=false 也合法。

## 修复判据

- --http=true、--http=1 → HTTP 模式；--http=false → 明确 stdio 或报错。
- --probe-mock=true 跑 probe。
- 无值 --http 行为不变。
