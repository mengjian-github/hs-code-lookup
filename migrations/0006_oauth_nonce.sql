-- Google sign-in: per-attempt OIDC nonce.
-- Additive only: the Worker built through 0005 keeps working unchanged.
--
-- Each start creates a random nonce, sends it in the authorization request and
-- stores its hash beside the state; the callback verifies the nonce in the ID
-- token against that hash (owner-accounts.md: verify Google token, issuer,
-- audience, expiry, nonce and CSRF server-side). NULL keeps pre-0006 rows
-- valid, and the callback treats a NULL hash as "issued before the nonce was
-- stored" rather than failing an attempt already in flight.
ALTER TABLE oauth_states ADD COLUMN nonce_hash TEXT;
