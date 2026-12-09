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
