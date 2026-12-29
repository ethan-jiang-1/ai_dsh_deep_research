// startup-hint.ts — host 启动失败的人话归因（纯函数；web-harness 的 banner 超时消费）。
//
// 为什么存在（BUG-066）：profile 未随 pin 重钉时 dsh 不退出、只是拒绝服务，boot 只看到
export function startupFailureHint(output: string | null | undefined, profile = 'unknown'): string {
  const text = output ?? ''
  if (!/incompatible|Exact-version exemption: not active/i.test(text)) return ''
  const line = text.split(/\r?\n/).reverse().find(item => /incompatible|Exact-version exemption/i.test(item)) ?? ''
  return `profile ${profile} 未随 pin 重钉：插件版本不兼容——先重建该 profile（tools/channel/boot-run.sh / guides/dev-loop.md §2），不是主机慢。`
    + (line.trim() === '' ? '' : `\n证据：${line.trim().slice(0, 240)}`)
}
