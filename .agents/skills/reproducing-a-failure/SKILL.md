---
name: reproducing-a-failure
description: Repo-specific capture and sandbox delta for global diagnosing-bugs — tracked transparent stream tee, redacted 4-file capture bundle, clean-object load escalation, and vendor read-only escalation rule.
---

# 复现找现场（全局 `diagnosing-bugs` 的仓级增量）

> **双 OS 分工**：反馈环构建、最小化、假说排序、单变量插桩与清理流程直接使用全局 **`diagnosing-bugs`** 技能；本页仅保留 `ai_dsh_deep_research` 独有的抓包工具、沙箱放置与上游边界规则。

## 1. 抓字节先于理论：仓内现成透明 Tee

- **tracked 捕获工具**：[probes/stream/llm-stream-tee.cjs](../../../probes/stream/llm-stream-tee.cjs)（预载只抄写字节、零行为改动；产出脱敏四件套 `req/meta/sse/err`；单跑 `--port` 做接入预检）。
- **范本事故**：[LLM 流 MALFORMED 风暴 postmortem](../../../notes/archived/bug-fix/2026-10-13-llm-stream-malformed-storm.md)（响应头集合本身即证据）。

## 2. 仓级沙箱与隔离规则

- 一次性复现脚本与现场目录落 `runtime/`（gitignored）或 `$TMPDIR`，绝不污染持久 `runtime/harness-home/`、`~/.dsh` 或 `research-workspace/`。
- 需要 `session/create` 或写 run bundle 的复现走 [e2e-sandbox.ts](../../../checks/lib/harness/e2e-sandbox.ts)（成功自清、失败/`--keep` 留现场）；隔离口径见 [runtime-layout.md](../../../docs/contracts/runtime-layout.md)。
- 阶梯负载须在**全新受控对象**上做三格对照（单发基线 → 同对象并发 → 全新对象首发并发），避免踩预毒化现场。
- 通道异常排查时并行跑同分钟独立裸探针（同请求体、同 key、记时间戳），区分进程内毒化与全局窗口。

## 3. 外部 / 上游故障上报与红线

- 现场证据包包含 `*.req.json` / `*.meta.json` / `*.sse` / `*.err` + 捕获工具 + `UPSTREAM-REPORT.md`（摘要、字节证据、时间线、已排除清单）。
- **`vendor/dsh/` 绝对只读**：仅用原有配置面缓解或上报上游（如 `tools/channel/llm-socket-isolation.cjs` 隔离预载），不自造 vendor 进程内补丁。
- 无法复现的绿只说明没踩到，不得当作根因已修复。
