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
