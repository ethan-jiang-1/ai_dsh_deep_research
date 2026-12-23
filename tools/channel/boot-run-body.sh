#!/usr/bin/env bash
# Private implementation library; public starts go through start-channel.ts.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  echo "boot-run-body: private library; use bash tools/channel/boot-run.sh" >&2
  exit 2
fi

runBootBody() {
  set -euo pipefail
  # The supervisor freezes the canonical home/state before entering this function.
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
  dsh() { (cd "$ROOT" && node --import tsx/esm "$ROOT/vendor/dsh/apps/cli/src/bin.ts" "$@"); }
  cd "$ROOT"
# ⓪ vendor 构建产物自检（RFC vendor-build-guard，2026-09-25）：0.1.7 起启动依赖构建
#    产物，缺失时启动深处报错隐晦（typert-loader / client-modules）——提前拦成一行 remedy。
#    这是 boot 面护栏；L0 门禁刻意不依赖构建产物（新 clone 未构建时 verify 仍应秒级绿）。
node "$ROOT/checks/lib/harness/vendor-artifacts.ts"

PROFILE="${DSH_RUN_PROFILE:-deep-research}"
# Non-default profile starts skip the mirror drift check (stale plugin would silently load, BUG-243):
# fail loud unless the caller explicitly opts in (same meaning as run-driver --allow-stale-profile).
if [ "$PROFILE" != "deep-research" ] && [ "${DSH_ALLOW_STALE_PROFILE:-0}" != "1" ]; then
  echo "boot-run: profile [$PROFILE] is not the default deep-research -- starting a non-default profile skips the mirror drift check (stale plugin); set DSH_ALLOW_STALE_PROFILE=1 to proceed" >&2
  exit 2
fi
# 端口：缺省 3083（2026-09-28 用户指令——3081 让给别的项目；3080 = 本仓开发 GUI）；覆写：
#   DSH_RUN_PORT=<空闲端口> bash tools/channel/boot-run.sh
PORT="${DSH_RUN_PORT:-3083}"
# 实例状态根：多实例用不同 DSH_RUN_STATE_DIR（web.log/dashboard/run-pack/npm-cache 各自独立）。
STATE_DIR="${DSH_RUN_STATE_DIR:-$ROOT/runtime/smoke-workspace}"
mkdir -p "$STATE_DIR"
STATE_DIR="$(cd "$STATE_DIR" && pwd)"
WORKSPACE="${DSH_RUN_WORKSPACE:-${DEEP_RESEARCH_WORKSPACE:-$ROOT/research-workspace}}"
export DEEP_RESEARCH_WORKSPACE="$WORKSPACE"

# BSD/GNU 都可用的 in-place sed：`sed -i.bak` 两派都接受，备份随即删除。
sed_inplace() { sed -i.bak "$1" "$2" && rm -f "$2.bak"; }

PACKDIR="$ROOT/packages/deep-research-pack"
PROFDIR="$DSH_HOME/profiles/$PROFILE"
RUNTMP="$STATE_DIR/run-pack"

# ② pack 漂移检测（RFC debug-dashboard-plus）：pack 源 ↔ profile 安装镜像逐文件比对。
# 2026-09-24 三次注入面事故里两次是镜像类（$DSH_HOME/AGENTS.md 化石、pack persona/skill
# 旧文本进了镜像）——机制化补丁：不符即 fail-loud，不带着旧 harness 开 run。
# 比对集合 = **实际随包发布的文件**（`npm pack --dry-run --json` 为准），不是源目录全量：
# pack 的 `files` 字段决定镜像里有什么（例如 AGENTS.md 是子树开发指令、不随包发布），
# 按源目录全量比对会把"没发布"误报成"镜像缺席"（0.1.7 升 pin 时实测）。
# 非运行时文件（README/LICENSE/*.d.ts）不参与判红（2026-11-03 G-20；2026-11-26 BUG-435
# 扩 .d.ts）：文档/类型声明漂移不改变页面行为，只逐条点名提示；发布集完整性由
# release.entry / pack.e2e 负责。否则改一行 README 就把通道判 NOT-RUN，逼人 rm -rf profile 重建。
# 单跑模式：--drift-only（不安装/不起 web，允许原子发布清单缓存；run-driver 复用时调用）
#           --drift-check（可初始化 profile/MCP patch，旧语义保留）
#           --sync-mirror（BUG-435 恢复快路径：client/文档漂移原子同步，host 漂移拒绝）

# 发布清单（漂移门与同步共用）：缓存键 = pack 源指纹（路径 + size + mtime，遍历顺序无关）；
# miss/损坏一律回退真跑。工具态重定向：npm 缓存钉在仓库内，避全局 cache 权限/污染。
# ⚠ `--ignore-scripts` 是必需的（2026-09-26 实测环路缺陷）：pack 的 prepack 钩子会跑 pnpm build，
#   tsdown 横幅混进 stdout 污染 --json 载荷 → 下游 JSON.parse 抛错 → 漂移检测整条崩掉。
shipped_list() {
  local fp shipped
  fp="$(node "$ROOT/checks/lib/channel/channel-cache.ts" fingerprint "$PACKDIR")"
  shipped="$(node "$ROOT/checks/lib/channel/channel-cache.ts" read "$STATE_DIR/pack-shipped.json" "$fp" 2>/dev/null || true)"
  if [ -z "$shipped" ]; then
    shipped="$(cd "$PACKDIR" && npm pack --dry-run --json --ignore-scripts --cache "$STATE_DIR/npm-cache" 2>/dev/null | node -e '
      let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
        const j = JSON.parse(s);
        for (const f of j[0]?.files ?? []) console.log(f.path);
      });
    ')"
    [ -n "$shipped" ] || { echo "boot-run: 漂移检测拿不到 pack 发布清单（npm pack --dry-run 失败）" >&2; exit 1; }
    printf '%s\n' "$shipped" | node --input-type=module -e '
      import { writeJsonAtomic } from "./checks/lib/channel/channel-cache.ts";
      let text = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", chunk => { text += chunk; });
      process.stdin.on("end", () => writeJsonAtomic(process.argv[1], {
        key: process.argv[2], files: text.trim().split("\n").filter(Boolean),
      }));
    ' "$STATE_DIR/pack-shipped.json" "$fp" >/dev/null 2>&1 || true
  else
    echo "boot-run: 发布清单缓存命中（pack 指纹 ${fp:0:12}）" >&2
  fi
  printf '%s\n' "$shipped"
}

