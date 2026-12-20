-- Isolated Matrix broker candidate. Apply only to the 2.1 test database after
-- validating its marker; not part of Worker bootstrap or production migrations.
-- Provisioning/SSO service is the only future writer, never the chat client.
CREATE TABLE test_matrix_identities (
 email TEXT PRIMARY KEY COLLATE NOCASE REFERENCES users(email) ON DELETE RESTRICT,
 matrix_user_id TEXT NOT NULL UNIQUE,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 revocation_state TEXT NOT NULL DEFAULT 'active' CHECK(revocation_state IN ('active','pending','revoked','provisioning')),
 sso_provider TEXT,
 sso_subject TEXT,
 UNIQUE(sso_provider,sso_subject),
 CHECK((sso_provider IS NULL)=(sso_subject IS NULL))
);
CREATE TABLE test_matrix_device_bindings (
 binding_id TEXT PRIMARY KEY,
 email TEXT NOT NULL COLLATE NOCASE REFERENCES test_matrix_identities(email) ON DELETE CASCADE,
 matrix_device_id TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 expires_at INTEGER NOT NULL CHECK(expires_at>0),
 store_ready INTEGER NOT NULL DEFAULT 0 CHECK(store_ready IN (0,1)),
 revoke_pending INTEGER NOT NULL DEFAULT 0 CHECK(revoke_pending IN (0,1)),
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

-- Only mapped, managed SSO accounts get durable synchronous revocation
-- intents; disabling and immediately re-enabling a grant cannot erase one.
CREATE VIEW test_matrix_permitted_users AS
 SELECT u.email,u.initials FROM users u
 JOIN test_module_config c ON c.id=1 AND c.messenger=1
 JOIN printpilot_test_environment e ON e.id=1 AND e.marker='printpilot-mini-v21-test-only-20261219'
 LEFT JOIN test_user_module_grants g ON g.email=u.email
 WHERE u.active=1 AND u.role IN ('admin','user')
 AND ((u.role='admin' AND EXISTS(SELECT 1 FROM test_superadmins s WHERE s.email=u.email)) OR g.messenger=1);
CREATE TABLE test_matrix_lifecycle_lock(id INTEGER PRIMARY KEY CHECK(id=1),owner TEXT NOT NULL);
CREATE TRIGGER test_matrix_users_update AFTER UPDATE ON users BEGIN
 UPDATE test_matrix_identities SET enabled=0,revocation_state='pending'
 WHERE sso_provider IS NOT NULL AND revocation_state IN ('active','provisioning')
 AND NOT EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=test_matrix_identities.email);
 END;
CREATE TRIGGER test_matrix_test_user_module_grants_update AFTER UPDATE ON test_user_module_grants BEGIN
 UPDATE test_matrix_identities SET enabled=0,revocation_state='pending'
 WHERE sso_provider IS NOT NULL AND revocation_state IN ('active','provisioning')
 AND NOT EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=test_matrix_identities.email);
 END;
CREATE TRIGGER test_matrix_test_user_module_grants_delete AFTER DELETE ON test_user_module_grants BEGIN
 UPDATE test_matrix_identities SET enabled=0,revocation_state='pending'
 WHERE sso_provider IS NOT NULL AND revocation_state IN ('active','provisioning')
 AND NOT EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=test_matrix_identities.email);
 END;
CREATE TRIGGER test_matrix_test_module_config_update AFTER UPDATE ON test_module_config BEGIN
 UPDATE test_matrix_identities SET enabled=0,revocation_state='pending'
 WHERE sso_provider IS NOT NULL AND revocation_state IN ('active','provisioning')
 AND NOT EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=test_matrix_identities.email);
 END;
CREATE TRIGGER test_matrix_test_superadmins_delete AFTER DELETE ON test_superadmins BEGIN
 UPDATE test_matrix_identities SET enabled=0,revocation_state='pending'
 WHERE sso_provider IS NOT NULL AND revocation_state IN ('active','provisioning')
 AND NOT EXISTS(SELECT 1 FROM test_matrix_permitted_users p WHERE p.email=test_matrix_identities.email);
 END;
-- Durable lifecycle audit, no SSO subject, token or key stored in audit entries.
CREATE TRIGGER test_matrix_audit_identity_create AFTER INSERT ON test_matrix_identities
WHEN NEW.sso_provider IS NOT NULL BEGIN
 INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,after_json)
 VALUES(lower(hex(randomblob(16))),'matrix-system','matrix-account-created','matrix-admin',NEW.email,json_object('status',NEW.revocation_state));
END;
CREATE TRIGGER test_matrix_audit_identity_state AFTER UPDATE OF revocation_state ON test_matrix_identities
WHEN OLD.revocation_state<>NEW.revocation_state AND NEW.sso_provider IS NOT NULL BEGIN
 INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json)
 VALUES(lower(hex(randomblob(16))),'matrix-system','matrix-account-state','matrix-admin',NEW.email,json_object('status',OLD.revocation_state),json_object('status',NEW.revocation_state));
END;
CREATE TRIGGER test_matrix_audit_device_state AFTER UPDATE OF enabled,revoke_pending ON test_matrix_device_bindings
WHEN OLD.enabled<>NEW.enabled OR OLD.revoke_pending<>NEW.revoke_pending BEGIN
 INSERT INTO audit_log(event_id,actor,action,entity_type,entity_id,before_json,after_json)
 VALUES(lower(hex(randomblob(16))),'matrix-system','matrix-device-state','matrix-admin',NEW.email,json_object('deviceId',NEW.matrix_device_id,'enabled',OLD.enabled,'pending',OLD.revoke_pending),json_object('deviceId',NEW.matrix_device_id,'enabled',NEW.enabled,'pending',NEW.revoke_pending));
END;
