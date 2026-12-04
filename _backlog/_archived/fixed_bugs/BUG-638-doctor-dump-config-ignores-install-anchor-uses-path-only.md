---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-638：`doctor.mjs` 第 2b 步 `--dump-config` 仅搜 `PATH`、无视 `--install-anchor`，未入 `PATH` 时放过坏插件配置并以 exit 0 报通过

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — findDshExecutableForAnchor 按显式安装锚优先解析 DSH 可执行文件并接入 doctor 第 2b 步，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`packages/deep-research-pack/scripts/doctor.mjs` 明确接受 `--install-anchor`（与 `DSH_INSTALL_ANCHOR`）定位目标 `@deepseek-ai/dsh` 安装目录（第 87 行）；但在第 2b 步执行 `--dump-config` 挂载核对（129–150 行）时，`findDshExecutable()` 仅扫描 `process.env.PATH`，从不检查 `<anchor>/node_modules/.bin/dsh`。当 `dsh` 不在 `PATH` 上（或 `PATH` 上是另一套全局旧版本 `dsh`）时，即使目标安装锚点下的 `dsh --dump-config` 必败、`cordis.yml` 坏掉，`doctor.mjs` 也只打印 `warn` 跳过并以 `exit 0` 宣称 `doctor: 通过`。

## 分诊与授权
- 严重级：P1 — 用户显式指定 `--install-anchor` 诊断安装环境时，`doctor` 绕过锚点二进制并放过坏配置返回 exit 0 假绿
- 表面 / 边界：`packages/deep-research-pack/scripts/doctor.mjs`（87, 129–150 行） / 安装诊断边界
- DSH 不变量：verify the world — 指定 `--install-anchor` 时优先解析锚点自带 `dsh`，且避免与全局 `PATH` 错位对账
- 触及面：none — `doctor.mjs` 二进制发现逻辑遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 在隔离 `/tmp` 构建含损坏 `cordis.yml` 与必败 `node_modules/.bin/dsh` 的 `--install-anchor`，以 `PATH=/usr/bin:/bin` 运行 `doctor.mjs`。
边界：`install` / `scripts/doctor.mjs` 边界 —

```bash
node -e '
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "doc-repro-"));
try {
  const anchor = path.join(tmp, "anchor");
  const pack = path.join(anchor, "node_modules", "@deepseek-ai", "dsh-deep-research-pack");
  const dshBinDir = path.join(anchor, "node_modules", ".bin");
  fs.mkdirSync(dshBinDir, { recursive: true });
  fs.writeFileSync(path.join(anchor, "package.json"), JSON.stringify({ name: "@deepseek-ai/dsh", version: "0.2.1-rc.5" }), "utf8");
  fs.writeFileSync(path.join(dshBinDir, "dsh"), "#!/bin/sh\necho \"patch: entry \\\"nonexistent\\\" not found\" >&2\nexit 1\n", { mode: 0o755 });
  fs.cpSync("packages/deep-research-pack", pack, { recursive: true, filter: (s) => !s.includes("node_modules") });
  const home = path.join(tmp, "dsh-home"), prof = path.join(home, "profiles", "deep-research");
  fs.mkdirSync(path.join(prof, "node_modules", "@deepseek-ai", "dsh-experimental-agent-team-profile"), { recursive: true });
  fs.cpSync("packages/deep-research-pack", path.join(prof, "node_modules", "dsh-deep-research-pack"), { recursive: true, filter: (s) => !s.includes("node_modules") });
  const pkg = JSON.parse(fs.readFileSync("packages/deep-research-pack/package.json", "utf8"));
  fs.writeFileSync(path.join(prof, "package.json"), JSON.stringify({
    dsh: { profile: { bundles: ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "dsh-deep-research-pack", "@deepseek-ai/dsh-experimental-agent-team-profile"] } },
    dependencies: { "@deepseek-ai/dsh-base": "0.2.1-rc.5", "@deepseek-ai/dsh-web-app": "0.2.1-rc.5", "dsh-deep-research-pack": pkg.version, "@deepseek-ai/dsh-experimental-agent-team-profile": "0.2.1-rc.5" },
  }), "utf8");
  fs.writeFileSync(path.join(prof, "node_modules", "@deepseek-ai", "dsh-experimental-agent-team-profile", "package.json"), JSON.stringify({ name: "@deepseek-ai/dsh-experimental-agent-team-profile", version: "0.2.1-rc.5" }), "utf8");
  fs.writeFileSync(path.join(prof, "cordis.yml"), "plugins:\n  - missing: entry\n", "utf8");
  const ws = path.join(tmp, "ws"); fs.mkdirSync(ws, { recursive: true });
  fs.mkdirSync(path.join(home, "deep-research"), { recursive: true });
  fs.writeFileSync(path.join(home, "deep-research", "settings.json"), JSON.stringify({ schemaVersion: 2, workspace: ws }), "utf8");
  fs.writeFileSync(path.join(home, ".credentials.yaml"), "DEEPSEEK_API_KEY: test-key\n", "utf8");
  const r = spawnSync(process.execPath, [path.join(pack, "scripts", "doctor.mjs"), "--home", home, "--install-anchor", anchor], {
    encoding: "utf8", env: { HOME: tmp, PATH: "/usr/bin:/bin", DSH_HOME: home },
  });
  console.log("F_R2_3:", { exit: r.status, lines: r.stdout.split("\n").filter(l => l.includes("warn") || l.includes("doctor:")) });
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
'
```

实测输出：
```
F_R2_3: {
  exit: 0,
  lines: [
    'warn 挂载行 — PATH 上找不到 dsh 可执行文件——跳过 --dump-config 对账（未验证 ≠ 通过）',
    'doctor: 通过，1 项警告'
  ]
}
```

## 根因（假设 → 已证）
已证：`doctor.mjs:130` 的 `findDshExecutable()` 仅查 `PATH`，未优先解析传入的 `--install-anchor`（`anchor/node_modules/.bin/dsh`）。

## 牵出的失败类
诊断脚本一半步骤使用显式 `--install-anchor`、另一半回退全局 `PATH` 查找（与全局 `which dsh` 不作依据的纪律相悖）。

## 修法

install-anchor.mjs 导出 findDshExecutableForAnchor 优先查询锚点 node_modules/.bin/dsh 与 manifest bin，doctor.mjs 用其驱动 --dump-config。

## 修复判据

tests/pack/scripts/install-anchor.spec.mjs 7/7 PASS，node checks/smoke/doctor.e2e.mjs 13/13 ALL PASS。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/scripts/lib/install-anchor.mjs",
    "packages/deep-research-pack/scripts/doctor.mjs",
    "tests/pack/scripts/install-anchor.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/scripts/install-anchor.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-638 findDshExecutableForAnchor：显式 anchor/node_modules/.bin/dsh 优先于全局 PATH"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/scripts/install-anchor.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/install-anchor.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
