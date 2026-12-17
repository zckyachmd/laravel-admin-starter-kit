#!/bin/sh
# Verify Compose configuration and the dev dependency helper without starting services.
set -eu
cd "$(dirname "$0")/.."
sh docker/tests/dev-dependencies.test.sh
sh docker/tests/rustfs-compose.test.sh
export APP_KEY=qa-not-used APP_URL=http://localhost:19014
export DB_PASSWORD=qa-not-used DB_CONNECTION=pgsql DB_HOST=postgres.example.test DB_PORT=5432
export APP_NAME=Laravel DB_DATABASE=starter DB_USERNAME=starter PORTAL_PORT=19014 PORTAL_DB_PORT=15432
unset COMPOSE_PROFILES AUTH_TOTP_ENABLED AUTH_PASSKEY_ENABLED
unset API_DATA_PATH RUSTFS_DATA_PATH WEB_DATA_PATH
unset APP_LOCALE APP_FALLBACK_LOCALE SESSION_LIFETIME SESSION_EXPIRE_ON_CLOSE MAIL_FROM_NAME DB_SSLMODE DB_SSLROOTCERT
unset TEAM_WORKSPACE_ENABLED TEAM_ACCESS_REQUESTS_ENABLED TEAM_MEMBER_ADMISSION_ENABLED
unset ACCOUNT_EMAIL_VERIFICATION_ENABLED ACCOUNT_PASSWORD_RECOVERY_ENABLED ROLE_DEFINITIONS_ENABLED ROLE_ASSIGNMENTS_ENABLED MAIL_MAILER MAIL_URL
# Saved production credentials must not activate or leak into a disabled stack.
export REVERB_APP_ID=compose-check REVERB_APP_KEY=compose-check-public-key
export REVERB_APP_SECRET=compose-check-private-placeholder-not-used
export PORTAL_API_IMAGE=registry.example.test/starter-api:v1.2.3
export PORTAL_WEB_IMAGE=registry.example.test/starter-web:v1.2.3

docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --format json | python3 -E -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
for name in ("api", "web"):
    service = services[name]
    assert service["image"] == os.environ["PORTAL_" + name.upper() + "_IMAGE"], name
    assert "build" not in service, name
    assert service["pull_policy"] == "always", name
for name in ("api", "worker", "web"):
    assert services[name]["logging"]["driver"] == "json-file", name
    assert services[name]["logging"]["options"] == {"max-size": "20m", "max-file": "5"}, name
for name in ("api", "worker"):
    assert services[name]["environment"]["LOG_CHANNEL"] == "stderr_json", name
    for flag in ("TEAM_WORKSPACE_ENABLED", "TEAM_ACCESS_REQUESTS_ENABLED", "TEAM_MEMBER_ADMISSION_ENABLED",
                 "AUTH_TOTP_ENABLED", "AUTH_PASSKEY_ENABLED",
                 "ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_ENABLED",
                 "ROLE_DEFINITIONS_ENABLED", "ROLE_ASSIGNMENTS_ENABLED"):
        assert services[name]["environment"][flag] == "false", flag
    assert not any(volume["target"].endswith("/storage/logs") for volume in services[name]["volumes"]), name
assert services["web"]["ports"][0]["host_ip"] == "127.0.0.1"
assert {"database", "mailpit"}.isdisjoint(services)
assert "rustfs" in services
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["DB_CONNECTION"] == env["SESSION_CONNECTION"] == "pgsql"
    assert env["DB_HOST"] == "postgres.example.test" and env["DB_PORT"] == "5432"
    assert env["APP_ENV"] == "production"
    assert "DB_SSLMODE" not in env and "DB_SSLROOTCERT" not in env
    assert "database" not in services[name].get("depends_on", {})
assert "reverb" not in services
for name in ("api", "worker"):
    assert not services[name]["environment"]["PORTAL_REALTIME_ENABLED"], name
    assert not any(services[name]["environment"][field] for field in ("REVERB_APP_ID", "REVERB_APP_KEY", "REVERB_APP_SECRET")), name