drift_check() {
  local bad=0 rel mirror
  local skipped=0 shipped
  shipped="$(shipped_list)" || exit 1
  while IFS= read -r rel; do
    mirror="$PROFDIR/node_modules/dsh-deep-research-pack/$rel"
    # 非运行时文件（README/LICENSE/*.d.ts）：文档/类型声明漂移不改变页面行为，不参与
    # "当前页面是否当前代码"的判定（G-20；BUG-435 扩 .d.ts——类型声明从不被运行时加载）。
    # 仍逐文件点名提示，不静默；发布集完整性由 release.entry / pack.e2e 负责。
    case "$rel" in
      README.md|README.zh.md|LICENSE|*.d.ts)
        if [ ! -f "$PACKDIR/$rel" ] || [ ! -f "$mirror" ] || ! diff -q "$PACKDIR/$rel" "$mirror" >/dev/null 2>&1; then
          echo "boot-run: 注：非运行时文件漂移（${rel}）——不影响通道判绿" >&2
          skipped=$((skipped + 1))
        fi
        continue
        ;;
    esac
    if [ ! -f "$PACKDIR/$rel" ] || [ ! -f "$mirror" ] || ! diff -q "$PACKDIR/$rel" "$mirror" >/dev/null 2>&1; then
      echo "boot-run: 漂移——$rel 与 profile 镜像不一致（或镜像缺席）" >&2
      bad=1
    fi
  done <<< "$shipped"
  if [ "$bad" -ne 0 ]; then
    echo "boot-run: pack 漂移检测红——修复：bash tools/channel/boot-run.sh --sync-mirror（client/文档漂移原子同步，不重启）；host 侧漂移须停通道后 rm -rf '$PROFDIR' 重建（guides/run-ops.md §0.1）" >&2
    return 1
  fi
  echo "boot-run: pack 漂移检测绿（运行时集 ↔ 镜像一致；跳过 $skipped 个非运行时文件）"
}

