---
description: "Deep Research bundle for DSH: five role presets, two worker profiles, a research cockpit, and traceable reports."
kind: "package-bundle"
---

# dsh-deep-research-pack

English | [中文](README.zh.md)

## Summary

This bundle adds a Deep Research capability to a DSH profile: five role presets (Lead, Scout,
Analyst, Critic, Method Editor), two non-role worker profiles (Research Worker, Research Wave
Executor), methodology skills, a Web research cockpit, a fetch-fallback provider, injected research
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
`preset-{lead,scout,analyst,critic,method-editor}`, `preset-{research-worker,research-wave}`,
`research-content`, `research-defaults`, `research-guards`, `research-client`, `research-startup`, `research-fetch-fallback`, and
`tool-present`. The team UI row
(`ui-agent-team`) comes from the team-mechanics layer, installed separately in the same profile;
this bundle does not insert it.

**2. Create the custom profile first (only if it does not exist).** DSH has no UI for creating a
custom profile; the CLI is the documented path. `--from-default-profile` is a **destructive
replacement**, not an upgrade:

```sh
dsh --profile deep-research --from-default-profile web --dump-default-config
```

Do not run it on an existing profile: it replaces dependencies and the user patch. The next step
installs the current local tarball into that profile (npm/Plugins are staged); the full
install/upgrade/uninstall sequence is owned by the installation manual.

**3. How to install (current).** 0.3.10 is delivered as a local tarball; the npm/Plugins page path is
**staged** (no npm publication yet). Install the tarball into the profile:

```sh
dsh plugin --profile deep-research add file:/path/to/dsh-deep-research-pack-<version>.tgz
```

An installed bundle appears under **Installed plugins** immediately; the Plugins page **market entry** (install/update from the page) becomes available after the package is published to npm. On Desktop that page
manages the application-owned `desktop` profile; that is an interoperability form, not the
`deep-research` custom profile. This package is developed and verified against the Web surface.

**4. CLI installation (package-name form, post-publish; also Web automation or offline).**
`dsh plugin --profile` forwards to pnpm. For 0.3.10 the current install is the local tarball in
step 2; the package-name form below applies after npm publication and to Web automation/offline.
npm/source `dsh` refuses the `desktop` profile; the
Desktop application's own carrier can manage it, but third-party instructions should stay on
explicit non-`desktop` profiles:

```sh
dsh plugin --profile deep-research add dsh-deep-research-pack@<version>
dsh plugin --profile deep-research add @deepseek-ai/dsh-experimental-agent-team-profile@<exact dsh --version>
```

For headless, SDK, and ACP profiles there is no Plugins page; use the same `dsh plugin --profile`
form with that explicit profile. Offline, replace the package spec with
`file:/path/to/dsh-deep-research-pack-<version>.tgz`.

**5. The team layer.** The Agent Teams composition is a separate, official experimental bundle. Do
not use `@latest`: its `latest` does not track the running DSH version. Install the exact version
printed by `dsh --version`; after npm publication, the same Plugins page can enable it.
**Multi-role research needs this
layer**: without it the Lead preset loads but its team tools are absent, and `doctor` reports a
failure. A quick-factual-only profile can skip it.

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
`patch: entry "…" not found`. A real start must print a `dsh web:` token URL without
`did not activate` or `ERR_MODULE_NOT_FOUND`. In the UI, the package appears as “Deep Research” with
left-sidebar live badges (Host `researchRun` projection), header pill, intent-first start cards, right-sidebar Status (focus hero, interactive quality radar, and embedded Reasoning Graph switch), Final Report (3-column studio, 150ms citation hover, risk-first claim audit, version switcher), Evidence Card, research Guide replacement, Composer `/` & `@` flows, rich tool cards, and the global Research Hub (Research Library + Methods & Preferences).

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
- **Project research defaults** (`<workspace>/research-defaults.json`) feed the next run's HITL1 recommendations; absent fields mean auto (Lead decides). Edit via the composer defaults pill (shown when non-auto or invalid), Research Hub → Methods & Preferences, or `/research-defaults`; method defaults stay in `method-library.md`.
- **Credentials** come from DSH (Models page, credentials service, environment, or
  `$DSH_HOME/.credentials.yaml`); the package never bundles one. Search uses `DEEPSEEK_API_KEY`;
  the fetch fallback resolves the same ref and reports `fallback unavailable` when missing.
