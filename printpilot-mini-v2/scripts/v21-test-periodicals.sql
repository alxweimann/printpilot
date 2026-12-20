-- Dedicated 2.1 test database only. Never apply to production.
CREATE TABLE IF NOT EXISTS test_periodicals (
 id TEXT PRIMARY KEY,
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 changed_by TEXT NOT NULL,
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
