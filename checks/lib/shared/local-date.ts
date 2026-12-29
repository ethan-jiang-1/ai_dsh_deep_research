// local-date.ts — 人读日期行的本地口径 helper（BUG-017 正修）。
// 纪律同源 = 研究手册「日期最小契约：先跑 bash date」：人读日期 = 系统本地日
// 按该时区取日——让 BUG-017 的判别断言与 CI/宿主时区无关（2026-11-03 卫生审计：旧断言包在
export function localDateStr(at: Date = new Date(), timeZone?: string) {
  return timeZone === undefined ? at.toLocaleDateString('sv') : at.toLocaleDateString('sv', { timeZone })
}
