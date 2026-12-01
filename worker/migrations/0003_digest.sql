-- Weekly digest: the Monday (YYYY-MM-DD) of the last digest sent to the user.
ALTER TABLE users ADD COLUMN digest_week TEXT;
-- Digest queue: WHERE bot_started = 1 AND (digest_week IS NULL OR digest_week < ?) ORDER BY id
CREATE INDEX users_digest ON users (bot_started, digest_week, id);
