---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-918：doctor 的工作区校验只 existsSync——startup 会拒绝的 HOME / DSH_HOME / packRoot / 非目录，doctor 仍报 ok

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/doctor/cli.ts:188-195`：工作区校验只有 `existsSync(path)`；对照
`startup/settings.ts:182-203` 的 `workspaceProblem`（拒 HOME/祖先、DSH_HOME/其内、packRoot、非目录）与
`startup/boot.ts:47-50`（problem 非空则跳过注册）。PoC
`runtime/classics-round3/doctor-startup/poc-doctor-parity.ts` 以同一 `DEEP_RESEARCH_WORKSPACE=$HOME` 分别跑
doctor 与 `resolveStartupWorkspace`。

## 症状

```text
doctor: ok   工作区 — /Users/bowhead
workspaceProblem(home): "不能把 HOME 或其祖先作为工作区：/Users/bowhead"
CONFIRMED — doctor says ok but startup would refuse this workspace
```

同样的漏洞覆盖 `DSH_HOME`、packRoot、已存在的普通文件，以及 `--workspace` 参数（同一 existsSync 分支）。
doctor 是安装验收的唯一预检，却对 startup 不会注册的工作区报 ok。

## 分诊与授权

- 严重级：P1 — 诊断假绿：用户按 doctor ok 认为工作区可用，真实 startup 却拒绝注册、无 Lead 会话。
- 表面 / 边界：pack lib（doctor/cli.ts） / ② 行为
- DSH 不变量：fail-loud — 预检与真实 startup 必须同判
- 触及面：pack 公共行为 — doctor 工作区诊断
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`

边界：② 行为（spawn 真实 doctor CLI + 调真实 `resolveStartupWorkspace`）

```text
doctor: ok   工作区 — /Users/bowhead
workspaceProblem(home): "不能把 HOME 或其祖先作为工作区：/Users/bowhead"
```

## 根因（假设 → 已证）

已证：doctor 自写存在性检查，没有复用 `workspaceProblem`；`resolveStartupWorkspace` 的保护规则只存在于 startup 侧。
`--workspace` 也走同一 `workspaceArg ?? env ?? settings` 链后只 `existsSync`。

## 牵出的失败类

- 同机制第 1 次（doctor/startup 判定分叉）｜处置：类修 — doctor 复用 `workspaceProblem`，禁止再写第二份。

## 修法

`cli.ts` 把 `existsSync` 分支换成 `workspaceProblem(resolvedPath, { dshHome: home, packRoot })`，problem 非空则
`record(false, '工作区', problem)`。

## 修复判据

- `DEEP_RESEARCH_WORKSPACE=$HOME` / DSH_HOME / packRoot / 普通文件 → doctor 输出 FAIL 并给出原因。
- 合法目录 → 仍 ok（负控）。
- `--workspace` 与 env 同判。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/scripts/doctor-cli.spec.ts` BUG-918 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/cli.ts",
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "tests/pack/scripts/doctor-cli.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-918",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-918",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/doctor-cli.spec.ts"
  }
}
```
