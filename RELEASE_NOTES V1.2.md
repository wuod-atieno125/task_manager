# Release notes

## Unreleased

These notes summarize the current uncommitted changes.

### Recent updates

- Added profile-picture cropping in Settings and placed the saved profile image, with an initials fallback, in the expanded dashboard welcome card.
- Refined workspace styling with translucent blue and lime surfaces, a darker and content-sized sidebar, vertically ordered navigation, clearer hover/active states, and a visible in-app footer.
- Added selected and pressed states to the Today page's time-availability options and reduced the size and spacing of Habit Tracker containers.
- Added password confirmation to registration, changed the visibility toggle to an eye icon, and removed the Terms and Privacy checkbox and its registration requirement.
- Automatically sign users out and redirect to sign-in when the inactivity countdown expires, while attempting to invalidate the server session.
- Added an initial idempotent database migration for the `users` and `tasks` tables so migrations work on fresh PostgreSQL databases.
- Made the email-verification-code migration create its token table and index if missing before adding code-safety columns.

### Product and interface

- Refreshed the landing page and its copy while retaining the existing page structure.
- Applied a consistent dark palette based on the supplied template, removed the light/dark toggle and its persisted theme state, and added the supplied background and low-opacity logo watermark across app pages.
- Updated the dashboard welcome area with the account profile image, redesigned weekly-focus progress, and clearer task summaries.
- Added shared workspace navigation for dashboard, tasks, calendar, reminders, habits, and account settings. Removed redundant Home links and moved the reminder entry from page headers into navigation.
- Added the Habit Tracker at `/habits`. It supports adding and removing habits, weekly check-ins, progress summaries, and per-account browser storage.
- Updated the logo and app title across landing, authentication, and footer areas; refined copy and empty states on the About, account, calendar, reminders, and tasks pages.
- Added page-specific document titles, app metadata and favicon, a not-found page, and a render error boundary.

### Authentication and security

- Enforced a shared password policy on registration and password changes: 6–72 characters, including letters, digits, and special characters.
- Regenerate session IDs after login and registration; configure rolling sessions and secure cookie attributes; expire sessions after 10 minutes of inactivity with a one-minute warning, session extension, and sign-out actions.
- Added persistent login throttling, defaulting to five failed attempts per 15 minutes per IP and normalized email. `LOGIN_RATE_LIMIT` and `LOGIN_RATE_WINDOW_MS` can override these defaults.
- Added trusted-origin checks for authentication and task mutations, configurable proxy-hop handling through `TRUST_PROXY_HOPS`, and verified PostgreSQL TLS certificates with optional `DB_SSL_CA`.
- Prevent caching of API responses, return JSON for unknown API routes, and handle duplicate-email registration conflicts without a server error.
- Switched account deletion to `POST /api/auth/account/delete` rather than sending a request body with `DELETE`.

### Task handling and database operations

- Validate task IDs and prevent updates to completed tasks with conditional database operations. Record task update and completion timestamps.
- Added database connection, migration-status, and migration commands: `npm run db:check`, `npm run db:status`, and `npm run db:migrate` from `server/`.
- Added a migration for task timestamps, the user timezone, a task lookup index, and persistent login-attempt storage.
- Require `VITE_API_BASE_URL` for production builds.

### Cleanup

- Removed the unused `express-validator` dependency, coming-soon navigation placeholders, outdated favicon and branding assets, and obsolete local/archive files.
- Removed personal social and phone links from the footer.

### Rollout and validation

- Apply `server/migrations/20261203_security_updates.sql` before deploying the task timestamp changes.
- Configure `VITE_API_BASE_URL`, `CLIENT_ORIGIN`, `TRUST_PROXY_HOPS`, and the database TLS CA as appropriate for the deployment. Use a shared registrable domain for the frontend and API when relying on `SameSite=Lax` session cookies.
- Client lint and build passed in the prior verification; the build still reports a warning for the removed `/galaxy-web-light.svg` asset.
- See [SECURITY-REVIEW.md](./SECURITY-REVIEW.md) for the recorded security changes and deployment considerations.

## Features.md (verbatim)

# Jipange360 Part 2: New Features

Step-by-step guide for everything new in the Updated Product Proposal v2.0 (8 December 2026): reminders and notifications, daily planning, obligations, recurrence, reviews, reach and future expansion.

Project owner: Haningtone Omondi. Start only after Part 1 (Current App Improvements) is complete.

**Release decision:** the initial release supports in-app and email notifications. WhatsApp and SMS are deferred to a future assessment and are not dependencies of anything below.

> Names, ID types and paths are placeholders. Match them to the real schema found in Part 1, Step 2. All Part 1 conventions still apply: layered code, user-scoped queries, UTC instants, integer money, versioned migrations, /api/v1 endpoints, flags, and an authorisation test row for every new resource.

## Roadmap covered by this document

- **Phase 2, Reminder foundation (Weeks 2-3):** worker, in-app and email reminders, snooze, digests (Steps 18-24).
- **Phase 3, Daily planning (Weeks 4-6):** Today planner, overdue recovery, quick capture (Steps 25-27).
- **Phase 4, Productivity features (Weeks 7-9):** recurrence, templates, financial obligations, weekly review (Steps 28-31). Habits and focus sessions were completed in Part 1.
- **Phase 5, Product expansion (Weeks 10-12+):** PWA, ICS, import/export, accountability partner (Steps 32-35).
- **Phase 6, Future expansion (after validation):** goals and projects, workspaces, AI, API and billing, WhatsApp assessment (Step 36, design level).

Timing is indicative; validate it against the real codebase and team capacity.

## Rules for every feature

