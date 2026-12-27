#!/usr/bin/env bash
# tools/env.sh — 双 home 隔离 + dsh 机制基线（source 本文件，不要 bash 执行）
# 设计依据：docs/architecture.md §5；company tools/env.sh 同款机制。
#
# 两个隔离面：
#   ① 数据面：DSH_HOME 重定向到本仓 runtime/harness-home —— 开发会话/凭据/插件安装与
#      日用 ~/.dsh 互不影响（崩溃半径隔离）；
#   ② 代码面：拦截裸 `dsh` —— PATH 里的全局安装随升级漂移，不作机制依据；机制核对
#      一律走钉住 tag 的源码基线。
#
# ⚠ 机制基线 = 本仓 vendor/dsh（pinned submodule；verify 门禁 vendor-pin/vendor-clean 机械
#   把守）；不借用任何外部 checkout。原「vendor submodule 延后」的偏离（D10）已随
#   队列「vendor-submodule-and-pnpm-dsh」落地而终结。

if [ -n "${BASH_SOURCE[0]:-}" ]; then
  _env_src="${BASH_SOURCE[0]}"
elif [ -n "${ZSH_VERSION:-}" ]; then
  _env_src="${(%):-%x}"
else
  _env_src="$0"
fi
_repo_root="$(cd "$(dirname "$_env_src")/.." && pwd)"
if [ ! -f "${_repo_root}/package.json" ] || [ ! -d "${_repo_root}/tools" ]; then
  echo "tools/env.sh: 无法定位仓库根目录（解析结果：${_repo_root}）——请在 bash/zsh 下 source tools/env.sh" >&2
  return 1 2>/dev/null || exit 1
fi

# ① 数据面（默认覆盖平台 DSH_HOME；显式 DSH_DEV_HOME 可把隔离根指到仓外）
#   实证（2026-09-24 l4-lite 复跑首跑栽坑）：DSH 会话内（agent shell / GUI 环境）自带
#   平台级 DSH_HOME=~/.dsh——预设优先会让 source 后静默指向日用 home，boot 在日用
#   home 找不到 profile 时回退写 ~/.dsh/profiles/web/cordis.yml（被会话沙箱 EPERM 拒，
#   fail-loud 正确行为）。因此平台 DSH_HOME 一律被覆盖；需要另一隔离实例时用 DSH_DEV_HOME
#   （独立 home；配合 DSH_RUN_PROFILE / DSH_RUN_PORT / DSH_RUN_STATE_DIR 做多实例）。
_default_home="${_repo_root}/runtime/harness-home"
if [ -n "${DSH_DEV_HOME:-}" ]; then
  mkdir -p "$DSH_DEV_HOME"
  _dev_home="$(cd "$DSH_DEV_HOME" && pwd)"
else
  _dev_home="$_default_home"
fi
if [ -n "${DSH_HOME:-}" ] && [ "$DSH_HOME" != "$_dev_home" ]; then
  echo "tools/env.sh: 覆盖平台 DSH_HOME（$DSH_HOME → ${_dev_home}）" >&2
fi
export DSH_HOME="$_dev_home"
mkdir -p "$DSH_HOME"

# ② 代码面：dsh = 本仓 vendor 钉 tag 源码基线（vendor/dsh submodule，只读）；确要日用全局版：command dsh
#    前置：根 pnpm install 已跑（tsx + vendor workspace 依赖在 node_modules）。
_dsh_src="${_repo_root}/vendor/dsh/apps/cli/src/bin.ts"
dsh() {
  if [ -f "$_dsh_src" ]; then
    (cd "${_repo_root}" && node --import tsx/esm "$_dsh_src" "$@")
  else
    echo "tools/env.sh: 机制基线源码不可达（${_dsh_src}）——检查 vendor/dsh submodule（git submodule update --init）；" >&2
    echo "  机制核对前不要静默退回全局 dsh（版本漂移，不作依据）。确要日用：command dsh" >&2
    return 1
  fi
}

# 提示（source 时可见一次）——变量一律花括号：全角括号紧跟 $VAR 会被 bash 当成变量名
# 的一部分（$DSH_HOME（… → 变量 "DSH_HOME（"），set -u 的 source 方必炸（boot-run 实证）。
echo "tools/env.sh: DSH_HOME=${DSH_HOME}（数据面隔离）"
echo "tools/env.sh: dsh → 本仓 vendor/dsh 钉 tag 源码基线（机制权威；日用全局版用 command dsh）"

# ③ 提交面：pre-commit / pre-push 钩子（commit = verify+tests 红灯拦提交；push = 增量 typecheck）。
#    git config 幂等；hooksPath 相对路径按仓库顶层解析。
if git -C "${_repo_root}" config core.hooksPath tools/hooks 2>/dev/null; then
  echo "tools/env.sh: core.hooksPath=tools/hooks（pre-commit/pre-push 门禁生效）"
else
  echo "tools/env.sh: ⚠ 无法设置 core.hooksPath——钩子门禁未生效，收尾须按 guides/dev-loop.md §4 手跑 verify+tests" >&2
fi

# ④ 运行加速面：项目级 Node 编译缓存（Node 22.1+ 内置 V8 code cache；不污染工作区与全局 shell）。
#    已有值一律保留（CI 经 GITHUB_ENV 指向 runner.temp，或调用方显式覆写/置空关闭）；
#    缺席时落本机用户缓存目录（Node 自行按版本/架构/uid 建子目录，写失败静默降级、
#    遇 NODE_V8_COVERAGE 自动互斥；不 mkdir，保证 workspace-write 沙箱零报错）。
if [ -z "${NODE_COMPILE_CACHE+x}" ]; then
  _ncc_base="${XDG_CACHE_HOME:-${HOME:+$HOME/.cache}}"
  case "$_ncc_base" in
    /*) export NODE_COMPILE_CACHE="${_ncc_base%/}/node-compile-cache" ;;
  esac
  unset _ncc_base
fi
if [ -n "${NODE_COMPILE_CACHE:-}" ]; then
  echo "tools/env.sh: NODE_COMPILE_CACHE=${NODE_COMPILE_CACHE}（模块编译缓存；NODE_DISABLE_COMPILE_CACHE=1 可关）"
fi