# BUG-435 恢复快路径：client/文档漂移的原子就地同步（不重启、不换 token）。
# 机制依据 = vendor client-hmr node 半（500ms stat-poll → clientModules.rebuilt 热载 client
# 产物）；host 运行时文件 boot 时装载并缓存于进程，同步盘上文件不更新加载面——混入 host
# 漂移即拒绝（须重建）。分类判据正本 = checks/lib/channel/mirror-sync.ts（契约测试钉住）。
# 不取启动锁（服务生命期持有 home 锁，取锁的 sync 永远进不来）；只写漂移的 client/文档文件。
sync_mirror() {
  local rel mirror shipped host_rels rc
  shipped="$(shipped_list)" || exit 1
  local drift_rels=()
  while IFS= read -r rel; do
    mirror="$PROFDIR/node_modules/dsh-deep-research-pack/$rel"
    if [ ! -f "$PACKDIR/$rel" ] || [ ! -f "$mirror" ] || ! diff -q "$PACKDIR/$rel" "$mirror" >/dev/null 2>&1; then
      drift_rels+=("$rel")
    fi
  done <<< "$shipped"
  if [ "${#drift_rels[@]}" -eq 0 ]; then
    echo "boot-run: 镜像与 pack 源一致，无需同步"
    return 0
  fi
  if host_rels="$(printf '%s\n' "${drift_rels[@]}" | node "$ROOT/checks/lib/channel/mirror-sync.ts" "$PACKDIR")"; then
    : # 无 host 漂移 → 全部可就地同步
  else
    rc=$?
    if [ "$rc" -ne 1 ]; then
      echo "boot-run: 漂移分类失败（mirror-sync exit ${rc}）——拒绝同步，fail-loud" >&2
      return 1
    fi
    echo "boot-run: host 侧运行时文件漂移——运行进程 boot 时缓存 host 代码，就地同步不能更新加载面；停通道后 rm -rf '$PROFDIR' 重建（guides/run-ops.md §0.1）" >&2
    while IFS= read -r rel; do
      [ -n "$rel" ] && echo "boot-run: 漂移——${rel}（host 侧，须重建）" >&2
    done <<< "$host_rels"
    return 1
  fi
  local synced=0 tmp
  for rel in "${drift_rels[@]}"; do
    case "$rel" in
      /*|*\\*|../*|*/../*|*/..|..)
        echo "boot-run: 拒绝非法漂移路径——${rel}" >&2
        return 1
        ;;
    esac
    mirror="$PROFDIR/node_modules/dsh-deep-research-pack/$rel"
    mkdir -p "$(dirname "$mirror")"
    # 原子替换：同目录 temp + rename——stat-poll 与浏览器永远看不到半截文件。
    tmp="$mirror.sync-tmp.$$"
    if cp "$PACKDIR/$rel" "$tmp" && mv -f "$tmp" "$mirror"; then
      echo "boot-run: 已同步——$rel"
      synced=$((synced + 1))
    else
      rm -f "$tmp"
      echo "boot-run: 同步失败——${rel}（源缺席或写失败）" >&2
      return 1
    fi
  done
  echo "boot-run: 已同步 $synced 个文件（client 产物经 client-hmr stat-poll 热载；文档无运行时影响）——同一道漂移门复验"
  drift_check
}

# 只读镜像检查（2026-10-28 反馈真值修复）：run-driver 复用已在飞的通道时必须先回答
# "这个通道加载的镜像是否等于当前 pack 源"——否则 probe 会把旧页面判成当前代码的绿。
# 本模式在端口检查/组合安装/MCP patch/web 启动之前退出，不修改活 profile；缓存原子发布。
if [ "${1:-}" = "--drift-only" ]; then
  [ -d "$PROFDIR" ] || { echo "boot-run: profile 不存在（先跑一次完整 boot 生成）" >&2; exit 1; }
  drift_check || exit 1
  exit 0
fi

# BUG-435 恢复快路径：与 --drift-only 同一道比对，但 client/文档漂移就地原子同步（不重启、
# 不换 token；vendor client-hmr stat-poll 热载），host 漂移拒绝。不取启动锁，可与活通道并发；
# 在端口检查/组合安装/web 启动之前退出。run-driver up 复用分支遇漂移时调用。
if [ "${1:-}" = "--sync-mirror" ]; then
  [ -d "$PROFDIR" ] || { echo "boot-run: profile 不存在（先跑一次完整 boot 生成）" >&2; exit 1; }
  if sync_mirror; then exit 0; else exit 1; fi
fi

# 端口自检（fail-loud + 补救）：端口已 LISTEN = 另起通道必失败，且可能打断在飞 run 的通道
# （bundle 文件不受损，但挂起的 HITL 回合会被终局化）——先说清再让人决定。
if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "boot-run: 端口 $PORT 已被占用：pid = $(lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | tr '\n' ' ')" >&2
  echo "          若是本仓在飞的 run 通道 → 别另起：用它（URL/token 见启动横幅或 $STATE_DIR/web.log）" >&2
  echo "          确要重启或换端口：先停占用者，或 DSH_RUN_PORT=<空闲端口> bash tools/channel/boot-run.sh" >&2
  exit 1
