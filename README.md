# 🌿 Streak — To-Do + Accountability App

A local-first to-do app that gamifies accountability through daily commitments, streaks, and achievements. This is the **combined** build — it merges the best features from the earlier versions into one polished app with a botanical + Apple-neumorphic design.

## Design

- **Botanical palette** — burnished gold accent, forest-green text, warm alabaster surfaces.
- **Apple-neumorphic feel** — soft depth shadows, glassmorphism, spring animations.
- **Typography** — Playfair Display (serif) for headings, Source Sans 3 for body.
- Full **light / dark / system** theming with selectable accent colors.

## Features

### Task Management
- **One-time**, **daily**, and **weekly** (pick days) tasks
- Categories (Work, Health, Personal, Learning), time estimates, and notes
- Edit, delete, drag-to-reorder, and mobile swipe gestures (swipe right = complete, left = delete)

### Daily Commit System
- Commit to 1–3 tasks each day to focus your effort
- Progress ring shows committed-task completion
- Only committed tasks count toward your global streak

### Streaks & Freezes
- **Global streak** — consecutive days with a completed commitment
- **Per-task streaks** for repeating tasks
- **Milestone celebrations** at 7, 14, 21, 30, 50, 100, 150, 200, 365 days
- **Freeze tokens** — 2 per week to preserve your streak on a missed day

### 🏅 Achievements (new)
- 12 unlockable badges (e.g. *Seedling*, *Week Warrior*, *Deep Roots*, *Harvest*)
- Unlock celebrations with confetti, and a progress grid in the Stats view

### Views
- **Today** — committed + due-today tasks
- **All Tasks** — every active task, reorderable
- **Stats** — weekly bar chart, 30-day heatmap, category breakdown, streak metrics, achievements
- **History** — past 14 days with kept / missed / frozen status

### Extras
- **Pomodoro timer** widget (Focus / Short / Long)
- **Daily reflection** with wins, challenges, tomorrow's focus, and a mood check-in
- Sound effects (Web Audio) and haptic feedback, both toggleable
- **Export / import** your data as JSON, and reset

## Keyboard Shortcuts
- `N` — New task
- `T` — Toggle focus timer
- `R` — Daily reflection
- `Esc` — Close any modal

## Getting Started
Open `index.html` in any modern browser. Add a task with **+**, commit 1–3 tasks for today, and start building your streak. For full PWA install/offline support, serve the folder over `http(s)` (e.g. `npx serve`) rather than opening the file directly.

## Data & Storage
All data is local (no server). localStorage keys:
- `todoStreakApp:v1` — tasks, day states, streaks, task order, achievements
- `todoStreakApp:settings` — theme, accent, sound, haptics
- `todoStreakApp:reflections` — daily reflections

## Tech Stack
HTML5 · CSS3 (custom properties + neumorphism) · Vanilla ES6+ JavaScript · PWA (manifest + service worker). No build step, no dependencies.

## License
MIT — modify and use freely.
