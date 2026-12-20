CREATE TABLE IF NOT EXISTS test_tools_files (
 id TEXT PRIMARY KEY,
 sha256 TEXT NOT NULL CHECK(length(sha256)=64),
 content_base64 TEXT NOT NULL CHECK(length(content_base64)<=131072),
 updated_by TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
