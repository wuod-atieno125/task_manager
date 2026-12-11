CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS work_days smallint[] NOT NULL DEFAULT '{1,2,3,4,5}',
  ADD COLUMN IF NOT EXISTS work_start time NOT NULL DEFAULT '08:00',
  ADD COLUMN IF NOT EXISTS work_end time NOT NULL DEFAULT '17:00';

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS due_at timestamptz,
  ADD COLUMN IF NOT EXISTS estimate_minutes integer,
  ADD COLUMN IF NOT EXISTS amount_cents bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'KES',
  ADD COLUMN IF NOT EXISTS category text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_estimate_minutes_positive'
  ) THEN
    ALTER TABLE tasks ADD CONSTRAINT tasks_estimate_minutes_positive
      CHECK (estimate_minutes IS NULL OR estimate_minutes > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_amount_cents_nonnegative'
  ) THEN
    ALTER TABLE tasks ADD CONSTRAINT tasks_amount_cents_nonnegative
      CHECK (amount_cents >= 0);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS task_tags (
  task_id integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag text NOT NULL,
  PRIMARY KEY (task_id, tag)
);

CREATE TABLE IF NOT EXISTS subtasks (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  done_at timestamptz,
  position integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS task_activity (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL,
  from_json jsonb,
  to_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feature_flags (
  flag text PRIMARY KEY,
  enabled_for_all boolean NOT NULL DEFAULT false,
  user_ids integer[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS habits (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  frequency text NOT NULL DEFAULT 'daily'
    CHECK (frequency IN ('daily','weekly','custom')),
  target_per_period smallint NOT NULL DEFAULT 1,
  days_of_week smallint[],
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS habit_logs (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  habit_id integer NOT NULL REFERENCES habits(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (habit_id, log_date)
);

CREATE TABLE IF NOT EXISTS focus_sessions (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  task_id integer REFERENCES tasks(id) ON DELETE SET NULL,
  planned_minutes integer,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  paused_seconds integer NOT NULL DEFAULT 0,
  state text NOT NULL CHECK (state IN ('running','paused','finished','abandoned')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_running_focus_session
  ON focus_sessions(user_id) WHERE state IN ('running','paused');

CREATE INDEX IF NOT EXISTS idx_tasks_user_status_due
  ON tasks (user_id, status, due_date, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_user_created
  ON tasks (user_id, created_at DESC, id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_tasks_title_trgm
  ON tasks USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_tasks_desc_trgm
  ON tasks USING gin (description gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_habits_user_archived
  ON habits (user_id, archived_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  resource_type text,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_task_activity_task
  ON task_activity(task_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_user
  ON audit_log(user_id, created_at DESC);
