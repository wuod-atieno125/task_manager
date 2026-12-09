CREATE TABLE IF NOT EXISTS worker_heartbeats (
  name text PRIMARY KEY,
  heartbeat_at timestamptz NOT NULL DEFAULT now()
);

