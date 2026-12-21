# Agent Note: 根目录新增顶层 `mcp/` 服务面与独立包 `dsh-deep-research-mcp`

Status: implemented

## Problem

在完成 Phase 0 壳核分离（`core.patch.yml`、白名单作用域与 `./hitl` 分类器）之后，外部消费者（包括另一个 DSH 插件如只读参谋型插件、以及任意标准 MCP 客户端）需要一个高可见、可独立安装与测试的服务面，将本仓 Deep Research 能力暴露为标准 MCP 服务（支持 `stdio` 按需拉起与 `Streamable HTTP` 常驻复用），并在仓库根层自带消费者模拟沙箱与零人工自动化测试台。

## Decision

- **经用户显式批准在根目录开辟顶层目录 `mcp/`（[checks/root-layout.json](../../../checks/root-layout.json)）**：
  - 独立 workspace 包名 `dsh-deep-research-mcp`（[mcp/package.json](../../../mcp/package.json)），仅依赖 `@modelcontextprotocol/server@2.2.0`、`@modelcontextprotocol/node@2.0.0`、`dsh-deep-research-pack` 与 `zod`，零 `@deepseek-ai/dsh` 重依赖；
  - 配套 [mcp/README.md](../../../mcp/README.md)（三步接入说明）与 [mcp/AGENTS.md](../../../mcp/AGENTS.md)（子树边界与门禁规范，纳入 `checks/doc-budgets.json`）；
  - 根仓接入 7 处基础设施：`pnpm-workspace.yaml`、`vitest.config.ts`（`mcp` 项目）、根 `package.json`（`build` / `typecheck` / `test:mcp` / `mcp:sim` / `mcp:consumer-dsh`）、[docs/reference/commands.md](../../../docs/reference/commands.md)、`.gitignore`（`mcp/lib/`）、[f-repo.ts](../../../checks/verify/gates/f-repo.ts)（`secrets-untracked` 与 `host-paths`）及根 [AGENTS.md](../../../AGENTS.md)。
  - **发布边界（2026-12-22）**：`mcp/package.json` 为 `private: true`，当前是 source-only，不进入 0.4.21 的 `_dist`/tag/handoff；版本与 pack 同号并受 `release-version` 门禁。它还不是发布物：V2 契约/缺陷治理完成前不得 npm publish 或冒充干净室安装已验。
- **4 个只读安全动词工具 + 0 字节 `instructions` + 三级 `HitlResolver`**：
  - 固定工具集 `research_inquire` / `research_status` / `research_answer`（强判别联合）/ `research_report`，全部避开下游只读防火墙 `WRITE_VERB_PATTERN` 且 `serverInfo.instructions` 为 0 字节；
  - `HitlResolver` 直接消费 `dsh-deep-research-pack/hitl` 单一分类真源，未知 `clarification` 强制 L2 挂起并直接关闭 worker（`disposed` + OS PID `ESRCH`，零 `{ cancelled: true }` 泄露）；`readiness: FAIL` 耗尽自动补研上限后收口为 `partial_unverified` 绝不撞 `validatePresentGuard`；
  - Streamable HTTP 模式强制 Bearer Token（常量时间 `timingSafeEqual` → `401`）与 `Origin` 白名单（`403`）；子进程环境强制剥离父进程凭据/代理变量，仅白名单透传 `DEEPSEEK_API_KEY`。

## Alternatives considered

- **将 MCP 服务藏在 `packages/deep-research-mcp/` 下而不开根目录 `mcp/`**：用户明确否决——MCP 跨插件服务与零人工测试台属仓库一级战略能力，顶层 `mcp/` 让外部接入者一眼可见，且按 `checks/root-layout.json` 正式审批准入，不破坏根目录冻结制度。
- **在 `dsh-deep-research-mcp` 中直接依赖 `@deepseek-ai/dsh-sdk-client`**：会把整个 DSH monorepo 依赖闭包拉入轻量 MCP 服务端；改用 ~230 行纯 Node NDJSON JSON-RPC 客户端（[sdk-client.ts](../../../mcp/src/sdk-client.ts)）保持安装包极轻、干净室打包快速且零版本冲突。

## Consequences

- 人类 Web 驾驶舱 `packages/deep-research-pack` 保持 100% 独立零退化；`mcp/` 成为跨插件服务的唯一公开面。
- T0 单元与 `fast-check` 属性测试（`pnpm test:mcp`）、消费者模拟沙箱（`mcp/sandbox/`）与下游 drop-in overlay（[deals-butler.overlay.yml](../../../mcp/sandbox/examples/deals-butler.overlay.yml)）随 `mcp/` 同变更交付，并与根 `pnpm verify` / `pnpm test` / `pnpm typecheck` 共同保持绿灯。
- 默认 `pnpm test` 已包含 mcp T0（4 files / 19 tests）；T3 在空白 HOME 真安装双 tarball 后执行安装树 bin。安装后 symlink 入口用 realpath 归一，避免 pnpm 链接路径下 CLI 静默 exit 0。
