# Momentum — Architecture

This document explains how Momentum is built: the data model, state management,
the sync engine, and the reasoning behind the main design decisions. It is meant
for anyone (including future-me) who wants to modify the app without reading
every file first.

## Overview

Momentum is an **offline-first, single-page application with no backend server**.
All data lives on the device; Google Drive / Google Calendar sync is optional and
talks directly from the client to Google's APIs.

```
┌────────────────────────────────────────────────────────────┐
│ React 19 SPA (Vite + TypeScript)                           │
│                                                            │
│  views/  ──►  components/  ──►  store/AppStore (context)   │
│     │              │                  │                    │
│     └──────────────┴──────►  lib/ (pure domain logic)      │
│                                   │                        │
│              localStorage ◄───────┤                        │
│              IndexedDB (photos)   │                        │
│                                   ▼                        │
│                    Google Drive / Calendar APIs (optional) │
└────────────────────────────────────────────────────────────┘
        │                                    │
   PWA (service worker)            Capacitor Android shell
```

Key consequences of this shape:

- **The app works fully offline.** Sync is a bonus, never a requirement.
- **Privacy by construction** — there is no third-party server; cloud data lives
  only in the user's own Google Drive.
- **The client owns all complexity**: persistence, migrations, conflict merging,
  recurrence expansion, notifications.

## Tech stack

| Layer | Choice | Why |
| --- | --- | --- |
| UI | React 19 + TypeScript (strict) + Vite | Fast dev loop, type safety |
| Styling | Tailwind CSS + shadcn/ui (Radix primitives) | Accessible primitives, themeable via CSS variables |
| Charts | Recharts | Declarative charts for Progress/Nutrition |
| Dates | date-fns | Tree-shakeable, immutable date math |
| State | React context + `useState` (no Redux) | One store, one state object — see below |
| Persistence | localStorage (state), IndexedDB (photos) | Zero-setup, synchronous reads, offline |
| Native | Capacitor 8 (Android) | Reuses the web build; one small custom plugin |
| Sync | Google Drive v3 + Calendar API, OAuth2 token client | No server needed |
| Checks | Playwright (driving headless Edge) | End-to-end workflow verification |

## Repository layout

```
src/
  App.tsx            App shell: sidebar nav, view switching, editors, auto-sync loop
  main.tsx           Entry point; registers the service worker in production
  types.ts           Every entity, the AppState shape, and shared unions
  store/AppStore.tsx The single store: state, actions, persistence, side effects
  views/             Top-level screens, one file each (Today, Calendar, Habits,
                     Projects, Focus, Nutrition, Journal, Inbox, Reviews,
                     Progress, History, Settings)
  components/        Shared building blocks:
                       Editors.tsx   — all create/edit modals (task, habit, event,
                                       project, journal, quick capture)
                       Common.tsx    — Modal, fields, Photo, palette picker
                       TaskRow / HabitCard / DayDetail / ContributionGrid
                       ui/           — the shadcn/ui component library
  lib/               Pure(ish) domain logic, no React:
                       recurrence.ts  — recurrence rules, occurrence math, RRULE I/O
                       calendar.ts    — per-day queries (eventsOn, tasksOn, …)
                       utils.ts       — dates, habit math, misc helpers
                       google.ts      — Drive + Calendar sync, merge engine
                       nativeGoogle.ts— Capacitor bridge for Google auth on Android
                       nutrition.ts   — calorie math + diet import/export
                       notifications.ts — due-notification computation
                       photos.ts      — IndexedDB photo store
                       seed.ts        — default preferences + sample data
                       colors.ts, sound.ts — palettes and timer sounds
scripts/
  workflow-check.mjs End-to-end user-workflow checks (Playwright)
  pwa-check.mjs      Service-worker / manifest checks
  visual-check.mjs   Screenshot capture used for artifacts/
android/             Capacitor Android project (incl. the MomentumGoogle plugin)
public/              manifest.webmanifest, sw.js, icons
artifacts/           Screenshots referenced by the README
docs/                This file
```

Navigation is **state-based**, not route-based: `App.tsx` keeps the current
`View` in React state and renders the matching view component. `BrowserRouter`
is present from the template but no routes are declared. (`src/pages/Home.tsx`
is unreferenced Vite-template scaffolding left over from the initial commit.)

## Data model

Everything is typed in `src/types.ts`. The whole workspace is **one `AppState`
object**:

