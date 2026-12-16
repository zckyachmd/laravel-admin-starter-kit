#!/bin/sh
# Verify Compose configuration and the dev dependency helper without starting services.
set -eu
cd "$(dirname "$0")/.."
sh docker/tests/dev-dependencies.test.sh
export APP_KEY=qa-not-used APP_URL=http://localhost:19014
export DB_PASSWORD=qa-not-used DB_ROOT_PASSWORD=qa-root-not-used
unset PORTAL_DEV_LOG_DIR TEAM_WORKSPACE_ENABLED TEAM_ACCESS_REQUESTS_ENABLED TEAM_MEMBER_ADMISSION_ENABLED
unset COMPOSE_PROFILES AUTH_TOTP_ENROLLMENT AUTH_TOTP_BACKUP_CODES AUTH_PASSKEY_ENABLED AUTH_PASSKEY_SIGN_IN_ENABLED
unset ACCOUNT_EMAIL_VERIFICATION_ENABLED ACCOUNT_PASSWORD_RECOVERY_ENABLED PORTAL_ROLE_DEFINITIONS_ENABLED PORTAL_ROLE_ASSIGNMENTS_ENABLED MAIL_MAILER MAIL_URL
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
                 "AUTH_TOTP_ENROLLMENT", "AUTH_TOTP_BACKUP_CODES", "AUTH_PASSKEY_ENABLED", "AUTH_PASSKEY_SIGN_IN_ENABLED",
                 "ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_ENABLED",
                 "PORTAL_ROLE_DEFINITIONS_ENABLED", "PORTAL_ROLE_ASSIGNMENTS_ENABLED"):
        assert services[name]["environment"][flag] == "false", flag
    assert not any(volume["target"].endswith("/storage/logs") for volume in services[name]["volumes"]), name
assert services["web"]["ports"][0]["host_ip"] == "127.0.0.1"
assert not services["database"].get("ports")
assert "reverb" not in services
for name in ("api", "worker"):
    assert not services[name]["environment"]["PORTAL_REALTIME_ENABLED"], name
    assert not any(services[name]["environment"][field] for field in ("REVERB_APP_ID", "REVERB_APP_KEY", "REVERB_APP_SECRET")), name
assert not services["web"]["environment"]["PORTAL_REALTIME_PUBLIC_KEY"]
assert not any(key.startswith("VITE_") for key in services["web"]["environment"])
assert services["api"]["environment"]["MAIL_MAILER"] == "log"
assert services["api"]["environment"]["MAIL_URL"] == "null"
queues = next(arg.removeprefix("--queue=") for arg in services["worker"]["command"] if arg.startswith("--queue="))
assert "team-invitations" in queues.split(","), queues
'

for image_var in PORTAL_API_IMAGE PORTAL_WEB_IMAGE; do
    if (unset "$image_var"; docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --quiet) >/dev/null 2>&1; then
        echo "Production Compose must reject a missing $image_var." >&2
        exit 1
    fi
done

COMPOSE_PROFILES=realtime docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -E -c '
import json, sys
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
assert "--no-reload" in " ".join(services["api"]["command"])
log_mounts = {}
for name in ("api", "worker"):
    service = services[name]
    assert service["environment"]["LOG_CHANNEL"] == "stack", name
    assert service["environment"]["LOG_STACK"] == "daily", name
    assert service["environment"]["MAIL_MAILER"] == "log", name
    assert service["environment"]["TEAM_INVITATIONS_MAILER"] == "", name
    mount = next(volume for volume in service["volumes"] if volume["target"] == "/var/www/starter/api/storage/logs")
    assert mount["type"] == "bind" and mount["bind"]["create_host_path"] is False, name
    assert mount["source"].endswith("/docker/dev-logs"), name
    log_mounts[name] = mount["source"]
