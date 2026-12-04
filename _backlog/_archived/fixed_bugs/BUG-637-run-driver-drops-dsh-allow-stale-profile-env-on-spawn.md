---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-637：`run-driver.mjs` 接收 `--allow-stale-profile` 却未向子进程透传 `DSH_ALLOW_STALE_PROFILE=1`，非默认 profile 启动必以 exit 2 拒停

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — driverSubprocessEnv 统一构造 run-driver 子进程环境并完整透传 DSH_ALLOW_STALE_PROFILE/profile/home/state，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`tools/channel/run-driver.mjs`（399–405 行）显式对外提供 `--allow-stale-profile` 开关，用于配合 `profileGuardDecision` 启动非默认 profile。但在实际拉起 `start-channel.mjs` 的 `startOwnedChannel()`（141–146 行）中，仅传入 `DSH_RUN_PROFILE: profile` 而完全丢掉了 `DSH_ALLOW_STALE_PROFILE: '1'`，导致 `boot-run-body.sh:19-25` 拒绝非默认 profile 并以 `exit 2` 退出。（同文件 `mirrorDrift()` 293–294 行与 `syncMirror()` 317–321 行同样漏传 `DSH_RUN_PROFILE` / `DSH_ALLOW_STALE_PROFILE` / `DSH_DEV_HOME` 等环境变量。）

## 分诊与授权
- 严重级：P1 — CLI 明确支持的 `--allow-stale-profile` 参数在主入口静默失效，非默认 profile 通道根本起不来
- 表面 / 边界：`tools/channel/run-driver.mjs`（141–146, 293–294, 317–321, 399–405 行）、`tools/channel/boot-run-body.sh`（19–25 行） / `run` 通道启动边界
- DSH 不变量：入口参数透传一致 — CLI 接受的标志必须真正传入下游子进程执行环境
- 触及面：入口链 — `tools/channel/run-driver.mjs`
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 在隔离 `/tmp` 目录下执行 `node tools/channel/run-driver.mjs up --profile custom --allow-stale-profile`。
边界：`run` / `run-driver` -> `start-channel` -> `boot-run-body.sh` 边界 —

```bash
node -e '
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "drv-repro-"));
try {
  const stateDir = path.join(tmp, "state"), devHome = path.join(tmp, "dev-home"), ws = path.join(tmp, "ws");
  fs.mkdirSync(stateDir, { recursive: true }); fs.mkdirSync(devHome, { recursive: true }); fs.mkdirSync(ws, { recursive: true });
  const r = spawnSync(process.execPath, ["tools/channel/run-driver.mjs", "up", "--profile", "custom", "--allow-stale-profile"], {
    encoding: "utf8",
    env: { ...process.env, DSH_RUN_STATE_DIR: stateDir, DSH_DEV_HOME: devHome, DSH_RUN_WORKSPACE: ws, DSH_RUN_PORT: "3198" },
    timeout: 30000,
  });
  const bootLog = path.join(stateDir, "run-driver-boot.log");
  console.log("F_R2_2:", { exit: r.status, stderr: r.stderr.trim(), bootLog: fs.existsSync(bootLog) ? fs.readFileSync(bootLog, "utf8").trim() : null });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
'
```

实测输出：
```
F_R2_2: {
  exit: 2,
  stderr: 'run-driver: body exited (2); current-generation ready=false',
  bootLog: 'boot 前自检绿：vendor 构建产物在位\n' +
    'boot-run: profile [custom] is not the default deep-research -- starting a non-default profile skips the mirror drift check (stale plugin); set DSH_ALLOW_STALE_PROFILE=1 to proceed\n' +
    'start-channel: body exited (2); current-generation ready=false'
}
```

## 根因（假设 → 已证）
已证：`run-driver.mjs` 解析了 `--allow-stale-profile`（399–405），但 `startOwnedChannel()`（141–146）、`mirrorDrift()`（293–294）与 `syncMirror()`（317–321）构造子进程 `env` 时漏传 `DSH_ALLOW_STALE_PROFILE`。

## 牵出的失败类
CLI 包装器解析标志后只在本地条件使用、忘记透传到 `fork`/`spawn` 子进程环境变量。

## 修法

checks/lib/channel/run-channel.mjs 导出 driverSubprocessEnv 并接入 tools/channel/run-driver.mjs 全部子进程拉起路径。

## 修复判据

tests/run/channel/run-driver-contract.spec.mjs 13/13 PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "checks/lib/channel/run-channel.mjs",
    "tools/channel/run-driver.mjs",
    "tests/run/channel/run-driver-contract.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/channel/run-driver-contract.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-637 driverSubprocessEnv & run-driver 接线：透传 DSH_ALLOW_STALE_PROFILE / profile / home / state"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/run/channel/run-driver-contract.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/channel/run-driver-contract.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
