-- Moderation tab of approved cards with a dead link: WHERE status = 'approved' AND link_status = 'broken' ORDER BY id DESC
CREATE INDEX opportunities_status_link ON opportunities (status, link_status, id DESC);