- **Host-level rows this bundle also touches**: it disables the base developer/engineering UI surfaces `ui-trajectory`, `ui-sidebar-terminal`, `ui-schedule`, `entry-customization`, `ui-plugin-manager`, `ui-sidebar`, `ui-agent-preset`, `ui-goal`, `ui-settings-web-search`, `ui-permission`, `ui-skill`, `ui-plan`, `ui-cordis`, `ui-jobs`, `ui-workflow-run`, `session-log-download`, `command-feedback`, `ui-message-feedback`, `ui-open-in-app`, `ui-settings-plugins`, `ui-settings-plugin-inventory`, `ui-settings-shell`, `ui-settings-agent-loop`, `ui-settings-subagent`, `ui-shortcuts`, and `ui-settings-session-log` (replacing the sidebar with a thin research shell, removing the multi-preset picker for single-entry Lead, and keeping Settings consumer-focused on General + Models while keeping host `shortcuts` active), sets `ui-chat` to compact transcript/performance display (`transcriptView: compact`, `performanceUsage: compact`), defaults the profile locale to `zh` (`locale`), makes `lead` the registry default preset (`agent-preset-registry`), adds `MALFORMED_RESPONSE` to `llm-deepseek`'s bounded retry, points `web` search/fetch at `deepseek-search-api` / `deepseek-fallback-fetch`, keeps `session-query-sqlite` on `:memory:` with first-search activation, and narrows `permission` to `read-only` / `workspace-write` with `workspace-write` as the default preset (the vendor `danger-full-access` preset is removed, so no one-click full host access without approval) — all profile-wide, not scoped to this package's sessions.

### Upgrade and rollback

For 0.3.10, update by installing the new tarball (the same command as step 2, pointing at the
new file); after npm publication the Plugins page Update or the package-name form also work.
Then **restart the profile** when bundle membership changes.
Configuration-only edits can hot-reload when HMR is enabled. DSH has no command-level rollback:
rollback is reinstalling the old exact version, and the old package must satisfy the running DSH's
`engines.dsh`. Workspace data does not roll back.

### Uninstall and data

```sh
dsh plugin --profile deep-research remove dsh-deep-research-pack
dsh plugin --profile deep-research remove @deepseek-ai/dsh-experimental-agent-team-profile
```