- Ships behind a feature flag (default off), enabled for staff, then a small cohort.
- Adds rows to the authorisation test suite (Part 1, Step 4).
- Server-side validation, rate limits, request IDs and structured logs.
- Metrics wired: delivery latency, duplicates, queue depth, failure rate, cost per channel.
- Rollback is "disable the flag"; migrations are additive.
- Observed usability session with target users (students and young professionals) for user-visible features.

## Phase 2: Reminder foundation

### Step 18: Background worker

**Depends on:** Part 1 Steps 2, 3. **Goal:** a separate process that runs jobs safely (proposal 9.2).

1. Add pg-boss, which uses the existing PostgreSQL and avoids new infrastructure.
2. Create server/worker.js as its own entry point and deploy it as a separate process (own container or Procfile entry). The web process never sends reminders.
3. Requirements for every job: idempotent execution, retry with exponential backoff (illustratively 1, 5 and 30 minutes), failed-job monitoring, safe restarts.
4. Add queue monitoring and an /api/health check that includes worker liveness.
5. Move the Part 1 soft-delete purge (30 days) onto the worker as its first job.

**Done when:** killing the worker mid-job and restarting it completes the job once; failed jobs are visible in monitoring.

### Step 19: Reminder schema and scheduling

**Depends on:** Step 18, Part 1 Step 12. **Goal:** model reminders as a schedule separate from delivery state.

```sql
CREATE TABLE reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remind_at timestamptz NOT NULL,
  offset_minutes int NOT NULL,   -- 0, 15, 60, 1440
  channel text NOT NULL CHECK (channel IN ('in_app','email')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','sent','snoozed','cancelled','failed')),
  idempotency_key text NOT NULL UNIQUE,   -- task_id:channel:offset:due_at
  cancelled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX reminders_due ON reminders (remind_at) WHERE status = 'scheduled';
CREATE TABLE notification_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id uuid NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel text NOT NULL, provider_message_id text,
  status text NOT NULL DEFAULT 'queued', attempt_count int NOT NULL DEFAULT 0,
  sent_at timestamptz, last_error text);
```

1. Reminders hold the schedule; notification\_deliveries hold send state and errors. Never put attempts or errors on reminders.
2. Offsets offered: at due time, 15 minutes, 1 hour, 1 day before.
3. Create and update reminders in the same transaction as the task change (transactional outbox) so they cannot drift apart.
4. Write `reminderService.regenerateForTask(task)`: cancel scheduled rows and recreate them from due\_at and the user's preferences. Call it from create, update, complete, reopen (Part 1 Step 8), delete and reschedule.
5. Skip reminders already in the past. Respect quiet hours by moving remind\_at to the end of the quiet window in the user's timezone.

**Done when:** completing, deleting or rescheduling a task cancels or updates pending reminders; running regenerate twice creates no duplicates.

### Step 20: Email delivery

**Depends on:** Step 19. **Goal:** reminders reach users by email with the browser closed, exactly once.

1. Choose an email provider (Resend, Postmark or Amazon SES) after comparing current price and features, and confirm the hosting supports the worker.
2. Configure SPF, DKIM and DMARC on the sending domain and warm up gradually.
3. A scheduler job runs every 30 seconds, claims due reminders transactionally and enqueues one send job per reminder with singletonKey = idempotency\_key.
4. The send job re-checks that the task is still pending and the reminder still scheduled, sends, writes a notification\_deliveries row and marks the reminder sent.
5. Retry transient failures with backoff; permanent failures (invalid address) are marked failed with last\_error and shown to the user (proposal requirement: delivery failure visibility).
6. A recovery job re-queues claimed reminders that have no delivery record after 5 minutes; idempotency keys make this safe.

```js
export async function claimDue(client) {
  const { rows } = await client.query(
    `UPDATE reminders SET status='sent'
     WHERE id IN (SELECT id FROM reminders
       WHERE status='scheduled' AND remind_at <= now()
       ORDER BY remind_at LIMIT 100
       FOR UPDATE SKIP LOCKED)
     RETURNING *`);
  return rows;
}
```

**Done when:** killing the worker mid-run and restarting sends every reminder once; 99% of reminders arrive within one minute of remind\_at under test load.

### Step 21: Notification preferences

**Depends on:** Step 19. **Goal:** users control channels, quiet hours and digest time.

```sql
CREATE TABLE notification_preferences (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  quiet_start time NOT NULL DEFAULT '22:00', quiet_end time NOT NULL DEFAULT '06:00',
  digest_enabled boolean NOT NULL DEFAULT false, digest_time time NOT NULL DEFAULT '07:00',
  default_offsets int[] NOT NULL DEFAULT '{0,60}');
```

- Endpoints: GET/PUT /api/v1/settings/notifications.
- Confirm default quiet hours and timezone behaviour with the product owner (proposal decision 4). All calculations use the profile timezone from Part 1 Step 7.
- Changing preferences regenerates affected pending reminders.

**Done when:** quiet hours and offsets change what gets scheduled; opted-out channels never send.

### Step 22: Secure email actions and snooze

**Depends on:** Steps 20, 21. **Goal:** complete or snooze straight from the email, safely.

```sql
CREATE TABLE email_action_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), token_hash text NOT NULL UNIQUE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_id uuid NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('complete','snooze15','snooze60','snooze_tomorrow','open')),
  expires_at timestamptz NOT NULL, used_at timestamptz);
```

