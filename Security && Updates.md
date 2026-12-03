# Daily Task Manager – Real-World Readiness Addendum

Prepared 3 December 2026 · Builds on the Consolidated Security Assessment, Remediation Plan and Development Roadmap · Method: static review of the project source (server and client)

## 1. Purpose and scope

This addendum does not repeat the consolidated report. Keep that report's findings (H1–H2, M1–M4, L1–L10), its function-by-function table, and its Phases 1–4 exactly as they are. This document adds four things the report does not cover:

1. **Additional findings (N1–N8)** found in the current source.
2. **What to remove** from the app, with the reason and a replacement.
3. **Other functions that need updates**, beyond the ones already listed in the report.
4. **New features and platform changes** that turn the app from a task list into a tool that solves a real daily-planning problem, with data-model changes, a roadmap and acceptance criteria.

The findings and removals come from reading the code. The feature suggestions are recommendations to validate with real users, not defects. Items not verified in detail are marked as such in section 8.

## 2. Additional findings not in the consolidated report

| ID | Severity | Finding | Fix |
| --- | --- | --- | --- |
| N1 | Medium | **Cross-site session cookie is unreliable for real users.** The frontend (Vercel) and API are on different sites, so production uses `SameSite=None`. Safari and Firefox block or partition third-party cookies by default, and Chrome is tightening its rules. Affected users can appear logged out immediately after logging in. | Serve the frontend and API under one registrable domain (for example `app.example.com` and `api.example.com`), then use `SameSite=Lax`. Test on Safari iOS, Chrome Android and Firefox. This also strengthens the CSRF fix (M1). |
| N2 | Low | **Authenticated API responses can be cached.** Helmet does not set `Cache-Control: no-store`, so user and task data may be stored by browsers or shared proxies. | Add `Cache-Control: no-store` for everything under `/api`. |
| N3 | Low | **Concurrent duplicate registration returns a 500.** `registerUser` checks for an existing email and then inserts, but does not handle the unique-violation error code `23505` (as `updateProfile` does). | Catch `23505` in `registerUser` and return the same generic response as the duplicate check. |
| N4 | Low | **Account deletion depends on a body in a `DELETE` request.** Some proxies and gateways drop bodies on `DELETE`, so the password never arrives and deletion fails. | Use `POST /api/auth/account/delete` (with the origin/CSRF check) or a short-lived re-authentication step. |
| N5 | Low | **Check-then-write race in `updateTask`.** The service reads the task, checks it is not completed, then updates in a separate query. | Use one `UPDATE ... WHERE user_id = $1 AND id = $2 AND status <> 'completed'` and treat zero rows as a conflict. |
| N6 | Low | **No catch-all handling.** The API returns Express's default HTML for unknown routes, and the React app has no wildcard route and no error boundary, so a render error shows a blank page. | Add a JSON 404 handler on the API, a `NotFound` page and an `ErrorBoundary` in the client. |
| N7 | Low | **Inconsistent definition of "today".** Some code uses `Africa/Nairobi`, while `CalendarPage` and parts of `TasksPage` use the device's local time. Counts and highlights can disagree near midnight or when the device timezone differs. | One shared date utility driven by a per-user timezone setting (default `Africa/Nairobi`). |
| N8 | Low | **Repeated full-list fetches.** `getTasks()` is called independently from five places (Home, reminder bell, Tasks, Calendar, Reminders). Each page load downloads the entire task list again, which is slow on mobile data and grows with the account. | Shared data layer with caching, range queries for the calendar, and pagination (see sections 4 and 5). |

## 3. What to remove

Before deleting anything, search the code to confirm it is not used elsewhere.

