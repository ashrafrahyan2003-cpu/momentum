# Momentum — Study Notes

Companion to [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). That document is the
reference; this one is the **study guide** — how to read the codebase, which
ideas are worth being able to explain cold, and the questions I'd expect in an
interview with honest answers based on what's actually in the repo.

## How to read this codebase (suggested order)

The fastest path from zero to "I can explain any part of this":

1. **`src/types.ts`** (~300 lines). Start here. Every entity and the single
   `AppState` shape. Notice that `EntityBase` (id, timestamps, `deletedAt`,
   `revision`, `syncedRevision`) is shared by all entities — that's the
   foundation sync is built on.
2. **`src/lib/utils.ts`** (~100 lines). Small pure helpers: `dateKey`,
   `active` (filters tombstones), and the three habit functions
   (`habitDueOn`, `habitProgress`, `habitStreak`).
3. **`src/store/AppStore.tsx`** (~360 lines). The heart. Read
   `normalizeState` first (input validation + migration), then the generic
   actions (`addItem` / `updateItem` / `removeItem`), then
   `setTaskCompletion` and `finishTimer` — the two places where domain
   invariants live.
4. **`src/lib/recurrence.ts`** (~200 lines). The recurrence engine:
   `eventMatchesRecurrence` is the core predicate; `recurrenceToGoogle` /
   `recurrenceFromGoogle` handle RFC-5545 conversion.
5. **`src/lib/google.ts`** (~340 lines). The sync engine. `mergeCollection`
   is the key function; `syncDrive` and `syncCalendar` are orchestration.
6. **`src/App.tsx`** (~180 lines). The shell: view switching, the auto-sync
   effect, timer display modes.
7. **`scripts/workflow-check.mjs`** (~670 lines). The end-to-end checks —
   read the scenario list to see what "working" means for this app.
8. Then the views (`src/views/*.tsx`) and `src/components/Editors.tsx` —
   mostly straightforward React once the store is familiar.

## The five ideas worth knowing cold

### 1. One state object, one store, no framework

Everything is a single immutable `AppState` held in one React context
(`AppStoreProvider`). No Redux, no Zustand. All writes go through actions that
return a *new* state object with a fresh `updatedAt`. Persistence is one
effect: `useEffect(() => localStorage.setItem(KEY, JSON.stringify(state)), [state])`.

Why this works here: the whole workspace is small enough to serialize on every
change, and a single write path makes sync's dirty-checking trivial
(`revision > syncedRevision`). The cost — every state change re-renders
subscribers — is acceptable at this scale, and `useMemo`/`useCallback` keep the
context value stable between actual changes.

**Trade-off I can defend:** this would not scale to a multi-user app or huge
datasets; it's the right complexity point for an offline-first personal app.

### 2. Normalization on load (`normalizeState`)

Never trust persisted data. On every boot, the parsed localStorage payload goes
through `normalizeState`, which clamps numerics, validates date strings with
regexes, rebuilds the recurrence rule for every event, upgrades old preference
shapes, and reconstructs a consistent `TimerState`. If parsing throws, the
corrupt payload is kept under a `momentum-recovery-*` key and the app boots
from seed data instead of white-screening.

This is the answer to "how do you handle migrations in a localStorage app?":
there is no migration framework — one normalize function handles every schema
version by making the *current* shape the only valid output.

### 3. Logical clocks for sync (`revision` / `syncedRevision`)

Every record carries a local `revision` counter (bumped by `updateItem`) and a
`syncedRevision` (what Drive last saw). That pair gives you:

- **Dirty detection:** `revision > syncedRevision` — drives auto-sync.
- **Three-way merge base:** `min(local.revision, syncedRevision)` is the last
  revision both sides agreed on. Compare each side against the base:
  only-local-changed → keep local; only-remote-changed → keep remote; both
  changed → record a `SyncConflict` (both full values kept) and apply a
  deterministic winner (higher revision, then newer `updatedAt`).

Deletes are **tombstones** (`deletedAt`), never hard deletes, so a deletion
propagates instead of the record resurrecting on the next sync.

This is deliberately *not* a CRDT: it's a simple, deterministic,
explainable-in-five-minutes merge that produces a recorded conflict instead of
silently merging fields. For a single-user multi-device app, that's the right
call.

### 4. Wall-clock timer segments

A naive timer counts `setInterval` ticks and drifts/loses time when the tab is
backgrounded or the device sleeps. `TimerState` instead stores
`elapsedSeconds` (completed segments) plus `segmentStartedAt` (wall clock).
Elapsed time is `elapsedSeconds + (now − segmentStartedAt)` — exact across
reloads, sleep, and backgrounding. The 500 ms interval only re-renders and
rolls completed segments into the counter. `normalizeState` can rebuild a
running timer after a full app restart because the math only needs timestamps.

