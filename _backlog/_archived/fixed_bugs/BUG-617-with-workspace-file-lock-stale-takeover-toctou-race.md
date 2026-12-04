---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-617：`withWorkspaceFileLock` 死锁抢占存在 TOCTOU 竞态，多进程并发接管过期锁时互相删锁导致静默丢写

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — withWorkspaceFileLock 拦截 pid<=0 假活并以 .reclaim 序列化原子接管消除 TOCTOU，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当 `.method-library.lock`（或 `.deep-research.yaml.lock`）残留已退出进程的 PID（或损坏过期锁）时，两个并发进程进入 `withWorkspaceFileLock` 的 `EEXIST` 分支后会同时判定锁已失效。进程 A 先 `rmSync(lock)` 并用 `openSync(lock, 'wx')` 成功建起自己的活锁；紧接着已经看过期锁的进程 B 也执行无条件 `rmSync(lock, { force: true })`，**把进程 A 的活锁文件直接删掉**，然后创建自己的锁并进入临界区，导致两个进程无互斥并发读写 `method-library.md`，后提交者静默覆盖前者写入且双方均返回成功（exit 0）。（另：`pidAlive(pid)` 对 `pid <= 0` 直接调用 `process.kill(pid, 0)`，遇到 `pid: 0/-1` 的坏锁会误判存活并永久卡死锁获取。）

## 分诊与授权
- 严重级：P1 — 多进程并发读写工作区方法库或默认配置时，过期锁接管竞态可致静默丢写（数据丢失）
- 表面 / 边界：`packages/deep-research-pack/src/method-library-io.ts`（84–123 行） / 多进程文件锁与文件系统边界
- DSH 不变量：原子锁接管 — 不得无条件 `rmSync` 未比对内容/inode 的锁文件
- 触及面：none — `method-library-io.ts` 文件锁实现缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 预置含死 PID `999999` 的 `.method-library.lock`，并发启动 `ProcA` 与 `ProcB` 执行 `mutateMethodLibrary`。
边界：`host` / 多进程文件系统锁边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/packages/deep-research-pack/tsconfig.client.json" node --input-type=module --import tsx/esm -e '
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { spawn } from "node:child_process"

const dir = mkdtempSync(join(tmpdir(), "ml-lock-race-"))
try {
  const workerCode = (tag, delayMs) => `
    import { mutateMethodLibrary } from "./packages/deep-research-pack/src/method-library-io.ts"
    mutateMethodLibrary(${JSON.stringify(dir)}, (text) => {
      const end = Date.now() + ${delayMs}
      while (Date.now() < end) {}
      return { text: text + "## " + ${JSON.stringify(tag)} + "\\n", value: "ok" }
    })
    console.log(${JSON.stringify(tag)}, "ok")
  `
  const runChild = (tag, delayMs) => new Promise((resolve) => {
    const child = spawn("node", ["--input-type=module", "--import", "tsx/esm", "-e", workerCode(tag, delayMs)], { stdio: ["ignore", "pipe", "pipe"] })
    let out = ""
    child.stdout.on("data", (d) => { out += d })
    child.stderr.on("data", (d) => { out += d })
    child.on("close", (code) => resolve({ tag, code, out: out.trim() }))
  })
  for (let round = 1; round <= 10; round++) {
    writeFileSync(join(dir, "method-library.md"), "## Base\n", "utf8")
    writeFileSync(join(dir, ".method-library.lock"), JSON.stringify({ pid: 999999, token: "dead", at: new Date(Date.now() - 60000).toISOString() }), "utf8")
    const [a, b] = await Promise.all([runChild("ProcA", 80), runChild("ProcB", 80)])
    const final = readFileSync(join(dir, "method-library.md"), "utf8")
    if (a.code === 0 && b.code === 0 && (!final.includes("ProcA") || !final.includes("ProcB"))) {
      console.log("B-R2-1 round", round, "final:", JSON.stringify(final))
      break
    }
  }
} finally { rmSync(dir, { recursive: true, force: true }) }
'
```

实测输出：
```
B-R2-1 round 5 final: "## Base\n## ProcB\n"
```

## 根因（假设 → 已证）
已证：`method-library-io.ts:84-123` 发现死锁后直接调用 `rmSync(lock, { force: true })` 再 `openSync(lock, 'wx')`，在读取验证与 `rmSync` 之间没有原子所有权序列化（例如原子创建二级回收锁再比对 `ino`/`token` 后删除，或 `rename` 抢占），且 `pidAlive` 未拦截 `pid <= 0`。

## 牵出的失败类
非原子「先读旧锁→再 `rmSync`→再 `open('wx')`」过期锁回收模式（与历史 `BUG-073` / `BUG-322` `start-lock` 同一类 TOCTOU 竞态）。

## 修法

method-library-io.ts 对 pid<=0 返回存活 false，并用 O_EXCL .reclaim 锁串行化死锁验证与替换，绝不 unlink 他人刚持有的活锁。

## 修复判据

tests/pack/contract/method-library-io.spec.mjs BUG-617 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/method-library-io.ts",
    "tests/pack/contract/method-library-io.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/contract/method-library-io.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-617 withWorkspaceFileLock：pid<=0 不得误判存活，且死锁抢占不得删除并发写入者刚创建的新活锁"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/contract/method-library-io.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/method-library-io.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
