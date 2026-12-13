# Task Tracker: design plan (v2)

Status: agreed design, ready to build.

## 0. Decisions so far
| Topic | Decision |
|---|---|
| Devices | One phone. No sync engine and no event log. |
| Storage | **Plain files** (CSV and Markdown) are the source of truth. You can read and edit them by hand. |
| Profiles | **Personal** and **Work** are fully separate: separate folders, tasks, habits and rules (notes are shared, see below). |
| Lists | Menu → Lists: every feed (add, rename, tick, delete items; new lists, empty or filled from Excel/CSV/Markdown/text; per-list revision, items at a time, or not on Today), reminders, repeating tasks and finished history, editable in the app; renaming keeps the open task in step. |
| Settings | Notification times (habit prompt, reminders, focus end) and focus minutes/choices are edited in Settings and written into `rules.yaml` in place (`notifications:` and `focus:` sections). |
| Samsung Notes | Can be opened, and a note can be sent to it (share sheet: pick a note or make a new one). Android offers no way to edit an existing Samsung note from another app. |
| Navigation | Top bar: menu (left) → Today (default), Habits, Lists, Notes, Review; profile circle (right) → switch profile, Settings, Rules. Today has List, Matrix (long-press and drag between boxes) and All (every task, plus finished history) views. The page title (or notes path) sits in the middle of the top bar. |
| Feeds | Drop a CSV (or a Markdown checklist) into `feeds/` and it starts feeding the day: the next item appears as soon as the previous one is done. `per_day` = items open at a time. Old-style `name`/`completed` columns work too. |
| Automation | No user scripts. All automatic logic lives in **one readable file per profile**, `rules.yaml`. |
| Habits | N/A is marked on **specific days** (an excused skip). Every skip records a **reason**. |
| Notes | Shared by all profiles in `TaskTracker/notes/`; `notes/Personal/` and `notes/Work/` hold profile notes, anything else is unfiled. Folders, Markdown notes with a list toolbar (Enter continues lists), and any other file (CSV shown as a table; PDF, Excel … open in their own apps). Import a file or a folder, paste text, open Samsung Notes. |
| Passwords | **Out of scope.** |
| Importance | **Everything starts important**; you tap to lower it. |
| Daily limit | **Time budget** (default): each profile has minutes per weekday (`time.budget`); a task costs its own `minutes`, else its size's minutes (`time.minutes`: small 15 / medium 45 / big 90). Today fills in matrix order until the budget is used; a task bigger than the whole day still goes on an empty Today. `day.plan: sizes` switches back to the **1-3-5 rule**. Lists can set item `size` and `minutes`. |
| Away | `away.csv` per profile (from, to, note), set in Settings (optionally for both profiles). On away days nothing is added, Today is empty, habits are not due (scores and streaks unharmed) and there are no habit or reminder alerts. |
| Revision | **Chosen per list** (when created, or in its ⚙ settings), saved in `rules.yaml` as `revision:`. **Off**; **Spaced** (`revise_after_days`, presets 1-3-7-21 / 1-3-5-7 / 1-7-30-90 or custom: "Revise: X" after those days); **Random mix** (`mix_every_days`: one random finished item comes back as "Re-solve: X", interleaving topics); **Pattern practice** (`pattern_after_days`: once every item of a pattern — Markdown heading or `pattern` column — is done, one comes back as "Re-solve (Pattern): X" with a link to the pattern note). A list can be built from a notes folder: each note is a pattern, its checkboxes the items. Each round is counted from when the previous one was done. Revisions are ordinary tasks hidden until their `show_from` date. Configurable per feed. |
| Work profile | Shows only when you switch to it by hand. |
| Stack | Capacitor 6, React 18, Vite, Vitest, plain JS. Folder access uses the Android folder picker, as in Expense Tracker. |

## 1. What exists today (the Obsidian setup)
- **Today note:** `DailyTask/Today_Tasks.md` holds checkbox tasks with `id::`, `source::` and `created::` lines.
- **DailyRefresh** (a QuickAdd macro running a script):
  - gives new tasks ids;
  - adds due recurring tasks, the next study item and due reminders;
  - moves checked tasks to `Completed_Tasks.csv` and writes completion dates back to the source CSV.
