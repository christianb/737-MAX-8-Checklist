# A320neo Checklist Fork Plan

Status: planning, ready for Step 1 once a repository name exists.
Target addon: FlyByWire A320neo in Microsoft Flight Simulator 2024.
Date: December 2026.

## Goal

Create a separate interactive checklist and training aid for the A320neo in
Microsoft Flight Simulator 2024 by forking this repository. Keep the current
iFly 737 MAX 8 app unchanged. The A320neo app keeps the single-file,
offline-first, vanilla HTML/CSS/JS architecture and remains study material,
not an approved operational checklist.

## Decisions So Far

- **Addon and simulator:** FlyByWire A320neo for MSFS 2024.
- **Fork:** new separate repository, created when implementation starts.
  This repository stays untouched. Name is TBD.
- **Source material and credits:** use FlyByWire's public documentation and
  checklists, with the Airbus A320neo as a general reference. Aim for useful
  MSFS 2024 study material, not a perfect real-world reproduction. Confirm
  permissions, credit sources, and add a short note that sim behavior may
  differ from the references.
- **First-release scope:** normal flows and checklists only. Memory items,
  quick reference and non-normal content are out of the first release and
  listed as optional later work.
- **Cockpit panel drawing:** optional nice-to-have, done last if at all.
  It is not needed for a usable A320neo checklist.
- **Do not** add an aircraft selector to this app. A clean fork is lower
  risk than a dual-aircraft app with namespaced storage and two content sets.

## How to Work

Implement in small steps. Each step should leave the fork in a working,
testable state and be verified before moving on. Normal checklist content
is written one section per step, with a review against the chosen source
between steps, so errors are caught early instead of after all content is
written. The steps below are sequential unless noted.

## Steps

### Step 0 — Decisions gate

Settled:

- Addon/simulator: FlyByWire A320neo, MSFS 2024.
- Source: FlyByWire public documentation and checklists, with Airbus A320neo
  as a general reference. Practical MSFS 2024 study aid, not perfect.
- First-release scope: normal flows and checklists only.

Still open: app and repository name (needed before Step 1). Check source
permissions/credit wording and note the targeted FlyByWire/MSFS 2024
version when writing content.

### Step 1 — Fork and de-brand

- Create the separate repository from this one.
- Rename title, README, version, storage key and exported filenames.
- A320neo branding, sources, credits and the simulation-only disclaimer.
- Result: fork loads with the old content removed or clearly marked and the
  shell intact.

### Step 2 — Strip 737-only modules

- Remove the 737 cockpit map (`ZONES`, `C`, `PANELS`, `LIGHTS21`, `PA` and
  related click/highlight code) and its UI entry point. The A320 panel
  drawing is optional and comes last; the lightweight release does not
  need it.
- Remove `PSTATES`, `CDWM` and 737-specific hints, setup values and SimBrief
  performance mapping.
- Hidden or stub the SimBrief entry point until Step 12; keep generic
  fetching/parsing only if it will be reused.
- Delete tests and UI that only exist for removed modules; keep generic
  shell tests passing.
- Result: no dead 737 data or UI; the shell still runs.

### Step 3 — Skeleton A320neo checklist

- Define the A320neo phase outline and step-level item schema.
- Add a small set of real A320neo steps with new explicit stable IDs
  (preferably `a320-` namespaced). Never reuse 737 step IDs.
- Verify render, tick, flow mode, persistence, search, print and Save copy.
- Adapt structure tests to the new IDs and to the reduced control set.

### Steps 4-10 — Normal checklist content, one section per step

Each step writes the steps, callouts, flows, conditions, timers, hints and
first briefs/setup values for that section, then is reviewed against the
source before the next step starts.

4. Preliminary, cockpit preparation and preflight (including MCDU setup
   hints)
5. Before start and engine start
6. Taxi and takeoff
7. Climb and cruise
8. Descent and approach
9. Landing
10. Shutdown and securing

Each step is done when every item renders, ticks, persists, searches,
prints and survives Save copy, and its text matches the chosen source.

### Step 11 — Study content and polish

- Fill glossary, "why" notes, setup guidance, tour, references and credits.
  Keep to normal-operation study material; no memory items or non-normal
  content in the first release.
- Update README and user-facing help to match the actual feature set, and
  note that FlyByWire/MSFS 2024 behavior may differ from the references.
- Content review pass over everything written so far.

### Step 12 — SimBrief fields

- Keep low-level username/file input, route, fuel, weights, wind and units
  where they still fit.
- Redesign fields, labels, units and hints for A320neo values.
- Rewrite OFP tests around A320neo fixtures and real SimBrief blocks.

### Step 13 — Takeoff and landing performance import

- Import takeoff thrust/FLEX, V-speeds, flaps configuration, landing
  configuration, VREF and autobrake as the data source supports.
