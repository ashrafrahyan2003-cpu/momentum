# Momentum

An offline-first personal planning app for keeping a whole life in one place: tasks, calendar, habits, focus sessions, nutrition, and journaling — with optional Google Drive / Google Calendar sync. Runs as a web app / PWA and as a native Android app via Capacitor.

![Today view](artifacts/today.png)

## Features

- **Today** — a single daily command view that pulls together everything scheduled, due, and tracked for the day.
- **Tasks & Projects** — inbox capture, projects, priorities, deadlines, scheduling, and soft-delete with restore from trash.
- **Calendar** — month/week views with recurring events (flexible recurrence rules) and two-way sync with Google Calendar.
- **Habits** — habit cards with streak tracking and a contribution-grid style history.
- **Focus timer** — focus/break sessions with pause, overtime tracking, and manual session logging.
- **Nutrition & weight log** — meals with a reusable food library and portion scaling, weight tracking, and charts (Recharts).
- **Journal** — daily entries plus weekly and monthly reflections.
- **History** — a unified chronological record of everything that happened on any given day.
- **Progress dashboard** — charts and stats across tasks, habits, focus time, and nutrition.
- **Google Drive sync** — the full workspace syncs to a `Momentum` folder in Google Drive, with conflict-safe merging; photos sync to Drive too.
- **Offline-first PWA** — service worker, installable, works fully offline; syncs when back online.
- **Notifications & reminders** — browser/local notifications with deduplication.
- **Personalization** — themes, density, and configurable dashboard sections.
- **Export / import** — full portable archive export and duplicate-safe reimport.

## Screenshots

| Today | Calendar | Habits |
| --- | --- | --- |
| ![Today](artifacts/today.png) | ![Calendar](artifacts/calendar.png) | ![Habits](artifacts/habits.png) |

| Journal | Progress | Projects |
| --- | --- | --- |
| ![Journal](artifacts/journal.png) | ![Progress](artifacts/progress.png) | ![Projects](artifacts/projects.png) |

## Tech stack

- **React 19 + TypeScript + Vite** — web app core
- **Tailwind CSS + shadcn/ui (Radix primitives)** — UI
- **Capacitor 8** — native Android shell (`com.momentum.planner`), with a small custom native plugin for Google sign-in on Android
- **Recharts** — charts and progress visualizations
- **date-fns** — date/recurrence handling
- **Google APIs** — Drive v3 (workspace sync) and Calendar (event sync), OAuth2 token-client flow on web, native auth on Android
- **Persistence** — localStorage for app state (versioned, schema `v3`), IndexedDB for photos; no backend server
- **Testing** — custom workflow checks (`scripts/workflow-check.mjs`, Playwright-based) that exercise real user flows end to end, plus PWA checks

## Getting started

Prerequisites: Node.js 20+ and npm.

```bash
npm install
npm run dev        # start the dev server
```

Build for production:

```bash
npm run build      # type-check + bundle to dist/
npm run preview    # preview the production build
```

Run the checks:

```bash
npm run test:workflows   # end-to-end user-workflow checks
npm run test:pwa         # PWA / service-worker checks
```

### Android

```bash
npm run build
npx cap sync android
npx cap open android   # opens the project in Android Studio
```

### Google sync (optional)

Google Drive / Calendar sync requires your own Google Cloud OAuth client ID:

1. Create a project in [Google Cloud Console](https://console.cloud.google.com/), enable the **Drive API** and **Calendar API**.
2. Create OAuth client IDs — a **Web** client for the browser app and an **Android** client (with your signing-key SHA-1) for the native app.
3. Enter the client ID in the app's **Settings → Sync** screen. All data stays in your own Drive; there is no third-party server.

## Project structure

```
src/
  views/       Top-level screens (Today, Calendar, Habits, Focus, Nutrition,
               Journal, Projects, Progress, History, Inbox, Reviews, Settings)
  components/  Shared components and the shadcn/ui library (components/ui)
  store/       AppStore: central state, persistence, and sync orchestration
  lib/         Domain logic: recurrence, calendar, nutrition, Google sync,
               notifications, photos, colors, seed data
scripts/       Workflow, PWA, and visual check scripts
android/       Capacitor Android project
artifacts/     Screenshots used in this README
```

## Development process

This app was built with AI coding tools (Kimi) under my direction: I specified the product, features, and behavior; reviewed the generated code; and tested each feature against the automated workflow checks and on a real Android device. The automated checks in `scripts/` cover the core user workflows (task lifecycle, recurrence, focus timer, nutrition, sync merge conflicts, backup/restore, notifications, and more) and run before every commit.

## License

[MIT](LICENSE)