fi

# 启动前 session.lock 活持锁预检（fail-loud，不自动盲杀）：若脱离 channel-start.lock 的
# 残余进程仍持有 <DSH_HOME>/sessions/**/session.lock，新起 web 一发消息就会在浏览器撞出
# 「当前会话已被占用」，提前报出持锁 PID/端口/sessionId 与人手停止命令。
if [ "${1:-}" != "--drift-check" ] && [ "${1:-}" != "--prepare-profile" ]; then
  node "$ROOT/tools/channel/check-session-locks.ts" --home "$DSH_HOME" --state "$STATE_DIR"
fi

# runtime 选择（2026-11-05 加速）：默认 vendor **构建产物** lib/bin.js（同一 pin 源码编译，≈3s 启动）；
# DSH_RUN_RUNTIME=source 退回 tsx 源码（≈13s，机制核对/调试用）；产物缺席自动退回源码并提示。
# 两者都走同一条 `--profile deep-research` 启动面与同一 roster——只换二进制，不换启动次序。
BUILT_CLI="$ROOT/vendor/dsh/apps/cli/lib/bin.js"
if [ "${DSH_RUN_RUNTIME:-built}" = "built" ] && [ -f "$BUILT_CLI" ]; then
  DSH_BOOT=(node "$BUILT_CLI")
  DSH_BOOT_LABEL="vendor 构建产物（lib/bin.js；退回源码 = DSH_RUN_RUNTIME=source）"
else
  DSH_BOOT=(dsh)
  DSH_BOOT_LABEL="vendor 源码 tsx（DSH_RUN_RUNTIME=source 或构建产物缺席）"
fi

# 运行中 dsh 版本确认（fail-loud；0.2.2 起 Agent Teams 已内置进 dsh-base/web-app，不再单独装实验团队层）。
RUNTIME_VER="$("${DSH_BOOT[@]}" --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?' | head -1)"
[ -n "$RUNTIME_VER" ] || { echo "boot-run: 读不到运行中 dsh 的版本（runtime --version）——拒绝用猜的版本门" >&2; exit 1; }

# 组合在位 = bundles 含本包、不含已退役的 0.2.1 实验团队层 + 安装副本版本与每个盘上角色 preset 在位。
# 角色清单从本仓 pack 盘上目录枚举（单一事实源——基础整治 §3.2）。
profile_ok() {
  [ -f "$PROFDIR/package.json" ] || return 1
  node -e '
    const [profileDir, packDir] = process.argv.slice(1);
    const pkg = require(profileDir + "/package.json");
    const b = new Set(pkg.dsh?.profile?.bundles ?? []);
    const packWant = require(packDir + "/package.json").version;
    const legacy = "@deepseek-ai/dsh-experimental-agent-team-profile";
    const okBundles = b.has("dsh-deep-research-pack") && !b.has(legacy);
    const okPack = pkg.dependencies?.["dsh-deep-research-pack"] !== undefined
      && require(profileDir + "/node_modules/dsh-deep-research-pack/package.json").version === packWant;
    const noLegacyDep = pkg.dependencies?.[legacy] === undefined;
    process.exit(okBundles && okPack && noLegacyDep ? 0 : 1);
  ' "$PROFDIR" "$PACKDIR" || return 1
  local r
  for r in "$PACKDIR"/presets/*.patch.yml; do
    r="${r##*/}"; r="${r%.patch.yml}"
    [ -f "$PROFDIR/node_modules/dsh-deep-research-pack/presets/$r.patch.yml" ] || return 1
  done
}

# 两道闸分工（别合并）：profile_ok 查组合**在场**（幂等跳过安装的依据，只看文件存在）；
# drift_check（下方 ②）查**内容**（pack 源 ↔ 镜像逐文件比对）——绿了前者不代表镜像新鲜，
# 陈旧镜像靠后者拦（2026-10-11 实测：镜像 client 旧于源半天，本函数绿、漂移检测红拦下）。
if profile_ok && [ "${DSH_RUN_REBUILD:-0}" != "1" ]; then
  echo "boot-run: research profile 组合在位（幂等跳过安装）"