- Add tests for good and malformed input; malformed input must not break
  the checklist.

### Step 14 — Wire imported values into the checklist

- Update dynamic callouts and MCDU hints to use imported values.
- Verify online and saved-OFP flows.

### Step 15 — Optional: memory items and non-normal study content

Out of the first release. Only add later if wanted: memory items,
quick-reference and non-normal study content, with clear wording that it is
not approved QRH or ECAM guidance and needs its own source review.

### Step 16 — Optional: MCDU walkthrough

Rebuild `CDW` as an MCDU walkthrough covering the pages and keys the
checklist uses.

### Step 17 — Optional: panel states

Rebuild `PSTATES` around realistic FlyByWire A320neo setups and tie them to
A320neo step IDs.

### Step 18 — Optional, last: cockpit panel drawing

Rebuild the cockpit map for the FlyByWire A320neo: zones, control
coordinates, labels, states and click/highlight behavior. Only do this
after the core app is complete; skip it if the checklist works without it.

### Step 19 — Final verification

Run the verification checklist below, including a full manual pass in
checklist and flow modes.

## Per-Step Done Checks

- `npm test` passes.
- Extracted inline scripts pass `node --check`.
- All item IDs are unique and stable.
- Views work in checklist and flow modes, including keyboard navigation,
  open steps, search, skip and timers.
- Progress and settings survive reload; a fresh flight starts cleanly.
- Save copy works offline from `file://` with the log embedded.
- Edited content was compared against the chosen source.

## Baseline in This Repository

- `index.html` is the entire app, about 825 KB, with no build step.
- `PHASES` has 28 phases and 520 items, including normal, reference and
  non-normal content.
- Cockpit map, panel states, CDU walkthrough, SimBrief handling and many
  hints are written for the 737.
- `tests/checklist.test.mjs` validates checklist structure; much of
  `tests/ofp.test.mjs` validates 737-specific SimBrief and CDU behavior.
- Tests extract source by exact constant and function markers, so those
  boundaries and declaration orders must be preserved where tests are
  reused.

Rough scope: a lightweight fork changes about 50-60% of the app; full
parity changes about 75-85%. Most effort is accurate A320neo content and
FlyByWire-specific behavior, not renaming 737 text.

## Reuse, Rework and Remove

### Reuse with light changes

- Checklist, flow, open-step and search views.
- Progress persistence, step timers, settings and keyboard navigation.
- Logs, JSON/CSV export, JSON import, print/PDF and self-contained Save copy.
- Tour structure, layout/CSS primitives and embedded fonts.
- Generic structure checks from the checklist test suite.

Use a new storage key and new doc title/version so A320neo progress cannot
collide with 737 progress. Keep older-progress compatibility only for
progress created by the A320neo app.

### Rewrite

- All procedures, callouts, briefs, memory items, quick-reference and
  non-normal material. Use A320neo/FlyByWire sources; do not mechanically
  translate 737 procedures.
- Airbus control and system concepts, including overhead pushbuttons, FCU,
  MCDU, ECAM, sidestick, thrust levers, flap detents, speedbrake and
  autobrake.
- Phase names and ordering where the A320neo flow differs.
- Glossary, "why" notes, setup/hints, sources, credits, tour copy and README.
- SimBrief field labels, performance import, hints and MCDU pages.
- Checklist and SimBrief tests affected by the new content.

### Rewrite or disable

- Cockpit map (`ZONES`, `C`, `PANELS`, `LIGHTS21`, `PA`): strip the 737
  version in Step 2; A320neo version is Step 18, optional and last.
- `PSTATES`: optional, Step 17.
- `CDWM`: optional, Step 16.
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
- Isolate A320neo/FlyByWire-specific logic behind data or focused functions
  so future addon variants do not spread conditionals through the shell.
- Do not add CDNs, trackers, frameworks or build tooling. Keep the embedded
  fonts and `FONT-LICENSE.txt`.
- Match the existing terse JS style in `index.html`.
- Commit messages: short, plain, imperative or past-tense summaries.

## Main Risks

- **Procedure accuracy:** A320neo/FlyByWire flows and terminology differ
  enough that reused 737 text would be unsafe or misleading. Mitigate with
  an authoritative source and a review at each content step.
- **Addon differences:** FlyByWire updates can change labels, MCDU pages
  and quirks. Note the targeted FlyByWire version in the app.
- **Scope creep:** the cockpit map, panel states and MCDU walkthrough are
  as large as the checklist itself. Ship the lightweight release first;
  panel drawing is explicitly last and optional.
- **Test assumptions:** tests slice `index.html` by markers and assume 737
  data. Update them alongside structural changes, not after.
- **Source licensing:** confirm permission before adapting content, and
  keep credits accurate.
- **Maintenance:** each fork evolves independently. Share generic shell
  improvements manually only if desired.

## Open Questions

- App and repository name?