1. Links carry a random 32-byte token; store only its SHA-256 hash. Tokens are single-use, expire (e.g. 48 hours) and are bound to one user, reminder and action. They never contain or replace a session cookie.
2. GET on a link shows a confirmation page; the action runs on POST so mail scanners cannot trigger it. Redirect to the app afterwards.
3. Endpoints: GET and POST /a/:token; POST /api/v1/reminders/:id/snooze `{ minutes | 'tomorrow' }` with an ownership check. Snooze options: 15 minutes, 1 hour, tomorrow morning.
4. Snoozing creates a new scheduled reminder and marks the old one snoozed.
5. Every email includes unsubscribe and preferences links plus the List-Unsubscribe header.

**Done when:** reused, tampered or expired tokens fail; user B's token cannot act on user A's task.

### Step 23: In-app notifications

**Depends on:** Step 20. **Goal:** the bell reads from the server, not from an open tab.

1. Create notifications(id, user\_id, type, task\_id, title, body, created\_at, read\_at). The send job inserts a row when a reminder fires.
2. Types: task due, overdue reminder, task completion, daily planning prompt, weekly summary.
3. Endpoints: GET /api/v1/notifications?unread=true; POST /api/v1/notifications/:id/read; POST /api/v1/notifications/read-all.
4. Frontend: poll every 60 seconds and on window focus (Server-Sent Events can replace polling later). Remove the browser-timer logic.

**Done when:** a reminder that fired while the tab was closed appears in the bell on the next visit.

### Step 24: Daily digest

**Depends on:** Steps 20, 21, 23. **Goal:** a morning summary by email and in-app.

- A scheduled worker job per user at their digest time (default 07:00 local): tasks due today, overdue count and top three tasks.
- Skipped for users who disabled the digest; never sent during quiet hours.
- Idempotency key per user per local date so a restart cannot send twice.

**Done when:** one digest per user per day, at the right local time, with correct counts.

## Phase 3: Daily planning

### Step 25: Today planner (deterministic)

**Depends on:** Part 1 Steps 7 and 12. **Goal:** recommend three to five tasks with explained reasons and a capacity check (8.2, 8.4). AI is not used here.

```
score = 40*urgency + 30*priorityWeight + 20*overdueBoost + 10*effortFit
urgency        = due today 1.0 | tomorrow 0.7 | within 7 days 0.4 | later/none 0.1
priorityWeight = high 1.0 | medium 0.6 | low 0.2
overdueBoost   = min(daysOverdue, 7) / 7
effortFit      = 1.0 if estimate <= availableMinutes else 0.3 (unknown: 0.5)
```

1. GET /api/v1/today?availableMinutes=240 returns `{ items: [{ task, score, reasons }], plannedMinutes, capacityMinutes, overloaded }`.
2. Pick items in score order until capacity is reached (minimum three, maximum five). If planned minutes exceed capacity set overloaded=true and list suggestions to move.
3. Moving lower-ranked work to another day is a separate user-confirmed call: POST /api/v1/today/defer `{ taskIds }`. Nothing moves automatically.
4. Keep the formula in one pure, tested function with weights in config so they can be tuned from recommendation-acceptance data.
5. Frontend: ask "How much time do you have?", show each recommendation with its reasons, allow manual reordering and removal.
6. Add "recommended order" as a task list sort (Part 1 Step 11).

**Done when:** unit tests cover every factor and tie-breaking (stable by id); every recommendation shows reasons; overloaded days are flagged; no change happens without confirmation.

### Step 26: Overdue recovery

**Depends on:** Step 25, Part 1 Step 14. **Goal:** a calm recovery flow instead of a wall of red (8.3).

