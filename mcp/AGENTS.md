# AGENTS.md — `mcp/` 服务面常驻指令

本目录存放独立的 MCP 服务包 `dsh-deep-research-mcp`、消费者模拟沙箱（`sandbox/`）与 T0 单元测试（`tests/unit/`），用于把 `packages/deep-research-pack` 的无头研究内核暴露给外部 DSH 插件及标准 MCP 客户端。

当前发布边界：source-only / `private: true`，不进入 0.4.21 的 `_dist`/tag/handoff 发布链；从源码用 `pnpm build` → `node mcp/lib/index.js ...` 运行。若未来发布，先把它纳入版本门、`export-dist`、`release-check` 与干净室安装测试。

## 架构边界

1. **零 `@deepseek-ai/dsh` 重依赖**：`mcp/package.json` 仅依赖 `@modelcontextprotocol/server`、`@modelcontextprotocol/node`、`dsh-deep-research-pack` 与 `zod`；与 DSH SDK 运行时的通信由 `src/sdk-client.ts` 通过标准 NDJSON JSON-RPC 2.0 子进程 stdio 完成。
2. **HITL 分类单一事实源**：所有 HITL 卡片分类必须调用 `dsh-deep-research-pack/hitl` 导出的 `classifyHitlCard`，禁止在 `mcp/` 内复制正则。
3. **L2 挂起零泄露铁律**：`HitlResolver` 决定 `suspend` 时，必须先原子落盘 `job.json`（`suspended_waiting_caller`），再直接关闭 SDK worker 子进程并确认 OS PID 退出（`ESRCH`），**严禁**回复 `{ cancelled: true }` 让活进程继续跑多余 LLM step；待调用方调用 `research_answer` 后再起新进程 `session/resume`。
4. **越权审批 fail-closed**：`sdk-client.ts` 在 `initialize` 前注册 `approval/request` 处理器并固定返回 `{ outcome: 'rejected' }`，绝不弹审批或放行越权写盘。
5. **只读防火墙与零指令红线**：工具名固定闭集 `{research_inquire, research_status, research_answer, research_report}`，`McpServer` 不得设置 `instructions`（0 字节），`sdk-runner.ts` 必须对父进程环境变量做密钥/代理清洗后仅透传显式白名单变量。

## 测试与门禁

- 构建：`pnpm --filter dsh-deep-research-mcp build`（产物进 `mcp/lib/`，gitignored）
- T0 回归：`pnpm test:mcp`（`vitest run --project mcp`）
- T1–T3 契约冒烟：`source tools/env.sh && node checks/smoke/mcp-contract.entry.ts --suite=all`
- 消费者模拟：`pnpm mcp:sim` 与 `pnpm mcp:consumer-dsh`
- 禁止把本机绝对 home 路径写进 `mcp/` 任意跟踪文件（受仓级 `host-paths` 门禁把守）。
