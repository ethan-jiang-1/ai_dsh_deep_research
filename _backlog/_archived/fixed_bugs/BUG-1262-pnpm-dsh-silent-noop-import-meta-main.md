---
status: 已修
severity: P0
opened: 2026-12-27
source: runtime
---

# BUG-1262：`pnpm dsh` 被改成动态 import 后静默空跑：退出 0 无任何输出（vendor bin 只在 import.meta.main 下跑 runCli）

> 严重级别：P0｜发现：2026-12-27｜状态：已修（2026-12-27 批 E 修复，审查：agent，去向：none — 结构性批修）


## 抓法
runtime：直接对比两条命令（spawnSync timeout 60s）+
```
node --import tsx/esm tools/channel/run-dsh.ts --version        → status 0, stdout "", stderr ""
node --import tsx/esm vendor/dsh/apps/cli/src/bin.ts --version  → status 0, stdout "0.3.0-rc.4\n"
```
（HEAD `ab642d06` 的 `package.json` 把 `dsh` 从 `vendor/dsh/apps/cli/src/bin.ts` 改成 `tools/channel/run-dsh.ts`。）

## 症状
`pnpm dsh --version` / `pnpm dsh --help` / 任何子命令都是**静默空跑**（exit 0，零输出）。
所有文档里以 `pnpm dsh` 为入口的用法全部失效；脚本/人以为成功。误判为「跑过」。

## 分诊与授权
- 严重级：P0 — 文档级主开发入口（`pnpm dsh`）整个不可用，且静默 exit 0（假成功）。
- 表面 / 边界：startup / 真入口（`pnpm` script → node → tsx → vendor CLI）
- DSH 不变量：fail-loud（violated：错也 exit 0 无输出）
- 触及面：入口链 — package.json `dsh` script
- 授权：用户 2026-12-27 直派「系统化扫描 + 分批修复」（目标含 P0 入口）；批 E 修复
- 批：E — 开发工具链（同批：BUG-1261、1262、1265、1266）

## 复现
复现状态：稳定 — 上述两条命令（约 3 秒）。
`tools/channel/run-dsh.ts:12`：`await import(pathToFileURL(join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')).href)`。
vendor `apps/cli/src/bin.ts:79` 只在 `if (import.meta.main) await runCli()` 下执行；动态 import 时 `import.meta.main === false`。

## 根因（假设 → 已证）
Node 的 `import.meta.main` 是「该模块是否进程入口」；`run-dsh.ts` 自己才是入口（main=true），bin.ts 只是被 import（main=false）→
`runCli` 永不调用。run-dsh 的 DSH_HOME 设置因此也没机会生效。
根因证据：bin.ts:79 的 guard + 上面的对照命令（直接跑 bin 就输出版本）。

## 牵出的失败类
- 同机制第 1 次｜处置：类修 — 借道动态 import 的 CLI 入口必须显式调用其 main（或保持 bin.ts 为入口，用 NODE_OPTIONS/--import 预载设 env）。
- 横切：还有哪些 `import()` CLI 入口靠 `import.meta.main`。

## 修法
`run-dsh.ts` 设好 env 后 `await import(...)` 再显式调用 bin 导出的 `runCli()`（若未导出则只保留装 env 后 spawn bin.ts / 继续让 package.json 直指 bin.ts 并用 `--import` 预载 env 的 loader）。
别只依赖 import.meta.main。

## 修复判据
`pnpm dsh --version` 打印 `0.3.0-rc.4`；`pnpm dsh --help` 有输出；
DSH_HOME 仍锁到 runtime/harness-home（或在 DSH_DEV_HOME 时显式值）；
负控：不带任何参数跑会进入正常 CLI 行为（非静默 0）。

## 修复关联

none — 批 E 结构性修复（无独立 Note）；同批卡：BUG-1261、1262、1265、1266。

## 修复落地（2026-12-27）

审查：agent — 批 E 兄弟调用点扫描 + 全量 L0/typecheck；真入口复跑 `pnpm dsh --version` → `0.3.0-rc.4`，`--help` 有输出。未跑真模型（本批为判据核，无模型面）。

```json fix-evidence
{
  "changes": [
    "tools/channel/run-dsh.ts",
    "checks/smoke/cli-exit.e2e.ts",
    "checks/smoke/registry.json"
  ],
  "red": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cli-exit.e2e.ts",
    "exit": 1,
    "output": "pnpm dsh --version（BUG-1262）: --version 无版本输出；pnpm dsh --help（BUG-1262）: --help 无输出（静默 exit 0）"
  },
  "green": {
    "command": "source tools/env.sh && node --import tsx/esm checks/smoke/cli-exit.e2e.ts",
    "exit": 0
  },
  "guard": { "path": "checks/smoke/cli-exit.e2e.ts" }
}
```
