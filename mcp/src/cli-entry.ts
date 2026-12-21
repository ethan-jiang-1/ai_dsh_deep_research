// cli-entry.ts — 安装后 bin 的 symlink-safe 直接入口判定。
//
// pnpm 安装会把包链接到 node_modules/.pnpm；此时 process.argv[1] 是
// node_modules 里的入口路径，而 import.meta.url 是真实文件路径。按字面
// resolve 比较会静默不执行 CLI（exit 0、无输出）。用 realpath 归一后再比。
import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** 当前模块是否就是用户启动的 CLI 入口（缺 argv[1] 或不可解析时返回 false）。 */
export function isDirectEntry(
  metaUrl: string,
  argv1: string | undefined = process.argv[1],
): boolean {
  if (argv1 === undefined) return false
  try {
    return realpathSync(fileURLToPath(metaUrl)) === realpathSync(argv1)
  } catch {
    return false
  }
}
