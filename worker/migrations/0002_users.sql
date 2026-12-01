-- When a card was approved: free users see new opportunities 7 days later.
ALTER TABLE opportunities ADD COLUMN approved_at TEXT;
UPDATE opportunities SET approved_at = reviewed_at WHERE status = 'approved';
-- Catalog snapshot: WHERE status = 'approved' ORDER BY approved_at DESC, id DESC
CREATE INDEX opportunities_status_approved ON opportunities (status, approved_at DESC, id DESC);

-- Telegram users. id is the Telegram user id.
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL DEFAULT '',
  username TEXT,
  level TEXT,
  countries TEXT NOT NULL DEFAULT '[]',
  fields TEXT NOT NULL DEFAULT '[]',
  premium_until TEXT,
  bot_started INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Saved opportunities and the application tracker.
CREATE TABLE saved (
  user_id INTEGER NOT NULL,
  opportunity_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'saved' CHECK (status IN ('saved', 'preparing', 'submitted', 'result')),
  docs_done TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, opportunity_id)
);
-- A user's list: WHERE user_id = ? ORDER BY updated_at DESC
CREATE INDEX saved_user_updated ON saved (user_id, updated_at DESC);

-- Deadline reminders, sent by the cron in batches of 40.
CREATE TABLE reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  opportunity_id INTEGER NOT NULL,
  days_before INTEGER NOT NULL,
  send_at TEXT NOT NULL,
  sent_at TEXT,
  UNIQUE (user_id, opportunity_id, days_before)
);
-- Due queue: WHERE sent_at IS NULL AND send_at <= ? ORDER BY send_at
CREATE INDEX reminders_due ON reminders (sent_at, send_at);
-- Removing a user's reminders for one opportunity: covered by the UNIQUE index (user_id, opportunity_id, ...).