assert not services["web"]["environment"]["PORTAL_REALTIME_PUBLIC_KEY"]
assert not any(key.startswith("VITE_") for key in services["web"]["environment"])
assert not any(key.startswith("AWS_") for key in services["web"]["environment"])
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["FILESYSTEM_DISK"] == "local", name
    assert not any(env.get(key) for key in ("AWS_ENDPOINT", "AWS_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY")), name
assert services["api"]["environment"]["MAIL_MAILER"] == "log"
assert services["api"]["environment"]["MAIL_URL"] == "null"
assert services["api"]["environment"].get("MAIL_FROM_NAME") is None
assert services["api"]["environment"].get("APP_LOCALE") is None
assert services["api"]["environment"].get("SESSION_LIFETIME") is None
assert "ACCOUNT_PASSWORD_RECOVERY_DELIVERY" not in services["worker"]["environment"]
queues = next(arg.removeprefix("--queue=") for arg in services["worker"]["command"] if arg.startswith("--queue="))
assert queues.split(",") == ["portal-realtime", "password-recovery", "account-email", "notifications", "default", "web-push", "team-invitations"], queues
'

for image_var in PORTAL_API_IMAGE PORTAL_WEB_IMAGE APP_NAME DB_CONNECTION DB_HOST DB_PORT DB_DATABASE DB_USERNAME PORTAL_PORT; do
    if (unset "$image_var"; docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --quiet) >/dev/null 2>&1; then
        echo "Production Compose must reject a missing $image_var." >&2
        exit 1
    fi
done

DB_CONNECTION=mysql VITE_DEV_POLLING=false docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -E -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
for name, target, manager in (("api", "php", "composer"), ("web", "node", "npm")):
    service = services[name]
    assert service["image"] == "starter-compose-check-" + name + ":dev", name
    assert service["pull_policy"] == "never", name
    assert service["build"]["dockerfile"] == "docker/Dockerfile", name
    assert service["build"]["target"] == target, name
    assert any(volume["type"] == "bind" for volume in service["volumes"]), name
    helper = next(volume for volume in service["volumes"] if volume["target"] == "/usr/local/bin/install-dev-dependencies")
    assert helper["type"] == "bind" and helper["read_only"] and helper["bind"]["create_host_path"] is False, name
    assert helper["source"].endswith("/docker/install-dev-dependencies.sh"), name
    assert f"install-dev-dependencies {manager}" in " ".join(service["command"]), name
assert services["worker"]["depends_on"]["api"]["condition"] == "service_healthy"
assert "php artisan app:ready" in " ".join(services["worker"]["entrypoint"])
database = services["database"]
assert database["image"] == "postgres:17-bookworm"
assert database["ports"][0]["host_ip"] == "127.0.0.1"
assert database["ports"][0]["target"] == 5432
assert database["volumes"][0]["source"] == os.path.abspath("docker/dev-data/postgres")
assert database["volumes"][0]["type"] == "bind" and not database["volumes"][0]["bind"]["create_host_path"]
for name in ("api", "worker"):
    assert services[name]["environment"]["DB_CONNECTION"] == services[name]["environment"]["SESSION_CONNECTION"] == "pgsql"
    assert services[name]["environment"]["DB_HOST"] == "database"
    assert services[name]["environment"]["DB_SSLMODE"] == "disable"
    assert services[name]["environment"]["DB_SSLROOTCERT"] == ""
assert "--no-reload" in " ".join(services["api"]["command"])
source_mounts = {}
for name in ("api", "worker"):
    service = services[name]
    assert service["environment"]["LOG_CHANNEL"] == "stack", name
    assert service["environment"]["LOG_STACK"] == "daily", name
    assert service["environment"]["MAIL_MAILER"] == "smtp", name
    assert service["environment"]["MAIL_HOST"] == "mailpit", name
    assert service["environment"]["MAIL_PORT"] == "1025", name
    assert service["environment"]["FILESYSTEM_DISK"] == "s3", name
    assert service["environment"]["AWS_ENDPOINT"] == "http://rustfs:9000", name
    assert service["environment"]["AWS_USE_PATH_STYLE_ENDPOINT"] == "true", name
    storage = next(volume for volume in service["volumes"] if volume["target"] == "/var/www/starter/api/storage")
    assert storage["type"] == "bind" and storage["source"] == os.path.abspath("docker/dev-data/storage") and not storage["bind"]["create_host_path"], name
    mount = next(volume for volume in service["volumes"] if volume["target"] == "/var/www/starter/api")
    assert mount["type"] == "bind" and mount["source"].endswith("/api"), name
    assert not any(volume["target"].endswith("/storage/logs") for volume in service["volumes"]), name
    source_mounts[name] = mount["source"]
