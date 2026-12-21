# `dsh-deep-research-mcp` — Deep Research MCP V2 服务与自动化测试台

独立的 MCP 服务包，将本仓 `dsh-deep-research-pack` 深度研究内核通过标准 MCP 协议（`stdio` 与 `Streamable HTTP`）暴露给外部 DSH 插件（如生意管家）或任意标准 MCP 客户端（Claude Desktop / Cursor / 企业编排器），同时保持人类 Web 驾驶舱（`cordis.patch.yml`）零耦合、零退化。

> **当前发布状态：source-only / private。** `_dist`/tag 只覆盖 `dsh-deep-research-pack`；本包不进入 npm/tarball 发布链。下文的 `dsh-deep-research-mcp` 是安装后的 bin 名；源码态用 `node mcp/lib/index.js` 同参替换。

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

## V2 企业级双面接口（Tool-First 自完备 + MCP Resources 只读镜像）

- **零注入与只读防火墙兼容**：`initialize.instructions` 严格 0 字节（过 `maxInstructionBytes: 1`），`capabilities.tools.listChanged: false`；全部 5 个工具名采用纯安全动词，100% 穿透下游只读防火墙；
- **全量 DSH-PTC & 跨厂商合法 Schema**：所有 `inputSchema`/`outputSchema` 为扁平纯对象（零根级 `oneOf`、零 `$schema`），全量通过 `vendor/dsh` `assertSupportedJsonSchema` 与 AJV，填齐 MCP `ToolAnnotations`，成功双发 `structuredContent` + `content`（失败 `isError: true` 不发 `structuredContent`）；
- **零影子契约**：内置方法、Critic `readiness.json`/散文裁决、`claims`/`verdicts`、证据矩阵、版本化终稿选择、实时投影与执行摘要 100% 复用 `dsh-deep-research-pack/domain`。

### 5 个异步控制与检索工具

| 工具 | 核心能力 |
|---|---|
| `research_inquire` | 提交异步研究课题（支持 `hitlMode`、内置方法/深度/受众偏好自动写 `research-defaults.json` 与 `idempotencyKey` 指纹冲突检测），立即返回 `jobId` 与 `nextAction` |
| `research_status` | 有界事件驱动长轮询（`waitSeconds: 0..25`，默认 `15`，状态跃迁或 `ctx.mcpReq.signal` 中止即时唤醒），返回盘面实时 `progress`、Critic `readinessDetails`、`claimsSummary`、`pendingQuestion`（含 `mustAskUser`）与 `nextAction` |
| `research_answer` | 扁平 Schema，支持多题 `answers: [{ id, selected?, custom? }]` 与单题简写；拒绝对无显式推荐的 `clarification` 调 `use_recommended`（`NO_RECOMMENDED_ANSWER`）；`action: "abort"` 隔离中止单任务 |
| `research_report` | 默认 `view: "brief"`（真摘要 + 质量徽章 + 目录大纲 + 6,000 字预览），支持 `view: "full"`（`offset`/`maxChars`/`section` 分页续读）与 `view: "artifact"`（下钻 `findings`/`review`/`readiness`/`evidence_list`/`evidence`），默认隐藏本机绝对路径；`partial_unverified` 强制置顶警示横幅 |
| `research_list` | 按状态/数量列近期及在飞任务，供下游会话压缩或重连后找回 `jobId` |

### 只读 MCP Resources 镜像

- 静态资源：`deep-research://methods`（内置方法目录）、`deep-research://jobs`（近期任务列表）
- 模板资源：`deep-research://jobs/{jobId}/{report,readiness,review,findings,evidence}` 与 `deep-research://jobs/{jobId}/evidence/{evidenceId}`（共用防穿越 / 拒 symlink / 512KB 上限硬化读取器）

## 下游 DSH 接入（参考 [sandbox/examples/deals-butler.overlay.yml](./sandbox/examples/deals-butler.overlay.yml)）

- 使用 `transport: stdio`（按需拉起，随 stdin EOF / `transport.onclose` 整树收割子进程）；
- 开启 `expandTemplates: true`，凭据仅以 `${credential:DEEPSEEK_API_KEY}` 引用，零明文密钥。

## 常驻 Streamable HTTP 模式

```bash
export DSH_MCP_AUTH_TOKEN="your-random-secret"
node mcp/lib/index.js serve --http --host 127.0.0.1 --port 3456 --token-env DSH_MCP_AUTH_TOKEN
```

- 默认仅绑定 `127.0.0.1`；强制 `Host` 头防 DNS-rebinding（`403`）、严格 `Origin` 白名单（含拒空 `Origin:`，`403`）、常量时间 Bearer Token（`401`）、256KB body 上限（`413`）；
- 提供免鉴权只读健康探针 `GET /healthz`（`200`，零敏感信息）。

## 本地自动化测试与消费者沙箱

```bash
# T0：单元 + fast-check 属性测试 + DSH-PTC Schema 与 deals 防火墙断言（免 Key）
pnpm test:mcp

# T1/T2/T3：真 DSH sdk-preset + MCP 线协议 + 空白 HOME 真 tarball 安装验收（免 Key）
source tools/env.sh && node checks/smoke/mcp-contract.entry.ts --suite=all

# 一键消费者模拟器（stdio）与真实 DSH mcp-client + mcp-resources 挂载
pnpm mcp:sim
pnpm mcp:consumer-dsh
```