Removal deletes the package and its patch layer. It does not delete the workspace, the method
library, the profile, `$DSH_HOME/deep-research/settings.json`, session logs, credentials, or
Workspace registrations. Delete the profile and settings directory explicitly only when you want
them gone. The full per-fact table is [Data](#data).

### Compatibility

| Item | Value |
|---|---|
| `engines.dsh` | `>=0.2.1-rc.2 <=0.2.1-rc.5` (host authority; tested band only) |
| Tested baseline | `0.2.1-rc.2` (development pin, data plane + client) + `0.2.1-rc.3` (install shape + client mount) + `0.2.1-rc.5` (install + product first screen + client mount). `0.2.1-rc.4` is inside the range but was not separately exercised. |
| Node | `^22.19.0 || >=24.0.0` |
| Surface | Web; Desktop is interoperability only; headless/SDK/ACP are not supported by this package |

Dependency tiers: `remote.workspaceFiles` and `session.follow` are N0 core; `tool-present`,
`session-query-sqlite`, and `ctx.credentials` are N1 native plugins; the Agent Teams packages are
N2 experimental (`@deepseek-ai/dsh-experimental-agent-team-profile`, client peer `@deepseek-ai/dsh-experimental-client-ui-agent-team`) and may change or disappear; this package has no E1 community dependency. The
bundle does not write the team packages into `dependencies`.

## Data

One row per fact. Owner, authority, source, readers, and writers are separate roles; do not merge
them into one label.

| Fact | Owner | Authority | Source | Mechanism/path | Scope/key | Readers | Writers | Rebuildability | Retention/deletion |
|---|---|---|---|---|---|---|---|---|---|
| Presets, skills, manual, templates, startup rows | Package | Package version | Package build | Install copy `node_modules/dsh-deep-research-pack/` | Profile install | Model (injected), user | None at runtime | Reinstall | Removed with package |
| `deep-research` profile composition + team layer | User / DSH | Profile manifest | Profile init + plugin add | `$DSH_HOME/profiles/deep-research/` | Profile | DSH, user | DSH, plugin commands | Recreate profile | User deletes; package removal keeps it |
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
| Agent Teams layer | Vendor experimental | Installed package | Plugins page / CLI | Profile dependency + bundle rows | Profile | User, plugin | User, DSH | Reinstall | User removes; package removal keeps it |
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
`research-fetch-fallback`, `tool-present`, and the package's content, defaults, startup, and client rows.
The team UI row (`ui-agent-team`) belongs to the team-mechanics layer, not this patch. `presets/<role>.patch.yml` is
one `@deepseek-ai/dsh-agent-preset` row per role; `workers/<profile>.patch.yml` is one
non-role worker row; `presets/<role>/skills/` holds the role's methodology skills. `content/` is injected as runtime context, not written into the workspace.

| Path | Role |
|---|---|
| `cordis.patch.yml` | Host bundle rows and default preset |
| `presets/*.patch.yml` · `workers/*.patch.yml` | Five role preset rows + two non-role worker profile rows (`research-worker`, `research-wave`) |
| `presets/*/skills/` | Role-scoped methodology skills |
| `content/manual.md`, `content/templates/run/`（含 `protocol.json` 写者契约）, `content/lenses/` | Injected manual, run templates, and on-demand lens entries |
| Source halves (built into `lib/`) | Injected content, startup row, cockpit, and fetch provider |
| `scripts/doctor.mjs` | Read-only `dsh-deep-research-doctor` |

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

Only the Method Editor Agent sees `method_library_upsert`, `method_library_set_default`, and `method_library_remove`, and it skips injecting the 17 KB research manual (`research:manual`) because it never runs research workflows. Each page action is a durable user message beginning `【方法库操作】` carrying one `operationId`, action, target name, and (for saves) the entry SHA-256; the save tool also receives `operationHash` and `defaultAction`, the default/remove tools only their action/name. Results give short text plus `presentationMeta` for the Client. The default marker is not part of `method-draft`; only explicit page actions change it.

#### Token effect

A deterministic Loader scenario prices the real first request (messages + tool schemas, fixed-density estimator) against the earlier upsert/remove schemas. The schema delta is +246 tokens (asserted); the absolute total ≈6.8k varies with the per-step clock injection — regenerated by the maintainer smoke in the source repository. Comparative estimate, not provider tokenization; each save request also carries its full method entry and command marker.

#### KV Cache effect

Tool schemas are stable within a request series; per-operation command text and the method entry append as user content, not replacing the prefix. Other bundle rows are composition carriers whose model-facing behavior is owned by the inserted row packages.

### Research roles (Lead / Scout / Analyst / Critic)

#### What the model sees

Each role's first request carries its persona, role-scoped skill descriptions, tool schemas, and the research manual (`content/manual.md`) injected as runtime context (D40), not written to the workspace.

#### Token effect

A maintainer-side keyless smoke prices the real assembled first request across all five presets. Stable per-version faces: Lead tool schemas 6,634 tokens, Scout 4,999, Analyst 4,999, Critic 5,894, Method Editor 5,583, manual 2,507 ≈50.6% of Lead message tokens. Absolute totals (Lead ≈11.6k, Scout ≈8.7k, Analyst ≈8.7k, Critic ≈9.7k, Method Editor ≈9.3k) vary with the clock injection; regenerate via the smoke. Comparative estimate, not provider tokenization or billing.

#### KV Cache effect

Persona, manual, skill descriptions, and tool schemas are stable per version (KV-friendly prefix); the per-step time-context reading appends rather than replaces. The manual's ≈50% message share is the T0 always-injected cost; growth and slimming reviews are owned by the presets/content contract.

## Known Limitations and Deferred Work

- **First screen**: the workspace default is the shared `$DSH_HOME`; a browser with a saved session
  may open the previous workspace, and the client switches back via `dsh.sessions.current` plus the
  workspace hint key (deterministic selection is deferred). The “choose project directory” control
  uses the native chooser; browse-only deployments report the error instead of pretending success.
- **Host session creation is best-effort**: the webserver listens before a readiness gate exists;
  the client falls back to a blank session or onboarding.
- **Method library scope**: it is workspace-local user data; it does not follow a different
  workspace and has no version history or cross-device sync. It is written only through the
  Method Editor Host tools or the Lead's explicit workspace edit.
- **Agent Teams**: the team packages are N2 experimental; the API may change or disappear, and the
  version must match the running DSH.
- **Wave execution**: only deep-dive lens×topic is scripted (`content/waves/lens-fanout.js` + analyst workflow mount, D45); reports use `run_id: null`/derived `stop_reason` because rendered results omit both; PTC needs OS `sandbox-exec` (nested DSH sandboxes fail; pilot used full access); a full HITL run is deferred.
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
The install steps above are the verified path; package contents are generated by `pnpm build` and
`npm pack`.

</details>

## License

MIT — see [LICENSE](LICENSE).
