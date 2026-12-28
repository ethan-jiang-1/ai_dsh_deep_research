# Protocol 与计划确认卡细则（按需细则）

> 用途：在编写或修订 `protocol.json`、`question.md §Protocol`、`plan.md` 头与 `deviations` 时由 `research-brief` 按需读取。

## `protocol.json` 字段与投影契约

- 优先调用 Lead 专属窄工具 **`protocol_commit`** 写入或升版 `protocol.json`（Host 自动填 `BAND_TABLE` 边界、UTC 时间戳与真实 `library_fields_sha256`，校验完整 Schema 与审批门，`bump_version: true` 时归档 `protocol/v<旧>.json`，并幂等同步 `question.md §Protocol` 与可选 `§Decisions`）：
  - `method.kind`：`preset`（内置五条之一，`library_name: null`）/ `library`（工作区 `method-library.md` 条目，`method.id` 与 `library_name` 同填精确条目名，由 `protocol_commit` 自动读库并计算真实 `library_fields_sha256`；Lead 不手算 sha256）/ `custom`（自由组合）；
  - `method.fields`：四字段 = 本次实际采用方法的四字段快照（`library` 模式可省略，由工具从库读取）；
  - `method.adjustments`：数组，单次口头微调 / 补法 + 角色动作（字符串或 `{ what, role?, owner?, lens? }`，如 `"找来源→scout：定价仅看官网公告"`；复合方法 = 主方法 id + 补法）；
  - `source_scope`：解析后的结构化输入，不是用户原话；
  - `gates`：出厂 policy，不作偏好开放。
- `output.sections`：除 6 个内置标准键（`decision` / `options` / `criteria` / `tradeoffs` / `risks` / `coverage`）外，自定义章节直接写交付语言 H2 节名（与 `final.md` 的 `##` 标题对齐），不要在中文报告里发明只存在于 JSON 的自由英文 slug。
- `question.md §Protocol`：5 行投影（方法 / 来源 / 投入 / 输出 / `protocol: vN`），从 `protocol.json` 抄；`plan.md` 头写 `protocol: vN`；版本 / 方法 / `band` / `shape` 与 JSON 一致（门禁 `projection` / `plan-ref`）。
- `deviations`：来源不可达 / 输出形状改 / 方法步骤跳过 / effort 超带时，**发生即写**（`dimension` / `from` / `to` / `why` / `authority`）+ `journal.md` 一行；不静默吸收进正文。
- `hash` 由审计脚本算（`protocol-audit --write`），模型不手写 `hash`；审批证明 = `§Decisions` 拍板行 + `§Protocol` 投影 + `status=approved`。

## 计划确认卡与修订边界

- **修订（一轮制）**：修订意见逐字落 `question.md §Decisions` 后直接开工，不再二次呈卡。涉及方法 / 来源 / 投入 / 输出 / 计划 → 同步改 `protocol.json`（协议级变更升 `v2` 并保留 `protocol/v<旧>.json` 快照）并写 `approval_basis: revision`；只改 `plan.md` 节点 → 不升协议；推翻类型或深度级 → 走放弃重开。
- **落盘**：拍板落 `question.md §Decisions` 第 1 条（含 `protocol: vN`）+ HITL1 Snapshot「计划确认」字段；通过 **`protocol_commit`** 提交 `status: "approved"` 与 `approval_basis`（卡上开跑 = `card`；修订后直接开工 = `revision`；Host 自动戳写 `approved_at`）。`quick_factual`：`gates.hitl1 = "none"`、`approval_basis = "auto"`、不要求 `Decisions` 行，仍通过 `protocol_commit` 落盘 `protocol.json`。
- **降级**：用户不在场由代理模拟并显式标注“代理模拟”；跳卡直接开工 = 诚实降级不硬拦，但 `journal.md` 立项行记「计划确认卡缺席」。
