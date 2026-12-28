# AGENTS.md

Guidance for AI coding agents working in this repository.

## Project

Single-file interactive checklist and training aid for the iFly 737 MAX 8 in Microsoft Flight Simulator. It runs directly from `index.html` in a browser with no build step, no bundler and no external runtime dependencies. Everything (HTML, CSS, JS, fonts, data) lives in `index.html`. Only the optional SimBrief import touches the network.

## Commands

- `npm test` runs all tests (`node --test tests/*.test.mjs`). There is no lint or typecheck script.
- To check for syntax errors in the inline script, extract it and run `node --check` (or simply load `index.html` in a browser).
- No install step is needed; `package.json` only defines the `test` script.

## Files

- `index.html` — the entire application. It is large (~800 KB) with very long lines; use targeted searches and scripts rather than reading it end to end.
- `tests/checklist.test.mjs` — validates checklist data (unique/stable item IDs, step order, controls/zones resolve).
- `tests/ofp.test.mjs` — validates SimBrief OFP parsing, takeoff/landing performance import, hints, CDU walkthrough.
- `README.txt` — user-facing documentation (versioned, plain text). Update it when adding user-visible features.
- `FONT-LICENSE.txt` — license for embedded Geist fonts. Do not remove.
- `tasks.md` — scratch/todo notes.

## Conventions and constraints

- **Tests slice `index.html` text.** Data constants are parsed with `const NAME=...` + `JSON.parse`, and functions are extracted by locating exact `function name(...)` markers (e.g. `ofpLandHtml` → `ofpFile`, `hintOf` → `valHTML` → `planeHTML`, `cdwSteps` → `cdwScreen`, `ofpApply` → `clipPaste`). Keep these declaration orders and function boundaries intact.
- Data constants (`SRC`, `ZONES`, `C`, `PHASES`, `BRIEFS`, `SOURCES`, `STAGES`, `HOW`, `GLOSS`, `WHY`, `PANELS`, `PSTATES`, etc.) must be valid JSON literals: double quotes only, no comments, no trailing commas, no JS expressions. Their declaration order is significant (`ZONES` before `C` before `PHASES` before `BRIEFS`; `PSTATES` before the following `const`).
- Extracted helper functions must work when re-evaluated in isolation via `new Function(...)`: they may only use their parameters, globals passed in tests, and `document`/`DOMParser` stubs. Do not introduce new hidden dependencies on outer-scope variables for functions covered by tests.
- Checklist step IDs are persisted in user progress and must stay stable. Never change an existing `id` in `PHASES`; add new steps with new explicit IDs (`o.id`). The item shape is `[type, text, ...]` with options at index 4 (`x[4]`), title at `x[1]`, control at `x[3]`.
- The app must keep working offline and as a `file://` HTML (this also means it supports Save copy exporting a self-contained HTML with the log embedded in `#saved-log`).
- User progress and settings persist in `localStorage` under `KEY`; keep backward compatibility with older saved progress.
- Do not add external CDNs, trackers, build tooling, or frameworks. Keep the single-file architecture and vanilla JS style used in `index.html`.
- Match the existing terse JS style (no semicolons added beyond existing style, short helper names, template literals for HTML).
- Do not edit generated/exported artifacts; `index.html` is the source of truth.
- This is flight-sim study material, not an approved checklist. Do not alter procedural content to imply real-world operational use; keep the disclaimer in `README.txt`.
- Commit messages: short, plain, imperative or past-tense summaries (see `git log`).
