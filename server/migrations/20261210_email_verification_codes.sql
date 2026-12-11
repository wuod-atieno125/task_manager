CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE email_verification_tokens
  ADD COLUMN IF NOT EXISTS token_salt text,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS email_verification_tokens_user
  ON email_verification_tokens(user_id, expires_at DESC)
  WHERE used_at IS NULL;
