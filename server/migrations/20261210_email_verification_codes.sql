ALTER TABLE email_verification_tokens
  ADD COLUMN IF NOT EXISTS token_salt text,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0;