else
  # BUG-850：`--from-default-profile web` 是**破坏性 replace**（上游 v0.2.1-alpha.2 起明示：
  # 清空该 profile 的 dependencies/bundles/cordis.patch.yml 并删除安装镜像；2026-12-16 沙盒
  # 实证——对带用户层的 profile 执行 exit 0 且用户层被清）。用户层 cordis.patch.yml（安装手册
  # 附录 A 归属）不可再生——已存在的 profile 拒绝静默重建，显式 DSH_RUN_REBUILD=1 才放行；
  # 放行后备份用户层，装好或失败都原样恢复。决策正本 = checks/lib/channel/profile-rebuild-decision.ts。
  REBUILD_ACTION="$(node --input-type=module -e '
    import { profileRebuildDecision } from "./checks/lib/channel/profile-rebuild-decision.ts";
    const [profileDir, flag] = process.argv.slice(1);
    console.log(profileRebuildDecision(profileDir, { rebuildRequested: flag === "1" }).action);
  ' "$PROFDIR" "${DSH_RUN_REBUILD:-0}")"
  case "$REBUILD_ACTION" in
    fresh-install) : ;;
    rebuild) echo "boot-run: DSH_RUN_REBUILD=1 显式放行重建（用户层 cordis.patch.yml 先备份，装好或失败都原样恢复）" ;;
    reject)
      echo "boot-run: research profile 组合损坏（bundle/依赖/镜像/preset 缺一）——拒绝静默重建（BUG-850：重建会清空用户层 cordis.patch.yml 与安装镜像）" >&2
      echo "          显式放行：DSH_RUN_REBUILD=1 bash tools/channel/boot-run.sh（用户层 patch 先备份、装好或失败都原样恢复）；或按 guides/run-ops.md §0.1 手动重建" >&2
      exit 1 ;;
    *) echo "boot-run: 重建决策输出不可读（got: ${REBUILD_ACTION}）——fail-loud" >&2; exit 1 ;;
  esac
  # 用户层备份/恢复（唯一不可再生的文件；恢复点覆盖安装成功与失败两条路）
  USER_PATCH_BACKUP=""
  restore_user_patch() {
    if [ -n "$USER_PATCH_BACKUP" ] && [ -f "$USER_PATCH_BACKUP" ]; then
      # BUG-866：rm -rf 后 PROFDIR 已不存在，cp 前必须先建目录；失败时备份必须保留（不得先删）。
      mkdir -p "$PROFDIR" || { echo "boot-run: 用户层恢复前建目录失败，备份保留在 $USER_PATCH_BACKUP" >&2; return 1; }
      if cp "$USER_PATCH_BACKUP" "$PROFDIR/cordis.patch.yml"; then
        rm -f "$USER_PATCH_BACKUP"
        USER_PATCH_BACKUP=""
        echo "boot-run: 用户层 cordis.patch.yml 已原样恢复（重建不丢用户配置）"
      else
        echo "boot-run: 用户层恢复失败，备份保留在 $USER_PATCH_BACKUP" >&2
        return 1
      fi
    fi
    return 0
  }
  if [ -f "$PROFDIR/cordis.patch.yml" ]; then
    USER_PATCH_BACKUP="$(mktemp "${TMPDIR:-/tmp}/boot-run-user-patch.XXXXXX")"
    cp "$PROFDIR/cordis.patch.yml" "$USER_PATCH_BACKUP"
  fi
  echo "boot-run: research profile 组合不完整或缺席——重建（web 模板 → pack 单包）…"
  rm -rf "$PROFDIR" "$RUNTMP" || { restore_user_patch; exit 1; }
  mkdir -p "$RUNTMP" || { restore_user_patch; exit 1; }
  # 模板初始化（破坏性 replace 语义在此**有意**使用：profile 已删，无可破坏的用户层）
  if ! dsh --profile "$PROFILE" --from-default-profile web --dump-config >/dev/null; then
    echo "boot-run: profile 初始化失败（fail-loud）" >&2; restore_user_patch; exit 1
  fi
  [ -f "$PROFDIR/cordis.yml" ] || { echo "boot-run: profile 初始化失败（fail-loud：cordis.yml 缺席）" >&2; restore_user_patch; exit 1; }
  # 工具态纪律：pnpm store / npm cache 钉进本仓 gitignored 区
  printf 'store-dir=%s\ncache-dir=%s\n' \
    "$STATE_DIR/pnpm-store" "$STATE_DIR/npm-cache" > "$PROFDIR/.npmrc"
  if ! (cd "$PACKDIR" && npm pack --cache "$STATE_DIR/npm-cache" --pack-destination "$RUNTMP" >/dev/null); then
    echo "boot-run: npm pack 失败——fail-loud，不静默吃掉失败" >&2; restore_user_patch; exit 1
  fi
  TGZ="$RUNTMP/$(ls "$RUNTMP")"
  if ! dsh plugin --profile "$PROFILE" add "file:$TGZ"; then
    echo "boot-run: plugin add 失败——fail-loud；用户层已恢复，不再留被清残局（BUG-850）" >&2
    restore_user_patch; exit 1
  fi
  restore_user_patch
  profile_ok || { echo "boot-run: 重建后组合校验仍不过——fail-loud，检查上方安装输出" >&2; exit 1; }
