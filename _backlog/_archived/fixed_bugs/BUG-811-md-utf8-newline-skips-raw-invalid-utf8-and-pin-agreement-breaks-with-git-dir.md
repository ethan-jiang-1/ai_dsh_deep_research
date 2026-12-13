---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-811：`md-utf8-newline` 以 `EF BF BD` 字面量前置守卫使非法 UTF-8 字节检查成死代码，且 `pin-agreement` 未剥 `GIT_DIR` 在 hook 上下文必挂

> 严重级别：P1｜发现：2026-12-13｜状态：排查中

## 症状
仓内两项核心 `verify` 门禁在真实异常/hook 环境下行为失真：
1. **`md-utf8-newline`（`checks/verify/gates/a-docs.ts` L60–L65）的非法 UTF-8 检查在原始损坏字节上完全跳过**：L62 写了前置条件 `if (raw.includes(Buffer.from([0xef, 0xbf, 0xbd]))) { if (!Buffer.from(text, 'utf8').equals(raw)) fail(...) }`。然而字节序列 `[0xef, 0xbf, 0xbd]` 是字符 `U+FFFD` 本身的合法 UTF-8 编码，并不是任意非法 UTF-8 字节（例如 `0xff`、`0xfe`、`0x80`）！结果包含原始非法 UTF-8 字节的文件根本不会进入 L62 的 `if` 块，L64 彻底成为死代码；
2. **`pin-agreement`（`checks/verify/gates/d-vendor.ts` L60–L68）在 Git 注入 `GIT_DIR` 等环境变量时必定失败**：同文件上方 `vendor-clean`（L37–L45）明确剥离了 `GIT_(DIR|INDEX_FILE|WORK_TREE|NAMESPACE)` 并附有两度实证注释；但紧邻下方的 `pin-agreement` 在 L64 直接运行 `spawnSync('git', ['-C', join(ROOT, 'vendor', 'dsh'), 'describe', '--tags', '--exact-match'])` 而未剥除继承的 `GIT_*` 环境变量，导致当环境变量存在 `GIT_DIR`（如 hook 或显式指定父仓 `.git`）时立刻红灯退出。

## 分诊与授权
- 严重级：P1 — UTF-8 编码损坏门禁实质失效，`pin-agreement` 在携带 `GIT_DIR` 时被误判红灯阻断
- 表面 / 边界：repo verify gate (`checks/verify/gates/a-docs.ts`, `checks/verify/gates/d-vendor.ts`) / Node Buffer 检查与 `verify.ts --only=pin-agreement` CLI 边界
- DSH 不变量：verify the world & fail-loud（UTF-8 往返检验不得依赖错误的 U+FFFD 字节先验；子模块 git 调用须同源剥除父仓 `GIT_*` 环境变量）
- 触及面：门禁与验收合同（`checks/verify/gates/a-docs.ts`、`checks/verify/gates/d-vendor.ts`）
- 授权：等人拍板（触及门禁与验收合同；按 P1 建卡待确认）
- 批：W1 — 同批卡：[BUG-793](BUG-793-staged-change-pairing-strips-git-index-file-env.md)；批 Note：[2026-12-13-verify-git-env-single-source](../../../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)