1. GET /api/v1/tasks/overdue returns overdue tasks grouped by age (yesterday, this week, older).
2. Per-task actions: **Do today** (add to today's plan), **Reschedule** (pick a date), **Drop** (soft delete or cancel; never hard delete). Each writes a task\_activity record.
3. Bulk: POST /api/v1/tasks/overdue/move-to-tomorrow `{ taskIds }`. The UI must show a confirmation step listing the tasks; the server only accepts IDs owned by the caller.
4. Show deadline risks. Show tasks blocked by overdue work once dependencies exist (Step 36); until then omit that section.

**Done when:** no data is lost or silently deleted; a bulk move lists what it changes and can be undone from the activity records.

### Step 27: Quick capture

**Depends on:** Part 1 Steps 7 and 12. **Goal:** one box that turns "Pay KPLC Friday 5pm high" into a task (8.5).

1. Build a pure rule-based parser: `parseCapture(text, now, timezone)` returning `{ title, dueAt, priority, estimate, confidence, ambiguities[] }`. Use chrono-node for English dates; add a small Kiswahili list (leo, kesho, keshokutwa, Jumatatu to Jumapili) after English cases pass.
2. Priority words: high, urgent, !!, low. Estimates like "30m" or "2h". Everything left becomes the title.
3. A weekday with no other clue resolves to the next occurrence; flag an ambiguity only when "this" versus "next" is unclear. Never guess an unparseable date: return ambiguities and ask.
4. POST /api/v1/tasks/parse returns the interpretation without saving; the UI shows an editable preview; POST /api/v1/tasks saves.
5. Keyboard shortcut (e.g. press q) focuses the box. Voice capture is a later phase.

```js
parseCapture('Pay KPLC Friday 5pm high', new Date('2026-12-08T09:00:00+03:00'), 'Africa/Nairobi')
// -> { title:'Pay KPLC', dueAt:'2026-12-11T17:00:00+03:00', priority:'high', ambiguities:[] }
```

**Done when:** table-driven tests cover 50+ phrases in English and Kiswahili including timezone and DST edges; ambiguous input produces questions, not guesses.

## Phase 4: Productivity features

### Step 28: Recurring tasks

**Depends on:** Steps 18, 19, Part 1 Step 12. **Goal:** repeating work without duplicates (8.7).

```sql
CREATE TABLE recurring_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template jsonb NOT NULL,   -- title, priority, estimate, notes
  rrule text NOT NULL,       -- RFC 5545, e.g. FREQ=WEEKLY;BYDAY=MO
  start_date date NOT NULL, end_date date, last_generated_until date, paused boolean DEFAULT false);
ALTER TABLE tasks ADD COLUMN rule_id uuid REFERENCES recurring_rules(id) ON DELETE SET NULL,
  ADD COLUMN occurrence_date date;
CREATE UNIQUE INDEX one_occurrence ON tasks (rule_id, occurrence_date) WHERE rule_id IS NOT NULL;
```

1. Support daily, weekly, monthly and custom recurrence.
2. A daily worker job generates the next 14 days with the rrule library, inserting with ON CONFLICT DO NOTHING so retries cannot duplicate.
3. Skip one occurrence by cancelling that task (the unique index blocks regeneration); reschedule one by editing that task only; deleting the rule stops generation and leaves existing tasks.
4. Generate in the user's timezone so "Monday 9am" survives DST.
5. Now complete the Part 1 habit feature: allow a habit to create a daily task through a recurring rule.

**Done when:** running the generator twice yields identical rows; skipping one occurrence leaves the rule intact.

### Step 29: Templates

**Depends on:** Steps 28, Part 1 Step 13. **Goal:** reusable starting points (8.7).

1. Store templates as JSON in the repo first: Starting a semester, Job application, Monthly restock, Business closing routine, Event contributions. Each item has title, offsetDays relative to an anchor date, priority, estimate and subtasks.
2. POST /api/v1/templates/:id/apply `{ anchorDate }` creates every task in one transaction, resolving offsets in the user's timezone, and returns them for review.
3. Test relative dates across month ends and DST.

**Done when:** applying a template produces correct relative dates in a single transaction.

### Step 30: Financial obligations (stage one)

**Depends on:** Part 1 Step 12. **Goal:** track money commitments without becoming a payment processor (8.6).

1. Amounts and categories already exist on tasks (Part 1 Step 12). Add a "Mark paid" action that records paid\_at.
2. GET /api/v1/summary/cash-due?range=week|month returns totals by category and a list of unpaid items; add a monthly paid-on-time versus late report.
3. **Later stage:** an obligations table with payee, payment method, reference, grace period and penalty date; a cash-due dashboard; and extraction from pasted M-Pesa confirmations (amount, reference, time) shown as a suggested match that the user must confirm before anything is marked paid.
4. **Out of scope:** payment initiation, and storing card or wallet credentials. Any future payment integration needs a separate legal, licensing, provider and security review.

**Done when:** totals match a hand-calculated fixture; floats are never used.

### Step 31: Weekly productivity review

**Depends on:** Steps 22, 23, Part 1 Steps 15 and 16. **Goal:** a Sunday summary users act on (8.10).

1. Worker job per user at Sunday 18:00 local time (day and time configurable): completed tasks, on-time rate, overdue tasks, carried-forward tasks, estimated versus actual time (from focus sessions), and one simple-rule suggestion.
2. Delivered by email and as an in-app notification, with carry-over and drop links using the signed-action mechanism from Step 22.
3. Respect notification preferences and keep insights private.
4. Use idempotency keys per user per week.

**Done when:** figures match database queries in tests; opted-out users receive nothing.

## Phase 5: Product expansion

Build after Phases 2-4 metrics are healthy.

### Step 32: PWA and offline

**Gate:** Part 1 Step 11 (pagination) done.

- Installable PWA using a Workbox service worker.
- IndexedDB queue for offline create and complete; client-generated UUIDs as task IDs so retries cannot duplicate.
- Visible synced, pending and failed states.
- A documented conflict policy, e.g. last-write-wins per field with visible history on important fields.
- Low-data improvements: pagination, visible-range calendar loads, no base64 images.
- Test accessibility and offline sync.

### Step 33: ICS feed, import and export

**Gate:** the authorisation suite already covers exports.

- Read-only /api/v1/calendar/:token.ics with a revocable random token; later Google and Apple Calendar integration.
- CSV and JSON export; CSV import with a preview and row-level error report.
- Exports use the same user-scoped queries as the app.

### Step 34: Accountability partner

**Gate:** exhaustive authorisation tests.

- partner\_shares(owner\_id, partner\_id, task\_id, revoked\_at).
- The partner has read-only access to explicitly shared tasks only and is notified only about shared overdue tasks.
- The owner can see what is shared; revocation takes effect immediately.
- Tests prove the partner cannot edit or see unshared tasks.

### Step 35: Search, planner and reports polish

- Add the extended search and "recommended" sort to the calendar and dashboard.
- Add estimate-accuracy reporting by category using focus-session data.
- Run the accessibility audit and a database restore drill before broad release.

## Phase 6: Future expansion (design level)

Write detailed specs only after validation, healthy metrics and passing permission gates.

### Step 36: Later capabilities

- **Goals, projects, milestones, dependencies:** goal, project, task, subtask hierarchy with rolled-up progress; task\_dependencies with cycle prevention in the service; milestone risk and blocked-work queries feed Today and Recovery.
- **Workspaces and collaboration:** backfill a personal workspace per user, add workspace\_id, replace user\_id checks with a central `can(user, action, resource)` function, roles owner/editor/viewer, assignments, comments, invitations. Do not start until the authorisation suite passes for every endpoint, search, export, file and notification.
- **Optional AI assistant:** server-side only, minimal data sent, global opt-out, suggestions shown as previews that need approval, no silent modification, no model-generated SQL or unvalidated IDs. AI must never be required for core workflows.
- **Integrations and API:** email-in task creation, webhooks, versioned /api/v1 with OpenAPI, hashed scoped revocable personal access tokens, rate limits.
- **Billing:** only after validated willingness to pay and measured hosting and email cost per user. Possible tiers: Free, Plus, Team/Business.
- **WhatsApp (deferred):** reassess only when the product is ready, covering Meta Business Platform requirements, business and phone verification, explicit consent, webhook security, templates, Kenya pricing, privacy obligations and monthly usage limits. It must not delay the initial release.
- **Obligations stage two, attachments and voice capture:** as described in Steps 27 and 30.

## Reference checklists

### New endpoints in Part 2

- GET/PUT /api/v1/settings/notifications; POST /api/v1/reminders/:id/snooze; GET|POST /a/:token
- GET /api/v1/notifications; POST /api/v1/notifications/:id/read; POST /api/v1/notifications/read-all
- GET /api/v1/today; POST /api/v1/today/defer
- GET /api/v1/tasks/overdue; POST /api/v1/tasks/overdue/move-to-tomorrow
- POST /api/v1/tasks/parse
- POST /api/v1/templates/:id/apply
- GET /api/v1/summary/cash-due
- GET /api/v1/calendar/:token.ics; import/export endpoints

### Environment variables

- **DATABASE\_URL** (web, worker): least-privilege role; TLS in production.
- **SESSION\_SECRET** (web): 32+ random bytes, rotated per Part 1 Step 1.
- **EMAIL\_PROVIDER\_API\_KEY, EMAIL\_FROM** (worker): domain with SPF, DKIM, DMARC.
- **ACTION\_TOKEN\_TTL\_HOURS** (web): default 48.

### Success measures to instrument

- Day-one activation: 50% hypothesis.
- Reminder-to-action within two hours: 40% hypothesis.
- Reminder delivery within one minute: 99% target.
- Week-four retention: 30% hypothesis.
- Recommendation acceptance, on-time completion, estimate accuracy: establish a baseline first, then improve.
- Obligations paid on time: trend upward.

These are starting hypotheses, not established results.

### Risks and mitigations

- Scope growth: ship in phases. Data loss: backups and tested migrations. Duplicate reminders: idempotent jobs. Cross-user exposure: automated authorisation tests. Email failures: monitoring and retries. Poor adoption: interviews and usability tests. AI errors: human approval. Cost: usage monitoring and limits. Offline conflicts: explicit sync rules.

### Release checklist per feature

- Flag created, default off; staff first, then a small cohort.
- Authorisation tests added and passing.
- Migration tested on fresh and upgraded databases; backup taken and restore verified.
- Metrics wired and rollback plan agreed.
- Observed usability session completed for user-visible features.

Provider prices and hosting capabilities must be re-checked before each launch step.


## Improvements.md (verbatim)

# Jipange360 Part 1: Current App Improvements

Step-by-step guide for stabilising and improving what already exists, based on the Updated Product Proposal v2.0 (8 December 2026). This is Phase 1 (Stabilisation, Week 1) plus the persistence work for existing features.

Project owner: Haningtone Omondi. Release decision: in-app and email notifications first; WhatsApp and SMS are deferred and appear nowhere in this guide. Complete Part 1 before starting Part 2 (New Features).

> File, table and function names are placeholders. The proposal says the real repository and database must be inspected first (Step 2). Adapt names, ID types and paths to what you find.

## What is in Part 1

Existing foundation: React 19, Vite 8, React Router 7, Node/Express 5, PostgreSQL, session-based authentication, controller/service/repository layers. Existing features: authentication, task CRUD, dashboard, calendar, reminder groupings, habit tracking.

- **Security and groundwork:** secrets, schema audit, migrations, config, flags, tests, CI, docs (Steps 1-6).
- **Timezone:** profile timezone as the single source of "today" (Step 7).
- **Task management improvements (proposal 8.1):** reopen and Undo, overdue edits, search, pagination, sorting, richer fields, subtasks, soft delete, activity history (Steps 8-14).
- **Persistence of existing features:** habits (8.9) and focus sessions (8.8) move to PostgreSQL (Steps 15-16).
- **Security hardening (9.4, 9.5):** cookies, CSRF, rate limits, least privilege, 10-minute session timeout kept (Step 17).

Task attachments are a later-phase item and are not covered here.

## Conventions for every step

- **Layering:** routes validate and call services; services hold business rules and permission checks; repositories hold SQL only.
- **Authorisation:** every repository query includes the acting user ID. Never fetch by ID alone. Cross-user access returns 404 (preferred) or 403.
- **Time:** store instants as timestamptz in UTC; compute "today" from the user's IANA timezone.
- **Money:** integer minor units (amount\_cents) plus a currency code (default KES). Never floats.
- **Errors:** `{ error: { code, message, requestId } }` with the correct HTTP status. Never log secrets.
- **Migrations:** versioned, forward-only, one concern each, tested on a fresh database and on a copy of the current schema.
- **API:** new endpoints under /api/v1; mount the existing /api router under both prefixes during the transition.

### Definition of done for any step

1. Migration applied on fresh and upgraded databases; backup and restore path noted.
2. Unit tests for the service; integration tests per endpoint including a cross-user test.
3. Lint and tests green in CI on every push.
4. Validation on the server (frontend validation is a convenience).
5. User-visible new behaviour behind a feature flag; docs and OpenAPI updated.
6. Reviewed by a second developer.

## Phase 1A: Security and groundwork

### Step 1: Rotate exposed secrets

**Goal:** remove real credentials that shipped in the archive (proposal 9.4 items 1-3).

1. Treat every value in server/.env as compromised.
2. Rotate the PostgreSQL password and create a new SESSION\_SECRET (32+ random bytes). Rotating the session secret signs everyone out, so schedule it and tell users.
3. `git rm --cached server/.env`, add it to .gitignore, and commit an .env.example with keys only.
4. Check history with `git log --all -- server/.env`. If it was committed, purge with git filter-repo, force-push, and have collaborators re-clone.
5. Add a secret scanner (gitleaks) to CI in Step 5.

**Done when:** no secrets in the working tree or Git history; the app runs from environment variables only.

### Step 2: Audit the real schema and set up migrations

**Depends on:** Step 1. **Goal:** know the actual database before changing it.

1. Dump the schema: `pg_dump --schema-only -f schema_current.sql` and compare it with the proposal's entity list (section 9.3).
2. Record the ID type (serial or uuid) of users and tasks; every new foreign key must match.
3. Install a migration tool (node-pg-migrate shown; Knex or Prisma Migrate also work) and create a baseline migration reproducing the current schema.
4. List existing NULL or invalid values that new constraints would reject.
5. Confirm the real hosting setup supports PostgreSQL and a separate background worker (needed in Part 2).

```
npm i -D node-pg-migrate
"migrate": "node-pg-migrate -m server/migrations up",
"migrate:down": "node-pg-migrate -m server/migrations down"
```

**Done when:** a fresh install and an upgrade from a production-like copy reach the same schema.

### Step 3: Config, feature flags and request IDs

**Depends on:** Step 2. **Goal:** shared plumbing for every later step.

- **Config:** one module reads and validates env vars at boot (zod or envalid); the app refuses to start if required values are missing.
- **Flags:** a feature\_flags table (flag, enabled\_for\_all, user\_ids), evaluated per user.
- **Request IDs:** middleware generates a UUID per request, returns it in X-Request-Id and includes it in logs and error bodies.

```js
export async function isEnabled(flag, userId) {
  const { rows } = await db.query(
    'SELECT 1 FROM feature_flags WHERE flag=$1 AND (enabled_for_all OR $2 = ANY(user_ids))',
    [flag, userId]);
  return rows.length > 0;
}
export const requestId = (req, res, next) => {
  req.id = crypto.randomUUID(); res.setHeader('X-Request-Id', req.id); next();
};
```

**Done when:** the app fails fast on missing config and every response carries X-Request-Id.

### Step 4: Authorisation test harness

**Depends on:** Step 2. **Goal:** prove User A can never touch User B's data (the proposal's critical requirement).