assert log_mounts["api"] == log_mounts["worker"]
assert "VITE_DEV_POLLING" in services["web"]["environment"]
assert "reverb" not in services
assert not services["web"]["environment"]["PORTAL_REALTIME_PUBLIC_KEY"]
for name in ("api", "worker"):
    assert services[name]["environment"]["PORTAL_REALTIME_ENABLED"] == "false", name
    assert not any(services[name]["environment"][field] for field in ("REVERB_APP_ID", "REVERB_APP_KEY", "REVERB_APP_SECRET")), name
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
assert reverb["environment"]["REVERB_SERVER_HOST"] == "0.0.0.0"
for name in ("api", "worker"):
    assert set(services[name]["networks"]) == {"default", "realtime"}, name
    env = services[name]["environment"]
    assert env["REVERB_HOST"] == "reverb" and env["PORTAL_REALTIME_ENABLED"] == "true", name
    assert env["PORTAL_REALTIME_ORIGIN"] == "https://starter.example.test:8443", name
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
# only. Development can exercise local auth without inheriting production
# mail, old app keys or the production passkey secret.
(
    export APP_VERSION=1.4.0 APP_PREVIOUS_KEYS=qa-previous-key
    export AUTH_TOTP_ENROLLMENT=true AUTH_TOTP_BACKUP_CODES=true
    export AUTH_PASSKEY_ENABLED=true AUTH_PASSKEY_SIGN_IN_ENABLED=true AUTH_PASSKEY_ORIGIN=https://starter.example.test AUTH_PASSKEY_RP_ID=starter.example.test
    export AUTH_PASSKEY_USER_HANDLE_SECRET=qa-prod-passkey-placeholder-not-used
    export PORTAL_ROLE_DEFINITIONS_ENABLED=true PORTAL_ROLE_ASSIGNMENTS_ENABLED=true
    export ACCOUNT_EMAIL_VERIFICATION_ENABLED=true ACCOUNT_EMAIL_VERIFICATION_MAILER=smtp
    export ACCOUNT_PASSWORD_RECOVERY_ENABLED=true ACCOUNT_PASSWORD_RECOVERY_DELIVERY=configured_mail ACCOUNT_PASSWORD_RECOVERY_MAILER=smtp
    export MAIL_MAILER=smtp MAIL_HOST=smtp.example.test MAIL_PORT=465 MAIL_SCHEME=smtps MAIL_USERNAME=qa-user MAIL_PASSWORD=qa-not-used-prod-mail
    export DEV_AUTH_LOCAL_TOTP=true DEV_AUTH_LOCAL_TOTP_RECOVERY_CODES=true
    export DEV_AUTH_PASSKEY_ENABLED=true DEV_AUTH_PASSKEY_SIGN_IN_ENABLED=true DEV_AUTH_PASSKEY_ORIGIN=http://localhost:19014 DEV_AUTH_PASSKEY_RP_ID=localhost
    export DEV_AUTH_PASSKEY_USER_HANDLE_SECRET=qa-dev-passkey-placeholder-not-used
    for mode in prod dev; do
        set -- -f compose.yaml
        if [ "$mode" = dev ]; then set -- "$@" -f compose.dev.yaml; fi
        docker compose --env-file /dev/null -p starter-compose-check "$@" config --format json | python3 -E -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
for name in ("api", "worker"):
    env = services[name]["environment"]
    assert env["APP_VERSION"] == "1.4.0"
    assert env["PORTAL_ROLE_DEFINITIONS_ENABLED"] == env["PORTAL_ROLE_ASSIGNMENTS_ENABLED"] == "true"
    assert env["SESSION_DRIVER"] == env["QUEUE_CONNECTION"] == "database"
    if sys.argv[1] == "prod":
        for key in ("APP_PREVIOUS_KEYS", "AUTH_TOTP_ENROLLMENT", "AUTH_TOTP_BACKUP_CODES",
                    "AUTH_PASSKEY_ENABLED", "AUTH_PASSKEY_SIGN_IN_ENABLED", "AUTH_PASSKEY_ORIGIN", "AUTH_PASSKEY_RP_ID",
                    "AUTH_PASSKEY_USER_HANDLE_SECRET", "ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_EMAIL_VERIFICATION_MAILER",
                    "ACCOUNT_PASSWORD_RECOVERY_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_DELIVERY", "ACCOUNT_PASSWORD_RECOVERY_MAILER",
                    "MAIL_MAILER", "MAIL_HOST", "MAIL_PORT", "MAIL_SCHEME", "MAIL_USERNAME", "MAIL_PASSWORD"):
            assert env[key] == os.environ[key], key
        assert env["SESSION_SECURE_COOKIE"] == "true"
        assert env["AUTH_LOCAL_TOTP"] == env["TEAM_INVITATIONS_LOCAL_PREVIEW"] == "false"
    else:
        for key in ("AUTH_LOCAL_TOTP", "AUTH_LOCAL_TOTP_RECOVERY_CODES", "AUTH_PASSKEY_ENABLED", "AUTH_PASSKEY_SIGN_IN_ENABLED",
                    "AUTH_PASSKEY_ORIGIN", "AUTH_PASSKEY_RP_ID", "AUTH_PASSKEY_USER_HANDLE_SECRET"):
            assert env[key] == os.environ["DEV_" + key], key
        for key in ("AUTH_TOTP_ENROLLMENT", "AUTH_TOTP_BACKUP_CODES", "ACCOUNT_EMAIL_VERIFICATION_ENABLED", "ACCOUNT_PASSWORD_RECOVERY_ENABLED"):
            assert env[key] == "false", key
        assert env["MAIL_MAILER"] == "log"
        assert env["MAIL_URL"] == "null"
        assert env["SESSION_SECURE_COOKIE"] == "false"
        assert not any(env[key] for key in ("APP_PREVIOUS_KEYS", "MAIL_PASSWORD", "MAIL_USERNAME", "TEAM_INVITATIONS_MAILER"))
for name in ("web", "database"):
    assert not {"MAIL_PASSWORD", "AUTH_PASSKEY_USER_HANDLE_SECRET", "APP_PREVIOUS_KEYS", "APP_VERSION"}.intersection(services[name].get("environment", {})), name
' "$mode"
    done
)

printf '%s\n' "Compose runtime feature and development isolation bindings validated."
