-- Isolated Matrix broker candidate. Apply only to the 2.1 test database after
-- validating its marker; not part of Worker bootstrap or production migrations.
-- Provisioning/SSO service is the only future writer, never the chat client.
CREATE TABLE test_matrix_identities (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email) ON DELETE CASCADE,
 matrix_user_id TEXT NOT NULL UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1))
);
CREATE TABLE test_matrix_device_bindings (
 binding_id TEXT PRIMARY KEY,
 email TEXT NOT NULL COLLATE NOCASE REFERENCES test_matrix_identities(email) ON DELETE CASCADE,
 matrix_device_id TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 expires_at INTEGER NOT NULL CHECK(expires_at>0),
 UNIQUE(email,matrix_device_id)
);
