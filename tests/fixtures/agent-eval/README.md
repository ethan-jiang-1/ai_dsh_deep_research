# Agent Eval Real Failure Corpus (R2 Open/Axial Coding)

Curated from **Open/Axial Coding over historic `drt_*` research runs** in `research-workspace/` + `archive/` (R2 of `_backlog/_archived/settled_issues/2026-11-29-agent-eval-and-harness-evolution.md`).

- **Format**: Self-contained JSON matrix (`cases.json`) plus self-contained deterministic reproduction fixtures in `replay/` so CI runs keyless without depending on gitignored `research-workspace/drt_*` directories.
- **Execution ledger** (`execution` field, enforced by `agent-eval.spec.ts`):
  - `in_process` (14): deterministic guards / `dsh-llm-replay` repros that run in `pnpm test`;
  - `probe` (7): regression cases with a real-model probe entrypoint (`eval-ai`), not keyless; the `research-wave` probe case retired with upstream workflow removal;
  - `headroom` (2): capability cases retained as design backlog, **not** executed and not evidence of L4 quality.
- **Two strict buckets**:
  - `regression`: Guarded seam/format/boundary invariants backed by `src/guards/`, `node-gate`, `evidence-audit`, `readinessOfSources`, or `first-attempt` (expected pass rate near `1.0`).
  - `capability`: Multi-step synthesis, counter-evidence falsification, qualifier preservation, single-source awareness, and multi-round Critic convergence failures retained as evaluation headroom.
- **Consumers**: [tests/run/probes/agent-eval.spec.ts](../../run/probes/agent-eval.spec.ts) (shape + deterministic cases) and the probe entrypoints above. The actual probability gate is the Critic calibration corpus + `probes/behavior/critic-calibration-probe.ts` (`--runs 3`, Youden-J threshold, cross-vendor provider supported).