### 5. Recurrence as pure predicate + RFC-5545 interop

Recurring events are stored once, as a master event with a normalized
`RecurrenceRule`. "Does this event occur on day X?" is a pure function
(`eventMatchesRecurrence`) — no materialized occurrences in storage.
Exceptions (cancel one Tuesday) are `excludedDates` on the master; edited
occurrences are child events keyed by `recurrenceId`/`originalOccurrenceDate` —
the same model Google Calendar uses, which is what makes two-way sync clean.
`recurrenceToGoogle`/`recurrenceFromGoogle` convert to and from `RRULE` /
`EXDATE` lines (including ordinal `BYDAY` like `-1FR` for "last Friday").

Honest limit: checking whether a day has events means evaluating every
recurring master's predicate — O(events) per day. Fine at personal scale;
an index would be the next step.

## Interview questions I'd expect

**"Walk me through your app."**
Offline-first personal planner: React 19 + TS + Vite SPA, single context store,
localStorage + IndexedDB persistence, optional Google Drive/Calendar sync,
PWA + Capacitor Android. No backend — the client owns persistence, migrations,
recurrence, notifications, and merge logic.

**"Why no backend?"**
Privacy (data is only on the device and the user's own Drive), zero hosting
cost/ops, and the app works fully offline. The price is that all the hard
problems (conflict merging, token refresh, migrations) move to the client —
which is also what made it a good learning project.

**"How does sync handle conflicts?"**
Revision-based three-way merge per collection (see idea 3). Both-changed → a
conflict record with both values is created, a deterministic winner is applied
so the app never blocks, and the user resolves in Settings. Resolutions are
themselves synced and honored by future merges. Calendar sync is event-level
two-way with its own conflict path (based on `updatedAt` vs
`lastCalendarSync`).

**"How do you test without a unit-test framework?"**
End-to-end workflow checks: `scripts/workflow-check.mjs` boots the real app
with Vite, drives headless Edge via Playwright, and exercises real user flows
— task lifecycle, recurrence, habit streaks, the timer, nutrition, backup/
restore, notifications (stubbed `Notification`), and sync merge/conflict logic
— asserting on both the DOM and persisted localStorage. Any console error
fails the run. It runs green before every commit. The trade-off: high
confidence on user-visible behavior, less isolation for pinpointing which
function broke.

**"What would you do differently at scale?"**
localStorage (~5 MB) → IndexedDB (the persistence effect is the single swap
point); whole-file Drive sync → per-collection files; JSON merge → field-level
or CRDT; state-based navigation → routes (the `View` union already enumerates
the screens, so wiring react-router is mechanical).

**"What's the trickiest bug class you dealt with?"**
Time. Timers that survive reloads (wall-clock segments), recurrence across
month boundaries ("the 31st" in a 30-day month is skipped, not overflowed),
and end conditions (`COUNT` needs counting actual occurrences, not date
arithmetic — see `occurrenceNumber`).

## Cheat sheet: claim → proof

| Claim | Where to point |
| --- | --- |
| Single immutable store, no Redux | `src/store/AppStore.tsx` (`AppStoreProvider`, actions) |
| Validation/migration on load | `normalizeState` in `src/store/AppStore.tsx` |
| Crash-proof boot | `loadState` recovery key in `src/store/AppStore.tsx` |
| Soft deletes / tombstones | `deletedAt` in `src/types.ts`, `active()` in `src/lib/utils.ts` |
| Dirty-check for sync | `revision`/`syncedRevision` in `src/types.ts`, used by auto-sync in `src/App.tsx` |
| Three-way merge + conflicts | `mergeCollection` in `src/lib/google.ts` |
| Drift-proof timer | `timerElapsed` + `segmentStartedAt` in `src/store/AppStore.tsx` |
| Recurrence predicate | `eventMatchesRecurrence` in `src/lib/recurrence.ts` |
| RFC-5545 interop | `recurrenceToGoogle`/`recurrenceFromGoogle` in `src/lib/recurrence.ts` |
| Habit streak logic | `habitStreak` in `src/lib/utils.ts` |
| E2E verification | `scripts/workflow-check.mjs` |

## Honest weaknesses (know them before someone asks)

- No automated unit tests — logic is covered only through end-to-end flows.
- `AppState` is persisted as one JSON blob; large histories would need
  chunking or IndexedDB.
- `mergeStates` uploads the entire workspace each sync (personal-scale OK).
- Navigation is state-based, so no deep links; `src/pages/Home.tsx` is
  leftover template scaffolding.
- Notifications only fire while the app is open (PWA limitation), computed
  idempotently via `notificationLog` so nothing double-fires.