assert source_mounts["api"] == source_mounts["worker"]
for name, port in (("mailpit", 8025), ("rustfs", 9001)):
    endpoints = services[name]["ports"]
    assert len(endpoints) == 1 and endpoints[0]["host_ip"] == "127.0.0.1", name
    assert endpoints[0]["target"] == port, name
rustfs_data = next(v for v in services["rustfs"]["volumes"] if v["target"] == "/data")
assert rustfs_data["type"] == "bind" and rustfs_data["source"] == os.path.abspath("docker/dev-data/rustfs") and not rustfs_data["bind"]["create_host_path"]
assert services["web"]["environment"]["VITE_DEV_POLLING"] == "true"
assert services["web"]["environment"]["PORTAL_DEV_TLS_DIR"] == "/run/starter-dev-tls"
assert any(mount["target"] == "/run/starter-dev-tls" and mount["read_only"] for mount in services["web"]["volumes"])
api_command = " ".join(services["api"]["command"])
assert "prepare-dev-api.php" in api_command
assert api_command.index("mkdir -p storage/framework/views") < api_command.index("php artisan serve")

assert services["web"]["environment"]["APP_URL"] == services["api"]["environment"]["APP_URL"]
assert "__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS" not in services["web"]["environment"]
mailpit = services["mailpit"]
assert mailpit["environment"]["MP_DATABASE"] == "/data/mailpit.db"
assert any(mount["type"] == "bind" and mount["source"] == os.path.abspath("docker/dev-data/mailpit") and mount["target"] == "/data" and not mount["bind"]["create_host_path"] for mount in mailpit["volumes"])
assert "reverb" not in services
assert not services["web"]["environment"]["PORTAL_REALTIME_PUBLIC_KEY"]
for name in ("api", "worker"):
    assert not services[name]["environment"]["PORTAL_REALTIME_ENABLED"], name
    assert not any(services[name]["environment"][field] for field in ("REVERB_APP_ID", "REVERB_APP_KEY", "REVERB_APP_SECRET")), name
'
COMPOSE_PROFILES=realtime APP_URL=http://127.0.0.1:19014 docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -E -c '
import json, os, sys
config = json.load(sys.stdin)
services = config["services"]
reverb = services["reverb"]
assert reverb["image"] == services["api"]["image"] == services["worker"]["image"]
assert reverb["pull_policy"] == "never" and not reverb.get("ports")
assert reverb["environment"]["APP_ENV"] == "local"
assert reverb["environment"]["CACHE_STORE"] == "array"
assert list(reverb["networks"]) == ["realtime"]
assert config["networks"]["realtime"]["internal"] is True
assert reverb["depends_on"]["api"]["condition"] == "service_healthy"
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["PORTAL_REALTIME_ENABLED"] == "true" and env["REVERB_HOST"] == "reverb"
    assert env["REVERB_APP_SECRET"] == os.environ["REVERB_APP_SECRET"]
web = services["web"]["environment"]
assert web["PORTAL_REALTIME_COMPOSE_PROFILE"] == "realtime"
assert web["APP_URL"] == web["PORTAL_REALTIME_ORIGIN"] == "http://127.0.0.1:19014"
assert web["PORTAL_REALTIME_PUBLIC_KEY"] == os.environ["REVERB_APP_KEY"]
assert "REVERB_APP_SECRET" not in web
'

