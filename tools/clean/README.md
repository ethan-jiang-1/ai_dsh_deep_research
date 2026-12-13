# tools/clean/ · 运行区与归档代谢清理（operate：act）

> 装什么：运行区保留期清理、缓存/滚动裁剪、`harness-home` 垃圾审计与清理（`runtime-clean.ts`），以及 `_backlog/_archived/` 热窗代谢 GC（`backlog-gc.ts`）：默认 dry-run，`--yes` / `--apply` 才写删。
> 不装什么：不装自动 GC（删改是显式动作）；默认不碰 `harness-home` 核心（仅 `--prune-home` 清理历史留尸与弃用项）与 `scenes` 场景包；不碰 `research-workspace` 与 `notes/archived/`。
> 判据核 = `checks/lib/channel/runtime-clean-core.ts`（运行区）、`checks/lib/repo/backlog-gc-core.ts`（归档代谢）；目录契约与四档套路 = [runtime-layout](../../docs/contracts/runtime-layout.md)。
>
> 逐件职责与档位 = [tools/README](../README.md)（单一索引，本页不复制）；面规则 = [surface-contract](../../docs/policy.md)。
