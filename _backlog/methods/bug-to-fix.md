---
name: bug-to-fix
description: Fix one defect or a batch of defect cards in this DSH plugin pack from 排查中 to 已修 — triage surface and lowest real boundary, cluster by root cause, reproduce, write red test and fix-evidence, and archive.
whenToUse: A deferred defect card exists (or a batch shares a root cause) and must move from 排查中 to 已修. Not for in-scope fixes needing no card.
---

# 修复 DSH 插件缺陷：先定边界，证据先行

状态机、模板与授权正本 = [bugs/README.md](../bugs/README.md) 与 [_backlog/AGENTS.md](../AGENTS.md)；命令路由正本 = [guides/dev-loop.md §2](../../docs/guides/dev-loop.md)。本页只补 DSH 插件分诊与证据门槛。

## 1. 分诊：表面、最低真边界、授权

低边界绿不算修好（**能加载 ≠ 有行为证据 ≠ 能安装 ≠ 已获批准**）。在卡上写 `## 分诊与授权`（严重级、表面/边界、DSH 不变量、触面、授权、`批`）。

- **授权**：P1/P2 修理型修复翻 `修复就绪` 即自授权；P0 或触及入口链、门禁/验收合同、文档合同、pack 公共行为须转 `等人拍板`。
- **不变量**：标明相关 `fail-loud` / `model-visible ⟺ logged` / `registrations are effects` / `plugins not loop changes` / `host read-only`。

| 症状表面 | 首要 owner | 最低真边界 | 典型假绿 |
|---|---|---|---|
| `src/lib/` 纯判据/codec | pack 源码 + `faces.json` | 进程内行为 spec + L0 | 只测函数不测消费者 |
| `src/client/` 驾驶舱 | [client-ui.md](../../docs/contracts/client-ui.md) | 真实挂载 + `client-load.entry`（几何） | jsdom 当真浏览器 |
| 插件导出 / inject / 注册 | `src/index.ts` / `src/client/index.ts` | 导出形态 + HMR dispose + L1 | 只测 `apply` 不测 dispose |
| preset / roster / skill | `presets/<role>.patch.yml` | `preset.e2e` + `preset-structure` | 读 YAML 当挂载证明 |
| persona / manual / 注入 | pack 源码 + overlay | `render-overlay` → snapshot B / 探针 | 改字面就宣称行为生效 |
| bundle / provider / 兜底 | `cordis.patch.yml` + pack | L1 + `release.entry` | 源码域绿当安装态绿 |
| 安装 / tarball / profile | pack + `_dist/` + profile | `release.entry` / `lifecycle.entry` | dev 镜像绿当发布态绿 |
| run bundle / 交付门 | run 工具 + bundle | `run-accept` / 对应 `run-gates/` | 夹具绿当真 run 绿 |
| vendor 机制 | `vendor/dsh/`（只读） | 读钉版源码 + seam 探针 | 改 vendor 或看全局安装 |

## 2. 批模式：修前先聚类

扫活跃 bug 池按**共同机制**聚类，填表后再动手：`Card | Symptom | Surface/boundary | Shared root-cause candidate | Severity | Disposition`。

- 同因多卡：在共享 owner 一次类修，每卡复现转为共享守卫案例，各卡保留独立 `json fix-evidence`（输出须点名本卡案例）。
- 重复/非缺陷：`none` + 链接关闭，不写代码。
- 仅当批修复沉淀出可独立存在的类级规则/守卫时才写一篇批 Note（[issue-to-note.md](issue-to-note.md)）。

## 3. 复现 → 根因 → 类决策

1. **复现**（`## 复现`）：在 §1 最低真边界建稳定红环（间歇故障用 [reproducing-a-failure](../../.agents/skills/reproducing-a-failure/SKILL.md)）；未复现须记读取协议与最近 seam 证明。
2. **根因**：先提 3–5 个可证伪假设，一次只改一个变量并留对照；证伪假设连同撤回记录留卡上。`vendor/dsh/` 只读，不在 vendor 打补丁。
3. **类决策**：写明「同机制第 N 次」；第 2 次起必须类修或写明实例修理由。修结构类缺陷时全仓 `rg` 清同族调用点。client/host 边界优先用 `tests/cockpit/dsh-client-bench-helpers.ts` / `tests/pack/dsh-host-bench-helpers.ts`。

## 4. 红 → 绿与收尾

1. 先写 `## 修法` 与 `## 修复判据`（报障例 + 邻接变体 + 负控）并选定同边界守卫（形态见 [class-level-guards.md](class-level-guards.md)）。
2. 同命令先红（`exit != 0`）后绿（`exit == 0`），不弱化断言；在 `## 修复落地` 写 `json fix-evidence`（`changes`、`red`、`green`、`guard`）。
3. 跑对应 L0 与边界车道，未跑项诚实标注；按 [issue-to-note.md](issue-to-note.md) 选去向（机械/局部修复默认 `none`）。
4. 同变更将卡 `git mv` 至 `_archived/fixed_bugs/`（`status: 已修`），绝不重开已修卡。

## 5. 停止条件

无法复现且无 seam、根因无对照、需改 agent loop / patch vendor / 从只读面写宿主、触及未放行保护面、或只有低于缺陷边界的守卫时，停下记录而非硬改。
