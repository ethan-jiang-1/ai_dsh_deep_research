// write-boundary.ts — Git pre-commit 写边界裁决纯核（无 .claude/ 依赖）。
//
// 消费方：tools/hooks/write-boundary-check.ts（pre-commit 调用）+ tests/checks/harness/write-boundary.test.ts。
// 守卫范围：vendor/dsh 只读铁律、notes/archived 历史冻结、凭据/密钥防入库、禁建 .claude/ 与 CLAUDE.md。

const SECRET_PATTERNS = [
  /\.credentials\.ya?ml$/i,
  /(?:^|\/)credentials\.ya?ml$/i,
  /\.env(?:\..+)?$/i,
  /(?:^|\/)\.envrc$/i,
  /(?:^|\/)\.npmrc$/i,
  /(?:^|\/)id_(?:rsa|ed25519|ecdsa|dsa)(?:\.pub)?$/i,
  /\.(?:pem|key|p12|pfx|jks)$/i,
]
const CLAUDE_PATH_RE = /(?:^|\/)\.claude(?:\/|$)|(?:^|\/)CLAUDE(?:\.local)?\.md$/i
// BUG-1120：仅精确放行 `.env.example` 模板，杜绝 `prod-secrets.env.example` / `api_key.env.example` 绕过。
const isSafeEnvExample = (rel: string): boolean => {
  const base = rel.split('/').pop() ?? ''
  return base.toLowerCase() === '.env.example'
}
// 冻结件路径 = notes/archived/<class>/yyyy-mm-dd-topic.md（2026-11-30 class 轴落地；
// 生命周期根下的宪章 AGENTS.md / README.md / manifest.json 不是 Note，不受本守卫）。
const ARCHIVED_NOTE_RE = /^notes\/archived\/(?:[^/]+\/)+\d{4}-\d{2}-\d{2}-.+\.md$/i

/**
 * BUG-865：`git submodule status --cached vendor/dsh` 的首行是 index 的 gitlink。前缀必须是干净
 * 的前导空格：`+` = index 与 worktree 不一致，`-` = 未初始化，`U` = 冲突——这些都不能被当作
 * pin 合格。旧代码用 /^[-+ ]?/ 把 `+` 剥掉后只看 SHA，index 篡改 (`git update-index --cacheinfo`)
 * 与工作树脱锚都能蒙混。
 */
export function submodulePinnedCommitOf(stdout: string | null | undefined): string | null {
  const first = (stdout ?? '').split('\n')[0] ?? ''
  const match = /^ ([0-9a-f]{40}) /.exec(first)
  return match?.[1] ?? null
}


/** 一条暂存改动：状态码（A/M/D/R/C…）+ 新路径 + 可选旧路径（重命名/复制）。 */
export interface StagedEntry {
  status: string
  path: string
  oldPath?: string
}

/**
 * 解析 `git diff --cached --name-status -M [-z]` 输出（支持 NUL 分隔防 C 转义绕过，BUG-1120）。
 * @param stdout `--name-status` 的原始输出。
 */
export function parseNameStatusOutput(stdout: string): StagedEntry[] {
  const out: StagedEntry[] = []
  if (stdout.includes('\0')) {
    const tokens = stdout.split('\0')
    let i = 0
    while (i < tokens.length) {
      const rawStatus = tokens[i] ?? ''
      if (rawStatus === '') break
      const status = rawStatus[0] ?? ''
      if (status === 'R' || status === 'C') {
        const oldPath = tokens[i + 1]
        const newPath = tokens[i + 2]
        if (oldPath !== undefined && newPath !== undefined) out.push({ status, oldPath, path: newPath })
        i += 3
      } else {
        const filePath = tokens[i + 1]
        if (filePath !== undefined && filePath !== '') out.push({ status, path: filePath })
        i += 2
      }
    }
    return out
  }
  for (const rawLine of stdout.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const cols = line.split('\t')
    const rawStatus = cols[0] ?? ''
    const status = rawStatus[0] ?? ''
    const first = cols[1]
    const second = cols[2]
    if ((status === 'R' || status === 'C') && cols.length >= 3) {
      if (first !== undefined && second !== undefined) out.push({ status, oldPath: first, path: second })
    } else if (first !== undefined && first !== '') {
      out.push({ status, path: first })
    }
  }
  return out
}

