---
status: 已结
opened: 2026-12-13
---

# 推敲：vendor 产物「缓存命中即缺件」——手写 glob 清单 + 零完整性自检 + key 漏输入

> 立卡：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md`；业务验收：用户

**问题与期望结果：** CI 用 `actions/cache` 恢复 vendor 构建产物，缓存 path 是一份手写 glob 清单，恢复后**没有任何步骤校验树是否完整**，命中即跳过整段构建；同时 `tools/build/vendor-build.sh` 自己的落地断言有两个盲区（walk roots 不含 `native`、只认 `main`/`exports["."]`）。期望结果：环境缺件在消费产物之前被**具名**报出，不再在很远的地方伪装成回放超时 / 安装失败；修好构建脚本后缓存必然失效，不会复用旧坏产物。

**当前情况：** 全部经本机只读复核，命令与输出见 §证据。

### 1. 缓存 path 手写清单，且确有漏项（已实测）

6 处缓存块逐字相同（`ci.yml:52-62`、`:123-133`；`client-ui.yml:81-91`；`nightly.yml:56-66`、`:128-138`、`:201-211`），5 条 glob：

```
vendor/dsh/packages/*/*/lib             → 374 目录
vendor/dsh/vendor/*/lib                 → 9
vendor/dsh/apps/*/lib                   → 5
vendor/dsh/apps/web/dist                → 1
vendor/dsh/native/system/packages/*/bin → 1
```

**未被任何 glob 覆盖的真实产物目录**：

```
vendor/dsh/native/system/packages/entry/lib   ← 实测存在
  flock.js(2263B) flock.d.ts index.js(5132B) index.d.ts .tsbuildinfo
vendor/dsh/lib                                 ← 仅 desktop-keyboard-test-types，无害
```

`entry` 包（`@deepseek-ai/node-addon-system`）**没有 `main` 也没有 `exports["."]`**，只有子路径导出：

```json
"exports": { "./landlock-run": {…"./lib/index.js"}, "./flock": {…"./lib/flock.js"}, "./package.json": … }
```

且 `lib/` 被 `vendor/dsh/native/system/.gitignore:5` 忽略 → checkout 不带、缓存不存、**命中即缺**。它不是死代码：已构建的 `vendor/dsh/packages/experimental/webworker-runtime/lib/**` 引用 `@deepseek-ai/node-addon-system/flock`。

### 2. 缓存命中后零校验

`grep -rniE "assert|precheck|artifact" .github/workflows/*.yml` 只命中注释与 `upload-artifact`，**没有任何 step 校验恢复出的树**；`ci.yml:66/136` 是 `if: steps.vendor-cache.outputs.cache-hit != 'true'` 直接跳过 `vendor-build.sh`。`restore-keys` 全仓 0 处。

### 3. 构建脚本自己的断言覆盖不到这些件

`tools/build/vendor-build.sh:133` `for (const top of ["packages", "apps", "vendor"])` —— **不含 `native`**；`:124` 只取 `pkg.main ?? exports["."]`，且 `:125` 还要求 `main.startsWith("lib/")`。故 ⑥b 断言**不覆盖** `entry/lib/*`、`native/system/packages/*/bin/system.node`、`apps/cli/lib/profile-boot.js`、`apps/web/dist/*`。脚本 `:14-16` 自述的 2026-11-17 事故根因件（native `system.node`）恰在 ⑥b 之外，只靠 ⑨（`:157` `--host-addon-only`）的 `built === 0` 兜底。

### 4. 缓存 key 漏输入 → 「修好脚本不生效」

key = `${{ runner.os }}-vendor-v4-${{ steps.pin.outputs.sha }}`（`ci.yml:62` 等）。**不含** `tools/build/vendor-build.sh` 本身（仓内文件，不在 submodule sha 里）、不含 `runner.arch`、不含 Node 版本。

判定：pin sha 不变而 `vendor-build.sh` 被修好 → key 一字不变 → `cache-hit == 'true'` → 跳过构建 → **旧坏产物被复用**；只有手改 `vendor-v4` 字面量才能失效。另 `system.node` 是平台二进制（`linux-x64` 声明 `os:[linux] cpu:[x64]`，`build.ts:33` 还按 glibc/musl 分流），key 只含 `runner.os`，跨架构会取回错件。

### 5. 本地守卫对缓存漏项零覆盖

`checks/lib/harness/vendor-artifacts.ts:23-32` 的 `REPRESENTATIVE_ARTIFACTS` 只查 2 个代表产物（`packages/goal/goal/lib/typert.host.js`、`packages/client/ui-sidebar-right/lib/client.js`），**两者都落在被缓存的 `packages/*/*/lib` 内**，对 `native/*/bin`、`entry/lib`、`apps/web/dist`、`apps/cli/lib` 一律看不见。`pnpm verify` 侧（`checks/verify/gates/d-vendor.ts`）**无一条门禁检查产物存在性**（`vendor-pin` 只验 submodule sha、`vendor-clean` 只看 `git status --porcelain`，而产物全在 gitignore 内 → 恒绿）；该文件 `:9-12` 明写「verify.ts 刻意不依赖构建产物」。

**未决问题：**

1. `entry/lib` 缺口今天是否已被 path 映射遮住：CI 全走 `node --import tsx/esm` 源面，实测把 `@deepseek-ai/node-addon-system/flock` 解析到 `entry/src/flock.ts`。那么「已装包 / `npm pack` 后按 exports 解析 / plain node」这条链上是否真的缺件，需实跑确认——这决定本卡是「今天就在咬人」还是「换解析方式即咬人」。
2. 完整性自检放哪一面：仓内已有「judge = checks/」的分工（[checks/AGENTS.md](../../../checks/AGENTS.md)）。自检是 boot 面护栏还是 judge 面新模块，需按域归属定性。
3. key 是否该含 `vendor-build.sh` 的内容 hash（而非手改版本号字面量）——手改 `v4→v5` 是当前唯一失效手段，第二次就会忘。
4. 是否需要「缓存命中后自检失败即重建」而非仅报错（重建成本 ~3.5 分钟 vs 直接红）。

**下一步：** 已全量落地，见 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)。

## 已知与未决

- **历史 ADR 与否决边界核对：** 受影响合同页 [docs/testing.md](../../../docs/testing.md) · [docs/contracts/code-discipline.md](../../../docs/contracts/code-discipline.md) · [checks/AGENTS.md](../../../checks/AGENTS.md) 已读；`vendor-build.sh:14-16` 与 `vendor-artifacts.ts:1-12` 记录了 2026-09-25 / 2026-11-17 两次同类事故（产物缺失 → 隐晦失败），本卡是同一根因的第三次出现面。`notes/rejected/` 未见「缓存产物」相关否决。

## 方案与取舍

收口于统一 boot 面自检与构建脚本终验：扩充 `checks/lib/harness/vendor-artifacts.ts` 至 7 类代表产物 + 宿主 `nativeHostAddonArtifact`，`tools/build/vendor-build.sh` `--clean`/⑥b 覆盖 `native/` 与具体 `lib/` 子路径导出并在步 ⑩ 校验，`.github/actions/setup-vendor/action.yml` 缓存加 `native/system/packages/*/lib`、key 加 `runner.arch` 与构建脚本哈希，缓存恢复后无条件运行 `vendor-artifacts.ts`，8 个 boot 冒烟入口接入 `requireVendorArtifacts`。

## 判据形状

更新 `checks/lib/harness/vendor-artifacts.ts` 与 `tests/fixtures/vendor-artifacts/`，并在 `tests/run/harness/vendor-artifacts.spec.ts` 补齐逐项负控测试。

## 验收标准

`vendor-artifacts.spec.ts` 全绿、`vendor-build.sh` ⑥b 临时目录删件红→真实 `vendor/dsh` 绿、`ci-workflow.test.ts` 与 `pack.e2e` / `method-library-tool.e2e` 绿。

## 关闭条件

已满足关闭条件：决定与实测证据归档至 [研发流程尾部治理 Note](../../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)，全仓验证通过后随卡结案。
