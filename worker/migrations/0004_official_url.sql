-- Normalised official link of the opportunity, to merge the same programme found in several sources.
ALTER TABLE opportunities ADD COLUMN official_key TEXT;
-- Duplicate check on ingest: WHERE official_key IN (...)
CREATE INDEX opportunities_official_key ON opportunities (official_key);
