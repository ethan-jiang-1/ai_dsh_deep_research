// smoke-checks.ts —— 冒烟裁决累加器（PASS/FAIL 行 + 失败名册 + 收尾 verdict + 退出码）的唯一正本。
//
// 为什么（jscpd 克隆族收口）：doctor / lifecycle / product-boot / handoff / pack / run-accept /
export interface NameFirstSmokeChecks {
  readonly failures: string[]
  readonly check: (name: string, ok: boolean, detail?: string) => void
  readonly finish: () => never
}
export interface OkFirstSmokeChecks {
  readonly failures: string[]
  readonly check: (ok: boolean, name: string, detail?: string) => void
  readonly finish: (passNote?: string) => never
}
export interface NameFirstSmokeChecksOptions {
  readonly label: string
  readonly order: 'name-first'
}
export interface OkFirstSmokeChecksOptions {
  readonly label: string
  readonly order: 'ok-first'
  readonly blankLineOnFail?: boolean
  readonly blankLineOnPass?: boolean
}
export function createSmokeChecks(options: NameFirstSmokeChecksOptions): NameFirstSmokeChecks
export function createSmokeChecks(options: OkFirstSmokeChecksOptions): OkFirstSmokeChecks
export function createSmokeChecks(
  options: NameFirstSmokeChecksOptions | OkFirstSmokeChecksOptions,
): NameFirstSmokeChecks | OkFirstSmokeChecks {
  const failures: string[] = []
  const report = (name: string, ok: boolean, detail: string, separator: string): void => {
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || detail === '' ? '' : `${separator}${detail}`}`)
    if (!ok) failures.push(name)
  }
  if (options.order === 'name-first') {
    return {
      failures,
      check: (name: string, ok: boolean, detail = ''): void => { report(name, ok, detail, '\n      → ') },
      finish: (): never => {
        console.log(`\n${options.label}: ${failures.length === 0 ? 'ALL PASS' : `${failures.length} FAIL`}`)
        process.exit(failures.length === 0 ? 0 : 1)
      },
    }
  }
  return {
    failures,
    check: (ok: boolean, name: string, detail = ''): void => { report(name, ok, detail, ' — ') },
    finish: (passNote = ''): never => {
      if (failures.length > 0) {
        console.error(`${options.blankLineOnFail === true ? '\n' : ''}${options.label}: ${failures.length} 项失败`)
        process.exit(1)
      }
      console.log(`${options.blankLineOnPass === true ? '\n' : ''}${options.label}: ALL PASS${passNote}`)
      process.exit(0)
    },
  }
}
