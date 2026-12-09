CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  email_enabled boolean NOT NULL DEFAULT true,
  in_app_enabled boolean NOT NULL DEFAULT true,
  quiet_start time NOT NULL DEFAULT '22:00',
  quiet_end time NOT NULL DEFAULT '06:00',
  digest_enabled boolean NOT NULL DEFAULT false,
  digest_time time NOT NULL DEFAULT '07:00',
  default_offsets integer[] NOT NULL DEFAULT '{0,60}'
);

CREATE TABLE IF NOT EXISTS reminders (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  task_id integer NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  remind_at timestamptz NOT NULL,
  offset_minutes integer NOT NULL,
  channel text NOT NULL CHECK (channel IN ('in_app','email')),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','sent','snoozed','cancelled','failed')),
  idempotency_key text NOT NULL UNIQUE,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reminders_due
  ON reminders(remind_at) WHERE status='scheduled';

CREATE TABLE IF NOT EXISTS notification_deliveries (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  reminder_id integer NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel text NOT NULL,
  provider_message_id text,
  status text NOT NULL DEFAULT 'queued',
  attempt_count integer NOT NULL DEFAULT 0,
  sent_at timestamptz,
  last_error text
);

CREATE UNIQUE INDEX IF NOT EXISTS one_delivery_per_reminder_channel
  ON notification_deliveries(reminder_id,channel);

CREATE TABLE IF NOT EXISTS notifications (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type text NOT NULL,
  task_id integer REFERENCES tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE TABLE IF NOT EXISTS email_action_tokens (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reminder_id integer NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('complete','snooze15','snooze60','snooze_tomorrow','open')),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);

CREATE TABLE IF NOT EXISTS recurring_rules (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  template jsonb NOT NULL,
  rrule text NOT NULL,
  start_date date NOT NULL,
  end_date date,
  last_generated_until date,
  paused boolean NOT NULL DEFAULT false
);

ALTER TABLE tasks
  ADD COLUMN IF NOT EXISTS rule_id integer REFERENCES recurring_rules(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS occurrence_date date,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS one_task_occurrence
  ON tasks(rule_id, occurrence_date) WHERE rule_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS worker_heartbeats (
  name text PRIMARY KEY,
  heartbeat_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS one_delivery_per_reminder_channel
  ON notification_deliveries(reminder_id,channel);