- **Weekly Refresh:** scores each habit as done ÷ (7 − N/A), appends the scores to `Habit-Stats.md` and resets the habit table.
- **Habit checkboxes:** a Dataview script draws them and edits the table directly.

**Why it stopped working for you:** each new feed (a revision list, a second backlog) needed script changes. That's fixed here by the `feeds/` folder and `rules.yaml`.

**Bugs to avoid** (each becomes a test):
- Commas in titles break the CSVs.
- Dates are taken in UTC, so before 05:30 IST the scripts use yesterday's date.
- A study item and a reminder with the same number collide, and one is silently dropped.
- A skipped weekly refresh makes the habit week fall behind.
- The habit-grid code is stored inside the data file.

## 2. Folder layout (the whole "database")
You pick the root folder once, for example `/sdcard/Documents/TaskTracker/`.

```
TaskTracker/
  personal/
    rules.yaml              # ALL automatic logic for this profile (see §4)
    tasks.csv               # open tasks: ad hoc + generated
    done.csv                # history of completed / dropped tasks
    recurring.csv           # repeating tasks
    reminders.csv           # show-on-date tasks
    feeds/                  # drop files here → each becomes a daily feed
      study.csv
      revision.csv
      java.md               # a Markdown checklist works too
    habits/
      habits.csv            # habit list
      log.csv               # one row per habit per day: done / na / missed + reason
    notes/                  # Obsidian-style: any folders, any .md files
      Websites.md
      Lists/To watch.md
  work/
    (same structure; unused parts can stay empty)
```

The rules for these files:
- **Every file can be opened in any CSV or text editor.** The app re-reads files when it opens or resumes, so edits you make outside the app are picked up.
- **CSV handling:** the app uses a real CSV parser, so quoted titles containing commas are fine. It keeps unknown columns as they are. When it writes, it writes to a temp file and renames it, so a half-written file can't corrupt data.
- **Ids** are short random ids, such as `t-7kq2m9xa`, never "max + 1".

### File formats
| File | Columns (only `title` is required where shown) |
|---|---|
| `tasks.csv` | `id,title,status,important,urgent,due,show_from,size,source,ref,created,postponed,notes`. `ref` says where a task came from, e.g. `study.csv#12`, `study.csv#12@2` (revision round 2), `recurring.csv#Gym`. |
| `done.csv` | `id,title,source,created,done,outcome` (outcome: done / dropped) |
| `recurring.csv` | `title` plus one of `every` (days), `days` (`Mon Wed Fri`), `monthly` (`4` or `1 15`), `yearly` (`12-25`); `important`, `size` (small by default), `last_done`, optional `id`. Due on its day, so it lands in Do first / Quick. |
| `reminders.csv` | `title,on,repeat,important,size,done`, optional `id`, `last_done`. `repeat`: empty (once) / `yearly` / `monthly` / `weekly`; a repeating reminder shows on each occurrence (due that day) and records `last_done` when done. |
| `feeds/*.csv` | `title` required. Optional: `notes`, `link`, `done`. The app fills in `done` with the date. |
| `feeds/*.md` | Each `- [ ] item` line is one feed item. The app ticks it `- [x]` when done. |
| `habits/habits.csv` | `id,name,days,created,archived` (`days` empty = every day, or `Mon Wed Fri`) |
| `habits/log.csv` | `date,habit,status,reason` |

**Adding a new daily thing** means dropping `feeds/<name>.csv` with a `title` column. It starts with the default feed rule (one item a day). You can add a block to `rules.yaml` to change that.

## 3. Profiles
- A **Personal | Work** switch sits at the top of every screen. The two profiles never mix.
- **Work** is aimed at ad hoc tasks someone gives you. Quick capture asks only for the title, and optionally who asked and a due date. Daily feeds and recurring tasks work the same as in Personal.
- You switch profiles by hand. There's no automatic switching by time or day.

## 4. `rules.yaml`: all logic in one file
The app runs these rules automatically: when you first open it each day, when you tick something, and once a week. You review or change the logic by reading or editing this one file. The values below are the starting defaults.