COMPOSE_PROFILES=realtime APP_URL=https://starter.example.test:8443 docker compose --env-file /dev/null -p starter-compose-check     -f compose.yaml config --format json | python3 -E -c '
import json, os, sys
config = json.load(sys.stdin)
services = config["services"]
reverb = services["reverb"]
assert reverb["image"] == services["api"]["image"] == services["worker"]["image"]
assert reverb["pull_policy"] == "always" and "build" not in reverb
assert list(reverb["networks"]) == ["realtime"]
assert config["networks"]["realtime"]["internal"] is True
assert not reverb.get("ports") and not reverb.get("volumes")
assert not any(key.startswith("DB_") for key in reverb["environment"])
assert reverb["environment"]["CACHE_STORE"] == "array"
assert reverb["environment"]["REVERB_SERVER_HOST"] == "0.0.0.0"
assert reverb["environment"]["APP_URL"] == "https://starter.example.test:8443"
assert "PORTAL_REALTIME_ORIGIN" not in reverb["environment"]
for name in ("api", "worker"):
    assert set(services[name]["networks"]) == {"default", "realtime"}, name
    env = services[name]["environment"]
    assert env["REVERB_HOST"] == "reverb" and env["PORTAL_REALTIME_ENABLED"] == "true", name
    assert env["APP_URL"] == "https://starter.example.test:8443", name
    assert "PORTAL_REALTIME_ORIGIN" not in env, name
    assert env["REVERB_APP_SECRET"] == os.environ["REVERB_APP_SECRET"], name
for name in ("web", "worker"):
    assert "reverb" not in services[name].get("depends_on", {}), name
web = services["web"]["environment"]
assert web["PORTAL_REALTIME_ORIGIN"] == "https://starter.example.test:8443"
assert web["PORTAL_REALTIME_PUBLIC_KEY"] == os.environ["REVERB_APP_KEY"]
assert not {"APP_KEY", "REVERB_APP_SECRET", "REVERB_APP_ID"}.intersection(web)
'

# Rendered commands and nginx startup guard must fail closed if the CLI
# profile is used by itself, or the env profile/credentials are incomplete.
docker compose --env-file /dev/null -p starter-compose-check --profile realtime -f compose.yaml config --format json | python3 -E -c '
import json, subprocess, sys
service = json.load(sys.stdin)["services"]["reverb"]
command = [arg.replace("$$", "$") for arg in service["command"]]
config = service["environment"]
assert subprocess.run(command, env=config, capture_output=True).returncode == 1
configured = {
    **config,
    "PORTAL_REALTIME_COMPOSE_PROFILE": "realtime",
    "REVERB_APP_ID": "demo",
    "REVERB_APP_KEY": "0123456789abcdef",
    "REVERB_APP_SECRET": "x" * 32,
}
for missing in ("REVERB_APP_ID", "REVERB_APP_KEY", "REVERB_APP_SECRET"):
    env = {**configured, missing: ""}
    assert subprocess.run(command, env=env, capture_output=True).returncode == 1, missing
for profile in ("realtime,typo", "typo"):
    env = {**configured, "PORTAL_REALTIME_COMPOSE_PROFILE": profile}
    assert subprocess.run(command, env=env, capture_output=True).returncode == 1, profile
'
for profile in realtime realtime,typo; do
    if PORTAL_REALTIME_COMPOSE_PROFILE="$profile" PORTAL_REALTIME_ORIGIN=https://starter.example.test PORTAL_REALTIME_PUBLIC_KEY= sh docker/nginx/15-validate-realtime.sh >/dev/null 2>&1; then
        echo "Invalid realtime gateway setup was accepted." >&2
        exit 1
    fi
done
PORTAL_REALTIME_COMPOSE_PROFILE=realtime PORTAL_REALTIME_ORIGIN=https://starter.example.test PORTAL_REALTIME_PUBLIC_KEY=compose-check-public-key sh docker/nginx/15-validate-realtime.sh

printf '%s\n' "Compose production, development and optional production realtime validated."