```ts
interface AppState {
  version: number            // schema version, currently 3
  deviceId: string           // stable per-device id, used for sync attribution
  updatedAt: string          // ISO timestamp of the last local change
  tasks: Task[]
  habits: Habit[]
  events: CalendarEvent[]
  projects: Project[]
  journal: JournalEntry[]
  sessions: FocusSession[]
  nutrition: NutritionEntry[]
  weights: WeightEntry[]
  foods: SavedFood[]
  inbox: InboxItem[]
  reviews: ReviewEntry[]
  logs: Record<string, Record<string, HabitLog>>  // habitId -> day -> log
  conflicts: SyncConflict[]
  timer?: TimerState         // at most one focus timer
  preferences: Preferences
  notificationLog: Record<string, string>         // dedupe: key -> sent-at
}
```

Every entity extends `EntityBase`:

```ts
interface EntityBase {
  id: string
  createdAt: string
  updatedAt: string
  deletedAt?: string        // soft delete — see below
  revision: number          // incremented on every local change
  syncedRevision?: number   // revision last known to be in Drive
  originDeviceId?: string
}
```

Two fields deserve explanation because the whole sync design rests on them:

- **Soft deletes (`deletedAt`)**. Nothing is hard-deleted. A deleted record
  stays in the collection as a tombstone so that sync can propagate the
  deletion to other devices instead of resurrecting the record. Reads filter
  with `active(items)`.
- **`revision` / `syncedRevision`**. `revision` is a per-record logical clock
  bumped by `updateItem`. `syncedRevision` records which revision Drive has.
  `revision > syncedRevision` means "this record has unsynced local changes" —
  that is the dirty check used by auto-sync.

Dates are stored as `yyyy-MM-dd` strings ("date keys"), timestamps as ISO
strings. This keeps JSON serialization trivial and comparisons lexicographic.

## State management (`store/AppStore.tsx`)

There is deliberately **no Redux/Zustand**: one context provider holds one
immutable `AppState`, and all writes go through a small set of actions:

- Generic: `addItem`, `updateItem`, `removeItem` (soft), `restoreItem`
- Domain: `toggleTaskCompletion`, `logHabit`, `startTimer`, `pauseTimer`,
  `resumeTimer`, `finishTimer`, `startBreak`, `setTimerView`, `adjustTimer`,
  `importState`, `clearWorkspace`

Every action produces a new state object and stamps `updatedAt`. Domain
invariants live in the store, not scattered across components — e.g.
`finishTimer` creates the `FocusSession`, subtracts elapsed minutes from the
linked task's `remaining`, credits time-based habits, and optionally completes
the task in one atomic update.

Side effects are colocated in the provider as React effects:

1. **Persistence** — every state change is serialized to localStorage under
   `momentum-workspace-v1`.
2. **Theme** — applies `dark` class, color theme, and density to `<html>`,
   following `prefers-color-scheme` when appearance is `system`.
3. **Timer tick** — a 500 ms interval recomputes elapsed time while a timer
   runs (see below).
4. **Notifications** — a 30 s interval asks `lib/notifications.ts` which
   reminders are due, sends them, and records them in `notificationLog`
   (45-day retention) so each fires once.

### Loading, validation, migration

On startup `loadState()` reads localStorage and passes the parsed value through
`normalizeState()`, which is the app's **schema validation + migration layer**:

- clamps and defaults every numeric field (`estimate`, timer durations, …),
- normalizes colors, recurrences, excluded dates, calorie-target history,
- upgrades older preference shapes (e.g. `theme` → `appearance`),
- rebuilds a consistent `TimerState` (a running timer survives reloads because
  elapsed time is derived from wall-clock segments — see below).

If parsing or validation fails, the corrupt payload is preserved under a
`momentum-recovery-<timestamp>` key and the app boots from fresh seed data
instead of crashing. `importState` similarly snapshots the current state to
`momentum-pre-import-<timestamp>` before replacing it.

## Core subsystems

### Recurrence engine (`lib/recurrence.ts`)

Events carry a `RecurrenceKind` (`none | daily | weekly | monthly | yearly |
custom`) plus a normalized `RecurrenceRule`:

```ts
{ frequency, interval, weekdays[], monthlyMode: 'date' | 'weekday',
  monthlyOrdinal, monthlyWeekday, end: 'never' | 'on' | 'after', until?, count? }
```

- `recurrenceRuleFor` normalizes any stored/partial rule into a valid one
  (interval clamped to 1–99, count to 1–730, valid weekdays, etc.).
- `eventMatchesRecurrence(event, day)` answers "does this event occur on this
  day?" — checking start date, `excludedDates`, the frequency pattern, and the
  end condition. Monthly rules support both "on the 15th" and "on the last
  Friday" styles; weekly rules align to Monday-start weeks.
