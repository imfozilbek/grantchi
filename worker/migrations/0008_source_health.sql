-- One row per collector source: when it last worked and why it fails, for the moderators' "Manbalar" tab.
CREATE TABLE source_health (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  last_ok_at TEXT,
  last_items INTEGER,
  last_error TEXT,
  last_error_at TEXT,
  failures INTEGER NOT NULL DEFAULT 0, -- failed runs in a row
  checked_at TEXT NOT NULL
);
-- Admin list: ORDER BY failures DESC, source_id
CREATE INDEX source_health_failures ON source_health (failures DESC, source_id);
