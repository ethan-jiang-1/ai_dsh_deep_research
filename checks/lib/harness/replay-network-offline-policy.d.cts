// replay-network-offline-policy.d.cts — `.cjs` 回放离线判据核的类型声明。
//
// 为什么单独声明：`tsconfig.tests.{json,client.json}` 已关闭 `allowJs`，测试面要严格消费这个
// Class B 预载判据（`.cjs` 不进 TS 编译面），由本声明给出精确签名。
/** loopback / 本机地址 → true；外部主机名/IP → false。空值按 net 缺省（localhost）处理。 */
export function isLoopback(host?: unknown): boolean
/** 只有 dsh 主进程才安装离线闸（boot 子进程继承 NODE_OPTIONS，不得被拦）。 */
export function isDshMain(argv?: readonly string[]): boolean
