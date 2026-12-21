# 发布版本、tag 与 npm 发布顺序

> **读法**：本页是版本号单一源、git annotated tag、handoff 锚与发布顺序的唯一合同，发布前逐条执行。
> **当前发布形态 = 本地 tarball；npm publish 未执行（凭据未就绪）。以下 npm 顺序是发布后路径，不是当前完成条件。**
> 决定理由与输掉的方案 = [release-versioning Note](../../notes/implemented/process/2026-10-25-release-versioning.md) · [current-install-fact Note](../../notes/implemented/process/2026-11-10-current-install-fact.md) · [0.3.0 pin Note](../../notes/implemented/process/2026-12-15-vendor-pin-bump-030rc2.md)。

> **`mcp/` 服务包不进入 0.4.21 发布链**：`mcp/package.json` 为 `private: true`，以源码方式使用（见 [mcp/README.md](../../mcp/README.md)）；`_dist`、tag 与 handoff 只覆盖 `dsh-deep-research-pack`。若未来发布 MCP，须先把它纳入版本门、`export-dist`、`release-check` 与干净室安装测试，再改本段；决定见 [root-mcp Note](../../notes/implemented/architecture/2026-12-21-root-mcp-service-surface.md)。

## 单一版本源

- **发布版本 = `packages/deep-research-pack/package.json` 的 `version`**（用户实际安装的包）。
- 根 `package.json` 的 `version` **必须镜像同一个值**（它不是第二个发布身份，只是 workspace 的
  门面）；`release-version` 门禁强制两者相等。
- `mcp/package.json` 的 `version` 与 pack 同号，但它是 private 源码包，不是发布身份；`release-version` 门禁校验三处同号。
- `_dist/安装手册.md` 的版本由 `export-dist` 注入，`dist-manual-version` 门禁强制它与 pack 一致。
- tag 名 = 同一个版本号，格式 `MAJOR.MINOR.PATCH`（本仓沿用无 `v` 前缀的 `0.0.1` / `0.1.2`
  形态）。tag 必须指向“该版本已提交”的那个 commit。

## tag 规矩

- **annotated tag**，message = 版本号（`git tag -a 0.1.2 -m "0.1.2"`）；不用 lightweight。
- tag 创建前先让 HEAD 的 pack/root/manual 三处版本一致；tag 创建后不要再往该 commit 追加
  版本变化。
- **tag 是发布锚，不是随手书签**：tag 与 pack 版本不一致 = 发布前必须修，不能先发 npm 再补。
- 已发布的 tag 不可移动/删除；未发布且发现打错，可在发布前删除重打（force-push tag），并在
  release 记录写明。
- 历史 tag `0.0.1`、`0.1.0` 是规则建立前的标记，**不作为发布版本使用**；从 `0.1.2` 起按本页。

**脏工作树的版本 bump**：HEAD 仍带上一版 tag 时，`release-check` 默认放行 `release-head-tag-version-mismatch`（`dirty`），但仍拦新版本号的历史 tag 复用；`--handoff` 仍要求 `worktreeClean` 且 tag=HEAD。依据 = [release-check dirty bump Note](../../notes/implemented/process/2026-12-12-release-check-dirty-bump.md)。

**handoff 锚**：移交的单位是“annotated tag + 同 commit 的 `_dist` 三件（tarball/手册/build-manifest）”，
不是版本号。旧 tag 不得与新 `_dist` 配对；`release-check --handoff` 是发送方的配对机器检查；
接收方在 clean clone 上用 `release-check --receiver` 只查 tag/manual/tarball/manifest（不重算源指纹）。

## 发布顺序（不可换序）

1. 决定 semver 版本 `X.Y.Z`。
2. 同 diff 改两处 `package.json` 的 `version`；若有 lockfile 影响，跑
   `pnpm install --lockfile-only`。
3. `node tools/release/export-dist.ts` 重导出 `_dist/安装手册.md`、tarball 与 `_dist/market.json`（三件同源同版本；首次/换 pin 后先 `bash tools/build/vendor-build.sh`——pack 的 tsc 读 vendor 构建产物）；
   装/起发布前跑 `node checks/smoke/lifecycle.entry.ts`（market 索引 → tarball → dump → 真启动 → remove 回落）+ `node checks/smoke/release.entry.ts` + `node checks/smoke/product-boot.entry.ts`（缺前置 exit 2，未跑 ≠ 通过）。