- `describeRecurrence` renders the rule as human text ("Every 2 weeks on
  Monday, Friday, until 2027-03-01").
- `recurrenceToGoogle` / `recurrenceFromGoogle` convert to and from RFC-5545
  `RRULE` / `EXDATE` lines for Calendar sync, including `UNTIL` in UTC and
  ordinal `BYDAY` (e.g. `-1FR`).

Individual occurrences of a recurring event are edited or cancelled via
`excludedDates` + child events keyed by `recurrenceId` /
`originalOccurrenceDate`, mirroring how Google Calendar models it.

### Day queries (`lib/calendar.ts`)

Thin, composable selectors over state: `eventsOn(state, day)` expands
recurrence, `tasksOn` (scheduled, incomplete, time-ordered), `deadlinesOn`.
Views compose these instead of filtering ad hoc.

### Habits (`lib/utils.ts`)

Nine habit kinds (`daily`, `duration`, `quantity`, `weekdays`, `weekly`,
`weeklyTotal`, `interval`, `checklist`, `upperLimit`) share three pure
functions:

- `habitDueOn` — due today? (weekday mask, interval-since-last-log, pause)
- `habitProgress` — value vs. target; weekly kinds sum the whole week
- `habitStreak` — consecutive due days meeting target (or the per-habit
  `fallback` threshold), scanning back up to 370 days

Targets can change over time without rewriting history: `targetHistory` keeps
dated target values and `habitTargetOn(habit, day)` picks the target in effect
on that day.

Task completion and focus sessions feed habits automatically: completing a
task linked to a time-based habit credits `estimate − already-focused minutes`
(and removing completion subtracts it again), so minutes are never
double-counted.

### Focus timer

`TimerState` stores `elapsedSeconds` plus `segmentStartedAt` (a wall-clock
timestamp) instead of counting ticks. Elapsed time is therefore
`elapsedSeconds + (now − segmentStartedAt)`, which is **exact across reloads,
background tabs, and sleep** — no drift, no lost time. The 500 ms tick effect
only re-renders and rolls completed segments into `elapsedSeconds`.

Timers support pause/resume, a break phase (`breakEndAt`), overtime tracking
(`overtimeSeconds` on the resulting session), and three display modes
(full-screen view, mini dock, hidden) handled in `App.tsx`.

### Nutrition (`lib/nutrition.ts`)

Meal entries plus a reusable saved-food library with portion scaling. Calorie
targets are versioned like habit targets (`calorieTargetHistory` +
`calorieTargetOn`), so changing a target doesn't distort past days. The module
also implements the diet import/export formats.

### Notifications (`lib/notifications.ts`)

`dueNotifications(state)` computes what should fire *now* — event reminders,
the daily habit reminder (only if something is still undone), focus-target and
break-complete alerts — respecting quiet hours. The store effect sends whatever
is due and not already in `notificationLog`.

### Photos (`lib/photos.ts`)

Journal photos are binary and can be large, so they live in an IndexedDB
database (`momentum-originals`) keyed by photo id; journal entries reference
the ids. Drive sync uploads/downloads these blobs alongside `workspace.json`.

## Sync (`lib/google.ts`)

Sync is optional and client-to-Google only. Two independent channels share one
OAuth token cache (separate tokens per scope, refreshed ~1 min before expiry):

- **Web**: Google Identity Services token client (`drive.file` and
  `calendar.events` scopes — least privilege; the app sees only files it
  created).
- **Android**: the custom `MomentumGoogle` Capacitor plugin returns a native
  token (`nativeGoogle.ts`), so no browser round-trip is needed on device.

### Drive sync (whole workspace)

`syncDrive`:

1. Finds (or creates) the `Momentum` folder and `workspace.json` in it.
2. Downloads the remote state and runs `mergeStates(local, remote)`.
3. Syncs journal photos (upload missing local ones, download missing remote).
4. Stamps `syncedRevision = revision` on every record and uploads the merged
   state back.

`mergeStates` merges each collection with a **revision-based three-way merge**
(`mergeCollection`):

- The shared base is `min(local.revision, syncedRevision)` — the last revision
  both sides agreed on.
- Only-local-changed → keep local; only-remote-changed → keep remote.
- **Both changed** → a `SyncConflict` is recorded (both full values kept) and a
  deterministic winner (higher revision, then newer `updatedAt`) is applied so
  the app never blocks on resolution. Previously *resolved* conflicts are
  honored: if the user already picked a side, that choice wins future merges.
- Habit `logs` and the `notificationLog` merge per-key, last-writer-wins on
  `updatedAt`. Preferences come from the side with the newer `updatedAt`, with
  connection flags OR-ed so one device's setup helps the other.

Conflicts surface in Settings, where the user resolves them; resolution is
itself synced.

### Calendar sync (two-way, event-level)

`syncCalendar` fetches all primary-calendar events (`singleEvents=false`,
`showDeleted=true`, paginated) and reconciles:

- Remote → local: new events convert via `googleEventToLocal` (RRULE included);
  changed remotes update the local copy; `cancelled` events become tombstones,
  and cancelled *occurrences* of a recurring series become `excludedDates` on
  the local master.
- Local → remote: locally changed events are `PATCH`ed, local-only events are
  `POST`ed, locally deleted ones `DELETE`d.
- If **both** sides changed since `lastCalendarSync`, a conflict is recorded
  and neither side is overwritten.
- A maintenance pass supersedes "legacy" events — old versions imported each
  occurrence of a series as a separate event; once the real recurring master
  exists, unchanged legacy instances are tombstoned.

`externalId` / `externalUpdatedAt` on events track the Google-side identity
and version.

### Auto-sync orchestration (`App.tsx`)

An effect in the app shell decides *when* to sync: after a 4 s idle delay and
then every 5 min, but only when online, when not already syncing
(`syncInFlight` ref), at most once per 15 s, and only when something is
actually dirty (any `revision > syncedRevision`, `updatedAt > lastSynced`, or
events newer than `lastCalendarSync`). Failures land in
`preferences.syncError` and are shown in Settings — local data is never at
risk.

## PWA and Android

- `public/sw.js` precaches the app shell: on install it fetches `/`, extracts
  the hashed asset URLs from the HTML, and caches them under a versioned cache
  name (`momentum-shell-v5`); old caches are deleted on activate. Registration
  happens only in production builds (`main.tsx`).
- `manifest.webmanifest` + icons make the app installable; `App.tsx` captures
  `beforeinstallprompt` so Settings can offer install.
- The Android app is the same web build wrapped by Capacitor
  (`com.momentum.planner`). The only custom native code is the `MomentumGoogle`
  plugin for OAuth tokens.

## Verification

There is no unit-test framework; correctness is enforced by **end-to-end
workflow checks** (`npm run test:workflows`, `scripts/workflow-check.mjs`):

- boots the real app with Vite on a fixed port, drives headless Edge via
  Playwright, and exercises actual user flows — task lifecycle, recurrence,
  habit logging and streaks, the focus timer, nutrition logging and import/
  export, backup/restore, notifications (with a stubbed `Notification`), sync
  merge/conflict logic — asserting against both the DOM and the persisted
  localStorage state. Any console or page error fails the run.
- `npm run test:pwa` validates the service worker and manifest.
- `scripts/visual-check.mjs` captures the screenshots in `artifacts/`.

The workflow check must be green before every commit.

## Trade-offs and known limits

- **localStorage capacity (~5 MB).** Text data fits comfortably; photos are in
  IndexedDB for exactly this reason. If text ever outgrows it, the persistence
  effect is the single place to swap in IndexedDB.
- **JSON-level merge, not CRDT.** The revision merge is simple and
  deterministic, but concurrent edits to the *same* record produce a conflict
  rather than a field-level merge. For a single-user multi-device app this is
  the right cost/complexity point.
- **Whole-file Drive sync.** `workspace.json` is uploaded in full. Fine at
  personal-planner scale; per-collection files would be the next step.
- **Notifications fire only while the app is open** (a PWA limitation);
  reminders are computed idempotently so nothing fires twice when the app
  reopens.
- **No router.** View switching is state-based; deep links don't exist. Adding
  routes would be mechanical (`View` already enumerates the screens).

## Where things live (feature → files)

| Feature | Main files |
| --- | --- |
| Task lifecycle | `views/Today.tsx`, `components/TaskRow.tsx`, `components/Editors.tsx`, `store/AppStore.tsx` |
| Calendar & recurrence | `views/Calendar.tsx`, `lib/recurrence.ts`, `lib/calendar.ts` |
| Habits & streaks | `views/Habits.tsx`, `components/HabitCard.tsx`, `components/ContributionGrid.tsx`, `lib/utils.ts` |
| Focus timer | `views/Focus.tsx`, `store/AppStore.tsx` (tick + finish), `lib/sound.ts` |
| Nutrition & weight | `views/Nutrition.tsx`, `lib/nutrition.ts` |
| Journal & photos | `views/Journal.tsx`, `components/Editors.tsx`, `lib/photos.ts` |
| Reviews & progress | `views/Reviews.tsx`, `views/Progress.tsx` |
| Sync & conflicts | `lib/google.ts`, `views/Settings.tsx`, `App.tsx` (auto-sync) |
| Notifications | `lib/notifications.ts`, `store/AppStore.tsx` |
| Theming | `store/AppStore.tsx` (effect), `index.css`, `App.css`, `features.css`, `tailwind.config.js` |
| Android shell | `android/`, `capacitor.config.ts`, `lib/nativeGoogle.ts` |
