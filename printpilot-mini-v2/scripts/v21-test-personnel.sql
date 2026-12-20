-- Dedicated protected 2.1 test database only. Never apply to production.
CREATE TABLE IF NOT EXISTS test_personnel (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email),
 payload TEXT NOT NULL CHECK(json_valid(payload)),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