1. Use Vitest or Jest with supertest and a dedicated test database reset between suites.
2. Helpers: `createUser()`, `loginAs(user)` (agent with session cookie), `createTask(user)`.
3. A table-driven suite listing every existing endpoint; each case acts as the wrong user and expects 404 or 403, then checks the record is unchanged.
4. Test sessions too: user A cannot list or revoke user B's sessions, and an expired session returns 401.
5. Make it a template: every later resource adds its own rows.

```js
const cases = [
  ['GET', t => `/api/tasks/${t.id}`],
  ['PUT', t => `/api/tasks/${t.id}`, { title: 'hijack' }],
  ['DELETE', t => `/api/tasks/${t.id}`],
  ['POST', t => `/api/tasks/${t.id}/complete`],
];
describe.each(cases)('cross-user %s', (method, url, body) => {
  it('is denied for another user', async () => {
    const [a, b] = [await makeUser(), await makeUser()];
    const task = await createTask(a);
    const res = await (await loginAs(b))[method.toLowerCase()](url(task)).send(body);
    expect([403, 404]).toContain(res.status);
    expect(await getTaskRaw(task.id)).toMatchObject({ title: task.title });
  });
});
```

**Done when:** the suite covers every current endpoint including sessions and profile, and deliberately breaking an ownership check makes it fail.

