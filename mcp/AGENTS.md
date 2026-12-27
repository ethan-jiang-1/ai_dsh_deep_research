# AGENTS.md — `mcp/` 服务面常驻指令

本目录存放独立的 MCP 服务包 `dsh-deep-research-mcp`、消费者模拟沙箱（`sandbox/`）与 T0 单元测试（`tests/unit/`），用于把 `packages/deep-research-pack` 的无头研究内核暴露给外部 DSH 插件及标准 MCP 客户端。

当前发布边界：source-only / `private: true`，不进入 `_dist`/tag/handoff 发布链；从源码用 `pnpm build` → `node mcp/lib/index.js ...` 运行。若未来发布，先把它纳入版本门、`export-dist`、`release-check` 与干净室安装测试。

## 架构边界

1. **零 `@deepseek-ai/dsh` 重依赖**：`mcp/package.json` 仅依赖 `@modelcontextprotocol/server`、`@modelcontextprotocol/node`、`dsh-deep-research-pack` 与 `zod`；与 DSH SDK 运行时的通信由 `src/sdk-client.ts` 通过标准 NDJSON JSON-RPC 2.0 子进程 stdio 完成。
2. **零影子领域事实源**：HITL 分类调用 `dsh-deep-research-pack/hitl`；内置方法、Critic `readiness.json`/散文裁决、`claims`/`verdicts`、证据矩阵、版本化终稿选择、事件投影与执行摘要全部调用 `dsh-deep-research-pack/domain`，禁止在 `mcp/` 内手抄第二份解析器。
3. **L2 挂起零泄露与拒猜答铁律**：`HitlResolver` 决定 `suspend` 时必须先原子落盘 `job.json`（`suspended_waiting_caller`），再关闭 SDK worker 子进程并确认 `ESRCH`，**严禁**回复 `{ cancelled: true }`；`clarification` 卡片强制 `mustAskUser: true` 且禁止伪造 `recommendedAnswers`（空推荐拒收 `use_recommended`）。
4. **越权审批与路径安全 fail-closed**：`sdk-client.ts` 固定拒绝 `approval/request`；`artifacts.ts` 严格校验 `evidenceId`、`lstatSync` 拒 symlink、`realpathSync` 锁死在 `bundleDir` 内，默认隐藏本机绝对路径（不诱导下游越界 `read_file`）。
5. **只读防火墙、DSH-PTC Schema 与零指令红线**：工具名固定闭集 `{research_inquire, research_status, research_answer, research_report, research_list}` + 只读 MCP Resources 镜像；`McpServer` 绝不设 `instructions`（0 字节），`capabilities.tools.listChanged = false`；全部 wire `inputSchema`/`outputSchema` 必须通过 `vendor/dsh` `assertSupportedJsonSchema`（零根级 `oneOf`、零 `$schema`）；`sdk-runner.ts` 清洗父进程环境变量仅透传白名单。

## 测试与门禁

- 构建：`pnpm --filter dsh-deep-research-mcp build`（产物进 `mcp/lib/`，gitignored）
- T0 回归：`pnpm test:mcp`（`vitest run --project mcp`）
- T1–T3 契约冒烟：`source tools/env.sh && node checks/smoke/mcp-contract.entry.ts --suite=all`
- 消费者模拟：`pnpm mcp:sim` 与 `pnpm mcp:consumer-dsh`
- 禁止把本机绝对 home 路径写进 `mcp/` 任意跟踪文件（受仓级 `host-paths` 门禁把守）。
- 抑制与豁免注释（[code-discipline.md §R7](../docs/contracts/code-discipline.md)）：`@silent-catch:` 仅限静默/裸回退 `catch`（孤儿/非静默/重复标注受 `semantic-guardrails` 把守）；禁宽抑制与假理由单行禁用注释。
