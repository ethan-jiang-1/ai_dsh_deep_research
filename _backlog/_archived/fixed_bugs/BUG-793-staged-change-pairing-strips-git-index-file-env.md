---
status: 已修
severity: P0
opened: 2026-12-13
---

# BUG-793：`staged-change-pairing` 门禁无条件剥离 `GIT_INDEX_FILE` / `GIT_DIR` / `GIT_WORK_TREE`，导致隔离暂存索引与 `git commit <file>` 临时索引被忽略并返回假绿

> 严重级别：P0｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-verify-git-env-single-source](../../../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)）

## 症状
在 `checks/verify/gates/f-repo.ts`（L250–L253 与 L271）中，`staged-change-pairing` 门禁在调用 `git diff --cached --name-status -M` 与 `git show :<path>` 时，把父进程环境变量中的 `GIT_DIR`、`GIT_INDEX_FILE`、`GIT_WORK_TREE`、`GIT_NAMESPACE` 全部 `delete` 掉再执行子进程。

这带来两个严重失真：
1. **部分提交绕过 `pre-commit` 守卫（假绿）**：当开发者运行 `git commit path/to/file`（只提交部分文件而非完整暂存区）时，Git 自身会构造一个临时部分索引并通过 `GIT_INDEX_FILE=<tmp-index>` 传给 `.git/hooks/pre-commit`（即仓库 `tools/hooks/pre-commit`）；`staged-change-pairing` 剥离了 `GIT_INDEX_FILE`，去读完整 `.git/index`（甚至 `.git/index` 为空），从而**完全绕过**对本次实际提交集里的孤立改动的配对检查；
2. **隔离测试与工单验证失效**：在临时 `GIT_INDEX_FILE` 中验证 `node checks/verify/verify.ts --only=staged-change-pairing` 时，即使该暂存索引存在明显违规（如新增无 `fix-evidence` 的已归档 bug 卡），门禁依然打印 `PASS staged-change-pairing / note [staged-change-pairing] 暂存区为空——无对象` 并退出 `0`。

## 分诊与授权
- 严重级：P0 — 核心提交配对门禁（D52：`pre-commit` 阻止无配对证据的假修/孤立归档进历史）在 Git 部分提交索引与 `GIT_INDEX_FILE` 隔离态下彻底哑火返回假绿
- 表面 / 边界：repo verify gate（`checks/verify/gates/f-repo.ts`） / 真实 `node checks/verify/verify.ts --only=staged-change-pairing` + `GIT_INDEX_FILE` CLI 边界
- DSH 不变量：verify the world（门禁必须检查真实被提交/生效的那一份暂存状态，禁止偷读默认 `.git/index` 给出假绿）
- 触及面：门禁与验收合同（`checks/verify/gates/f-repo.ts`）
- 授权：等人拍板（P0 缺陷且触及门禁；按 `BUG-793` 建卡先报不擅自改代码）
- 批：W1 — 同批卡：[BUG-811](BUG-811-md-utf8-newline-skips-raw-invalid-utf8-and-pin-agreement-breaks-with-git-dir.md)；批 Note：[2026-12-13-verify-git-env-single-source](../../../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)