### Step 5: Continuous integration

**Depends on:** Step 4. **Goal:** every push is linted and tested (proposal 9.6).

```yaml
# .github/workflows/ci.yml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16
        env: { POSTGRES_PASSWORD: test, POSTGRES_DB: jipange_test }
        ports: ['5432:5432']
        options: --health-cmd "pg_isready" --health-interval 5s --health-retries 10
    env: { DATABASE_URL: postgres://postgres:test@localhost:5432/jipange_test }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npm run lint
      - run: npm run migrate
      - run: npm test
      - uses: gitleaks/gitleaks-action@v2
```

**Done when:** a failing test or lint blocks merge (enable branch protection) and migrations run from scratch on every build.

### Step 6: Repository documentation fix

**Goal:** documentation matches reality.

- Commit the SECURITY-REVIEW.md referenced in the release notes (summarising auth, sessions, authorisation, secrets) or remove the reference.
- Add README sections: setup, env vars, running tests, running migrations, architecture layers.

## Phase 1B: Timezone and task improvements

### Step 7: Profile timezone as the single source of "today"

**Depends on:** Step 2. **Goal:** changing the device timezone must not change a user's "today" (proposal 8.12 requirement 4, needed by everything later).

```sql
ALTER TABLE users
  ADD COLUMN timezone text NOT NULL DEFAULT 'Africa/Nairobi',
  ADD COLUMN work_days smallint[] NOT NULL DEFAULT '{1,2,3,4,5}',
  ADD COLUMN work_start time NOT NULL DEFAULT '08:00',
  ADD COLUMN work_end time NOT NULL DEFAULT '17:00';
```

1. Validate the timezone against `Intl.supportedValuesOf('timeZone')` on the server.
2. Create one date utility module (date-fns-tz or Luxon): `todayFor(user)`, `startOfDayUtc(user, date)`, `isOverdue(task, user)`. Replace every `new Date()` / `toISOString().slice(0,10)` in services and queries.
3. Settings page lets the user view and change the timezone; the browser zone is only a suggestion on first login.

