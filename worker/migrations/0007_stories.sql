-- Success stories sent by users, shown in the app after moderation.
CREATE TABLE stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  author TEXT NOT NULL,
  program TEXT NOT NULL,
  year INTEGER NOT NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'rejected')),
  created_at TEXT NOT NULL,
  reviewed_at TEXT,
  reviewed_by TEXT
);
-- Public list and moderation queue: WHERE status = ? ORDER BY id DESC
CREATE INDEX stories_status_id ON stories (status, id DESC);
-- One waiting story per user: WHERE user_id = ? AND status = 'draft'
CREATE INDEX stories_user_status ON stories (user_id, status);