```yaml
# rules.yaml (personal). The app re-reads this file on every open.

day:
  starts_at: "04:00"            # work done at 1am still counts for "yesterday"
  limit: { big: 1, medium: 3, small: 5 }   # 1-3-5 rule
  urgent_within_days: 2         # due this soon or sooner = urgent

importance:
  default: true                 # everything starts important; tap to lower
  # a file can override it, e.g. feeds or recurring rows with important=false

size:
  default: medium               # capture asks one tap: small / medium / big

feeds:
  default:   { per_day: 1, days: all, revise_after_days: [1, 3, 7, 21] }
  study.csv: { per_day: 1 }                                     # uses the default revision
  revision.csv: { per_day: 2, revise_after_days: [], when_finished: restart }  # loop, no spaced copies
  java.md:   { per_day: 1, days: [Sat, Sun] }

automatic:
  carry_over_unfinished: true          # repeating task left undone stays open; false = missed when the next is due
  ask_after_postponed: 3               # then: split it / schedule it / drop it
  pause_not_important_after_days: 14   # quadrant 4 tasks go quiet

habits:
  ask_reasons_at: "22:00"              # one prompt for anything not marked
  excused_reasons:                     # → N/A, not counted against you
    [Travelling, Office overwork, Unwell or tired, Home came up]
  missed_reasons:                      # → counted as a miss
    [Entertainment, Games, Scrolling, Went out, Forgot]

week:
  starts_on: Mon
  review_on: Mon
```

The app checks this file when it loads it. If something is wrong, it shows the line number and keeps using the last good version. A **Rules** screen shows the same file in plain words, for example "Every day, 1 item from study.csv; when done, it returns after 1, 3, 7 and 21 days."

## 5. Choosing what to do (productivity concepts)

### 5.1 Eisenhower matrix: deciding *what kind* of task it is
| | Urgent | Not urgent |
|---|---|---|
| **Important** | **Q1 Do first** | **Q2 Schedule**: your growth work, such as study and fitness |
| **Not important** | **Q3 Quick / batch**: do fast, or hand it back | **Q4 Drop**: pauses on its own |

- **Urgent** is worked out automatically: the task is overdue, or due within `urgent_within_days`. You can also flag it by hand.
- **Important** is on by default for every task. You tap to lower it, at capture or later.
- On the **Matrix screen**, you drag a task to another box to re-classify it.

### 5.2 Daily limit: the 1-3-5 rule
- Today holds at most **1 big, 3 medium and 5 small** tasks. You pick the size at capture with one tap (default medium).
- **Fill order:** Q1, then Q2 feed items and revisions, then Q3.
- Anything that doesn't fit goes to **"Not today"**, with one-tap options: tomorrow, choose a date, or pause.
- Revision tasks are small by default.

### 5.3 Other concepts built in
| Concept | Where it shows up |
|---|---|
| **Eat the frog** | The first card on Today is the hardest important task. |
| **Most important tasks** | Q1 and Q2 sit at the top. Q3 is grouped under "Quick". |
| **Two-minute rule** | Capture → "Quick" marks it small, and it goes to the Q3 batch. |
| **Split big tasks** | A big task can be split. Only the next part appears on Today. |
| **Postpone check** | After 3 postpones, the app asks you to split it, schedule it or drop it. |
| **Spaced revision** | A finished feed item comes back as a "Revise:" task after 1, 3, 7 and 21 days. This is the fix for revisiting study items. |
| **Focus timer** (optional) | A 25-minute timer on a task card. The minutes are logged so the weekly review can show where time went. |
| **Daily shutdown** | At `ask_reasons_at`, one screen asks for reasons for habits that weren't done, and lets you move unfinished tasks. |
| **Weekly review** | Habit % per habit, the top reasons for misses (for example "4 of 6 misses: scrolling"), what's left in each quadrant, and which feeds are behind. |

## 6. Habits
- **Grid screen:** the familiar Mon–Sun grid. Tapping a cell marks it ✓. **Long-pressing** a cell opens the reason chips:
  - an **excused** reason marks the day N/A;
  - a **missed** reason marks the day missed.
