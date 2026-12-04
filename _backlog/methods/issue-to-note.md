---
name: issue-to-note
description: Decide the durable carrier for a confirmed issue or bug conclusion (none, rejected, proposed, implemented, deferred), record one 去向 line with the quality sign-off owner, and close it when its backlog conditions are met.
whenToUse: An issue or bug has a confirmed conclusion and needs a durable home, or is ready to close. Not for unresolved deliberation; not a mandate that every issue becomes a note.
---

# Issue or bug conclusion: choose the durable carrier

**Input:** a confirmed conclusion on a scoped issue at `待落地` or delivery, or a bug at `修复落地` / `已修`, with its evidence and, for `proposed` / `implemented`, its quality contract (`## 验收标准` for issues, `## 修复判据` for bugs) and the quality sign-off.
**Output:** one `去向：<value> — <target>` line on the card, the target artifact (or an explicit no-note reason), and the quality sign-off owner recorded. At `待落地` the target may be the planned path in inline code; at closure it is a live relative link or explicit `none`.

The card is the package; do not duplicate its problem, evidence or alternatives here. This method only decides where the conclusion's rationale lives and records that decision.

## 1. Which mode?

- **Decision-only:** the conclusion itself is the deliverable (a choice, a rejection, a deferral, a review result). Close at conclusion.
- **Implementation-bound:** the conclusion authorizes a change. The issue moves to `待落地` when ready, stays active until the change lands; at delivery, write the note in the same change and close. `待落地` is ready, not authorized; user authorization still gates implementation.
- **Review-bound:** the conclusion needs explicit review before implementation. Write the RFC and close the card in the same change; the RFC owns the next stage; card closed ≠ RFC approved.

A final decision whose implementation is not authorized yet stays active; it is not `implemented` until the change lands.

Before choosing `proposed` or `implemented`, the card must carry a testable quality contract: `## 验收标准` for issues ([acceptance design](validation-design.md)) or `## 修复判据` for bugs. If it is missing or untestable, fix that first; `implemented` is not available.

## 2. What may cross into a note

