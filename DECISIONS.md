# Decisions

## Plan
Eight milestones, built in order, each committed: (1) scaffold/PWA/theme/i18n/storage/export-import, (2) exercise library, (3) program builder + Today, (4) workout screen + docked rest timer, (5) feedback/history/PRs, (6) coach engine + Next week + tests, (7) progress + goals, (8) polish, Playwright, docs, deploy.

## Conventions mirrored from GreenMacros (/Users/fabianiz/Documents/green-macros)
- Vite `base: "./"` so the app works on any host or subpath.
- Theme applied by an inline script in `index.html` before first paint (no flash); `data-theme` on `<html>`.
- Flat i18n dictionary `key -> {en, ja}` with `{var}` interpolation, English fallback, language detected from `navigator.language`.
- Backup file envelope: `app`, `version`, `exportedAt`, `counts`, plus data; timestamped file names (`...-YYYY-MM-DD-HHMMSS.json`).
- Gentle banners: iOS "Add to Home Screen" tip and "export your data" reminder.
- Differences: TypeScript, IndexedDB (Dexie) instead of localStorage, `vite-plugin-pwa` (Workbox precache) instead of a hand-written service worker.

## Stack
React 19 + Vite + TypeScript, Tailwind v4 (with CSS variables for the light/dark tokens), Dexie, vite-plugin-pwa, Vitest (+ fake-indexeddb). Charts (uPlot) and Playwright are added in the milestones that need them.

## Data layer
- UI talks only to the `Repository` interface (`src/db/repository.ts`); `src/db/index.ts` picks the Dexie implementation. A sync backend would be another implementation.
- All 11 tables are created in schema v1 so later milestones need no migration; they hold generic records until their types are added.
- Every record: `id`, `createdAt`, `updatedAt`, `schemaVersion`. Dates are UTC ISO strings; workouts also get a local `dayKey` honoring the day-start hour.
- Import validates the whole file before writing anything. Merge keeps the record with the newest `updatedAt`; Replace clears first. Both run in one transaction.
- Theme and language are mirrored in localStorage only so the first paint is right; IndexedDB settings are the source of truth.
- `navigator.storage.persist()` is requested on startup.

## Exercise library (M2)
- Seeded from free-exercise-db (Unlicense, verified), 876 entries + 61 GreenCoach extras = 938. Bundled as static data (lazy chunk), not copied into IndexedDB; only custom exercises and favorites/recents live in the database.
- Equipment, movement pattern, fatigue cost and joint notes are derived by `scripts/build-library.mjs` (rules in that file) and spot-checked by tests.
- Japanese names: complete, hand-written with gym-standard terms. Japanese step-by-step instructions: complete for all 938 exercises (`scripts/i18n/instr-ja-*.json`, machine-assisted, です/ます style, US units converted to metric, marked for community review). The English-fallback notice remains for any future gaps.
- Images recompressed to 360px WebP (15 MB total), cached at runtime by the service worker (not precached).

## Program and schedule (M3)
- Training day = local date shifted by the "day starts at" hour (default 04:00). One-off changes are stored as per-day overrides; "move" swaps with the target day if it already has a session, so a week never loses a session.

## Workout (M4-M5)
- Rest timer is a pure timestamp state machine (`src/workout/timer.ts`), so it survives throttling and screen lock; the alert fires on the timeout or, if the page was suspended, the moment it becomes visible again. iOS cannot run timers while locked: documented in Settings.
- Feedback follows the RP-style pattern the user shared: a sheet after an exercise's last set (joint pain, soreness from last time for that muscle, pump, volume, difficulty).
- PRs: weight, estimated 1RM (Epley, reps only), reps at an exact weight, best set volume. The first time an exercise is done is a baseline, never a PR.

## Coach (M6)
- Pure functions in `src/coach/`, documented rule by rule in `src/coach/README.md`. All constants in `config.ts`; seasons/holidays in a table.
- First plan with no history keeps a program that is already in the productive range (raises below-MEV muscles, trims above MAV high) instead of resetting everything to MEV, so a chosen template is respected.
- The first decision in a week freezes a baseline program snapshot so remaining proposals do not shift as you accept items.
- Coach quality is checked by a closed-loop simulation (0.22), not only by single-week cases: simulated lifters train for months on what the coach prescribes, and rules a good coach never breaks are checked every week (`simulate.ts`). Problems that real backups revealed one by one (weights the user does not own, exercises stuck for months, back and forth between two bands) only show up over time, so this is where new rules are proven before release. The simulator's lifter is deliberately simple (Epley, fixed fatigue per set); a rule change that breaks it is either a coach bug or a simulator gap, and the trace option tells which.
- Exact dumbbell weights are tapped on a grid (1–40 kg, half kilos up to 25 kg on request; 5–100 lb) and anything else is picked from a wheel (the phone's own picker, every 0.5 kg up to 70 kg, every 2.5 lb up to 150 lb). Nothing is typed: a typed list cannot tell "2,5" (a decimal comma) from "2, 5", and "25, 34,5" for "2.5, 3, 4.5" went unnoticed. Owned weights off the grid show in it, so each can be unticked; a big gap in an older list is pointed out.
- Each exercise log keeps the weight the program asked for that day (`target.weightKg`), so the coach can tell "did not have that weight" from "was not asked".

## Progress (M7)
- Charts are small hand-written SVG/HTML components instead of uPlot/Recharts: no dependency weight, exact control of the data-viz rules (2px lines, 8px markers with surface ring, 4px rounded bar ends, recessive grid, crosshair + tooltip with keyboard support, table view for every chart, validated light/dark palettes).
- Hard sets per muscle use the same weighting as the coach (secondary muscles count half) and are drawn against the user's MEV-MRV band.

## Coach updates without accounts (0.21)
- A personal coach (the owner, 2–3 users) opens a user's backup on the coach desk (`#desk`, not in the menus), fills in the engine's suggestions, adjusts, writes a note and downloads one file. Uploaded to `public/u/` in the repo, GitHub Pages serves it; the user types their code in Settings → Your coach and applies it after seeing the changes.
- The repo is public, so the file is AES-GCM encrypted with a key derived from the code (PBKDF2, 150k rounds), and the file name comes from the same derivation: without the code nobody can tell whose file it is or read it. Codes are 10 characters from an unambiguous alphabet.
- The update carries the user's own program (same ids, so history and the coach keep working) and optionally their dumbbell weights. Applying warns when the program was changed on the phone after the backup was made.
- No server, no cost, and no Claude needed to make updates: the desk runs the same coach engine as the app.

## Settings as a list of pages (0.24)
- Settings is one short list: Appearance & units, Profile & goals, My equipment, Workout, Nutrition, Coach, Data & backup, About & safety. Each row shows a one-line summary (e.g. "4 kinds of equipment · 12 dumbbell weights, 2.5–42.5 kg · 5 bands"), so most checks need no tap.
- My equipment holds the gear, the dumbbell grid and the bands together, with room for the grid.
- A page is one history entry (no router): the phone's back gesture returns to the list. Entries carry a per-visit token, so entries left by an earlier visit or a reload never reopen a page; a link opened from a page (#nutrition=) keeps it.
- The install card, the "free for life" line and the version stay on the list itself.