| # | Remove | Why | Replace with |
| --- | --- | --- | --- |
| 1 | The **"Coming soon" sidebar items** (Projects, Notes, Templates, Reports) on the home page | They promise features that do not exist and add clutter. | Hide them until built; show the roadmap on the About page instead. |
| 2 | **Personal social and contact links** in `SiteFooter.jsx` (a Facebook profile, a WhatsApp number, personal Instagram and TikTok pages) | Publishes personal contact details on every page and invites spam. | One support email or contact form, read from configuration. |
| 3 | **Duplicate date helpers**: `getNairobiDateKey` in three files, `getNairobiDateString` and `getLocalDateString` in `TasksPage`, local `new Date()` logic in `CalendarPage`, and the same Nairobi logic twice on the server | Causes N7. | One client utility and one server utility. |
| 4 | **Independent `getTasks()` calls** in five components | Causes N8. | Shared data layer (React context or TanStack Query). |
| 5 | **`localStorage` focus plan, daily intention and focus history** | Lost when the device or browser changes; stays on shared computers after logout. | Server-side tables. Keep only the theme in `localStorage`. |
| 6 | **Base64 profile pictures** stored in the `users` table and returned in login and `/me` responses | Large payloads and database bloat. | Object storage with a URL, or an initials avatar until pictures matter. |
| 7 | **Dead files and code:** `server/app.js.backup`, `server/cookies.txt`, `express.urlencoded`, `user.username` references in the client (the backend has no such field), and the empty `client/src/hooks`, `client/src/assets` and `server/src/database/seeds` folders | Confusion and noise. | Delete, or fill them with real code (validators, hooks, migrations). |
| 8 | **Unused dependencies** (`express-validator`, `express-rate-limit`) | Installed but never used; unused packages add supply-chain risk. | Wire them in as the report recommends, or remove them. |
| 9 | **Hard-coded `http://localhost:5000` API fallback** and localhost in production origin lists | Silent misconfiguration in production. | Fail the build or startup when the variables are missing. |
| 10 | **Hard-coded `Africa/Nairobi`** | Wrong for anyone travelling or living elsewhere. | Per-user timezone setting. |
| 11 | **Oversized assets:** `App.css` is about 249 KB with roughly 1,400 class rules in one file, and `fav.jpg` is about 709 KB | Slow first load on mobile data. | Split styles per page or use CSS modules, remove unused rules, and replace the favicon with a small SVG or PNG set. |
| 12 | **The name "Reminders"** for a page that is only a filtered task list | It over-promises; nothing reminds the user. | Rename to "Due soon" until real reminders exist (section 5), then restore the name. |
| 13 | **Inconsistent branding** (the home link is labelled "Wuod Atieno home" while the product is "Daily Task Manager") | Confuses users and screen-reader listeners. | Pick one name and use it everywhere. |

## 4. Other functions that need updates

| Function or file | Problem found | Update |
| --- | --- | --- |
| **Reminder bell** (`TaskReminderBell.jsx`) | Loads the whole task list once on mount and never refreshes; only counts overdue and due-today tasks. | Use the shared data layer; refresh on window focus and every few minutes; add snooze and a link to the exact task. |
| **Reminders page** | Built only from the due date; no time of day, no snooze, no notification. | Replace with real reminders (section 5). |
| **Calendar page** | Downloads every task and filters in the browser; uses the device's local date. | Add `GET /api/tasks?from=YYYY-MM-DD&to=YYYY-MM-DD`; use the user's timezone; add week view and drag-to-reschedule. |
| **Tasks page** (about 20 KB) | Date filter runs in the browser; whole list returned; create, edit and delete all in one file. | Server-side filters and pagination; split into components; bulk actions (complete, reschedule, delete); dialogs with focus trapping and keyboard support. |
| **Home page** (about 37 KB, 40+ state variables) | One large file mixes quick add, focus plan, timer, weekly focus and navigation. The timer counts down with a 1-second `setInterval`, which drifts in background tabs, restarts on refresh and has no end-of-session alert. | Split into components and hooks. Store the timer's end timestamp and compute remaining time from it; persist a running timer; notify when it ends; record completed focus sessions against a task. |
| **Dashboard page and service** | Shows counts only; queries cast `due_date::date`, which prevents index use. | Add trends (completed per week, overdue age, on-time rate), use `completed_at`, add the indexes from the report. |
| **Account page** | Picture as base64; no active-sessions list; no export. | Add sessions, data export, timezone and notification preferences. |
| **App routing** | No catch-all route; no error boundary; `/about` is reachable only after login, so visitors cannot learn what the product does. | Add `NotFound` and `ErrorBoundary`; make About public; set a page title per route. |
| **Task model and service** | `completedTask` does not record when a task was completed (the client stores completion time in `localStorage` instead); `updated_at` is missing; priority case is inconsistent. | Add `completed_at` and `updated_at`; shared enums for priority and status; atomic updates (N5). |
| **Express app** | No JSON 404 handler, no `no-store` header, no request IDs. | Add all three (N2, N6). |
| **`index.html` and PWA basics** | The file is very small (356 bytes); not inspected for metadata. | Check it for description, `theme-color`, manifest and a proper icon set. |

