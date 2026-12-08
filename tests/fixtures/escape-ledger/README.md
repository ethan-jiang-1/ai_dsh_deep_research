# tests/fixtures/escape-ledger/

- **Owner test**: [`tests/checks/repo/escape-ledger.test.ts`](../../checks/repo/escape-ledger.test.ts)
- **Core validator / renderer**: [`checks/lib/repo/escape-ledger.mjs`](../../../checks/lib/repo/escape-ledger.mjs)
- **Human-readable projection**: [`docs/reference/escape-rate-ledger.md`](../../../docs/reference/escape-rate-ledger.md)

Monthly window metrics track `(denominator = git commits in window, escapedBugs = _backlog bug cards opened in window by P0/P1/P2 severity & attribution buckets)` so regression trends are never reported without a denominator.
