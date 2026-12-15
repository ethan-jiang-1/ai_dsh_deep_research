#!/usr/bin/env bash
# tools/build/bootstrap.sh — 独立环境冷启动前置（幂等；默认准备，--check 只预检、不安装/不构建）。
#
# 做的事：Node/pnpm/git 检查 → vendor submodule → pnpm install → vendor 构建 → env.sh →
# 凭据/端口工具检查 → 打印本次隔离根/profile/port/state。它不启动 web；启动用
# `node tools/channel/run-driver.ts up --bootstrap`（或 `bash tools/channel/boot-run.sh`）。
#
# 多实例：DSH_DEV_HOME（隔离 home）、DSH_RUN_PROFILE、DSH_RUN_PORT、DSH_RUN_STATE_DIR。
# 离线：Playwright MCP 需 npx 首次拉取（DSH 0.3.0 已原生内置 Agent Teams，无需额外团队层）；本脚本不伪装离线可用。
#
# 用法：bash tools/build/bootstrap.sh [--check]
# --check 严格只读预检：不安装、不构建、不创建目录、不改写 git config。
# 退出码：0 就绪 / 1 缺件（--check 时列出）/ 2 用法错误
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
MODE=prepare
for arg in "$@"; do
  case "$arg" in
    --check) MODE=check ;;
    -h|--help) echo "用法：bash tools/build/bootstrap.sh [--check]"; exit 0 ;;
    *) echo "bootstrap: 未知参数 $arg" >&2; exit 2 ;;
  esac
done

missing=0
ok() { echo "ok   $*"; }
warn() { echo "warn $*"; }
bad() { echo "FAIL $*" >&2; missing=$((missing + 1)); }
would() { echo "todo $*（--check 只读；去掉 --check 执行）"; missing=$((missing + 1)); }

# ① 解释器与包管理器（Node 下限只读 package.json engines.node；判定复用 pack 的 SemVer 核）
if command -v node >/dev/null 2>&1; then
  node_engine="$(node --no-warnings -e 'const fs=require("node:fs"); const p=JSON.parse(fs.readFileSync(process.argv[1]+"/package.json","utf8")); process.stdout.write(p.engines?.node ?? "")' "$ROOT" 2>/dev/null || true)"
  if node --no-warnings --input-type=module -e '
    import { readFileSync } from "node:fs";
    import { pathToFileURL } from "node:url";
    const root = process.argv[1];
    const pkg = JSON.parse(readFileSync(root + "/package.json", "utf8"));
    const { satisfiesVersion } = await import(pathToFileURL(root + "/packages/deep-research-pack/src/lib/shared/version-range.ts").href);
    if (!satisfiesVersion(process.versions.node, pkg.engines.node)) process.exit(1);
  ' "$ROOT" 2>/dev/null; then
    ok "Node $(node --version)（满足 engines.node ${node_engine:-见 package.json}）"
  else
    bad "Node 不满足 engines.node ${node_engine:-（见 package.json）}（当前 $(node --version 2>/dev/null || echo '不可用')）——升级 Node"
  fi
else
  bad "Node 不可用（满足 package.json engines.node）——先安装 Node"
fi
if command -v pnpm >/dev/null 2>&1; then
  ok "pnpm $(pnpm --version)"
else
  bad "pnpm 不可用——corepack enable（或按 packageManager 安装 pnpm@11.7.0）"
fi
if command -v git >/dev/null 2>&1; then ok "git $(git --version | awk '{print $3}')"; else bad "git 不可用"; fi

# ② vendor 机制基线（submodule）
if [ -f "$ROOT/vendor/dsh/apps/cli/src/bin.ts" ]; then
  ok "vendor/dsh 源码基线在位"
elif [ "$MODE" = check ]; then
  would "git submodule update --init --recursive（vendor/dsh 缺席）"
else
  echo "bootstrap: 初始化 vendor/dsh submodule…"
  git -C "$ROOT" submodule update --init --recursive || { bad "submodule 初始化失败"; }
  [ -f "$ROOT/vendor/dsh/apps/cli/src/bin.ts" ] && ok "vendor/dsh 源码基线在位" || bad "vendor/dsh 仍不可达"
fi

# ③ workspace 依赖
if [ -d "$ROOT/node_modules" ]; then
  ok "根 node_modules 在场"
elif [ "$MODE" = check ]; then
  would "pnpm install --frozen-lockfile（根依赖缺席）"
else
  echo "bootstrap: pnpm install --frozen-lockfile…"
  (cd "$ROOT" && pnpm install --frozen-lockfile) || bad "pnpm install 失败"
fi

# ④ vendor 构建产物（0.1.7 起启动依赖）
if node "$ROOT/checks/lib/harness/vendor-artifacts.ts" >/dev/null 2>&1; then
  ok "vendor 构建产物在场"
elif [ "$MODE" = check ]; then
  would "bash tools/build/vendor-build.sh（vendor 产物缺席）"
else
  echo "bootstrap: bash tools/build/vendor-build.sh…"
  bash "$ROOT/tools/build/vendor-build.sh" || bad "vendor 构建失败"
fi

# ④b 本包构建产物（client-load / pack.e2e / export-dist 前置）
if [ -f "$ROOT/packages/deep-research-pack/lib/client.js" ] && [ -f "$ROOT/packages/deep-research-pack/lib/index.js" ]; then
  ok "deep-research-pack 构建产物在场（lib/index.js + lib/client.js）"
