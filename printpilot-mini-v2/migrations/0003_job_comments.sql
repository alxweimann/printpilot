-- PrintPilot Mini 2.1: append-only conversation for individual jobs.
-- Apply only to the new isolated 2.1 D1 database, never to the active 2.0 database.
CREATE TABLE IF NOT EXISTS job_comments (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  actor_initials TEXT NOT NULL,
  message TEXT NOT NULL CHECK(length(message) BETWEEN 1 AND 1500),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(job_id) REFERENCES jobs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_job_comments_job_created
  ON job_comments(job_id,created_at,id);
