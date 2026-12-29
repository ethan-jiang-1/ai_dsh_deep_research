// smoke-checks.ts —— 冒烟裁决累加器（PASS/FAIL 行 + 失败名册 + 收尾 verdict + 退出码）的唯一正本。
//
// 为什么（jscpd 克隆族收口）：doctor / lifecycle / product-boot / handoff / pack / run-accept /
// workspace-isolation 各自抄了同一段 `const failures: string[] = []` + `check(...)`。副本漂移 =
// 同一类判据在不同冒烟里输出/退出码不一致（最难查的红绿不一致），所以收成一份工厂。
//
// 语义（改这里 = 改全部冒烟的 stdout/stderr 合同，先想清楚）：
// - `check(...)` 一次调用 = 一行 stdout：`PASS  <name>` / `FAIL  <name>`；失败且 detail 非空时追加 detail。
// - 失败名册只记判据名（不记 detail）；`finish()` 按名册条数定退出码（0 = 全绿 / 1 = 有失败）。
// - 两种既有口径（判据/记账逻辑完全一致，只差参数次序与 detail 分隔符）：
//   `order: 'name-first'` = `check(判据名, ok, detail)`，detail 前缀 `\n      → `，收尾
//   `\n<label>: ALL PASS | N FAIL`（stdout）；
//   `order: 'ok-first'` = `check(ok, 判据名, detail)`，detail 前缀 ` — `，收尾失败
//   `<label>: N 项失败`（stderr）、成功 `<label>: ALL PASS<passNote>`（stdout）。
// - `finish` 直接 `process.exit`（与各冒烟既有退出语义逐字一致）；不调 `finish` 的调用方
//   （自定义 RED/GREEN 文案的 product-boot / release）自行读 `failures` 名册。

/** `order: 'name-first'` 口径的冒烟累加器（`check(判据名, ok, detail)`）。 */
export interface NameFirstSmokeChecks {
  /** 失败判据名（按判据记账，不记 detail）。 */
  readonly failures: string[]
  /** 记一条判据：`PASS  <name>` / `FAIL  <name>`；失败入名册。 */
  readonly check: (name: string, ok: boolean, detail?: string) => void
  /** 收尾：`\n<label>: ALL PASS` / `\n<label>: N FAIL`（stdout），exit 0/1。 */
  readonly finish: () => never
}

/** `order: 'ok-first'` 口径的冒烟累加器（`check(ok, 判据名, detail)`）。 */
export interface OkFirstSmokeChecks {
  /** 失败判据名（按判据记账，不记 detail）。 */
  readonly failures: string[]
  /** 记一条判据：`PASS  <name>` / `FAIL  <name>`；失败入名册。 */
  readonly check: (ok: boolean, name: string, detail?: string) => void
  /** 收尾：失败 → stderr `<label>: N 项失败`（exit 1）；成功 → stdout `<label>: ALL PASS<passNote>`（exit 0）。 */
  readonly finish: (passNote?: string) => never
}

/** name-first 工厂选项。 */
export interface NameFirstSmokeChecksOptions {
  /** 收尾行前缀（如 `doctor.e2e`）。 */
  readonly label: string
  readonly order: 'name-first'
}

/** ok-first 工厂选项（空白行/附注按调用点既有输出逐字对齐）。 */
export interface OkFirstSmokeChecksOptions {
  /** 收尾行前缀（如 `pack.e2e`）。 */
  readonly label: string
  readonly order: 'ok-first'
  /** 失败行是否以空行开头（`\n`）。 */
  readonly blankLineOnFail?: boolean
  /** 成功行是否以空行开头（`\n`）。 */
  readonly blankLineOnPass?: boolean
}

/**
 * 建一个冒烟裁决累加器（出口 = stdout 判据行 + 收尾 verdict + 进程退出码）。
 * @param options 收尾行前缀 + 既有口径（参数次序 / 空行 / 附注）。
 */
export function createSmokeChecks(options: NameFirstSmokeChecksOptions): NameFirstSmokeChecks
export function createSmokeChecks(options: OkFirstSmokeChecksOptions): OkFirstSmokeChecks
export function createSmokeChecks(
  options: NameFirstSmokeChecksOptions | OkFirstSmokeChecksOptions,
): NameFirstSmokeChecks | OkFirstSmokeChecks {
  const failures: string[] = []
  /** 记一行 PASS/FAIL（两种口径只差参数次序与 detail 分隔符；`detail` 必为字符串，空前缀判据一致）。 */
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