## 5. New features that solve real problems

A task app earns daily use when it does three things reliably: lets a person capture a task in seconds, reminds them at the right moment through a channel they actually see, and helps them decide what to do today. The tiers below follow that order.

### Tier 1 – Needed for real daily use

- **Due time and reminders that work when the app is closed.** Add a due time and reminder offsets (at the time, 15 minutes before, one day before). Send by email first, then web push, and optionally SMS or WhatsApp through a provider. A background worker reads a `reminders` table and sends; users can snooze and set quiet hours. The current bell only works while the tab is open.
- **Offline-friendly installable app (PWA).** Cache the app shell, queue task creation and completion while offline, and sync when the connection returns. This matters most where connectivity or mobile data is unreliable.
- **Overdue recovery.** One-tap "move all overdue to today or tomorrow", per-task snooze, and a daily "plan your day" prompt built from overdue and due-today tasks.
- **Recurring tasks** for rent, bills, weekly reports and routines.
- **Subtasks, checklists and notes** on a task.
- **Fast capture.** A single-line add that understands date words ("pay rent Friday"), a keyboard shortcut, and a mobile share target.

### Tier 2 – Planning and review

- **Today view with time estimates**, a capacity warning when planned minutes exceed the hours available, and focus-timer sessions linked to tasks.
- **Tags, then projects.** Build tags first; add projects only when tags prove too limited. This replaces the "coming soon" placeholder with something real.
- **Weekly review and reports** from `completed_at`: planned versus completed, on-time rate, overdue age, streaks, CSV export.
- **Templates** for repeating routines (morning checklist, weekly report).
- **Calendar feed (ICS)** so tasks appear in Google or Apple Calendar; two-way sync later.
- **Undo and soft delete** for completed and deleted tasks.

### Tier 3 – Reach, resilience and trust

- **Accessibility to WCAG 2.2 AA:** focus management in dialogs, colour contrast in both themes, screen-reader announcements for the timer.
- **Localisation:** English and Kiswahili strings, date and time formats, first day of the week.
- **Low-data mode:** paginated lists, small images, no base64 payloads.
- **Import and export:** JSON and CSV export, CSV import from other task apps.
- **Privacy centre:** what is stored, how long, how to export or delete, and consent for notifications.
- **Sharing and collaboration** (later): shared lists, assignment, comments. Build only after authorisation tests exist for every endpoint.

### Data-model and API changes these features need

Adjust names and types to your actual schema and test on a copy first.