**Done when:** with the profile at Africa/Nairobi, changing the browser timezone does not alter Today, Overdue or dashboard counts; tests cover midnight and a DST zone.

### Step 8: Reopen completed tasks with Undo

**Depends on:** Step 4. **Goal:** a mistaken completion is reversible (8.1 items 1-2).

**API:** `POST /api/v1/tasks/:id/reopen` returns 200 `{ task }`; 404 if not owner or not found; 409 if the task is not completed.

```js
export async function reopen(userId, id) {
  const { rows } = await db.query(
    `UPDATE tasks SET status='pending', completed_at=NULL, updated_at=now()
     WHERE id=$1 AND user_id=$2 AND status='completed' RETURNING *`, [id, userId]);
  return rows[0] || null;
}
export async function reopenTask(userId, id) {
  const t = await repo.reopen(userId, id);
  if (!t) { const e = await repo.findOwned(userId, id);
    throw e ? new Conflict('Task is not completed') : new NotFound(); }
  return t;   // Part 2 adds reminder regeneration here
}
```

- Frontend: after completing, show a "Task completed - Undo" toast for exactly 10 seconds; Undo calls reopen and restores the row in place.
- Add a Reopen action on completed tasks so it remains available afterwards.
- Use optimistic updates and roll back with an error toast on failure.

**Done when:** complete then Undo within 10 s restores status and clears completed\_at; reopening a pending task returns 409; cross-user reopen returns 404 (added to the Step 4 suite).

### Step 9: Allow edits on overdue tasks

**Depends on:** Steps 4, 7. **Goal:** date validation applies only when the date changes (8.1 item 3).

1. Find the validator that rejects past due dates (often shared by create and update).
2. On create keep the not-in-the-past rule. On update apply it only if the incoming due\_date differs from the stored value.
3. Compare dates in the user's timezone, not server time.

```js
const existing = await repo.findOwned(userId, id);
if (!existing) throw new NotFound();
const dateChanged = 'due_date' in input && !sameDay(input.due_date, existing.due_date, user.timezone);
if (dateChanged && isPast(input.due_date, user.timezone)) {
  throw new ValidationError({ due_date: 'Due date cannot be in the past' });
}
return repo.update(userId, id, pick(input, EDITABLE_FIELDS));
```

**Done when:** title, priority and notes of an overdue task can be edited without touching due\_date; moving it to another past date is rejected; moving it to the future succeeds; create with a past date still fails.

### Step 10: Search title and description

**Depends on:** Step 4. **Goal:** find work by context (8.1 item 13).

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX tasks_title_trgm ON tasks USING gin (title gin_trgm_ops);
CREATE INDEX tasks_desc_trgm ON tasks USING gin (description gin_trgm_ops);
```

```js
const like = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
// WHERE user_id = $1 AND (title ILIKE $2 OR description ILIKE $2)
```

- Escape %, \_ and backslash so they match literally.
- When notes and tags arrive (Step 12), extend the search or switch to a generated tsvector column with a GIN index.

**Done when:** a word only in the description finds the task; special characters match literally; search never returns another user's rows.

### Step 11: Pagination and sorting

**Depends on:** Step 10. **Goal:** task lists stay fast with 1,000+ tasks (8.1 items 14-15).

- Keyset (cursor) pagination, not OFFSET.
- Sorts: due\_date, priority, created\_at (the recommended order arrives with the planner in Part 2). Always add id as the final tiebreaker.
- Default limit 50, maximum 100; the response carries `nextCursor` (opaque base64 of the last row's sort keys) or null.
- Composite indexes matching the sorts, e.g. (user\_id, status, due\_date, id).

```
GET /api/v1/tasks?limit=50&cursor=...&sort=due_date&dir=asc&status=pending&q=rent
-> { items: [...], nextCursor: "eyJk..." | null }
```

```sql
SELECT * FROM tasks
 WHERE user_id=$1 AND status=$2 AND (due_date, id) > ($3, $4)
 ORDER BY due_date ASC NULLS LAST, id ASC
 LIMIT $5 + 1;   -- one extra row tells you whether a next page exists
```

- Frontend: infinite scroll or Load more; keep filter and sort in the URL.
- Calendar and dashboard queries request only the visible date range.

**Done when:** with 1,000+ seeded tasks the first page returns in under 200 ms locally (EXPLAIN shows index use); there are no duplicates or gaps when tasks share a due date.

### Step 12: Richer task fields

**Depends on:** Steps 7, 11. **Goal:** due time, estimate, amount, category, notes and tags (8.1 items 4-9).

```sql
ALTER TABLE tasks
  ADD COLUMN due_at timestamptz,                -- null = date-only task
  ADD COLUMN estimate_minutes int CHECK (estimate_minutes > 0),
  ADD COLUMN amount_cents bigint CHECK (amount_cents >= 0),
  ADD COLUMN currency text NOT NULL DEFAULT 'KES',
  ADD COLUMN category text,
  ADD COLUMN notes text;
CREATE TABLE task_tags (
  task_id uuid REFERENCES tasks(id) ON DELETE CASCADE,
  tag text NOT NULL, PRIMARY KEY (task_id, tag));