## 复现
复现状态：稳定 — 独立临时 `GIT_INDEX_FILE` 明确包含配对违规，`verify.ts --only=staged-change-pairing` 却输出空暂存区并退出 0
边界：真实 CLI 门禁 `node checks/verify/verify.ts --only=staged-change-pairing`

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseStagedChanges, stagedChangePairingProblems } from './checks/lib/repo/staged-change-pairing.ts';
const sb = mkdtempSync(join(tmpdir(), 'r7-793-'));
try {
  const tmpIdx = join(sb, 'index');
  copyFileSync('.git/index', tmpIdx);
  const blobSha = execFileSync('git', ['rev-parse', 'HEAD:README.md'], { encoding: 'utf8' }).trim();
  const idxEnv = { ...process.env, GIT_INDEX_FILE: tmpIdx };
  const fakeCard = '_backlog/_archived/fixed_bugs/BUG-999-fake.md';
  execFileSync('git', ['update-index', '--add', '--cacheinfo', '100644,' + blobSha + ',' + fakeCard], { env: idxEnv });
  const diff = execFileSync('git', ['diff', '--cached', '--name-status', '-M'], { env: idxEnv, encoding: 'utf8' });
  const expectedFail = stagedChangePairingProblems({
    staged: parseStagedChanges(diff),
    read: (r) => (r === fakeCard ? '---\nstatus: 已修\n---\n# fake\n' : null),
    exists: () => false,
  });
  const cli = spawnSync('node', ['checks/verify/verify.ts', '--only=staged-change-pairing'], { env: idxEnv, encoding: 'utf8' });
  console.log({ diff: diff.trim(), expectedFail, cliStatus: cli.status, cliStdoutTail: cli.stdout.trim().split('\n').slice(-4) });
} finally {
  rmSync(sb, { recursive: true, force: true });
}
"
```

实测输出：
- `diff`: `'A\t_backlog/_archived/fixed_bugs/BUG-999-fake.md'`；
- `expectedFail`: `[ '_backlog/_archived/fixed_bugs/BUG-999-fake.md 不是可复核的修复：缺 ## 修复落地（结构化 fix-evidence 块）——先写 ## 修复落地 的 改动/红证/绿证/guard' ]`；
- `cliStatus`: `0`，`cliStdoutTail`: `['PASS  staged-change-pairing', 'note  [staged-change-pairing] 暂存区为空——无对象', ...]`。

## 根因（假设 → 已证）
已证：`checks/verify/gates/f-repo.ts`（L250–L253 `gitEnv`）为了防御外层无关 git 环境变量污染，把 `GIT_INDEX_FILE` 连同 `GIT_DIR` / `GIT_WORK_TREE` / `GIT_NAMESPACE` 一并删除（`delete env[k]`），并在执行 `git diff --cached` 及 `git show :<path>`（L271）读取暂存区文件时全部使用这份剥离后的环境。由于工作区可能运行在由 Git `pre-commit` 或测试注入 `GIT_INDEX_FILE` 的上下文中，无差别清空 `GIT_INDEX_FILE`（乃至同仓多 worktree 场景中的 `GIT_INDEX_FILE`/`GIT_DIR`）直接使 `staged-change-pairing` 检查对象从「当前正在提交的暂存索引」退化为硬编码默认 `.git/index`。

根因证据：`checks/verify/gates/f-repo.ts` L250–L253 & L271，以及上方真实 `verify.ts --only=staged-change-pairing` 假绿输出。
DSH 不变量：门禁必须尊重 Git 为 hooks/测试传入的 `GIT_INDEX_FILE` 契约，验证实际即将入库的对象集。

## 牵出的失败类
- 同机制第 1 次｜处置：类修（全面审计 `checks/verify/gates/` 与 `tools/` 中所有 `delete env.GIT_*` / 手动 `gitEnv` 逻辑——如 `pin-agreement` 等，区分何时应清理外层测试残留与何时必须透传 `GIT_INDEX_FILE` 以正确服务 `pre-commit` 与隔离索引测试）

## 修法
1. 在 `checks/verify/gates/f-repo.ts` 的 `staged-change-pairing`（以及所有面向当前暂存索引的 `pre-commit`/verify helper）中**保留 `GIT_INDEX_FILE`**（仅当 `GIT_INDEX_FILE` 属于同一仓库且明确不是外层父仓库干扰时，或仅清理 `GIT_DIR`/`GIT_WORK_TREE`/`GIT_NAMESPACE` 而绝不剥离 `GIT_INDEX_FILE`，并在需要读工作区/head 时以当前仓根做锚点检验 `git rev-parse --show-toplevel`）；
2. 横切核查同仓库门禁 `f-repo.ts` / `d-vendor.ts` 中所有 git 环境变量清洗，修复后在测试里直接用隔离 `GIT_INDEX_FILE` 驱动 `verify.ts --only=staged-change-pairing` 确认**真实先红后绿**。

## 修复判据
- 报告例：存在上述临时 `GIT_INDEX_FILE`（含未配对的已归档修复卡占位路径）时，运行 `node checks/verify/verify.ts --only=staged-change-pairing` 返回 `exit 1` 且准确报出该卡缺失 `fix-evidence`；
- 邻接变体：临时 `GIT_INDEX_FILE` 中包含局部 `git commit <one-file>` 场景（工作区完整 `.git/index` 有配对文件，但本次部分提交的 `GIT_INDEX_FILE` 只包含卡不含代码变更），门禁仍必须准确拦截；同仓储另一项依赖 `git diff --cached` 的读索引分支（如 `git show :<path>` 读取暂存文本内容）同样从同一 `GIT_INDEX_FILE` 读取而非读工作区旧索引；
- 负控/互补态：临时 `GIT_INDEX_FILE` 包含完整配对的卡与代码改动（或确实为空）时，`verify.ts --only=staged-change-pairing` 仍退出 `0`。

## 修复关联
修复已进树（W1 批）：索引面保留 `GIT_INDEX_FILE`、worktree/子模块面全剥的单一正本 = `checks/lib/repo/git-env.ts`；配对门禁改用 `gitSpawn(..., "index")`，钩子同源。去向：implemented — 批 Note [2026-12-13-verify-git-env-single-source](../../../notes/implemented/bug-fix/2026-12-13-verify-git-env-single-source.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["checks/lib/repo/git-env.ts", "checks/verify/context.ts", "checks/verify/gates/f-repo.ts", "tools/hooks/write-boundary-check.ts", "checks/smoke/gates-git-env.e2e.ts", "checks/smoke/registry.json", "checks/README.md", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node --import tsx/esm checks/smoke/gates-git-env.e2e.ts（注入：把 staged-change-pairing 的 git 环境改回 worktree 面）", "exit": 1, "output": "BUG-793 隔离索引未配对卡必须 exit 1：exit=0（旧实现读默认索引，暂存区为空假绿）" },
  "green": { "command": "node --import tsx/esm checks/smoke/gates-git-env.e2e.ts", "exit": 0 },
  "guard": { "path": "checks/smoke/gates-git-env.e2e.ts" }
}
```

另：真实 CLI 复现原样（临时 `GIT_INDEX_FILE` + 未配对 `BUG-999-fake.md`）在修复前 `verify.ts --only=staged-change-pairing` exit 0 并打印「暂存区为空」，修复后 exit 1 并点名该卡。