```sql
ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS due_time         time,
  ADD COLUMN IF NOT EXISTS completed_at     timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at       timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS estimate_minutes integer CHECK (estimate_minutes BETWEEN 1 AND 1440),
  ADD COLUMN IF NOT EXISTS recurrence_rule  text,
  ADD COLUMN IF NOT EXISTS deleted_at       timestamptz;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Africa/Nairobi';

CREATE TABLE IF NOT EXISTS reminders (
  id         bigserial PRIMARY KEY,
  task_id    integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remind_at  timestamptz NOT NULL,
  channel    text NOT NULL CHECK (channel IN ('email', 'push', 'sms')),
  sent_at    timestamptz,
  attempts   integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders (remind_at) WHERE sent_at IS NULL;

CREATE TABLE IF NOT EXISTS task_checklist_items (
  id       bigserial PRIMARY KEY,
  task_id  integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  label    text NOT NULL CHECK (char_length(label) <= 200),
  done     boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0
);
```

New or changed endpoints: `GET /api/tasks` with `from`, `to`, `limit` and `cursor`; `POST /api/tasks/:id/reopen`; a bulk update endpoint (complete, reschedule, delete); `/api/reminders`; `GET /api/export`; `GET /api/auth/sessions` and `DELETE /api/auth/sessions/:id`. Every one needs the origin/CSRF check, input validators, per-user scoping and an authorisation test. For the reminder worker, a Postgres-backed queue such as `pg-boss` avoids adding new infrastructure; run it as a separate process from the web server.

## 6. Roadmap

This maps onto the consolidated report's phases. Finish the report's Phase 1 (High and Medium fixes) before starting anything below.

| Stage | Timing | Work | Exit criteria |
| --- | --- | --- | --- |
| Foundations | Weeks 2–3, alongside report Phase 2 | Removals 1–13 in section 3; shared date utility and data layer; N1 same-site domain; N2–N8; migrations adding `completed_at`, `updated_at` and `timezone`; 404 page and error boundary | No duplicate date helpers; one task fetch per page; login works on all target browsers |
| Reliable reminders | Weeks 4–6 | Due time; `reminders` table and worker; email reminders; snooze; overdue recovery; restore the "Reminders" name; installable app shell | Reminders arrive on time and are never duplicated after a worker restart |
| Planning | Weeks 7–10 | Recurring tasks; subtasks and notes; fast capture; today view with estimates; focus sessions linked to tasks; weekly report | Users complete capture → plan → remind → complete without help |
| Reach and trust | Ongoing | Offline sync; web push; Kiswahili; accessibility audit; import and export; ICS feed; sharing | Audit results published internally; offline sync tested |

## 7. Acceptance criteria for "real-world ready"

- [ ] A user stays signed in after login on Safari (iOS), Chrome (Android) and Firefox (desktop) once the same-site domain change (N1) is live.
- [ ] In test runs, 99% of reminders are delivered within one minute of the scheduled time, and none are sent twice after a worker restart.
- [ ] With the device offline, a user can create and complete a task; both sync without duplicates when the connection returns.
- [ ] Changing the device timezone does not change which tasks count as "today" for a user whose profile timezone is unchanged.
- [ ] `GET /api/tasks` stays fast with 1,000 tasks because it is paginated; the calendar loads only the visible range.
- [ ] A performance budget is set (for example initial JavaScript and CSS under 250 KB compressed) and measured with Lighthouse on a mid-range phone profile.
- [ ] Lighthouse accessibility score is 95 or higher, and a manual screen-reader pass covers create, complete, edit and delete.
- [ ] Authorisation tests prove user A cannot read, change or delete user B's tasks, reminders, checklist items or sessions on every new endpoint.
- [ ] A database backup restore drill has been run and written down.
- [ ] Five real users have completed the capture → remind → complete flow while observed, and the top three friction points are fixed.
- [ ] The footer shows only an official contact channel, and no personal links remain.

## 8. Notes and limitations

- This is a static review. The actual database schema, deployed domains, hosting settings and `index.html` metadata were not verified in detail.
- Counts such as file sizes and the number of `getTasks()` call sites come from the uploaded source and may change as the code changes.
- Feature priorities are judgment calls about what helps people most; confirm them with real users before committing to the full list.
- Code and SQL samples are starting points and must be adapted to your schema, provider and dependency versions.