- **Reminder prompt:** at `ask_reasons_at`, the app asks only about habits still unmarked that day.
- **Score:** each week, `done / (scheduled days − N/A days)`. Missed days count against you; N/A days don't.
- **Stats:** per-habit trend, streaks and a breakdown of reasons. These are computed from `log.csv`, so there's no weekly reset and skipping a week breaks nothing.
- `habits.csv` → `days` lets a habit run only on some days (for example gym on Mon, Wed and Fri).

## 7. Notes (basic Obsidian)
- **File tree** of `notes/`: create, rename and move folders and files.
- **Viewer and editor:**
  - Markdown with clickable `- [ ]` checkboxes and working links.
  - A **Paste whole file** button: paste any `.md` content, then choose a folder and name.
  - An **Import .md** option that copies files in from the Android file picker.
- **Search** across note names and text.
- **Links:** a note can contain `https://` links. A **Samsung Notes** button opens the Samsung Notes app, so you search there; Samsung offers no supported link to one specific note.
- **Existing files:** `Listing/` and `Remember/` from Obsidian can be copied into `notes/` once.

## 8. Screens
**Today** · **Matrix** · **Capture** (a floating + button) · **Feeds** (each feed with progress, e.g. "study 27/196") · **Habits** · **Review** · **Notes** · **Rules** · **Settings** (root folder, profile).

## 9. Code layout
```
src/
  core/                      # pure JS, no Capacitor imports, fully unit tested
    csv.js  markdown.js  ids.js  localDate.js
    rules/   load.js validate.js describe.js
    tasks/   classify.js planToday.js postpone.js split.js
    feeds/   discover.js nextItems.js revise.js
    recurring.js  reminders.js  dailyRun.js  weeklyRun.js
    habits/  mark.js score.js reasons.js stats.js
    notes/   tree.js
    store/   port.js  tables.js  memoryStore.js  subStore.js  contract.suite.js
  native/  taskFolder.js  folderStore.js  selfCheck.js  notifications.js
           (android/.../TaskFolderPlugin.java: folder picker + nested paths)
  ui/      screens/ components/
cli/index.js                 # node: daily-run | check-rules | stats   --root <folder>
cli/nodeFileStore.js         # Store adapter on the local file system (Node)
```
- Every adapter (`memoryStore`, `cli/nodeFileStore`, and the Android folder adapter in `native/`) passes `contract.suite.js`. A SQLite store could be added later without touching `core`.
- `cli/` lets you run the same logic on a computer against a copy of the folder.

## 10. Build plan (TDD: failing test, then code)
Progress: M0–M8 built (icon: `docs/icon.svg`, the matrix with "Do first" ticked) (Today, Matrix, Habits, Notes, Review, Rules, Settings; notifications; focus timer → `focus.csv`; Obsidian import with a counts-only dry run that reads only DailyTask/, Habits/Habit-Log.md, Habits/Habit-Stats.md, Listing/ and Remember/). Notes: `[[wiki links]]`, clickable checkboxes, paste/import `.md`, search; links are limited to http(s)/mailto and no raw HTML is rendered.
| # | Milestone |
|---|---|
| M0 | Scaffold from Expense Tracker configs, appId `com.bajpai.task.tracker` |
| M0b | Android folder adapter (folder picker, reusing Expense Tracker's native code), passing the contract suite |
| M1 | `csv.js`, `markdown.js`, `localDate.js`, `ids.js`, store port + contract suite, memory and Node adapters |
| M2 | `rules.yaml` load, validate and describe |
| M3 | Feeds, recurring, reminders, `dailyRun` (idempotent, local dates); a test per bug in §1 |
| M4 | Matrix and daily-limit planner; Today, Capture, Matrix screens; profiles |
| M5 | Habits: grid, reasons, scores, stats |
| M6 | Notes: tree, viewer/editor, paste/import, search |
| M7 | Review screen, notifications, focus timer, one-time import from the Obsidian files |
| M8 | New app icon (logo) to replace the Capacitor default |

Test fixtures use invented titles and dates only.
