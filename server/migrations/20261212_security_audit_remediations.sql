ALTER TABLE users
  ADD COLUMN IF NOT EXISTS pending_email text;

CREATE UNIQUE INDEX IF NOT EXISTS users_effective_email_lower_idx
  ON users (lower(COALESCE(pending_email, email)));

ALTER TABLE reminders
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz,
  ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;

ALTER TABLE reminders
  DROP CONSTRAINT IF EXISTS reminders_status_check;

ALTER TABLE reminders
  ADD CONSTRAINT reminders_status_check
  CHECK (status IN ('scheduled', 'processing', 'sent', 'snoozed', 'cancelled', 'failed'));

ALTER TABLE notification_deliveries
  ADD COLUMN IF NOT EXISTS processing_started_at timestamptz;

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS reminder_id integer REFERENCES reminders(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX IF NOT EXISTS notifications_reminder_unique
  ON notifications(reminder_id)
  WHERE reminder_id IS NOT NULL;
