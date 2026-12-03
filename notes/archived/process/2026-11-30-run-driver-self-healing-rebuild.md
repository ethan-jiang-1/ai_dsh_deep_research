# Agent Note: run-driver `up` 自愈 host 镜像漂移（一条命令从"漂移"到 URL）

Status: implemented
Archived: 2026-12-03

## Problem

`tools/channel/run-driver.mjs up` 遇到 host 侧镜像漂移时只报 exit 2，把「停通道 → 删镜像 → 重建 → 同端口重起」留给用户照处方手做。发现面早已是 1–2 跳（根 AGENTS 命令表 + `docs/README` 歧义裁定 + 技能 §1 的三行处方），实测仍慢——慢的不是找不到处方，而是工具只给处方不给动作，而工具是每条路线都会经过的唯一收敛点。boot 的漂移红同样只给处方，失败原因经 supervisor 只剩 exit code。若不让命令自己完成自愈并先验镜像，「一条命令从漂移到 URL」就永远要靠人手停通道，在飞 run 的日志尾部也随时可能被静默掐断。

## Decision

1. **恢复动作搬进命令**：`tools/channel/run-driver.mjs up` 遇 host 侧镜像漂移时不再只报 exit 2，而是自愈——在飞守卫放行后，停通道（SIGTERM → 等端口释放与所有权锁交还 → 超时才 SIGKILL）→ 删 `$DSH_HOME/profiles/<profile>` 镜像 → 走同一条启动面（start-channel → boot-run，boot 内部用 vendor 的 `--from-default-profile` 重建）→ 同端口重起 → 照旧探针并打印呈交块。通道已死但镜像陈旧时也先过同一道漂移门再起。
2. **守卫下沉为纯函数**：[`checks/lib/channel/rebuild-guard.mjs`](../../../checks/lib/channel/rebuild-guard.mjs) 回答"现在有没有人在写"——开回合且 5 分钟内写过 = 在飞；已收口回合永不阻碍；开回合但长时间静默（HITL 挂着）不阻碍，因为重启不终局化挂起的 ask（BUG-009）；刚写过但读不出 = 保守阻碍。守卫挡下时 exit 2 并打印一条可直接复制的 `up --rebuild`（显式放行，会截断在写回合的日志尾部）。
3. **回合谓词单独成文件**：[`checks/lib/shared/turn-shape.mjs`](../../../checks/lib/shared/turn-shape.mjs) 持有 `turnOpenOf`，`run-state.mjs` 原样再导出。理由 = run-driver 用普通 `node` 跑、不带 tsx，不能经 run-state 把 pack `.ts` 拖进 import 闭包；抄第二份又违反"同一判据一个家"。

## Alternatives considered

- **只补文档/技能（"写好 playbook 就行"）**：发现面早已是 1–2 跳（根 AGENTS 命令表 + `docs/README` 歧义裁定 + 技能 §1 的三行处方），实测仍慢——慢的是"工具只给处方不给动作"。工具是每条路线都会经过的唯一收敛点，动作必须住在那里。
- **常驻 watcher 自动重启保热**：会静默掐断在飞 run 的日志尾部，且本仓禁止自创 daemon（vendor/dsh 自身也没有；`dsh web` 是前台进程）。
- **boot 失败后在深处重试重建**：boot 的漂移红只给处方（"停通道后 rm -rf 重建"），失败原因经 supervisor 只剩 exit code；在入口先验镜像能把"能不能自愈"判在起进程之前。
- **只轮询端口释放再删镜像**：端口放行 ≠ 优雅关闭完成 ≠ supervisor 交还锁。等进程退出（vendor `apps/web/tests/server-restart.e2e.ts` 同款）才能保证日志 flush 与锁释放，否则重建会撞上未释放的所有权锁。
- **把守卫判据写在 run-driver 里**：驱动壳带 spawn，被 keyless 测试 import 即违反分层；判决必须下沉成纯函数才可回归。

## Verification

- **先红后绿**：`tests/checks/channel/rebuild-guard.test.mjs` 首跑红（模块缺席），实现后 7/7 绿——覆盖在写回合、停着的开回合（旧 mtime）、已收口回合、读不出且刚写过、读不出且很旧、`sessionsRoot` 缺席、判决三态（放行/拒绝/显式放行）。
- **真验（本机）**：改 `runtime/harness-home/profiles/deep-research/node_modules/dsh-deep-research-pack/package.json` 制造 host 漂移 → `up` 自愈 → 停通道、重建、重起、探针 → exit 0 呈交块（新 token），随后 `probe` 复验 GREEN。
- **L0 / 静态**：`pnpm verify` · `pnpm test` · `pnpm lint` · `tsc -p tsconfig.scripts.json`。
- **机制对照（vendor/dsh 只读核对）**：`apps/cli/src/process-shutdown.ts`（优雅关闭 5s 上限）· `apps/web/tests/server-restart.e2e.ts`（SIGTERM → 等退出 → 15s 超时 SIGKILL → 同端口重起）· `scripts/dev-web.ts`（只有 client 产物由宿主 stat-poll 热载；host 变更必须重启）· `apps/cli/src/profile-boot.ts`（`--from-default-profile` 原子替换 profile）。

## Related

相关前序决定：[m2-run-channel](./2026-09-24-m2-p1-run-channel.md) · [channel-mirror-sync-fast-path](./2026-11-26-channel-mirror-sync-fast-path.md)（BUG-435 的 client 热载快路径）。

## Consequences

- **代价 = `up` 从报错变成会停通道的动作**：自愈要停通道（SIGTERM → 等端口释放与所有权锁交还 → 超时才 SIGKILL）→ 删 `$DSH_HOME/profiles/<profile>` 镜像 → 走同一条启动面重建 → 同端口重起，它不再是一条只读诊断命令；换来的是漂移从「给处方」变成「给动作」，实测改安装态 `package.json` 后 `up` 自愈 → exit 0 呈交块（新 token），随后 `probe` 复验 GREEN。
- **代价 = 守卫必须挡住在写回合**：开回合且 5 分钟内写过 = 在飞 → exit 2 并打印可直接复制的 `up --rebuild`（显式放行会截断在写回合的日志尾部），已收口回合永不阻碍，HITL 挂起的长时间静默不阻碍（重启不终局化挂起的 ask）；换来的是在飞 run 的日志尾部不会被静默掐断。
- **代价 = 判据下沉成两个文件**：`rebuild-guard.mjs` 收「现在有没有人在写」的判决，`turn-shape.mjs` 单独持有 `turnOpenOf`；换来的是守卫可回归（7/7 绿，含读不出且刚写过的保守阻碍与 `sessionsRoot` 缺席），run-driver 也不必经 run-state 把 pack `.ts` 拖进 import 闭包、不抄第二份判据。
- **残留风险**：不保热，只在被调用时自愈——常驻 watcher 会静默掐断在飞 run 的日志尾部，本仓也禁止自创 daemon，因此通道崩在两次调用之间不会被自动拉起，仍需人再跑一次 `up`。