# The documented feature inputs are forwarded to the API and supervised worker
# only. Use separate values for each environment under the shared feature
# names. Dev still never receives external mail or old application keys.
(
    export APP_NAME="Fixture Workspace" APP_VERSION=1.4.0 APP_PREVIOUS_KEYS=qa-previous-key
    export AUTH_TOTP_ENABLED=true
    export AUTH_PASSKEY_ENABLED=true
    export AUTH_PASSKEY_USER_HANDLE_SECRET=qa-prod-passkey-placeholder-not-used
    export ROLE_DEFINITIONS_ENABLED=true ROLE_ASSIGNMENTS_ENABLED=true
    export ACCOUNT_EMAIL_VERIFICATION_ENABLED=true
    export ACCOUNT_PASSWORD_RECOVERY_ENABLED=true
    export FILESYSTEM_DISK=s3 VITE_SUPPORT_EMAIL=support@example.test
    export AWS_ENDPOINT=https://objects.example.test AWS_DEFAULT_REGION=us-east-1 AWS_BUCKET=qa-bucket
    export AWS_ACCESS_KEY_ID=qa-access AWS_SECRET_ACCESS_KEY=qa-secret-not-used AWS_USE_PATH_STYLE_ENDPOINT=true
    export AWS_URL=https://assets.example.test
    export MAIL_MAILER=smtp MAIL_HOST=smtp.example.test MAIL_PORT=465 MAIL_SCHEME=smtps MAIL_USERNAME=qa-user MAIL_PASSWORD=qa-not-used-prod-mail
    for mode in prod dev; do (
        export WEB_PUSH_ENABLED=true WEB_PUSH_VAPID_PUBLIC_KEY="qa-$mode-vapid-public" WEB_PUSH_VAPID_PRIVATE_KEY="qa-$mode-vapid-private"
        export AUTH_PASSKEY_USER_HANDLE_SECRET="qa-$mode-passkey-placeholder-not-used"
        set -- -f compose.yaml
        if [ "$mode" = dev ]; then set -- "$@" -f compose.dev.yaml; fi
        docker compose --env-file /dev/null -p starter-compose-check "$@" config --format json | python3 -E -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["APP_NAME"] == "Fixture Workspace" and env["APP_VERSION"] == "1.4.0"
    assert env["ROLE_DEFINITIONS_ENABLED"] == env["ROLE_ASSIGNMENTS_ENABLED"] == "true"
    assert env["SESSION_DRIVER"] == env["QUEUE_CONNECTION"] == "database"
    for key in ("AUTH_TOTP_ENABLED", "AUTH_PASSKEY_ENABLED", "AUTH_PASSKEY_USER_HANDLE_SECRET",
                "WEB_PUSH_ENABLED", "WEB_PUSH_VAPID_PUBLIC_KEY", "WEB_PUSH_VAPID_PRIVATE_KEY"):
        assert env[key] == os.environ[key], key
    assert env["TEAM_INVITATIONS_LOCAL_PREVIEW"] == "false"
    if sys.argv[1] == "prod":
        for key in ("APP_PREVIOUS_KEYS", "AUTH_TOTP_ENABLED",
                    "AUTH_PASSKEY_ENABLED", "AUTH_PASSKEY_USER_HANDLE_SECRET",
                    "ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_ENABLED",
                    "MAIL_MAILER", "MAIL_HOST", "MAIL_PORT", "MAIL_SCHEME", "MAIL_USERNAME", "MAIL_PASSWORD"):
            assert env[key] == os.environ[key], key
        assert env["SESSION_SECURE_COOKIE"] == "true"
        for key in ("FILESYSTEM_DISK", "AWS_ENDPOINT", "AWS_DEFAULT_REGION",
                    "AWS_BUCKET", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_URL", "AWS_USE_PATH_STYLE_ENDPOINT"):
            assert env[key] == os.environ[key], key

    else:
        for key in ("ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_ENABLED"):
            assert env[key] == "true", key
        assert env["AWS_ENDPOINT"] == "http://rustfs:9000" and env["AWS_BUCKET"] == "starter-dev"
        assert env["AWS_ACCESS_KEY_ID"] != os.environ["AWS_ACCESS_KEY_ID"]
        assert env["AWS_SECRET_ACCESS_KEY"] != os.environ["AWS_SECRET_ACCESS_KEY"] and env["AWS_URL"] == ""
        assert env["MAIL_MAILER"] == "smtp" and env["MAIL_HOST"] == "mailpit" and env["MAIL_PORT"] == "1025"
        assert env["MAIL_URL"] == "null"
        assert env["SESSION_SECURE_COOKIE"] == "null"
        assert env["APP_DEV_TLS_PROXY"] == "web"
        assert not any(env[key] for key in ("APP_PREVIOUS_KEYS", "MAIL_PASSWORD", "MAIL_USERNAME"))
if sys.argv[1] == "dev":
    assert services["web"]["environment"]["VITE_SUPPORT_EMAIL"] == os.environ["VITE_SUPPORT_EMAIL"]
else:
    assert "VITE_SUPPORT_EMAIL" not in services["web"]["environment"]
for name in ("web", "database", "mailpit"):
    if name not in services:
        continue
    assert not {"MAIL_PASSWORD", "AUTH_PASSKEY_USER_HANDLE_SECRET", "WEB_PUSH_VAPID_PRIVATE_KEY", "APP_PREVIOUS_KEYS", "APP_NAME", "APP_VERSION", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY"}.intersection(services[name].get("environment", {})), name
' "$mode"
    ); done
)

printf '%s\n' "Compose runtime feature and development isolation bindings validated."

# Validate the operator's copy, not just shell exports used for feature tests.
(
    unset APP_NAME APP_KEY APP_URL DB_CONNECTION DB_HOST DB_PORT DB_DATABASE DB_USERNAME DB_PASSWORD PORTAL_PORT PORTAL_DB_PORT PORTAL_API_IMAGE PORTAL_WEB_IMAGE
    sample=$(mktemp)
    trap 'rm -f "$sample"' EXIT
    sed -e 's|^APP_KEY=$|APP_KEY=qa-not-used|' \
        -e 's|^APP_URL=$|APP_URL=https://starter.example.test|' \
        -e 's|^DB_PASSWORD=$|DB_PASSWORD=qa-not-used|' \
        -e 's|^DB_HOST=database$|DB_HOST=postgres.example.test|' \
        -e 's|^# PORTAL_API_IMAGE=.*$|PORTAL_API_IMAGE=registry.example.test/starter-api:v1.2.3|' \
        -e 's|^# PORTAL_WEB_IMAGE=.*$|PORTAL_WEB_IMAGE=registry.example.test/starter-web:v1.2.3|' \
        .env.example > "$sample"
    docker compose --env-file "$sample" -p starter-compose-check -f compose.yaml config --format json | python3 -E -c '
import json, sys
services = json.load(sys.stdin)["services"]
env = services["api"]["environment"]
assert env == services["worker"]["environment"]
assert env["APP_NAME"] == "Laravel" and env["APP_LOCALE"] == "en"
assert env["SESSION_LIFETIME"] == "120" and env["SESSION_EXPIRE_ON_CLOSE"] == "false"
assert env["DB_DATABASE"] == env["DB_USERNAME"] == "starter"
assert env["DB_HOST"] == "postgres.example.test" and "database" not in services
assert services["web"]["ports"][0]["published"] == "19014"
assert "VITE_DEV_POLLING" not in services["web"]["environment"]
'
    APP_URL=http://localhost:19014 docker compose --env-file "$sample" -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -E -c '
import json, sys
services = json.load(sys.stdin)["services"]
assert services["database"]["ports"][0]["published"] == "15432"
assert services["api"]["environment"]["DB_DATABASE"] == services["database"]["environment"]["POSTGRES_DB"] == "starter"
assert services["api"]["environment"]["DB_USERNAME"] == services["database"]["environment"]["POSTGRES_USER"] == "starter"
assert services["web"]["environment"]["VITE_DEV_POLLING"] == "true"
'
)
if (unset PORTAL_DB_PORT; docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --quiet) >/dev/null 2>&1; then
    echo "Development Compose must reject a missing PORTAL_DB_PORT." >&2
    exit 1
fi
printf '%s\n' 'Copied Compose environment and required settings validated.'

DB_CONNECTION=mysql DB_HOST=mysql.example.test DB_PORT=3306 \
    docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --format json | python3 -E -c '
import json, sys
services = json.load(sys.stdin)["services"]
assert "database" not in services
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["DB_CONNECTION"] == env["SESSION_CONNECTION"] == "mysql"
    assert env["DB_HOST"] == "mysql.example.test" and env["DB_PORT"] == "3306"
    assert env["APP_ENV"] == "production"
    assert "DB_SSLROOTCERT" not in env
'
