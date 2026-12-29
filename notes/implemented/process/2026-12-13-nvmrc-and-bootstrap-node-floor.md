# Agent Note: 仓根 .nvmrc 与冷启动前置收口

Status: implemented

## Problem

仓库在 `package.json` 的 `engines.node` 强制要求 Node 版本（当前范围见 [0.3.0 pin Note](../../archived/process/2026-12-15-vendor-pin-bump-030rc2.md)），`tools/build/bootstrap.sh` 与 `dsh-deep-research-doctor` 也会拦截低于该范围的 Node，但根目录此前缺少 `.nvmrc`，且 `AGENTS.md` 最小命令表与 `docs/guides/bootstrap.md` §1 未将该版本门槛与 `source tools/env.sh` 放到首步。结果是默认 PATH 仍停在 Node 22 的机器在 `verify.ts` 全绿后才于 `bootstrap.sh --check` / `doctor` 阶段报错，或未先 `source tools/env.sh` 而在 `hooks-active` 门禁直接踩红。

## Decision

1. 在仓根新增 `.nvmrc`（内容 `24`，对接 `nvm use` 与各类 Node 版本管理器，要求满足当前 `engines.node`），并登记进 [`checks/root-layout.json`](../../../checks/root-layout.json)。
2. 同步补齐 [`AGENTS.md`](../../../AGENTS.md) 最小命令表与 [`docs/guides/bootstrap.md`](../../../docs/guides/bootstrap.md) §1：`nvm use` 与 `source tools/env.sh` 明确列为首跑前置，同时在 `AGENTS.md` 标出只读检查可跑 `pnpm typecheck:noemit`。

## Alternatives considered

- **只在 `README.md` 与 `CONTRIBUTING.md` 用散文提示 Node 版本**：缺少机器可读的版本锚（`.nvmrc`），`nvm use` 无法自动切换，接手者沿 `AGENTS.md` → `bootstrap.md` 进入时仍会先在旧 Node 上报错。输。
- **把版本文件放进 `tools/` 下**：nvm 及主流版本管理器默认只识别仓库根目录 `.nvmrc`，下沉到子目录会失去零猜测切换能力，故按 `root-layout` 规则经白名单登记入根。

## Consequences

- **所得**：fresh clone 按 `AGENTS.md` 或 `docs/guides/bootstrap.md` 第一步执行 `nvm use && source tools/env.sh`，即可一次对齐 Node 24、隔离 `DSH_HOME` 与提交门禁，消除冷启动猜测。
- **维护约束**：若未来 `package.json` 的 `engines.node` 升至下一主版本，须同 diff 更新 `.nvmrc`。

## Testing

- `nvm use`（或以 Node `>=24.9.0` 执行 `bash tools/build/bootstrap.sh --check`）退出 0。
- `node checks/verify/verify.ts --only=root-layout,hooks-active,note-tree,note-format,note-owner` 全绿。
