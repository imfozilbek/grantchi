-- Weekly check of approved cards' official links (run from GitHub Actions).
ALTER TABLE opportunities ADD COLUMN link_status TEXT; -- 'ok' | 'broken' | 'unknown'
ALTER TABLE opportunities ADD COLUMN link_checked_at TEXT;
-- Paging approved cards for the checker: WHERE status = 'approved' AND id > ? ORDER BY id
CREATE INDEX opportunities_status_id ON opportunities (status, id);
