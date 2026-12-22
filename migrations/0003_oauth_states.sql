-- Google sign-in attempts (GET /api/auth/google/start).
-- Additive only: the Worker built on 0001/0002 keeps working unchanged.
--
-- One row per Google start: the state is the primary key, so a second start
-- never overwrites the first attempt. Each attempt is bound to the browser's
-- durable proof cookie (hashed at rest) and expires within 600 seconds; the
-- callback consumes it with one atomic UPDATE before the token exchange.
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  proof_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  consumed INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states (expires_at);
