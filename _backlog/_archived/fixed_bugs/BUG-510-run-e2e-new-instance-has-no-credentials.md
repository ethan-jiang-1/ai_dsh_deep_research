---
status: 已修
severity: P2
opened: 2026-12-01
---

# BUG-510：`run-e2e --instance` 新实例 home 无凭据——先烧通道与盯场，才在第一轮模型调用炸 `no API key`

> 状态：已修 — 凭据从 `DSH_DEV_HOME`/仓内 dev home 预置（0600，空壳文件重预置、死通道先验监听）；无来源 exit 2 且不起通道；run-e2e.spec 7/7。（去向：none — 机械修复，审查：agent — 交付自审）（2026-12-01）｜严重级：P2（无人值守第一跑必踩）

**症状：** `node tools/channel/run-e2e.mjs --instance agent-c --prompt …` 干跑一次：通道起了、
会话建了、盯场两轮共 10 分钟，两轮都 `TIMEOUT`，最后 `exit 1 / settled=false / hitl=0`；
会话日志才显示真因：`llm-deepseek: no API key for provider route "deepseek-official"`。
新实例 `runtime/instances/<name>/home` 是全新目录，**没有 `.credentials.yaml`**，工具却照常开跑。

**根因：** 驱动只派生目录，不处理凭据来源；也没有前置判据把「凭据缺席」与「run 失败」分开。
无人值守场景下这意味着每次新实例首跑都白白消耗一轮通道 + 盯场预算，并把"未跑"误报成"跑了但红"。

**修法（同 diff）：**

- 纯判据 `credentialSourceOf({env, root})`：候选序 `DSH_DEV_HOME` → `DSH_HOME` →
  仓内 `runtime/harness-home`，只认 `<home>/.credentials.yaml`；
- CLI 在起通道**之前**：实例 home 缺凭据就从候选复制（`0600`）并打印来源；**无来源 = exit 2**
  （前置缺席，不硬跑）；
- 判据测试覆盖候选序、路径约定与"无来源 = null"。

**续修（同一工具，实跑又抓到三处）：**

1. **死通道复用**：web.log 里是最后一次启动横幅，不代表通道还活着——复用前必须验监听，
   否则下一个 RPC 才 `ECONNREFUSED`（实测 agent-c）。
2. **空壳凭据文件**：DSH 无凭据首 boot 会自己写一个没有 `refs:` 的空 `.credentials.yaml`；
   只按"文件存在"判断 → 永远不预置、永远 no API key（实测连续两轮 TIMEOUT）。
   判据改为 `shouldProvisionCredentials(text)`：不存在或无 `refs:` 段即重新预置。
3. **ambient `DSH_HOME` 污染**：凭据来源候选序曾含 `DSH_HOME`，而会话里的该变量是日用
   `~/.dsh`——实测从平台 home 拉了 key，违反双 home 隔离红线（AGENTS §硬红线 2）。
   候选序收窄为 `DSH_DEV_HOME` → 仓内 `runtime/harness-home`，ambient `DSH_HOME` 一律不认。

**判据（实跑）：** `tests/run/channel/run-e2e.spec.mjs` 7/7 绿；`agent-b` 真实 run 全环绿
（TIMEOUT→唤醒→HITL2→门→settled）；`agent-c` 复跑正确从仓内 dev home 预置凭据并通过 HITL1
（随后被上游 DeepSeek stream 连续错误打断——外部原因，驱动如实报未收口）。

## 修复判据

1. 新实例首跑前完成凭据预置（来源可打印、权限 0600）；
2. 无候选来源时 exit 2 且不启动通道；
3. 已有凭据的实例不被覆盖；
4. `pnpm test:spec` 与 `pnpm verify` 绿。

## 修复落地

```json fix-evidence
{
  "changes": [
    "_backlog/bugs/BUG-510-run-e2e-new-instance-has-no-credentials.md",
    "checks/lib/channel/run-e2e.mjs",
    "tools/channel/run-e2e.mjs",
    "tests/run/channel/run-e2e.spec.mjs"
  ],
  "red": {
    "command": "node tools/channel/run-e2e.mjs --instance agent-c --prompt '…' --max-minutes 12",
    "exit": 1,
    "output": "两轮 TIMEOUT（10 分钟）后 settled=false；会话日志：llm-deepseek: no API key for provider route \"deepseek-official\""
  },
  "green": {
    "command": "node --import tsx/esm --test tests/run/channel/run-e2e.spec.mjs",
    "exit": 0,
    "output": "run-e2e.spec 6/6（含 credentialSourceOf 候选序/路径约定/无来源）"
  },
  "guard": { "path": "tests/run/channel/run-e2e.spec.mjs" }
}
```
