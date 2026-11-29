# Agent Eval Real Failure Corpus (R2 Open/Axial Coding)

Curated from **Open/Axial Coding over historic `drt_*` research runs** in `research-workspace/` + `archive/` (R2 of `_backlog/_archived/settled_issues/2026-11-29-agent-eval-and-harness-evolution.md`).

- **Format**: Self-contained JSON matrix (`cases.json`) plus self-contained deterministic reproduction fixtures in `replay/` so CI runs keyless without depending on gitignored `research-workspace/drt_*` directories.
- **Two strict buckets**:
  - `regression`: Guarded seam/format/boundary invariants backed by `src/guards/`, `node-gate`, `evidence-audit`, `readinessOfSources`, or `first-attempt` (expected pass rate near `1.0`).
  - `capability`: Multi-step synthesis, counter-evidence falsification, qualifier preservation, single-source awareness, and multi-round Critic convergence failures retained as evaluation headroom.
- **Consumer**: [tests/run/probes/agent-eval.spec.mjs](../../run/probes/agent-eval.spec.mjs).
