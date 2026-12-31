# A320neo Checklist Fork Plan

Status: proposed, not started. Date: December 2026.

## Goal

Create a separate interactive checklist and training aid for the A320neo in
Microsoft Flight Simulator by forking this repository. Keep the current
iFly 737 MAX 8 app unchanged. The A320neo app should keep the single-file,
offline-first, vanilla HTML/CSS/JS architecture and remain study material,
not an approved operational checklist.

## Recommended Approach

Fork into a separate repository and deliver in stages:

1. Reusable app shell and a lightweight A320neo normal checklist.
2. Study content, references, documentation and branding.
3. SimBrief route/fuel import, then A320neo takeoff/landing performance.
4. Optional full parity: cockpit map, panel states and MCDU walkthrough.

Do not add an aircraft selector to this app. A dual-aircraft app needs a
configuration layer, namespaced storage and two sets of content and tests;
a clean fork is lower risk.

## Baseline in This Repository

- `index.html` is the entire app, about 825 KB, with no build step.
- `PHASES` has 28 phases and 520 items, including normal, reference and
  non-normal content.
- Cockpit map, panel states, CDU walkthrough, SimBrief handling and many
  hints are written for the 737.
- `tests/checklist.test.mjs` validates checklist structure; much of
  `tests/ofp.test.mjs` validates 737-specific SimBrief and CDU behavior.
- Tests extract source by exact constant and function markers, so those
  boundaries and declaration orders must be preserved where tests are reused.

Rough scope: a lightweight fork changes about 50-60% of the app; full
parity changes about 75-85%. Most of the effort is accurate A320neo content
and addon-specific behavior, not renaming 737 text.

## Reuse, Rework and Remove

### Reuse with light changes

- Checklist, flow, open-step and search views.
- Progress persistence, step timers, settings and keyboard navigation.
- Logs, JSON/CSV export, JSON import, print/PDF and self-contained save copy.
- Tour structure, layout/CSS primitives and embedded fonts.
- Generic structure checks from the checklist test suite.

Use a new storage key and new doc title/version so A320neo progress cannot
collide with 737 progress. Keep older-progress compatibility only for
progress created by the A320neo app.

### Rewrite

- All procedures, callouts, briefs, memory items, quick-reference and
  non-normal material. Use A320neo sources; do not mechanically translate
  737 procedures.
- Airbus control and system concepts, including overhead pushbuttons, FCU,
  MCDU, ECAM, sidestick, thrust levers, flap detents, speedbrake and
  autobrake.
- Phase names and ordering where the A320neo flow differs.
- Glossary, "why" notes, setup/hints, sources, credits, tour copy and README.
- SimBrief field labels, performance import, hints and CDU/MCDU pages.
- Checklist and SimBrief tests affected by the new content.

### Rewrite or disable for the first release

- Cockpit map: `ZONES`, `C`, `PANELS`, `LIGHTS21`, `PA` and related control
  interaction code (roughly 230 KB). Rewrite against the chosen addon or
  omit it from the lightweight release.
- `PSTATES` panel states.
- `CDWM` CDU walkthrough, if not rebuilt as an MCDU walkthrough.
- 737-specific references and 737-only SimBrief behavior.

Delete disabled modules and their UI entry points rather than leaving dead
737 data in the fork. Keep generic helpers only when the A320neo app uses
them.

## Data and Technical Rules

- Keep the item shape `[type, text, ..., control, options]`, with title at
  index 1, control at index 3 and options at index 4.
- Give every A320neo item a new explicit, stable ID, preferably namespaced
  with `a320-`. Never reuse 737 step IDs.
- Keep JSON data constants as valid JSON literals, in the declaration order
  required by any tests that remain.
- Keep the app working offline and from `file://`, including Save copy.
- Isolate A320neo-specific logic behind data or focused functions so future
  sim/addon variants do not spread conditionals through the shell.
- Do not add CDNs, trackers, frameworks or build tooling. Keep the embedded
  fonts and `FONT-LICENSE.txt`.

