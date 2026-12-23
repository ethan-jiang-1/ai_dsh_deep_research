export const PRE_COMMIT_DIFF_ARGS = ['diff', '--cached', '--name-only', '--no-renames', '-z', '--diff-filter=ACMRD']

export function parseStagedPaths(output: string): string[] {
  return output.split('\0').filter(Boolean)
}