fi

# BUG-850：真组合检查 = plain --dump-config（无副作用装配全组合并输出；非 0 = 组合/用户层
# patch 不可装载）。旧写法把 `--from-default-profile web --dump-config` 当检查用——exit 0 恒真
# （dump 的是刚被 replace 出来的 web 默认树），且那个 CLI 形态是破坏性 replace。
if ! "${DSH_BOOT[@]}" --profile "$PROFILE" --dump-config >/dev/null; then
  echo "boot-run: 组合装载检查红（plain --dump-config 失败——组合或用户层 patch 不可装配）——fail-loud" >&2
  echo "          检查 $PROFDIR/cordis.patch.yml 的用户层行与 bundle 面，修复后重跑" >&2
  exit 1
fi

# ①½ SPA 抓取通道（mcp-playwright，**默认挂载**——2026-10-03 用户拍板常驻，pilot 终版结论 =
#     采纳 Note；D22 交付约束：零账号零凭据零订阅，npx 自动拉起）。MCP_PLAYWRIGHT=0 = 显式拆。
#     **不写 profile 用户层**（与用户安装路径对齐：用户的 cordis.patch.yml 只由用户/设置页写）——
#     生成本次启动的 dev 覆盖层，经 launcher `--patch` 传入。决定/淘汰方案/环境踩坑正本 =
#     notes/implemented/2026-10-02-mcp-playwright-adoption.md。版本钉 0.0.83。
MCP_MARK_BEGIN='# BEGIN mcp-playwright-block'
MCP_MARK_END='# END mcp-playwright-block'
DEV_OVERLAY="$STATE_DIR/dev-overlay.yml"

# 迁移（一次性）：旧版把 MCP 行直接写进 profile patch；见到旧 marker 就摘掉，让 profile 回到用户态。
if grep -qF "$MCP_MARK_BEGIN" "$PROFDIR/cordis.patch.yml" 2>/dev/null; then
  sed_inplace "/^${MCP_MARK_BEGIN}/,/^${MCP_MARK_END}/d" "$PROFDIR/cordis.patch.yml"
  if ! grep -qvE '^[[:space:]]*(#.*)?$' "$PROFDIR/cordis.patch.yml"; then
    printf '[]\n' >> "$PROFDIR/cordis.patch.yml"
  fi
  echo "boot-run: 旧的 MCP 行已从 profile patch 摘出（迁移到 dev 覆盖层）"
fi

PATCH_ARGS=()
DEV_OVERLAY_ITEMS=()
if [ "${MCP_PLAYWRIGHT:-1}" = "1" ]; then
  DEV_OVERLAY_ITEMS+=("mcp")
  echo "boot-run: MCP Playwright 通道 → dev 覆盖层（${DEV_OVERLAY}；拆 = MCP_PLAYWRIGHT=0 重跑本脚本）"
else
  echo "boot-run: MCP Playwright 通道已关（MCP_PLAYWRIGHT=0）"
fi
if [ "${DSH_DEV_DIAG:-1}" = "1" ]; then
  DEV_OVERLAY_ITEMS+=("diag")
  echo "boot-run: dev 黑匣子诊断 → dev 覆盖层（${DEV_OVERLAY}；日志 = ${STATE_DIR}/dev-blackbox.jsonl；关 = DSH_DEV_DIAG=0）"
else
  echo "boot-run: dev 黑匣子诊断已关（DSH_DEV_DIAG=0）"
fi
if [ "${DSH_DEV_INSPECTOR:-0}" = "1" ]; then
  DEV_OVERLAY_ITEMS+=("inspector")
  echo "boot-run: dev 三合一观测栈（inspector + session-inspector + client-ui-stats）→ dev 覆盖层（${DEV_OVERLAY}；仅本机调试，默认关）"
fi