elif [ "$MODE" = check ]; then
  would "pnpm build（packages/deep-research-pack/lib 缺席）"
else
  echo "bootstrap: pnpm build…"
  (cd "$ROOT" && pnpm build) || bad "deep-research-pack 构建失败"
fi

# ④c 原生预构建件可达性（lifecycle 显示面 / product-boot 前置）
if node -e "import { createRequire } from 'node:module'; const r = createRequire(process.argv[1]); r('node-addon-require-builtin')" "$ROOT/vendor/dsh/packages/boot/app-boot/package.json" >/dev/null 2>&1; then
  ok "原生 addon node-addon-require-builtin 可加载"
elif [ "$MODE" = check ]; then
  would "pnpm rebuild node-addon-require-builtin（require_builtin.node 不可加载）"
else
  echo "bootstrap: pnpm rebuild node-addon-require-builtin…"
  (cd "$ROOT" && pnpm rebuild node-addon-require-builtin) || bad "node-addon-require-builtin 构建失败"
fi

# ④d 四底线可跑性（② 真挂载 / ③ 真浏览器 / ④ 干净室安装——前置是什么、缺什么、用哪条命令补）
# 判定正本 = checks/lib/harness/baseline-preflight.ts（纯只读：不启服务/不联网/不写盘）。
# 缺件是 warn 不是 FAIL：③ 缺 Chromium 属机器态（`pnpm run browser:install` 补），
# 不拦 prepare；四底线本身是否真绿仍由各入口的 exit 0/1/2 说话（未跑 ≠ 通过）。
_baselines_rc=0
_baselines="$(node "$ROOT/checks/lib/harness/baseline-preflight.ts" 2>&1)" || _baselines_rc=$?
if [ "$_baselines_rc" -eq 0 ]; then
  ok "四底线全可跑（②真挂载 / ③真浏览器 / ④干净室安装）"
else
  printf '%s\n' "$_baselines" | sed 's/^/     /'
  warn "四底线：有承重证据当前不可跑（见上；按 → 补齐后重跑本预检）"
fi

# ⑤ 数据面隔离 + 凭据/端口工具
if [ "$MODE" = check ]; then
  _check_home="${DSH_DEV_HOME:-$ROOT/runtime/harness-home}"
  if [ -d "$_check_home" ]; then
    ok "隔离 DSH_HOME 目录在场（${_check_home}）"
  else
    would "mkdir -p ${_check_home}（或运行 source tools/env.sh 创建隔离 DSH_HOME）"
  fi
  _hooks_path="$(git -C "$ROOT" config --get core.hooksPath 2>/dev/null || true)"
  if [ "$_hooks_path" = "tools/hooks" ]; then
    ok "core.hooksPath=tools/hooks（pre-commit / pre-push 门禁已生效）"
  else
    would "source tools/env.sh（当前 core.hooksPath=${_hooks_path:-未设}，期望 tools/hooks）"
  fi
  DSH_HOME="$_check_home"
else
  # shellcheck source=/dev/null
  source "$ROOT/tools/env.sh" >/dev/null
  echo "ok   DSH_HOME=${DSH_HOME}（DSH_DEV_HOME=${DSH_DEV_HOME:-未设，默认仓内 runtime/harness-home}）"
fi
if [ -f "$DSH_HOME/.credentials.yaml" ] || [ -n "${DEEPSEEK_API_KEY:-}" ]; then
  ok "模型凭据在场（真模型 run 可用；boot 本身 keyless）"
else
  warn "模型凭据缺席——boot/安装验收可继续；真模型 run 需 DEEPSEEK_API_KEY 或 $DSH_HOME/.credentials.yaml"
fi
if command -v lsof >/dev/null 2>&1; then ok "lsof 在场（端口检查）"; else warn "lsof 缺席——run-driver 的端口占用检查不可用"; fi
if command -v pgrep >/dev/null 2>&1; then ok "pgrep 在场（boot 并发检查）"; else warn "pgrep 缺席——run-driver 的 boot 并发检查不可用"; fi

echo "ok   本次实例：profile=${DSH_RUN_PROFILE:-deep-research} port=${DSH_RUN_PORT:-3083} state=${DSH_RUN_STATE_DIR:-$ROOT/runtime/smoke-workspace} workspace=${DSH_RUN_WORKSPACE:-$ROOT/research-workspace}"
_check_profile="${DSH_RUN_PROFILE:-deep-research}"
if [ -f "$DSH_HOME/profiles/${_check_profile}/package.json" ]; then
  ok "profile ${_check_profile} 已装配"
else
  echo "note profile ${_check_profile} 尚未装配（源码通道由 run-driver.ts up 自动补装；直接运行 doctor.mjs 前需先装配）"
fi
echo "note DSH 0.3.0 已原生内置 Agent Teams（无需额外团队层）；Playwright MCP 首次需 npx 拉取——离线环境先预置"
if [ "$missing" -gt 0 ]; then
  echo "bootstrap: $missing 项未就绪（见上）" >&2
  exit 1
fi
echo "bootstrap: 就绪；启动：node tools/channel/run-driver.ts up --bootstrap"
