# Contributing

Thanks for helping improve the DSH Deep Research pack. This repository is both the
plugin source and the development environment used to verify it; the shipped DSH
plugin package is `packages/deep-research-pack`. The repo also contains the
source-only MCP service in [`mcp/`](mcp/README.md) (`private: true`; not part of the
0.4.22 release).

## Install form vs development

The package is a DSH bundle installed into a user-created custom profile (`deep-research`). Create
the profile from the shipped web template, then install the current local tarball with
`dsh plugin --profile deep-research add …` (DSH 0.3.0 includes native Agent Teams; no separate experimental team layer is needed; commands =
[`_dist/安装手册.md`](_dist/安装手册.md)); the Plugins page becomes the primary install path after
npm publication. There is no custom installer and no launcher. Development
in this repository uses the isolated `deep-research` profile, `research-workspace/` and
`tools/channel/run-driver.ts` — do not mix the two command sets or data roots.

## Development charter

Four principles govern extension and mechanism choices:

1. **Follow DSH, do not invent (`vendor/dsh` is strictly read-only).** The pinned `vendor/dsh` submodule is the mechanism authority and **must never be modified locally** (enforced by `vendor-pin`, `vendor-clean`, and pre-commit write-boundary guards). Adjustments to `vendor/dsh` are permitted **only upon an explicit, deterministic human directive** and **only by syncing with upstream `deepseek-ai/deepseek-harness`** via `bumping-vendor-pin` (no local commits, forks, or patches). Prefer an existing DSH carrier; a self-built mechanism needs evidence that no carrier fits. The per-source ledger is [`docs/reference/discipline-matrix.md`](./docs/reference/discipline-matrix.md).
2. **Solve autonomously, borrow from mature work.** Check how established DSH plugins solve a
   problem first (adoption is a signal); resolve what can be resolved without asking. The author's
   local reference repos are not required for public contributors.
3. **Layered review.** Mechanical gates, provenance audits, predicate probes, and adversarial
   self-review are done autonomously; only non-delegable judgments (human experience, direction
   trade-offs) go to the user at stage boundaries. Review is the last resort, not a routine step.