The admission test — marginal value, rule rather than inventory, and a named surface — is owned by [notes/README §何时写一篇](../../notes/README.md#何时写一篇); apply it before offering `proposed` or `implemented`.

Only the durable decision and its evidence cross into notes. The card keeps the problem, discussion, options and the quality contract; the note gets the chosen rule, the alternatives actually rejected, the verification actually run, and residual risk. Link the card; do not copy it.

## 3. Issue, bug, batch

### Issue → note

The note's `Decision` is the issue conclusion that constrains future changes — not the implementation plan or the change list. `Alternatives considered` comes from the card's actual alternatives. Verification cites the acceptance evidence; where the card owns that evidence, link it instead of re-narrating it.

### Bug → note

Default: `none`. A bug card already owns the symptom, root cause, reproduction, fix criteria and `fix-evidence`; a note that repeats them adds drift, not memory. Write a note only when the fix establishes a rule that outlives the defect — a class-level guard, a vendor-contract rule, a negative guarantee, a reintroduction condition — or reverses a recorded decision. When it does, the note's `Decision` is that rule, never the fix approach; the note links the card's `fix-evidence` and does not list cards, files, or test logs. Mechanical or local fixes are always `none`.

### Batch → note

A shared root cause is not a note trigger. The batch index is the cluster on the cards or the issue record that owns the batch. Write one batch note only when the batch yields a single class-level rule or guard and that rule is the deliverable; `Decision` is the rule, `Alternatives considered` is the per-card fixes that lost, and each fixed card links the note. A batch of independent mechanical fixes is `none`.

## 4. Choose the disposition

| Disposition | Use when | Write now | Close when |
|---|---|---|---|
| `none` | The card, `docs/`, a test or an existing decision already owns the rationale. The default for bugs and mechanical/local work. | Nothing; link the carrier. | The link is on the card; the carrier's owner owns the quality bar. |
| `rejected` | The conclusion is "do not do", or deliberation empirically killed a tempting wrong path whose negative knowledge prevents recurrence. | `notes/rejected/<class>/<date>-<topic>.md` + owning live `docs/` inbound pointer (`note-owner` gate) | Both the note and its live `docs/` inbound pointer exist and are linked; the user owns the decision. |
| `proposed` | The conclusion needs explicit review before implementation. | `notes/proposed/<class>/<date>-<topic>.md` RFC | The RFC exists and is linked; the card closes in the same change; the reviewer/user owns approval (card closed ≠ approved). |
| `implemented` | A durable rule (not the change record) must persist, and the card's conclusion constrains future changes. | `notes/implemented/<class>/<date>-<topic>.md` in the same change | The note exists, links the card, its verification cites or lists the quality contract, and the quality owner in §2 has accepted. |
| `deferred` | The conclusion is "do later"; no note now (unless deliberation also killed a tempting wrong path — see below). | Only the trigger owner. | The trigger owner is recorded; the user owns the deferral. |

Mapping from the card's `结论倾向`: `现在做` → `proposed` when review is needed, otherwise `implemented` at delivery; `以后做` → `deferred` (or `rejected` if a tempting wrong path was killed); `不做` → `rejected` when the reason has future value, otherwise `none`; `并入已有` → `none` (or `rejected` when deliberation proved a tempting alternative wrong); `未定` is not closeable.

### Negative knowledge / `rejected` emission check (before closing any card)

Many ideas are digested inside `_backlog/` and never produce a code diff. Before closing a card into `_backlog/_archived/settled_issues/` (which is excluded from routine reading), ask: **did this deliberation empirically rule out a tempting path that a future contributor could plausibly re-propose?**

- **`不做` with preventive value:** emit `notes/rejected/<class>/YYYY-MM-DD-<topic>.md` following [notes/README §文件格式](../../notes/README.md#文件格式) and [rejected/AGENTS](../../notes/rejected/AGENTS.md) (`# Agent Note:`, `Status: rejected — <reason>`, `## Problem`, `## Proposal`, `## Alternatives considered`, `## 重启条件`) AND add a short inbound pointer from the owning live `docs/` page (prefer domain `docs/contracts/*.md` or `docs/guides/*.md`, or top-level `docs/{architecture,testing,policy,decisions}.md` — enforced by `note-owner`). Choose `none` only when no future contributor would be tempted to re-propose it.
- **`并入已有` / `以后做` that killed a tempting wrong path:** do **not** bury that finding under a blanket `none` inside an archived backlog card. Either append the rejected option and evidence to the existing active owning Note's `## Alternatives considered`, OR emit a standalone `notes/rejected/<class>/YYYY-MM-DD-<topic>.md` + live `docs/` inbound pointer (recording `> 去向：rejected — [...]` on the card, which `staged-change-pairing` pairs automatically; for `以后做`, still register any observable revisit trigger in `_backlog/triggers.md` or the Note itself).
- **`现在做` (`implemented` / `proposed`):** ordinary losing options belong in the main Note's `## Alternatives considered`. If deliberation also ruled out an **independent, high-temptation direction** likely to be re-proposed separately later, emit a companion `notes/rejected/<class>/YYYY-MM-DD-<topic>.md`, cross-link it with the main Note, and anchor it in the owning live `docs/` page.

`deferred` trigger owner, in order: `triggers.md` when the condition is observable in normal work; the owning note when the deferral is part of a delivered decision; otherwise write `none` on the card, keep the reason there, and do not claim the condition is tracked.

## 5. Record it

Add one line under the status line when the card closes; an implementation-bound card may record the planned target at `待落地`:

```
> 去向：implemented — `notes/implemented/<class>/<date>-<topic>.md`；业务验收：用户
> 去向：rejected — `notes/rejected/<class>/<date>-<topic>.md`（归档时换相对链接，并挂入所属活 docs）
> 去向：none — `docs/guides/dev-loop.md`
> 去向：deferred — `_backlog/triggers.md`
```

The value is the closed set above. At `待落地` the target is the planned path in inline code (the Note/RFC may not exist yet); at closure/载体成立 it is a live relative Markdown link or an explicit `none`—a link to a not-yet-existing Note would fail `md-links`. The line records the quality sign-off owner when it is not the default. For bugs, add `技术验收：agent`; for issues, the business acceptance owner is enough. The `去向` line is the handoff record; no separate request, inbox or acknowledgment is needed.

## 6. Close

Follow the [backlog closure rules](../README.md) and the issue/bug card rules. A `proposed` card closes with the RFC link; the RFC owns the next stage and its approval is separate (card closed ≠ approved). An `implemented` card stays active through delivery and closes only when the note, the delivered decision/change and the business acceptance exist; the note and the card link each other. A `待落地` card only selects the carrier—it does not write an implemented Note. A `none` or `deferred` card closes with the existing carrier or trigger owner recorded.

When a target moves later (`proposed` → `implemented`, `proposed` → `rejected`, `implemented` → `archived`), the move updates inbound `去向` links in the same change; `md-links` is the guard.

## 7. Boundaries

- This is not an inbox, a queue, or an approval step.
- Unresolved deliberation stays on the issue; do not open a note to park it.
- Not every issue becomes a note; `none` is a legitimate and common outcome.
- A bug card is not a note by default; a batch of bugs is not a note by default.
- A note is not a delivery report: no file inventory, per-card table, or copied test log.
- Quality ownership does not transfer: `none` / `deferred` / `rejected` still need the user's business disposition; the note carries technical evidence, not business acceptance.
- `待落地` is a carrier-selection point, not a Note trigger; `none` / `deferred` do not open new notes unless the negative-knowledge check above justifies emitting `rejected` or updating an owning Note's `## Alternatives considered`, and `rejected` enters only with preventive value + a live `docs/` inbound pointer.
- Bugs: apply the table at `修复落地` / `已修` and record the disposition in `修复关联`; mechanical or local fixes are `none`.
- Carrier admission rules are owned by [notes/AGENTS](../../notes/AGENTS.md); this method does not restate them.