if [ "${#DEV_OVERLAY_ITEMS[@]}" -gt 0 ]; then
  {
    printf -- '- insert:\n'
    if [ "${MCP_PLAYWRIGHT:-1}" = "1" ]; then
      cat <<MCPROW
    $MCP_MARK_BEGIN
    - id: mcp-playwright
      name: '@deepseek-ai/dsh-mcp-client'
      config:
        serverName: playwright
        transport: stdio
        command: npx
        args: ['-y', '@playwright/mcp@0.0.83', '--headless']
        env:
          npm_config_cache: '$STATE_DIR/npm-cache'
        failOnStartupError: true
    $MCP_MARK_END
MCPROW
    fi
    if [ "${DSH_DEV_DIAG:-1}" = "1" ]; then
      cat <<DIAGROW
    # BEGIN dev-tab-diag-block
    - id: dev-tab-diag
      name: '$ROOT/tools/channel/dev-tab-diag/index.ts'
      config:
        tag: dr
        logPath: '$STATE_DIR/dev-blackbox.jsonl'
    # END dev-tab-diag-block
DIAGROW
    fi
    if [ "${DSH_DEV_INSPECTOR:-0}" = "1" ]; then
      cat <<INSPECTORROWS
    # BEGIN dev-inspector-block
    - id: experimental-inspector
      name: '@deepseek-ai/dsh-experimental-inspector'
      disabled: false
      config:
        captureFetch: true
    - id: session-inspector
      name: '@deepseek-ai/dsh-experimental-session-inspector'
    - id: client-ui-stats
      name: '@deepseek-ai/dsh-experimental-client-ui-stats'
    # END dev-inspector-block
INSPECTORROWS
      cat <<'EXPORTENABLE'

- id: session-log-download
  disabled: false
EXPORTENABLE
    fi
  } > "$DEV_OVERLAY"
  PATCH_ARGS=(--patch "$DEV_OVERLAY")
else
  rm -f "$DEV_OVERLAY"
fi

# 旧模式保留（可初始化 profile/MCP patch；测试/CI 用，不起 web）。新的只读检查走 --drift-only。
if [ "${1:-}" = "--drift-check" ]; then
  [ -d "$PROFDIR" ] || { echo "boot-run: profile 不存在（先跑一次完整 boot 生成）" >&2; exit 1; }
  drift_check || exit 1
  exit 0
fi
# 冷启动同样走快路径：boot 前的 client/文档漂移就地同步（boot 装载同步后的镜像 = 当前源）；
# host 漂移仍 fail-loud 须重建（sync_mirror 拒绝）。此时 supervisor 持锁，无并发服务。
if ! drift_check; then
  echo "boot-run: 镜像漂移——尝试就地同步（仅 client/文档漂移可同步；host 漂移须重建）" >&2
  sync_mirror || exit 1
fi

if [ "${1:-}" = "--prepare-profile" ]; then
  echo "boot-run: profile 已准备（${PROFDIR}）——只安装/校验，不启动 web"
  exit 0
fi

# ③ 仪表盘（RFC m2-run-dashboard + debug-dashboard-plus）：--latest 多场扫描
# （research-workspace/drt_* + runtime/harness-home/runs ad-hoc 场）、流程步骤条、
# HITL 等待横幅（⏳ 等你拍板）、web GUI deep-link（token 读自下方 tee 的 web.log）。
DASH_OUT="$STATE_DIR/dashboard.html"
mkdir -p "$(dirname "$DASH_OUT")"
node --import tsx/esm "$ROOT/probes/analyze/run-dashboard.ts" --latest \
  --out "$DASH_OUT" --watch --interval 5 &
DASH_PID=$!
# The supervisor owns the process group and ownership; reap the dashboard on exit.
cleanup_dashboard() {
  kill "$DASH_PID" 2>/dev/null || true
  wait "$DASH_PID" 2>/dev/null || true
}
trap cleanup_dashboard EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "boot-run: run 仪表盘已起（只读投影，5s 再生成）：$DASH_OUT"
echo "boot-run: 研究工作区 = ${WORKSPACE}（DSH_RUN_WORKSPACE 可覆写）"
cat <<'STEPS'
──────────────────────────── 怎么开 run ────────────────────────────
1. 等 web 横幅出现（含本次端口与 token）→ 用浏览器打开该 URL
2. 新建会话：preset 选 "Deep Research Lead"（默认项），cwd 选 research-workspace/
3. 说出研究问题 → lead 走 HITL1 三问（研究类型 / 深度篇幅 / 时间口径，每问带推荐）→ 你拍板
4. 静默自主区（角色不问不报）：进度两层看——
   在场主面 = Web 里的研究驾驶舱「研究状态」页签（流程轨道/活动流/活标题/HITL 挂起横幅），
   辅以 ② 各角色会话实时流 ③ ui-agent-team 任务板 ④ deliverables 面板（成品出现处）；
   离机投影 = run 仪表盘（本次 STATE_DIR 的 dashboard.html：多 run 场清单/流程步骤条/
   HITL 等待横幅/矩阵/leads/findings/review/journal，5s 刷新——只读 fail-soft，不是交付判据）