/** 写边界评估的入参（env 开关由调用方从环境读出后传入，本件不看 process.env）。 */
export interface StagedWriteBoundaryInput {
  stagedEntries: StagedEntry[]
  vendorDirty?: string
  allowVendorPinBump?: boolean
  allowArchivedEdit?: boolean
}

/**
 * 评估暂存改动面是否越过仓库只读/冻结/凭据写边界。
 * @param input 暂存条目 + 三个显式豁免开关。
 */
export function evaluateStagedWriteBoundary(input: StagedWriteBoundaryInput): { ok: boolean, reasons: string[] } {
  const reasons: string[] = []
  const staged = input.stagedEntries
  const vendorDirty = (input.vendorDirty ?? '').trim()
  const allowVendor = Boolean(input.allowVendorPinBump)
  const allowArchived = Boolean(input.allowArchivedEdit)

  if (vendorDirty !== '') {
    reasons.push(`vendor/dsh 存在未提交改动（绝对只读铁律，即使 ALLOW_VENDOR_PIN_BUMP=1 也不豁免）：${vendorDirty.split('\n')[0]}`)
  }

  for (const item of staged) {
    const rel = item.path.replaceAll('\\', '/')
    const oldRel = typeof item.oldPath === 'string' ? item.oldPath.replaceAll('\\', '/') : ''
    if (!rel && !oldRel) continue

    // BUG-865 / BUG-1120：rename/copy 的 oldPath 同样是写边界对象，且 vendor/dsh 比较忽略大小写（macOS 不区分大小写）。
    const relLower = rel.toLowerCase()
    const oldRelLower = oldRel.toLowerCase()
    const vendorOld = oldRelLower.startsWith('vendor/dsh/') ? oldRel : null
    const vendorNew = relLower.startsWith('vendor/dsh/') ? rel : null
    if (vendorOld !== null || vendorNew !== null) {
      reasons.push(`绝对禁止向 vendor/dsh/ 子路径暂存文件（绝对只读铁律）：${vendorNew ?? vendorOld}`)
      continue
    }

    if (relLower === 'vendor/dsh' || relLower === '.gitmodules' || oldRelLower === 'vendor/dsh' || oldRelLower === '.gitmodules') {
      if (!allowVendor) {
        const subject = rel === 'vendor/dsh' || rel === '.gitmodules' ? rel : oldRel
        reasons.push(`vendor/dsh 绝对只读铁律：禁止未经 ALLOW_VENDOR_PIN_BUMP=1 暂存 ${subject}（仅可在人类明确显性要求下通过同步官方上游调整，走 bumping-vendor-pin 流程）`)
      }
      continue
    }

    if (!rel) continue

    if (item.status !== 'D' && CLAUDE_PATH_RE.test(rel)) {
      reasons.push(`本仓不使用 Claude Code，禁止提交 .claude/ 或 CLAUDE.md：${rel}`)
    }

    if (item.status !== 'D' && !isSafeEnvExample(rel) && SECRET_PATTERNS.some(re => re.test(rel))) {
      reasons.push(`禁止提交凭据/私钥或 .env 敏感文件：${rel}（开发凭据仅放 runtime/harness-home/.credentials.yaml）`)
    }

    if (!allowArchived && (ARCHIVED_NOTE_RE.test(rel) || (item.oldPath && ARCHIVED_NOTE_RE.test(item.oldPath)))) {
      const validArchiveMove = item.status === 'R'
        && ARCHIVED_NOTE_RE.test(rel)
        && typeof item.oldPath === 'string'
        && /^(?:notes\/implemented|notes\/proposed)\//.test(item.oldPath)
      if (item.status === 'M' || item.status === 'D' || !validArchiveMove) {
        reasons.push(`notes/archived/ 为冻结历史记忆，禁止修改或删除已有归档 Note：${rel}（修订结论请新开 implemented Note；确需纠偏加 ALLOW_ARCHIVED_EDIT=1）`)
      }
    }
  }

  return { ok: reasons.length === 0, reasons }
}