## 复现
复现状态：稳定 — `Buffer` 含 `[0xff, 0xfe]` 时 `raw.includes([0xef, 0xbf, 0xbd])` 为 `false`（跳过检查），而 `Buffer.from(text, 'utf8').equals(raw)` 为 `false`；携带 `GIT_DIR=.git` 运行 `node checks/verify/verify.ts --only=pin-agreement` 退出码 `1` 并报 `FAIL pin-agreement`
边界：门禁字节逻辑与真实 `verify.ts` CLI 边界

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
const invalid = Buffer.concat([Buffer.from('# Bad\n'), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]);
const text = invalid.toString('utf8');
const guardEntered = invalid.includes(Buffer.from([0xef, 0xbf, 0xbd]));
const roundtripOk = Buffer.from(text, 'utf8').equals(invalid);
const pinRun = spawnSync('node', ['checks/verify/verify.ts', '--only=pin-agreement'], { env: { ...process.env, GIT_DIR: resolve('.git') }, encoding: 'utf8' });
console.log({ guardEntered, roundtripOk, pinExit: pinRun.status, pinLine: pinRun.stdout.split('\n').find(l => l.includes('FAIL')) });
"
```

实测输出：
- `guardEntered`: `false`、`roundtripOk`: `false`；
- `pinExit`: `1`、`pinLine`: `'FAIL  pin-agreement'`。

## 根因（假设 → 已证）
已证：1）`checks/verify/gates/a-docs.ts` L62 误把解出的字符串 `text.includes('\uFFFD')` 写成在原始字节缓冲 `raw.includes(Buffer.from([0xef, 0xbf, 0xbd]))` 上排查，造成原始损坏字节永不触发内部 `Buffer.from(text, 'utf8').equals(raw)` 检查；2）`checks/verify/gates/d-vendor.ts` L64 遗漏了与 L42–L45 相同的 `cleanEnv` 环境剥离。

根因证据：`checks/verify/gates/a-docs.ts` L60–L65 与 `checks/verify/gates/d-vendor.ts` L37–L68，以及上方实测输出。
DSH 不变量：同一子模块环境清理策略应在同域各 gate 共用单源助手；二进制编码检验应先解码或直接用 `TextDecoder('utf-8', { fatal: true })`。

## 牵出的失败类
- 同机制第 2 次（继 `vendor-clean` 踩坑并记录 `GIT_DIR` 污染后，同文件 `pin-agreement` 与 `md-utf8-newline` 存在对称缺口）｜处置：类修（`a-docs.ts` 用 `Buffer.from(text, 'utf8').equals(raw)` / fatal `TextDecoder`；`d-vendor.ts` 抽取统一 `cleanSubmoduleGitEnv` 供 `vendor-clean` 与 `pin-agreement` 共用）

## 修法
1. 在 `checks/verify/gates/a-docs.ts` 移除误判的前置 `raw.includes(Buffer.from([0xef, 0xbf, 0xbd]))`，直接用 `TextDecoder('utf-8', { fatal: true }).decode(raw)` 或无条件比对 `!Buffer.from(text, 'utf8').equals(raw)`；
2. 在 `checks/verify/gates/d-vendor.ts` 将 L42–L45 的 `cleanEnv` 抽出，统一传给 `pin-agreement` 的 `git -C vendor/dsh describe ...` 调用（并在 `context.ts` 全局 `gitOnce` 中注意隔离区分）。

## 修复判据
- 报告例：测试夹具 Markdown 含任意非法 UTF-8 字节（如 `[0xff, 0xfe]` / `[0x80]`）时 `md-utf8-newline` 稳定报错拦截；设置 `GIT_DIR="$PWD/.git"` 后 `node checks/verify/verify.ts --only=pin-agreement` 仍退出 `0`；
- 邻接变体：文档中合法书写 Unicode 替换符 `U+FFFD` 字面量本身时（如果它确实是合法 UTF-8 字节 `[0xef, 0xbf, 0xbd]`），仍为合法 UTF-8；`GIT_INDEX_FILE` / `GIT_WORK_TREE` 同时存在时 `pin-agreement` 同样通过；
- 负控/互补态：全部合法 UTF-8 Markdown 文档正常 PASS；当 `vendor/dsh` 真实 HEAD tag 与文档不符时，`pin-agreement` 在有无 `GIT_DIR` 下都稳定判红。

## 修复关联
修复已进树（W1 批）：`md-utf8-newline` 改为无前置 Buffer roundtrip；`pin-agreement`/`vendor-clean`/`vendor-pin` 的 submodule 调用与 live 枚举统一走 worktree 面剥全部 `GIT_*`。去向：implemented — 批 Note [2026-12-13-verify-git-env-single-source](../../../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/verify/gates/a-docs.ts", "checks/verify/gates/d-vendor.ts", "checks/lib/repo/git-env.ts", "checks/verify/context.ts", "checks/lib/harness/gates-cases.ts", "checks/smoke/gates-git-env.e2e.ts", "checks/smoke/registry.json", "checks/README.md", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node --import tsx/esm checks/smoke/gates-git-env.e2e.ts（注入：worktree 面保留 GIT_DIR）；node checks/smoke/gates.e2e.ts --case=md-utf8-newline-invalid-bytes（旧 EF BF BD 前置）", "exit": 1, "output": "继承 GIT_DIR 下 pin-agreement exit 1；md-utf8 注入未被点名报红" },
  "green": { "command": "node --import tsx/esm checks/smoke/gates-git-env.e2e.ts；node checks/smoke/gates.e2e.ts --case=md-utf8-newline-invalid-bytes", "exit": 0 },
  "guard": { "path": "checks/smoke/gates-git-env.e2e.ts" }
}
```

另：`GIT_DIR=$PWD/.git node checks/verify/verify.ts --only=pin-agreement` 修复前 exit 1（`读不到 submodule 钉身份`），修复后 exit 0；`checks/lib/harness/gates-cases.ts` 的 `md-utf8-newline-invalid-bytes` 案例是 UTF-8 缺陷的同边界永久反证。