```

1. Validate all new fields on the server; amounts are non-negative integers; format money in the UI only.
2. Existing date-only tasks keep their date; only tasks given a time get due\_at.
3. Tags are owned through the parent task's user\_id; check ownership in every tag query.
4. Extend search to notes and tags (Step 10).
5. Update the task form: optional time, estimate, amount, category, notes, tag chips. Keep creation fast with sensible defaults.

**Done when:** every field round-trips through create, edit and list; invalid values are rejected by the server; cross-user tests exist for tags.

### Step 13: Subtasks and checklists

**Depends on:** Step 12. **Goal:** break work into checklist items (8.1 item 10).

```sql
CREATE TABLE subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title text NOT NULL, done_at timestamptz, position int NOT NULL DEFAULT 0);
```

- Endpoints: add, edit, tick, reorder and delete subtasks under /api/v1/tasks/:id/subtasks, always checking the parent task's owner.
- Add done/total counts to task list responses.

**Done when:** cross-user tests pass for subtasks; deleting a parent removes or hides children consistently.

### Step 14: Soft delete and activity history

**Depends on:** Step 13. **Goal:** nothing disappears silently (8.1 items 11-12; 8.3 "avoid silently deleting").

```sql
ALTER TABLE tasks ADD COLUMN deleted_at timestamptz;
CREATE TABLE task_activity (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL, from_json jsonb, to_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now());
```

1. Deleting a task sets deleted\_at; every query filters `deleted_at IS NULL`. A purge job (added with the worker in Part 2) hard-deletes after 30 days.
2. Record activity for create, edit, complete, reopen, reschedule and delete. Keep from/to values so changes can be reviewed or undone.
3. Provide a Restore action for soft-deleted tasks.

**Done when:** deleted tasks vanish from lists but can be restored; history shows who changed what and when; cross-user tests cover activity and restore.

## Phase 1C: Existing features moved to the server

### Step 15: Server-side habits

**Depends on:** Steps 4, 7. **Goal:** habit data survives device changes and cleared storage (8.9).

```sql
CREATE TABLE habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  frequency text NOT NULL CHECK (frequency IN ('daily','weekly','custom')),
  target_per_period smallint NOT NULL DEFAULT 1, days_of_week smallint[],
  archived_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE habit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id uuid NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date date NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (habit_id, log_date));   -- one check-in per habit per local day
```

- Endpoints: GET/POST /api/v1/habits; PATCH/DELETE (archive) /api/v1/habits/:id; PUT/DELETE /api/v1/habits/:id/logs/:date.
- log\_date is the user's local date (Step 7). Compute streaks and weekly/monthly summaries in a service; do not store them.
- Document missed-day behaviour: a skipped day breaks a daily streak; an optional freeze day is a later setting.
- "Allow a habit to generate a daily task" depends on recurring tasks, so it is added in Part 2.
- **One-time migration:** on first load after release the frontend posts existing localStorage habits and check-ins to POST /api/v1/habits/import (idempotent on habit name + log\_date) and marks migration done. Keep the localStorage data for one release as a fallback.

**Done when:** habits appear on a second device; clearing browser storage loses nothing; importing twice creates no duplicates; cross-user tests pass.

### Step 16: Server-side focus sessions

**Depends on:** Steps 4, 7. **Goal:** focus history persists and links to tasks (8.8).

```sql
CREATE TABLE focus_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id uuid REFERENCES tasks(id) ON DELETE SET NULL,
  planned_minutes int, started_at timestamptz NOT NULL,
  ended_at timestamptz, paused_seconds int NOT NULL DEFAULT 0,
  state text NOT NULL CHECK (state IN ('running','paused','finished','abandoned')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX one_running_session ON focus_sessions(user_id)
  WHERE state IN ('running','paused');
```

- Endpoints: POST /api/v1/focus (start); POST /api/v1/focus/:id/pause, /resume, /finish, /abandon; GET /api/v1/focus?from&to.
- The partial unique index allows only one active session per user, even with two tabs.
- The server computes elapsed time from timestamps; the client only displays it. Actual time recorded here feeds the estimate-versus-actual comparison in Part 2.
- Import existing localStorage history once, as in Step 15.

**Done when:** a session started on one device can be finished on another; starting a second while one is active returns 409; cross-user tests pass.

## Phase 1D: Security hardening

### Step 17: Session and platform security

**Depends on:** Step 4. **Goal:** the proposal's remaining security items (9.4 and 9.5).

1. **Keep the session policy:** 10-minute inactivity timeout, one-minute warning, extend and sign-out. No Remember Me in this phase. Add or keep tests for expiry returning 401.
2. **Cookies:** HTTP-only, secure in production, appropriate SameSite; configure proxy trust correctly.
3. **CSRF and origin:** apply CSRF or trusted-origin checks to all state-changing requests.
4. **Rate limits:** login, registration, password change and other sensitive endpoints.
5. **Database:** least-privilege credentials for the app and TLS in production.
6. **Audit:** record important actions (login, password change, deletion) in an audit log.
7. **Data policy:** write down retention and deletion rules and avoid collecting personal data you do not need.
8. **Backups:** enable automated backups and run one restore drill before high-impact migrations.

**Done when:** the session-expiry, CSRF and rate-limit tests pass in CI; a restore drill has been completed once.

## Part 1 completion checklist

- Secrets rotated and purged; schema audited; migrations, flags, request IDs, CI and docs in place (Steps 1-6).
- "Today" depends only on the profile timezone (Step 7).
- Reopen with Undo, overdue edits, search, pagination, richer fields, subtasks, soft delete and activity history work (Steps 8-14).
- Habits and focus sessions are stored server-side with one-time import (Steps 15-16).
- Session, cookie, CSRF, rate-limit and backup safeguards verified (Step 17).
- The authorisation suite covers every endpoint above, including new ones.

Next: Part 2, New Features, starting with the background worker and in-app/email reminders.

Hosting, email provider and budget decisions from the proposal (section 13) should be settled before Part 2 begins.
