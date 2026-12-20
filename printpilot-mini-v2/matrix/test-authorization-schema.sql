-- Isolated Matrix broker candidate. Apply only to the 2.1 test database after
-- validating its marker; not part of Worker bootstrap or production migrations.
-- Provisioning/SSO service is the only future writer, never the chat client.
CREATE TABLE test_matrix_identities (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email) ON DELETE RESTRICT,
 matrix_user_id TEXT NOT NULL UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 revocation_state TEXT NOT NULL DEFAULT 'active' CHECK(revocation_state IN ('active','pending','revoked'))
);
CREATE TABLE test_matrix_device_bindings (
 binding_id TEXT PRIMARY KEY,
 email TEXT NOT NULL COLLATE NOCASE REFERENCES test_matrix_identities(email) ON DELETE CASCADE,
 matrix_device_id TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 expires_at INTEGER NOT NULL CHECK(expires_at>0),
 store_ready INTEGER NOT NULL DEFAULT 0 CHECK(store_ready IN (0,1)),
 UNIQUE(email,matrix_device_id)
);

-- One-time server-issued SSO state. No login tokens or passwords are persisted.
CREATE TABLE test_matrix_login_attempts (
 state_id TEXT PRIMARY KEY,
 binding_id TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL COLLATE NOCASE REFERENCES test_matrix_identities(email) ON DELETE CASCADE,
 matrix_user_id TEXT NOT NULL,
 matrix_device_id TEXT NOT NULL,
 new_binding INTEGER NOT NULL CHECK(new_binding IN (0,1)),
 claimed INTEGER NOT NULL DEFAULT 0 CHECK(claimed IN (0,1)),
 expires_at INTEGER NOT NULL CHECK(expires_at>0)
);
