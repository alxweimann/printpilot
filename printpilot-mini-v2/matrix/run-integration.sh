#!/usr/bin/env bash
# Launch only a disposable loopback Synapse, never an actual hosted instance.
set -euo pipefail
cd "$(dirname "$0")"
PYTHON="${PP_MATRIX_PYTHON:-python3}"
TEMP="$(mktemp -d)"
PID=""
cleanup(){ if [[ -n "$PID" ]]; then kill "$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; fi; rm -rf "$TEMP"; }
trap cleanup EXIT
export PP_MATRIX_TEST_REGISTRATION="$("$PYTHON" -c 'import secrets;print(secrets.token_hex(32))')"
PORT="$("$PYTHON" -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')"
export PP_MATRIX_TEST_URL="http://127.0.0.1:$PORT"
export PP_MATRIX_DISPOSABLE=true
cat > "$TEMP/homeserver.yaml" <<YAML
server_name: matrix.test
pid_file: "$TEMP/synapse.pid"
listeners:
  - port: $PORT
    tls: false
    type: http
    bind_addresses: ['127.0.0.1']
    resources:
      - names: [client]
        compress: false
database:
  name: sqlite3
  args:
    database: "$TEMP/homeserver.db"
media_store_path: "$TEMP/media"
signing_key_path: "$TEMP/signing.key"
registration_shared_secret: "$PP_MATRIX_TEST_REGISTRATION"
enable_registration: false
login_via_existing_session:
  enabled: true
  require_ui_auth: true
  token_timeout: 5m
report_stats: false
trusted_key_servers: []
suppress_key_server_warning: true
federation_domain_whitelist: []
url_preview_enabled: false
enable_metrics: false
rc_message:
  per_second: 100
  burst_count: 100
rc_login:
  address:
    per_second: 100
    burst_count: 100
  account:
    per_second: 100
    burst_count: 100
  failed_attempts:
    per_second: 100
    burst_count: 100
YAML
"$PYTHON" -m synapse.app.homeserver --config-path "$TEMP/homeserver.yaml" --generate-keys > "$TEMP/setup.log" 2>&1
"$PYTHON" -m synapse.app.homeserver --config-path "$TEMP/homeserver.yaml" > "$TEMP/server.log" 2>&1 &
PID="$!"
ready=0
for _ in $(seq 1 60); do
 if curl --silent --fail "$PP_MATRIX_TEST_URL/_matrix/client/versions" > /dev/null; then ready=1; break; fi
 if ! kill -0 "$PID" 2>/dev/null; then break; fi
 sleep 1
done
if [[ "$ready" != 1 ]]; then echo "Disposable Synapse did not start"; exit 1; fi
node integration.mjs