5. 仪表盘出现"⏳ 等你拍板（HITL）"横幅 = lead 在等你（HITL1/HITL2）——去 web GUI 答题
6. HITL2 审阅（证据充分性 + 交付/补研究推荐）→ 拍板 → final/ 版本化交付 + present 声明
   中断恢复：新开 lead 会话只认 research-workspace/drt_<slug>/ 的文件事实。
全文指南：docs/guides/run-ops.md
───────────────────────────────────────────────────────────────────
STEPS

# 启动模式元数据：web 起来之前原子落盘，run-driver 复用前对账。写失败则不起 web
# （不 || true——模式没记下来就复用 = inspector/普通串台）。谓词与 devLaunchFlagsOf 相同：只有字面量 1 为开。
workspace_canon="$WORKSPACE"
if [ -d "$WORKSPACE" ]; then
  workspace_canon="$(cd "$WORKSPACE" && pwd -P)"
fi
inspector_on=0
mcp_on=0
diag_on=0
if [ "${DSH_DEV_INSPECTOR:-0}" = "1" ]; then inspector_on=1; fi
if [ "${MCP_PLAYWRIGHT:-1}" = "1" ]; then mcp_on=1; fi
if [ "${DSH_DEV_DIAG:-1}" = "1" ]; then diag_on=1; fi
node --input-type=module -e '
  import { writeJsonAtomic } from "./checks/lib/channel/channel-cache.ts";
  const [file, profile, port, workspace, inspector, mcp, diag] = process.argv.slice(1);
  const portNum = Number(port);
  if (!Number.isInteger(portNum)) throw new Error(`channel-meta: bad port ${port}`);
  writeJsonAtomic(file, {
    schemaVersion: 1,
    profile,
    port: portNum,
    workspace,
    inspector: inspector === "1",
    mcp: mcp === "1",
    diag: diag === "1",
    startedAt: new Date().toISOString(),
  });
' "$STATE_DIR/channel-meta.json" "$PROFILE" "$PORT" "$workspace_canon" "$inspector_on" "$mcp_on" "$diag_on"

echo "boot-run: boot web（profile=${PROFILE}，端口 ${PORT}；Ctrl-C 停止）…"
echo "boot-run: runtime = ${DSH_BOOT_LABEL}"
# LLM 流 socket 隔离（用户指令 2026-10-13：LLM 流式请求走一次性连接不复用——上游边缘对
# 长命复用连接有相位性故障，postmortem 2026-10-13；移除 = 删本行）
ISOLATION_GUARD="$ROOT/tools/channel/llm-socket-isolation.cjs"
if [ ! -f "$ISOLATION_GUARD" ]; then
  echo "boot-run: 隔离预载件缺席（${ISOLATION_GUARD}）——拒绝在未隔离通道上启动；先恢复该文件" >&2
  exit 2
fi
# DSH_ISOLATION_ANNOUNCE：让预载在 boot 日志打一行确定性自证（判读"隔离下"的核验锚点 =
# web.log 检索 llm-socket-isolation 预载行；见 _backlog/triggers.md 处置序）
export NODE_OPTIONS="--require \"$ISOLATION_GUARD\"${NODE_OPTIONS:+ $NODE_OPTIONS}"
export DSH_ISOLATION_ANNOUNCE=1
# web 输出 tee 进运行区日志：仪表盘 deep-link 从这里抓 token URL（缺席 → 页面不链，fail-soft）
# 会话 cwd = 工作区（D38：安装态 Host 也认 DEEP_RESEARCH_WORKSPACE；dev 通道同样真正生效）
cd "$WORKSPACE"
"${DSH_BOOT[@]}" --profile "$PROFILE" ${PATCH_ARGS[@]+"${PATCH_ARGS[@]}"} -- --port "$PORT" --no-open 2>&1 | tee "$STATE_DIR/web.log"

}
