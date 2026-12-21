# `dsh-deep-research-mcp` — Deep Research MCP 服务与自动化测试台

独立的 MCP 服务包，将本仓 `dsh-deep-research-pack` 深度研究内核通过标准 MCP 协议（`stdio` 与 `Streamable HTTP`）暴露给外部 DSH 插件（如生意管家）或任意 MCP 客户端，同时保持人类 Web 驾驶舱（`cordis.patch.yml`）零耦合、零退化。

> **当前发布状态：source-only / private。** 0.4.21 的 `_dist`/tag 只覆盖 `dsh-deep-research-pack`；本包不进入 npm/tarball 发布链。下文的 `dsh-deep-research-mcp` 是安装后的 bin 名；源码态用 `node mcp/lib/index.js` 同参替换。

源码态做本地 tarball 用 `pnpm pack`（会把 `workspace:*` 解析成 pack 版本）；不要用 `npm pack` 走分发路径（它会保留 `workspace:*`，且 `private` 已阻止发布）。

## 从源码运行

在仓库根执行：

```bash
source tools/env.sh
pnpm install
pnpm build
node mcp/lib/index.js doctor
```

`doctor` 会检查 Node、`dsh`、`dsh-deep-research-pack` 与 `DEEPSEEK_API_KEY`，并打印可直接粘贴进下游 DSH profile 的 `stdio` / `Streamable HTTP` overlay 片段。

## 三步从源码接入

### 1. 环境体检与生成接入配置

```bash
node mcp/lib/index.js doctor
```

### 2. 在下游 DSH 插件（如生意管家）挂载 `stdio` overlay

参考 [sandbox/examples/deals-butler.overlay.yml](./sandbox/examples/deals-butler.overlay.yml)：

- 使用 `transport: stdio`（按需拉起，无需 TLS 证书，退出时随 stdin EOF 自动回收全部研究子进程）；
- 开启 `expandTemplates: true`，凭据仅以 `${credential:DEEPSEEK_API_KEY}` 引用，零明文密钥；
- `serverInfo.instructions` 严格 0 字节，工具名全部采用只读安全动词（`research_inquire` / `research_status` / `research_answer` / `research_report`），原生通过只读防火墙策略。

### 3. 调用 4 个异步任务工具

| 工具 | 职责 |
|---|---|
| `research_inquire` | 提交研究课题（支持 `hitlMode`: `auto_all` / `auto_hitl1_only` / `interactive_bridge` 与 `idempotencyKey`），立刻返回 `jobId` |
| `research_status` | 轮询任务状态（`queued` / `running` / `suspended_waiting_caller` / `delivered` / `partial_unverified` / `failed` / `aborted`）与挂起的澄清问题 `pendingQuestion` |
| `research_answer` | 对挂起问题做决策（`action: "reply_question" \| "use_recommended"` 须带 `questionId`）或中止任务（`action: "abort"`） |
| `research_report` | 获取终稿全文（支持分块与截断）及产物清单路径；当自动补研耗尽仍 `FAIL` 时返回 `partial_unverified` 与风险警示 |

## 常驻 Streamable HTTP 模式

```bash
export DSH_MCP_AUTH_TOKEN="your-random-secret"
node mcp/lib/index.js serve --http --host 127.0.0.1 --port 3456 --token-env DSH_MCP_AUTH_TOKEN
```

- 默认仅绑定 `127.0.0.1`；必须提供 Bearer Token（常量时间比对，缺失/错误返回 `401`）；
- 携带 `Origin` 头时须命中 `--allowed-origins` 白名单，否则返回 `403`。

## 本地自动化测试与消费者沙箱

```bash
# T0：单元 + fast-check 属性测试 + deals 防火墙兼容断言（免 Key）
pnpm test:mcp

# T1/T2/T3：真 DSH sdk-preset + MCP 线协议 + 空白 HOME 真 tarball 安装验收（免 Key）
source tools/env.sh && node checks/smoke/mcp-contract.entry.ts --suite=all

# 一键消费者模拟器（stdio）与真实 DSH mcp-client 挂载
pnpm mcp:sim
pnpm mcp:consumer-dsh
```