## Milestones

### 0. Decisions gate

Before substantive implementation, settle:

- Target simulator and A320neo addon (for example Fenix, FlyByWire,
  iniBuilds or default). This drives cockpit labels, panel states, MCDU
  details and SimBrief quirks.
- Source material and permission/credit for procedures, limitations,
  memory items and non-normal content.
- Release scope: lightweight checklist first, or full parity in one release.
- New app/repository name and branding.
- Which sim addon differences, if any, are supported.

### 1. Fork and de-brand

- Create the separate repository from the current one; leave this repo alone.
- Rename title, README, version, storage key and exported filenames.
- Remove 737 content and select which shell features remain.
- Replace 737 sources/credits with A320neo sources/credits and keep the
  simulation-only disclaimer.
- Result: the fork loads with its final shell and a minimal placeholder
  A320neo checklist; generic views, timers, persistence, logs and save copy
  still work.

### 2. Core A320neo normal checklist

- Define the A320neo phase outline and step-level item schema.
- Write normal procedures with callouts, flows, conditions, timers and
  control references where the chosen scope supports them.
- Add the first usable set of briefs, hints and setup values.
- Verify every item renders, ticks, persists, searches, prints and survives
  Save copy. Run structure tests and syntax checks.

### 3. Study content and polish

- Add memory items, quick-reference material and non-normal study content
  appropriate to the A320neo. Make clear that this is not approved QRH or
  ECAM guidance.
- Fill glossary, "why" notes, setup guidance, tour and references.
- Update README and user-facing help to match the actual feature set.
- Content review: compare each procedure against the chosen source, resolve
  ambiguities, and remove unsupported operational implications.

### 4. SimBrief import

- Keep the existing low-level patterns for username/file input, route, fuel,
  weights, wind and units where they still fit.
- Redesign fields for A320neo values and units.
- Add takeoff and landing performance import for the chosen data source:
  takeoff thrust mode/FLEX, V-speeds, flaps configuration, landing
  configuration, VREF and autobrake as supported.
- Update MCDU hints and any imported-value callouts.
- Rewrite OFP tests around A320neo fixtures and real SimBrief blocks.

### 5. Optional full parity

- Rebuild the cockpit map for the chosen addon: zones, control coordinates,
  labels, states and click/highlight behavior.
- Rebuild panel states around realistic A320neo setups and tie them to
  A320neo step IDs.
- Build an MCDU walkthrough covering the pages and keys the checklist uses.
- Add tests and a manual interaction checklist for the new features.

## Verification Checklist

- `npm test` passes.
- Extracted inline scripts pass `node --check`.
- All item IDs are unique and stable; controls/zones resolve.
- Views work in checklist and flow modes, including keyboard navigation,
  open steps, search, skip and timers.
- Progress and settings survive reload; a fresh flight starts cleanly.
- Save copy works offline from `file://` with the log embedded.
- Log export/import, CSV, print/PDF and reset paths work.
- SimBrief import works online and via saved OFP where supported; malformed
  input fails without breaking the checklist.
- A content reviewer has checked each procedure against the chosen source
  and addon.

## Main Risks

- **Procedure accuracy:** A320neo flows and terminology differ enough that
  reused 737 text would be unsafe or misleading. Mitigate with an
  authoritative source and explicit review.
- **Addon differences:** cockpit labels and MCDU behavior vary. Pick one
  primary target and document exclusions.
- **Scope creep:** the cockpit map, panel states and MCDU walkthrough are
  as large as the checklist itself. Ship the lightweight release before
  committing to full parity.
- **Test assumptions:** tests slice `index.html` by markers and assume 737
  data. Update them alongside structural changes, not after.
- **Source licensing:** confirm permission before adapting checklist or
  reference content, and keep credits accurate.
- **Maintenance:** each fork evolves independently. Share only generic shell
  improvements manually if desired.

## Open Questions

- Which simulator/addon is the primary target?
- Lightweight first, or full parity required at launch?
- What source material and credits will be used?
- What should the new app and repository be called?
