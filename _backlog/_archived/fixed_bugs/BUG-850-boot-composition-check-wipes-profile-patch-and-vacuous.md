---
status: 已修
severity: P1
opened: 2026-12-16
---

# BUG-850：run 通道启动的「组合检查」用 `--from-default-profile web --dump-config`——空检查且每次启动静默清空用户 profile patch，自愈窗口破裂即留残局

> 严重级别：P1｜发现：2026-12-16｜状态：已修（2026-12-16；plain `--dump-config` 真检查 + 已存在 profile 拒绝静默重建，须 `DSH_RUN_REBUILD=1` 显式放行并自动备份/恢复用户层 `cordis.patch.yml`；去向：none — 通道脚本与守卫，补 `docs/guides/run-ops.md` 现行操作口径；审查：agent — 单沙盒 H0–H4 破坏/恢复实验 + 契约单测）

## 症状
`tools/channel/boot-run-body.sh:250` 把组合检查写成
`dsh --profile "$PROFILE" --from-default-profile web --dump-config >/dev/null`。三重问题：
1. **空检查**：`--from-default-profile web` 先把目标 profile **替换为 web 默认组合**
   （上游语义，`vendor/dsh/docs/upgrade-guide/v0.2.1-alpha.2/from-default-profile-replaces-target/`
   与 docs/cli-help 明示 replace），随后 dump 的是 web 默认树——exit 0 恒真，
   **检查不到 deep-research 组合的任何问题**；
2. **破坏**：替换过程清空 profile 的 `dependencies`、`dsh.profile.bundles`、
   `cordis.patch.yml`（用户/设置页层，安装手册附录 A 明文归属）并删除
   `node_modules` 安装镜像——exit 0、零警告；
3. **自愈窗口**：:257 `plugin add` 事后重装 pack 才恢复镜像；:250 与 :257 之间 profile
   处于被清状态，:257 一旦失败（tgz 缺席/磁盘/网络），用户得到「通道起不来 + profile 已被清」的残局。
   用户照手册附录 A 手写在 profile patch 的覆盖值（含设置页写进 profile patch 的项）随每次
   通道重启被静默丢弃。

## 分诊与授权
- 严重级：P1 — 标准启动路径上的静默配置丢失 + 空检查给 false green；非 0.3.0 迁移引入（71010fef），本次探索实测坐实
- 表面 / 边界：run（通道启动面） / ② 行为（真 CLI + 隔离 home 实验）
- DSH 不变量：fail-loud（破坏性操作零警告 exit 0）；host read-only（boot 面把用户层当可抛弃）
- 触及面：none — 工具脚本与上游 CLI 语义组合，不涉 pack 代码
- 授权：自授权（P1/P2 修理型修复）
- 批：cluster `sweep-infra-rot` — 同批卡：BUG-851

## 复现
复现状态：稳定 — 命令（隔离 home，不碰 dev home）
边界：② 行端 —
runtime/explore/2026-12-16-030-sweep/lead/probe-profile-reset/（home=probe-p0、home2=probe-b 对照）：
- 对照 B（plain `--dump-config`）：legacy bundle 保留、patch 保留、镜像保留 → **无害**；
- 实验 A（`--from-default-profile web --dump-config`，exit 0）：bundles 重置为 base+web-app、
  `dependencies` 清空、cordis.patch.yml 重置为空模板、`node_modules` 删除、pnpm-workspace.yaml 重建。
现场事故：2026-12-16 11:41 对 dev home 单独执行该命令（照抄 :250）→
`runtime/harness-home/profiles/deep-research` 变空壳（mtime 11:41:49）；11:47 `run-driver up --rebuild` 重建 GREEN，
附录 A 口径（plain dump）复核全过——证明常规路径靠 250→257 对rase 自愈，单跑即残。

## 根因（假设 → 已证）
`--from-default-profile` 的 replace 语义（上游 v0.2.1-alpha.2 起明示）被当作只读检查的组成部分使用；
脚本注释/命名（组合检查）与真实语义（重置 + 自愈）背离。迁移后更隐蔽：0.3.0 的 dump-config
期望（附录 A）只能用 plain dump 满足，:250 的空检查让「组合坏了 boot 依然绿」。
根因证据：probe home/home2 对照（见复现）+ 手册 66-67 行自身警告（「--from-default-profile 是替换，
会删掉该配置原有的依赖与你加的配置」——手册知道、脚本没用对）。
DSH 不变量：fail-loud 违反（破坏 + 空检查双料）。

## 牵出的失败类
- 同机制第 1 次｜处置：待类排查 — 「把带副作用的 CLI 当检查原语」。
  横切 tools/、checks/、docs/ 里所有 `--from-default-profile` 出现点逐个核对读写意图。

## 修法
:250 改为 plain `--dump-config` + 对 附录 A 期望行（pack roster + 改写的 base 行）做实际断言；
或删除该检查（drift/roster 检查已覆盖）。安装手册 66-67 行的警告保留。

## 修复判据
- 报告例：构造坏组合（如删 pack 镜像）时 boot 红（现状：绿）；好组合 boot 后 profile patch 的
  用户手写行**保留**（现状：被清）；
- 邻接变体：:257 失败注入（tgz 改名）时 boot 红且 profile 未被 :250 预清；
- 负控：plain dump 路径不受影响（对照 B 保持绿）。

## 修复关联
已修进树（`tools/channel/boot-run-body.sh` + `checks/lib/channel/profile-rebuild-decision.ts` + `docs/guides/run-ops.md`）；去向：none。

## 修复落地（2026-12-16）

```json fix-evidence
{
  "changes": [
    "tools/channel/boot-run-body.sh",
    "checks/lib/channel/profile-rebuild-decision.ts",
    "tests/checks/channel/profile-rebuild-decision.test.ts",
    "checks/smoke/channel-start.e2e.ts",
    "docs/guides/run-ops.md"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/checks/channel/profile-rebuild-decision.test.ts",
    "exit": 1,
    "output": "--from-default-profile 出现在重建决策之前——旧 boot-run-body.sh 对损坏组合静默重置并清空用户 cordis.patch.yml (沙盒 RED_OLD_EXIT=0 PATCH_SURVIVED=NO_WIPED)"
  },
  "green": {
    "command": "pnpm exec vitest run tests/checks/channel/profile-rebuild-decision.test.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/checks/channel/profile-rebuild-decision.test.ts"
  }
}
```

沙盒实证：损坏组合不带 `DSH_RUN_REBUILD=1` → exit 1 fail-loud 且保留用户 `cordis.patch.yml`；好组合 → exit 0；`DSH_RUN_REBUILD=1` 显式重建与 `npm pack` 失败注入均原样恢复用户层 `cordis.patch.yml`。
