---
description: "Deep Research bundle for DSH: five role presets, one worker profile, a research cockpit, and traceable reports."
kind: "package-bundle"
---

# dsh-deep-research-pack

English | [中文](README.zh.md)

## Summary

This bundle adds a Deep Research capability to a DSH profile: five role presets (Lead, Scout,
Analyst, Critic, Method Editor), one non-role worker profile (Research Worker),
methodology skills, a Web research cockpit, a fetch-fallback provider, injected research
content, and startup rows that register a workspace and open the first Lead session. It is a bundle, not a profile or an application: it installs into a user-created custom profile such as `deep-research`, and the user starts that profile with `dsh --profile`.
Research output stays in the user's workspace; the package itself carries no runtime, launcher, or
installer.

## Table of Contents

- [Use this package](#use-this-package)
  - [Install into a profile](#install-into-a-profile)
  - [Start a research](#start-a-research)
  - [Verify](#verify)
  - [Configure](#configure)
  - [Upgrade and rollback](#upgrade-and-rollback)
  - [Uninstall and data](#uninstall-and-data)
  - [Compatibility](#compatibility)
- [Data](#data)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)
- [License](#license)

## Use this package

### Install into a profile

**1. What it is and where it goes.** A **bundle**: `package.json` declares eight patch files under
`dsh.bundle.patch`. It installs into a **custom profile** named `deep-research`; the profile is the
user's named assembly, not something this package ships. After installation the profile's
`dsh.profile.bundles` contains `dsh-deep-research-pack`, and the bundle inserts
`preset-{lead,scout,analyst,critic,method-editor}`, `preset-research-worker`,
`research-content`, `research-defaults`, `research-guards`, `research-client`, `research-startup`, and `research-fetch-fallback`. Agent Teams (`agent-team`, `tool-agent-team`, and `ui-agent-team`) are built into DSH 0.4 (`dsh-base` / `dsh-web-app`); this bundle does not insert them and requires no separate experimental team layer.

**2. Create the custom profile first (only if it does not exist).** DSH has no UI for creating a
custom profile; the CLI is the documented path. `--from-default-profile` is a **destructive
replacement**, not an upgrade:

```sh
dsh --profile deep-research --from-default-profile web --dump-default-config
```

Do not run it on an existing profile: it replaces dependencies and the user patch. The next step
installs the current local tarball into that profile (npm/Plugins are staged); the full
install/upgrade/uninstall sequence is owned by the installation manual.

**3. How to install (current).** 0.6.0 is delivered as a local tarball; the npm/Plugins page path is
**staged** (no npm publication yet). Install the tarball into the profile:

```sh
dsh plugin --profile deep-research add file:/path/to/dsh-deep-research-pack-<version>.tgz
```

Because this bundle disables `ui-plugin-manager` (`cordis.patch.yml`) to keep the `deep-research`
sidebar focused, check the installation shape with `dsh-deep-research-doctor` or
`dsh --profile deep-research --dump-config`, then start the profile for runtime acceptance.
On profiles where `ui-plugin-manager` remains enabled (such as Desktop interop managing the application-owned
`desktop` profile), the installed bundle appears under **Installed plugins** immediately, and the Plugins page
**market entry** becomes available after npm publication. This package is developed and verified against the Web surface.

**4. CLI installation (package-name form, post-publish; also Web automation or offline).**
`dsh plugin --profile` forwards to pnpm. For 0.6.0 the current install is the local tarball in
step 3; the package-name form below applies after npm publication and to Web automation/offline.
npm/source `dsh` refuses the `desktop` profile; the
Desktop application's own carrier can manage it, but third-party instructions should stay on
explicit non-`desktop` profiles:

```sh
dsh plugin --profile deep-research add dsh-deep-research-pack@<version>
```

For headless, SDK, and ACP profiles there is no Plugins page; use the same `dsh plugin --profile`
form with that explicit profile. Offline, replace the package spec with
`file:/path/to/dsh-deep-research-pack-<version>.tgz`.

**5. Built-in Agent Teams (DSH 0.4).** DSH 0.4 includes native Agent Teams (`agent-team`, `tool-agent-team`, `ui-agent-team`) in `dsh-base` and `dsh-web-app`. No separate experimental team bundle is needed. This bundle automatically enables `team/mode` only for root `lead` sessions so `method-editor` and standalone non-lead sessions remain clean. If an older profile still lists the retired `@deepseek-ai/dsh-experimental-agent-team-profile`, remove it.

**6. What “installed” means.** There are three independent states: pnpm exits 0, the dependency is
written, and the package appears in `dsh.profile.bundles`. Only the third activates the layer.
A package without `dsh.bundle.patch` is only a dependency: the CLI exits 0 with a warning, while the
in-app path fails with `not-bundle`. After a membership change, restart the profile.

**7. Runtime and version.** This package does not ship DSH. Use a DSH from npm or the official
Desktop; the bundle declares `engines.dsh` and the host checks it. Registry/path specs are rejected
before installation when incompatible; git/tarball specs can be judged after installation and
repaired, and boot checks every bundle again. Do not rely on a version exemption.

### Start a research

Open a session in the workspace and ask a research question. The Lead runs HITL1 (type, depth,
language, optional business brief), proposes a method and plan, then leads Scout, Analyst, and Critic
through the run. HITL2 is the final review before delivery. The full operating guide is
[the installation manual](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/_dist/%E5%AE%89%E8%A3%85%E6%89%8B%E5%86%8C.md)
and the in-package research manual is `content/manual.md` (loaded as runtime context).

### Verify

```sh
dsh --profile deep-research --dump-config
dsh --profile deep-research --no-open --port 0
```

`--dump-config` must show the row ids listed above, and stderr must not contain
`patch: entry "…" not found`. The doctor and `--dump-config` validate installation shape and
configuration only; neither loads the plugin, and neither replaces a real start. A real start must print a `dsh web:` token URL without
`did not activate` or `ERR_MODULE_NOT_FOUND`. In the UI, the package appears as “Deep Research” with
left-sidebar live badges (Host `researchRun` projection), top-level Method Library and Kickoff Defaults entries, bottom Research Archives drawer (delta/all + HoverCard preview), header pill, intent-first start cards, right-sidebar Status (focus hero, interactive quality radar, and embedded Reasoning Graph switch), Final Report (3-column studio, 150ms citation hover, risk-first claim audit, version switcher), Evidence Card, research Guide replacement, Composer `/` & `@` flows, and rich tool cards.

### Configure

- **Defaults** live in the bundle patch and ship with the package.
- **User overrides** live in the profile patch; machine-wide preferences live in
  `$DSH_HOME/cordis.patch.yml`; a one-shot diagnostic can use `--patch`.
- **Whole-entry replacement**: a patch replaces a row's entire `config`; restating only one field
  drops required fields and can fail a required plugin at boot.
- **Settings page**: only `research-fetch-fallback.enabled` is marked `.volatile()`, so it is the
  only field exposed by the Settings UI and it applies immediately. Timeouts and other fields need
  a profile patch or `--patch`.
- **Workspace and last session** live in `$DSH_HOME/deep-research/settings.json` (package-owned, not
  DSH global): `DEEP_RESEARCH_WORKSPACE` → that file → first-screen chooser.
- **Project research defaults** (`<workspace>/research-defaults.json`) feed the next run's HITL1 recommendations; absent fields mean auto (Lead decides). Edit via the composer kickoff-defaults pill/modal before the protocol locks, the left-sidebar Kickoff Defaults entry, or `/research-defaults`; method defaults stay in `method-library.md`.
- **Credentials** come from DSH (Models page, credentials service, environment, or
  `$DSH_HOME/.credentials.yaml`); the package never bundles one. Search uses `DEEPSEEK_API_KEY`;
  the fetch fallback resolves the same ref and reports `fallback unavailable` when missing.
- **Host-level rows this bundle also touches**: it disables the base developer/engineering UI surfaces `ui-trajectory`, `ui-sidebar-terminal`, `ui-schedule`, `entry-customization`, `ui-plugin-manager`, `ui-sidebar`, `ui-agent-preset`, `ui-brand-official`, `ui-goal`, `ui-settings-web-search`, `ui-permission`, `ui-skill`, `skill-office`, `ui-plan`, `ui-cordis`, `ui-jobs`, `session-log-download`, `command-feedback`, `ui-message-feedback`, `ui-open-in-app`, `ui-settings-shell`, `ui-settings-agent-loop`, `ui-settings-subagent`, `ui-shortcuts`, `ui-settings-session-log`, `ui-session-panel`, `action-cards`, `client-ui-action-cards`, `creation-recommendations`, `client-ui-creation-recommendations`, `plugin-recommendations`, and `client-ui-plugin-recommendations` (replacing the sidebar with a thin research shell, removing the multi-preset picker for single-entry Lead, the official pixel-whale canvas for Sousa branding, the header session floating panel in favor of the cockpit Status/Graph views, and personalized recommendation cards/skills, keeping host `shortcuts` and `office-kit` preview active while hiding global Office skills, and keeping Settings consumer-focused on General + Models), explicitly keeps `fs-observation-policy` enabled (`disabled: false`) for multi-agent concurrent write safety, sets `ui-chat` to compact transcript/performance display (`transcriptView: compact`, `performanceUsage: compact`), defaults the profile locale to `zh` (`locale`), makes `lead` the registry default preset (`agent-preset-registry`), adds `MALFORMED_RESPONSE` to `llm-deepseek`'s bounded retry, points `web` search/fetch at `deepseek-search-api` / `deepseek-fallback-fetch`, keeps `session-query-sqlite` on `:memory:` with first-search activation, pins the new `session-search-sqlite` index to `:memory:` while retaining Web's warmup, and narrows `permission` exclusively to `workspace-write` as the default preset (both `danger-full-access` and `read-only` are removed, preventing both unapproved host-wide writes and accidental read-only paralysis via `/permission`), and pins Computer Use off with `ui-cua.enabled: false` (DSH enables it by default on macOS/Windows, which would expose CUA tools and the `computer-use` skill to every research role) — all profile-wide, not scoped to this package's sessions.

### Upgrade and rollback

For 0.6.0, update by installing the new tarball (the same command as step 3, pointing at the
new file); after npm publication the Plugins page Update or the package-name form also work.
Then **restart the profile** when bundle membership changes.
Configuration-only edits can hot-reload when HMR is enabled. DSH has no command-level rollback:
rollback is reinstalling the old exact version, and the old package must satisfy the running DSH's
`engines.dsh`. Workspace data does not roll back.

### Uninstall and data

```sh
dsh plugin --profile deep-research remove dsh-deep-research-pack
```

Removal deletes the package and its patch layer. It does not delete the workspace, the method
library, the profile, `$DSH_HOME/deep-research/settings.json`, session logs, credentials, or
Workspace registrations. Delete the profile and settings directory explicitly only when you want
them gone. The full per-fact table is [Data](#data).

### Compatibility

| Item | Value |
|---|---|
| `engines.dsh` | `>=0.4.0-rc.2 <0.4.1-0` (host authority; DSH 0.4 baseline) |
| Tested baseline | `0.4.0-rc.2` (development pin, data plane + native named subagent Agent Teams + client cockpit + install shape). |
| Node | `^24.22.3 \|\| >=26.13.1` |
| Surface | Web; Desktop is interoperability only; headless/SDK/ACP are not supported by this package |

Dependency tiers: `remote.workspaceFiles` and `session.follow` are N0 core; `tool-present`,
`session-query-sqlite`, `ctx.credentials`, `agent-team`, `tool-subagent-control`, and
`@deepseek-ai/dsh-client-ui-agent-team` are N1 native plugins; this package has no N2 experimental
or E1 community runtime dependencies.

## Data

One row per fact. Owner, authority, source, readers, and writers are separate roles; do not merge
them into one label.

| Fact | Owner | Authority | Source | Mechanism/path | Scope/key | Readers | Writers | Rebuildability | Retention/deletion |
|---|---|---|---|---|---|---|---|---|---|
| Presets, skills, manual, templates, startup rows | Package | Package version | Package build | Install copy `node_modules/dsh-deep-research-pack/` | Profile install | Model (injected), user | None at runtime | Reinstall | Removed with package |
| `deep-research` profile composition | User / DSH | Profile manifest | Profile init + plugin add | `$DSH_HOME/profiles/deep-research/` | Profile | DSH, user | DSH, plugin commands | Recreate profile | User deletes; package removal keeps it |
| Deep Research settings (workspace, last session) | Package / user | File | Startup row, user | `$DSH_HOME/deep-research/settings.json` | Home | Startup row, doctor, user | Startup row, user | Re-select workspace | Delete directory; package removal keeps it |
| Browser workspace hint | Browser | DSH Workspace registry | Client | `localStorage['dsh.deep-research.workspaceId.v1']` | Device/origin | Client | Client | Re-select workspace | Clear site data |
| Diagnostic residue (settings backup + workspace write locks) | Package / user | File | Startup row, Method Editor tools, `/research-defaults` | `$DSH_HOME/deep-research/settings.json.corrupt`, `<workspace>/.method-library.lock`, `<workspace>/.research-defaults.lock` | Home / workspace | Doctor, tools | Startup row, tools | Re-created | Delete with the data it guards |
| Method library | User | File | User, Lead, Method Editor | `<workspace>/method-library.md` | Workspace | User, model | User, Lead, Method Editor tools | No (user data) | User deletes; package removal keeps it |
| Project research defaults | User | File | User, panel | `<workspace>/research-defaults.json` | Workspace | Model (injected), panel | Panel via `/research-defaults` host command | No (user data) | Delete file; package removal keeps it |
| Run bundle | User | Files + journal | Roles | `<workspace>/drt_<slug>/`, `archive/`, `_abandoned/` | Workspace + slug | Model, user | Roles, ops | No | User deletes; no automatic GC |
| Run state header | Run | Facts + journal | Roles | `<bundle>/run.md` | Run | Model, ops | Roles, ops | Derived | Follows bundle |
| Delivery and audit receipts | Run / ops | Files + session log | `present`, ops | `delivered.json`, `manifest.json`, `acceptance.md`, `audit.md`, `node-gate.md` | Run | User, ops | Ops | Ops re-run | Follows bundle; audit needs local sessions |
| Session logs | DSH | DSH session log | Session | `$DSH_HOME/sessions/` | Session | Model, user | DSH | No | DSH manages; package removal keeps it |
| Credentials | DSH / provider | Provider | User | `$DSH_HOME/.credentials.yaml`, environment | Home | Provider, plugin by reference | User, DSH | Re-enter | DSH manages; never exported |
| Native Agent Teams (`agent-team`) | DSH built-in | `dsh-base` / `dsh-web-app` | Shipped with DSH 0.4+ | Built-in bundle rows (Lead `team/mode` auto-enabled by host entry) | Profile / session | User, plugin | DSH, host entry | Built-in | Shipped with DSH; package removal leaves base intact |
| Sidebar layout | Vendor / browser | Browser | Client | `localStorage['dsh.sidebar-right.v1.<sessionId>']` | Device | Client | Client | Reset | Clear site data |

**Secrets and portability.** Secrets exist only in DSH credentials; the package stores none and
forwards none. Run bundles, the method library, and project research defaults travel with the
workspace; delivery receipts travel with the bundle; audits need the original `$DSH_HOME/sessions`.
A shared `$DSH_HOME` shows other workspaces and sessions;
use a separate `DSH_HOME` for a clean environment.

## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

`cordis.patch.yml` is the bundle layer. It sets the preset roster default (`lead`), re-points
`web` (search + fetch selection), `llm-deepseek` (retry policy), `session-query-sqlite`
(`openAt: first-search`, `path: ':memory:'`), and `agent-preset-registry`, and inserts
`research-fetch-fallback`, and the package's content, defaults, startup, and client rows.
The team UI row (`ui-agent-team`) belongs to the team-mechanics layer, not this patch. `presets/<role>.patch.yml` is
one `@deepseek-ai/dsh-agent-preset` row per role; `workers/<profile>.patch.yml` is one
non-role worker row; `presets/<role>/skills/` holds the role's methodology skills. `content/` is injected as runtime context, not written into the workspace.

| Path | Role |
|---|---|
| `cordis.patch.yml` | Host bundle rows and default preset |
| `presets/*.patch.yml` · `workers/*.patch.yml` | Five role preset rows + one non-role worker profile row (`research-worker`) |
| `presets/*/skills/` | Role-scoped methodology skills |
| `content/manual.md`, `content/templates/run/`（含 `protocol.json` 写者契约）, `content/lenses/` | Injected manual, run templates, and on-demand lens entries |
| Source halves (built into `lib/`) | Injected content, startup row, cockpit, and fetch provider |
| `scripts/doctor.mjs` | `dsh-deep-research-doctor` installation-shape/config diagnostic (does not load plugins) |

</details>

## Further Exploration

- [Install and usage manual](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/_dist/%E5%AE%89%E8%A3%85%E6%89%8B%E5%86%8C.md)
- [Run-form contract](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/run-forms.md)
- [Plugin-author entry](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/guides/plugin-authoring.md)
- [Research cockpit design](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/client-ui.md)
- [Release and versioning](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/release.md)

## Model Experience

### Method Editor library operations

#### What the model sees

Only the Method Editor Agent sees `method_library_upsert`, `method_library_set_default`, and `method_library_remove`, and it skips injecting the research manual (`research:manual`) because it never runs research workflows. Each page action is a durable user message beginning `【方法库操作】` carrying one `operationId`, action, target name, and (for saves) the entry SHA-256; the save tool also receives `operationHash` and `defaultAction`, the default/remove tools only their action/name. Results give short text plus `presentationMeta` for the Client. The default marker is not part of `method-draft`; only explicit page actions change it. On the Lead root session, `mode: 'lead'` exposes claim-free `lead_method_library_save`, `lead_method_library_set_default`, and `lead_method_library_remove` sharing the same lock/four-field/single-default invariants (research peers and subagents do not receive them, and Lead bare `write`/`edit`/`apply_patch` against workspace-root `method-library.md` is denied by R1 guards).

### Research roles (Lead / Scout / Analyst / Critic)

#### What the model sees

Each role's first request carries its persona, role-scoped skill descriptions, tool schemas, and the research manual (`content/manual.md`) injected as runtime context (D40), not written to the workspace.

## Known Limitations and Deferred Work

- **First screen**: the workspace default is the shared `$DSH_HOME`; a browser with a saved session
  may open the previous workspace, and the client switches back via `dsh.sessions.current` plus the
  workspace hint key (deterministic selection is deferred). The “choose project directory” control
  uses the native chooser; browse-only deployments report the error instead of pretending success.
- **Host session creation is best-effort**: the webserver listens before a readiness gate exists;
  the client falls back to a blank session or onboarding.
- **Method library scope**: it is workspace-local user data; it does not follow a different
  workspace and has no version history or cross-device sync. It is written only through the
  Method Editor Host tools (`method_library_*`) or Lead's narrow Host tools (`lead_method_library_*`), never by Lead bare `write`/`edit`/`apply_patch`.
- **Agent Teams**: DSH 0.4 ships native Agent Teams (`agent-team`, `tool-agent-team`, `ui-agent-team`);
  this bundle auto-enables `team/mode` only for root `lead` sessions and requires DSH matching `engines.dsh`.
- **Workflow/Ralph and `research-wave` retired**: upstream DSH 0.4 removed the workflow engine, workflow tool, workflow run card, and Ralph. This package therefore has no scripted wave executor or typed per-cell receipt. For homogeneous cells, the Lead starts one native `research-worker` subagent per cell in parallel and checks their evidence files; existing sessions remain readable, but a recorded removed preset cannot be resumed. The custom research sidebar also treats a directory as its selection unit, so multiple upstream workspaces sharing one directory are not separately selectable there. Remote exec-host file reads stay unsupported in this release and fail explicitly rather than reading a local lookalike.
- **Fetch fallback**: it rescues only local failures (timeout, cross-origin redirect, unsupported
  content type, transport error, 5xx); it does not rescue 4xx, blocked URLs, invalid URLs, or user
  cancellation. API fallback text carries a source marker and hides the final URL.
- **Credentials**: the fallback reads an API-key ref only; a DeepSeek account session can drive chat
  and search but not the fallback.
- **Platform**: macOS is the tested baseline; Linux is expected through npm; Windows and the full
  Desktop path are not claimed.

## Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

Repository docs, not package instructions: [plugin-author entry](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/guides/plugin-authoring.md),
[addition of a research role](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/.agents/skills/adding-a-research-role/SKILL.md),
[release and versioning](https://github.com/ethan-jiang-1/ai_dsh_deep_research/blob/master/docs/contracts/release.md).
The install steps above are the verified path; the release artifact is generated by the repository
build and release-export flow (`npm pack` alone is not the release path).

</details>

## License

MIT — see [LICENSE](LICENSE).