4. `pnpm verify && pnpm test && pnpm typecheck` 全绿；若本次发布**宣告新的 DSH 版本支持**，
   先在该版本的全局宿主上跑 L1 真挂载 + L2 安装/首启 + client-load（命令 = [guides/dev-loop.md §2](../guides/dev-loop.md)；
   缺环境 exit 2，未跑 ≠ 通过）。
5. `node checks/release/release-check.ts`：确认 root = pack；HEAD 未打 tag 时它只提示
   “未打 tag”。
6. commit 版本变更（`release: X.Y.Z ...`）。
7. `git tag -a X.Y.Z -m "X.Y.Z"`，然后
   `node checks/release/release-check.ts --handoff`（tag=HEAD、工作树干净、manual sha=制品 sha、
   制品由当前源生成），再 `git push origin master` + `git push origin X.Y.Z`。
   接收方在 clean clone 上跑 `node checks/release/release-check.ts --receiver`（tag/manual/tarball/manifest）。
8. `npm publish "_dist/dsh-deep-research-pack-<version>.tgz"`（必须直接发布 `export-dist` 剥离了 `workspace:*` `devDependencies` 与 `scripts` 的已验 tarball，严禁在 `packages/deep-research-pack/` 裸跑 `npm publish`；需 `npm login`/2FA）；发布后
   `npm view dsh-deep-research-pack@X.Y.Z version`。
9. 发布后 tag 不再移动；后续修复发新 patch，不改旧 tag。

**市场索引的时序**：`_dist/market.json` 是发现面元数据，不是安装单位；当前它是 **staged 空索引**
（`plugins: []` + staged 文案），不承诺可安装。npm publish 成功后由发布流程恢复条目；索引内容
（版本/engines/图标）由 `export-dist` 从包清单与 locale 生成，不手写。

## 失败处置

- tag 指错 commit / 版本不一致：**在 npm publish 前**删本地与远端 tag，修正 commit 后重打；
  已 publish 则只能发新版本。
- 根与 pack 版本漂移：跑 `release-version` 门禁看红，按提示同 diff 改两处；不要只改 tag。
- 安装手册版本漂移：重跑 `export-dist`，不要手改手册。
- 发布后发现包内容缺件：发新 patch；不要重发同版本。

## 执行面

- `release-version`（L0）：root/pack `version` 相等且为三段 semver，且本地 git 若已存在同名 tag 则不得指向 `HEAD` 之前的历史 commit；`tools/release/export-dist.ts` 在清包与打包前运行同一检查。
- `dist-manual-version`：`_dist/安装手册.md` 版本 = pack 版本。
- L1 真挂载 / L2 安装/首启 / client-load：宣告新 DSH 版本支持时的安装面与客户端挂载证据
  （命令 = [guides/dev-loop.md §2](../guides/dev-loop.md)；缺环境 exit 2）。
- `node checks/release/release-check.ts`：发布前检查 root=pack、HEAD tag 与版本一致、tag 为
  annotated；`--handoff` 另查 tag=HEAD、工作树干净、手册 sha=制品 sha、制品由当前 pack 源生成；
  `--receiver` 在 clean clone 上只查 tag/manual/tarball/manifest（跳过源指纹）；不联网、不写盘。
- keyless CI（[ci.yml](../../.github/workflows/ci.yml)）跑 verify/test + `release.entry --install-only`（L2 干净室安装）；tag 推送另跑
  [release-anchor.yml](../../.github/workflows/release-anchor.yml) 的 `release-check`（tag 名/类型/版本，
  无制品也能判）。制品↔源同源 = L0 门禁 `dist-tarball`；tag=HEAD + 手册/制品配对 = 发送方
  `release-check --handoff`（需要 `_dist` 三件，CI 不假定它们在场）。
- 发布规则与 git 入库规则分家：本页管“版本与发布”，[contracts/git-boundary.md](./git-boundary.md) 管
  “什么进 git”。