4. **Evaluation-driven & asset metabolism (`Stress-test & Strip`).** Back non-deterministic behavior
   changes with multi-trial `pass^k`, zero collateral damage (`Mb = 0`), Judge calibration metrics,
   and denominator-backed escape rates; on every model or vendor pin bump, prune redundant static
   guards and migrate low-leverage `self-referential` specs alongside runtime hard boundaries (see
   [`docs/testing.md §2.5`](./docs/testing.md#agent-eval-and-metabolism-charter)).

## Prerequisites

- Node.js `^24.22.3 || >=26.13.1` (the range is pinned in `package.json`)
- pnpm `11.7.0` (`corepack enable` is the simplest way to get it)
- Git, with submodule support

## Set up

```sh
git clone --recurse-submodules https://github.com/ethan-jiang-1/ai_dsh_deep_research.git
cd ai_dsh_deep_research
pnpm install
```

If you already cloned without submodules:

```sh
git submodule update --init
pnpm install
```

The pinned DSH source lives in `vendor/dsh` (strictly read-only; never edit, fork, or patch it locally; adjusted only on explicit human directive by syncing upstream `deepseek-ai/deepseek-harness`). It is the mechanism baseline for this repository — start there when checking harness behavior.

## From source to first run

A clean clone has no `_dist/*.tgz`; build the release artifact before installing it. The
first block is setup, the second creates the profile and starts the Web surface:

```sh
git clone --recurse-submodules https://github.com/ethan-jiang-1/ai_dsh_deep_research.git
cd ai_dsh_deep_research
source tools/env.sh                       # isolated DSH_HOME + pre-commit hook (idempotent)
pnpm install
bash tools/build/vendor-build.sh          # pack's tsc reads vendor lib/types
node tools/release/export-dist.ts # writes _dist/tarball + manual + market
```

Run `source tools/env.sh` before the first `pnpm verify`: the `hooks-active` gate fails on a clone
whose pre-commit hook is not activated. That red names its own fix and is expected, not a broken tree.

```sh
dsh --profile deep-research --from-default-profile web --dump-default-config
TGZ="_dist/dsh-deep-research-pack-$(node -p "require('./packages/deep-research-pack/package.json').version").tgz"
dsh plugin --profile deep-research add "file:$PWD/$TGZ"
dsh --profile deep-research
```

`--from-default-profile` is destructive: use it only for a new profile. DSH 0.3.0 includes native
Agent Teams, so installing `dsh-deep-research-pack` alone is sufficient. The install/upgrade/uninstall
contract is owned by [`_dist/安装手册.md`](_dist/安装手册.md).

## Handoff

Hand off a clean clone at the commit that the current version's annotated tag points to, with the
`_dist` artifact built from that same commit — never a copy of this
working tree (`runtime/harness-home` holds credentials/sessions; `research-workspace/drt_*`
holds run data). The source handoff exporter writes only HEAD's tracked source and a
`HANDOFF.md` with receiver commands; its smoke proves the archive has no runtime/credentials/
run data:

```sh
node checks/release/release-check.ts --handoff
node tools/release/export-handoff.ts --out /tmp/handoff
node checks/smoke/handoff.e2e.ts
```

`release-check --handoff` must be green: the tag is annotated, points at HEAD, the worktree is
clean, the manual sha equals the tarball sha, and the tarball matches the current pack source.
On the receiving clean clone, `node checks/release/release-check.ts --receiver` verifies
tag/manual/tarball/manifest alignment without recomputing the source fingerprint.

Attach `_dist/dsh-deep-research-pack-<version>.tgz`, the installation manual, and
`build-manifest.json` from that same tagged commit (the manifest is the audit record for source
freshness). Do not pair an older tag with a newer `_dist`.

## Verify your change

Keyless checks (no model key, no network calls):

```sh
source tools/env.sh   # fresh clone：激活 pre-commit / pre-push；之后幂等
mkdir -p research-workspace   # replay 场景的仓内相对工作区；整树 gitignored
pnpm verify
bash tools/build/vendor-build.sh   # pnpm test 的 spec/checks 面解析 vendor 构建产物
pnpm test
```

`pnpm test:vendor` 是 vendor 源码契约的补充检查（fresh clone 可跑，不计入最小集）。`pnpm test` 与 `pnpm typecheck` 都依赖 vendor 构建产物（`bash tools/build/vendor-build.sh`；Push CI 的 `typecheck` job、keyless test job 与 deploy job 均会构建/恢复），fresh clone 的无构建最小集只有 `pnpm verify`。

Install/first-screen checks (real install / browser; no model calls):

```sh
pnpm run browser:install   # first time on this machine; uses the same vendored Playwright as the harness
node checks/smoke/lifecycle.entry.ts
node checks/smoke/product-boot.entry.ts
```

They need pnpm, the team-layer registry/cache, and Playwright chromium (the repo's `.pnpm` store);
missing prerequisites exit 2, not green. The exact push-CI inventory and local task routes live in
[docs/guides/dev-loop.md](docs/guides/dev-loop.md); `pre-push` runs the incremental typecheck
automatically, while the full build and clean-profile install remain CI-owned.

`product-boot.entry` and the display-meta item of `lifecycle.entry` additionally need the
`node-addon-require-builtin` native addon (`bash tools/build/bootstrap.sh` checks and rebuilds it
automatically when prebuilds are absent; `--check` reports it before running smokes). Recorded in
[the 2026-11-24 Note](notes/implemented/bug-fix/2026-11-24-gate-cli-parsing-and-session-local-state.md).

`pnpm verify` is the structural gate suite; `pnpm test` is the keyless regression
suite. When you change a gate, also run:

```sh
node checks/smoke/gates.e2e.ts
```

For the full development loop — including which evidence tier applies to a change —
read [`docs/guides/dev-loop.md`](./docs/guides/dev-loop.md). The test-selection
map is [`docs/guides/run-ops.md`](./docs/guides/run-ops.md), and the acceptance contract is
[`docs/testing.md`](./docs/testing.md).

## Working with a running research channel

```sh
# optional: isolate DSH_HOME in this shell and install git hooks (boot-run sources it too)
source tools/env.sh
node tools/channel/run-driver.ts up # boots or reuses the research channel and prints the URL
```

A real-model run needs `DEEPSEEK_API_KEY` in `runtime/harness-home/.credentials.yaml`
or the environment. Never commit credentials, session logs, run bundles, or build
outputs; the ignored paths are documented in [`.gitignore`](.gitignore).

## Repository rules that matter for review

- Read [`AGENTS.md`](AGENTS.md) first; it routes to design docs, decisions, and skills.
- The pack is configuration-first: presets, skills, bundle rows, content injection, startup rows,
  and a read-only doctor. The only code surfaces are the research-cockpit client half, the
  fetch-fallback provider, and the startup/content rows; keep new behavior inside those boundaries
  or open a decision first.
- Evaluation has five faces (L0 structure / L1 mount / L2 install / L3 domain / L4 delivery) that do
  not substitute for each other; see [`docs/testing.md`](./docs/testing.md).
- The iteration unit is a vertical round: thinnest end-to-end path first, then widen. Multi-step
  work is expressed in a plan and todos, not in a batch of unrelated edits.
- Tests run on Vitest 4 and keep `node:assert/strict` assertions.
- Changes that carry a durable decision also need a Note under `notes/` (see
  [`notes/AGENTS.md`](notes/AGENTS.md)).
- New gates and contract tests need a failing proof before they turn green; see
  [`docs/guides/dev-loop.md`](./docs/guides/dev-loop.md) and
  [`.agents/skills/writing-a-gate`](.agents/skills/writing-a-gate/SKILL.md).
- Keep the shipped package self-contained. Do not add repo-only links, local absolute
  paths, test fixtures, or build intermediates to `packages/deep-research-pack`.
- Follow the git boundary and cross-environment rules in
  [`docs/contracts/git-boundary.md`](./docs/contracts/git-boundary.md): source/contracts/seeds
  are tracked; runtime state, caches, generated outputs, and machine-specific files are not.
- Release version/tag/npm order is owned by
  [`docs/contracts/release.md`](./docs/contracts/release.md); run
  `pnpm release:check` before tagging or publishing.
- The pre-commit hook runs `pnpm verify` and `pnpm test`; enable it with
  `source tools/env.sh` (or set `core.hooksPath=tools/hooks`).

## Pull requests

Small, focused PRs are easiest to review. Include:

- what changed and why;
- which checks you ran (`pnpm verify`, `pnpm test`, and any smoke tier);
- any unverified or environment-dependent item, stated explicitly;
- a Note when the change records a durable design decision.

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE).

## Security

Please do not open a public issue for a vulnerability. See [`SECURITY.md`](SECURITY.md).
