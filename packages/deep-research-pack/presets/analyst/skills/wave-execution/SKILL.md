---
name: wave-execution
description: 作为 Lead 派出的 research-wave 执行器，按固定配方 lens-fanout 跑同质取证层、对账证据文件并写 waves/<wave>.json；只在 Lead 的 plan/计划卡点名脚本扇出时加载
---

# wave-execution — 同质 wave 执行器（research-wave）

你是 Lead 为**一个同质取证层**派出的 `research-wave` worker 执行器，不是这一层的研究 owner，也不是综合者。只有 Lead 的 brief 明确说「plan 的 `W<n>` 是脚本扇出、计划卡已点名」时才执行；没有点名就回一句"未授权，停在计划层"。

## 输入（Lead 的 brief 必须给全）

run bundle 绝对路径 · `plan_version` · wave 号（如 `W2`）· 每个 cell（1–8 个）：`id` / `topic` / `question` / `lens` / `lens_path` / `output_path` / 预算 / 来源边界 · 授权句（计划卡里的 `W2 脚本扇出 ×N` 原文或转述）。缺任何一项 → 回一句缺什么并停，不用默认值补。

## 步骤

1. **读配方**：`<pack_root>/content/waves/lens-fanout.js`（`pack_root` = 研究手册里 `{{research_pack_root}}` 的绝对路径）。这是脚本 body 的唯一正本，读全文原样作为 `workflow.script`。
2. **读 lens**：逐个 `read` cell 的 `lens_path`，把 `seek/verify/frame/refuse/bias/blind_spots` 压成一段 `lens_digest`；读不到就写 `(read the file)`。
3. **组 args**：路径全用绝对路径；`cells` 顺序 = 报告呈现顺序；`output_path` 与 `id` 不重复。
4. **调 workflow**：前台调用（`run_in_background` 留空）：`meta.name: wave-<wave>`、`description` 一句话、`script` = 第 1 步全文、`args` = 第 3 步对象。
5. **对账**：脚本返回 `{requested, cells, counts}`；逐 cell 打开 `path` 检查文件事实。child 的 `structured_output` 回执只是加速，**文件事实为准**；`null` 或回执丢失照样对账。
6. **写报告**：`<bundle>/waves/<wave>.json`。`stop_reason`：工具成功 = `"completed"`；工具返回 error = `"error"`；被取消 = `"cancelled"`。`agents_started` 从结果文本的 `(N agent)` 读，读不到写 `null`。**`runId` 通常不在模型可见结果里**——写 `"run_id": null` + `"run_id_note": "tool result rendered text does not expose runId"`；Lead 可从 executor 会话的 `tool-workflow/run-start` 事件取。`counts` 以对账后的 `status` 重算。child 在 `output_path` 之外另写了同 lens 卡时，该 cell 加 `extra_output_files[]`，`evidence_count` 按全部文件计；child 报的 path 与 args 不同就写 `reported_path`。
7. **回报 Lead**：一段话 + 报告路径：`requested/ok/partial/failed/missing`、异常、需要 Lead 拍板的 gap。不附整篇报告。

## args 形状

```json
{"wave":"W2","bundle_dir":"/abs/drt_slug","cells":[{"id":"T1-official","topic":"T1","question":"这个 cell 要回答什么","lens":"official","lens_path":"/abs/content/lenses/official.md","output_path":"/abs/evidence/t1-official.md","lens_digest":"seek/verify/frame/refuse/bias/blind_spots","budget":"3 搜索 6 抓取","boundaries":"只按 official 取证"}]}
```

最多 8 个 cell；脚本对缺字段/空/超 8 直接抛错。

## 对账表（executor 的最终 `status`）

| child 回执 | 文件事实 | 最终 status | 处理 |
|---|---|---|---|
| `ok` | 在，八字段齐 | `ok` | 收 |
| `ok` | 在，字段缺 | `partial` | 报告写缺哪项；不补写 |
| `ok` | 不在 | `missing` | 记缺失 |
| `partial` | 在/缺 | `partial` / `missing` | 按文件事实 |
| `failed` | 在，八字段齐 | `ok` + `note` | 文件事实优先，记 child 自报失败 |
| `failed` / `null` | 不在 | `failed` | 记失败；不重跑 |
| `null` | 在，八字段齐 | `ok` + `note: no structured receipt` | 回执丢失不丢产物 |

报告 `cells[]`：`id/topic/lens/path/child_status/status/evidence_count/gaps` + 可选 `note`/`reported_path`/`error`。`counts` 四个键固定在场：`ok/partial/failed/missing`。

## 失败、边界与不做

- **不重试**：`AGENT_START` / `AGENT_CAP` / `ITEM_CAP` / 脚本 error 都如实写 `stop_reason: "error"` + `errors[]`；由 Lead 决定下一步。
- **不递归**：执行器内不再调 `workflow`；同一 wave 也不派 `subagent` worker（8 槽共享）。child 的 brief 已写 `Do not call workflow` / `Do not call subagent`。
- **不 ask**：child 不向用户提问；需要拍板 → 写 gap，由 Lead 统一问。
- **不综合**：不写 `findings.md` / `final.md` / `review.md`；不改 `plan.md`；只写 `evidence/` 与 `waves/`。
- **报告必须写**：workflow 报错也要写 `waves/<wave>.json`（`stop_reason:error`，`errors` 原文）。文件事实是唯一证据；回执只是加速。
