CREATE TABLE IF NOT EXISTS password_recovery_tokens (
  id bigserial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  token_salt text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_recovery_tokens_user_expiry
  ON password_recovery_tokens(user_id, expires_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS password_recovery_tokens_one_unused_per_user
  ON password_recovery_tokens(user_id)
  WHERE used_at IS NULL;
