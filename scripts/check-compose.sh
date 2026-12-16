#!/bin/sh
# Validate rendered Compose configuration; does not build, pull or start anything.
set -eu
cd "$(dirname "$0")/.."
export APP_KEY=qa-not-used APP_URL=http://localhost:19014
export DB_PASSWORD=qa-not-used DB_ROOT_PASSWORD=qa-root-not-used
unset PORTAL_DEV_LOG_DIR TEAM_WORKSPACE_ENABLED TEAM_ACCESS_REQUESTS_ENABLED TEAM_MEMBER_ADMISSION_ENABLED
export PORTAL_API_IMAGE=registry.example.test/starter-api:v1.2.3
export PORTAL_WEB_IMAGE=registry.example.test/starter-web:v1.2.3

docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --format json | python3 -c '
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
    for flag in ("TEAM_WORKSPACE_ENABLED", "TEAM_ACCESS_REQUESTS_ENABLED", "TEAM_MEMBER_ADMISSION_ENABLED"):
        assert services[name]["environment"][flag] == "false", flag
    assert not any(volume["target"].endswith("/storage/logs") for volume in services[name]["volumes"]), name
assert services["web"]["ports"][0]["host_ip"] == "127.0.0.1"
assert not services["database"].get("ports")
assert "reverb" not in services
assert "PORTAL_REALTIME_ENABLED" not in services["api"]["environment"]
queues = next(arg.removeprefix("--queue=") for arg in services["worker"]["command"] if arg.startswith("--queue="))
assert "team-invitations" in queues.split(","), queues
'

for image_var in PORTAL_API_IMAGE PORTAL_WEB_IMAGE; do
    if (unset "$image_var"; docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml config --quiet) >/dev/null 2>&1; then
        echo "Production Compose must reject a missing $image_var." >&2
        exit 1
    fi
done

docker compose --env-file /dev/null -p starter-compose-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
for name, target in (("api", "php"), ("web", "node")):
    service = services[name]
    assert service["image"] == "starter-compose-check-" + name + ":dev", name
    assert service["pull_policy"] == "never", name
    assert service["build"]["dockerfile"] == "docker/Dockerfile", name
    assert service["build"]["target"] == target, name
    assert any(volume["type"] == "bind" for volume in service["volumes"]), name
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
'
export REVERB_APP_ID=compose-check REVERB_APP_KEY=compose-check-public-key
export REVERB_APP_SECRET=compose-check-private-placeholder-not-used
APP_URL=https://starter.example.test:8443 docker compose --env-file /dev/null -p starter-compose-check     -f compose.yaml -f compose.realtime.yaml config --format json | python3 -c '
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

for missing in REVERB_APP_ID REVERB_APP_KEY REVERB_APP_SECRET; do
    if (unset "$missing"; docker compose --env-file /dev/null -p starter-compose-check         -f compose.yaml -f compose.realtime.yaml config --quiet) >/dev/null 2>&1; then
        echo "Realtime Compose must reject a missing $missing." >&2
        exit 1
    fi
done

printf '%s\n' "Compose production, development and private realtime overlay validated."
