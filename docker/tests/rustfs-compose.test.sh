#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
export APP_NAME=fixture APP_KEY=fixture APP_URL=https://example.test
export DB_CONNECTION=pgsql DB_HOST=database.example.test DB_PORT=5432 DB_DATABASE=fixture DB_USERNAME=fixture DB_PASSWORD=fixture
export PORTAL_PORT=19014 PORTAL_API_IMAGE=example.test/api:fixture PORTAL_WEB_IMAGE=example.test/web:fixture
export RUSTFS_ACCESS_KEY=fixture-access RUSTFS_SECRET_KEY=fixture-secret-not-used
unset API_DATA_PATH RUSTFS_DATA_PATH HOST_UID HOST_GID WEB_DATA_PATH
docker compose --env-file /dev/null -p rustfs-check -f compose.yaml config --format json | python3 -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
rustfs = services["rustfs"]
assert all(service["container_name"] == "rustfs-check-" + name for name, service in services.items())
assert "storage-permissions" not in services
assert services["web"]["volumes"][0]["source"] == os.path.abspath("docker/production-data/web-logs")
assert rustfs["image"] == "rustfs/rustfs:1.0.7"
assert not rustfs.get("ports")
assert rustfs["environment"]["RUSTFS_CONSOLE_ENABLE"] == "false"
assert any(v["type"] == "bind" and v["source"] == os.path.abspath("docker/production-data/rustfs") and v["target"] == "/data" and not v["bind"]["create_host_path"] for v in rustfs["volumes"])
assert "/health/ready" in " ".join(rustfs["healthcheck"]["test"])
assert rustfs["logging"]["options"] == {"max-size": "20m", "max-file": "5"}
for name in ("api", "worker", "web"):
    assert "RUSTFS_SECRET_KEY" not in services[name].get("environment", {})
for name in ("api", "worker"):
    assert any(v["type"] == "bind" and v["source"] == os.path.abspath("docker/production-data/storage") and not v["bind"]["create_host_path"] for v in services[name]["volumes"])
assert "healthcheck" in services["api"] and "healthcheck" in services["web"]
'
docker compose --env-file /dev/null -p rustfs-check -f compose.yaml config --format json | python3 -c '
import json, subprocess, sys
service = json.load(sys.stdin)["services"]["rustfs"]
command = [part.replace("$$", "$") for part in service["entrypoint"]]
for key, secret in (("", "test"), ("test", ""), ("rustfsadmin", "test"), ("test", "rustfsadmin")):
    assert subprocess.run(command, env={"RUSTFS_ACCESS_KEY": key, "RUSTFS_SECRET_KEY": secret}, capture_output=True).returncode == 1
'
HOST_UID=1234 HOST_GID=2345 API_DATA_PATH=/tmp/custom-prod-storage RUSTFS_DATA_PATH=/tmp/custom-prod-rustfs docker compose --env-file /dev/null -p rustfs-check -f compose.yaml config --format json | python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
assert services["api"]["volumes"][0]["source"] == "/tmp/custom-prod-storage"
assert services["worker"]["volumes"][0]["source"] == "/tmp/custom-prod-storage"
assert services["rustfs"]["volumes"][0]["source"] == "/tmp/custom-prod-rustfs"
assert all(service["user"] == "1234:2345" for service in services.values())
'
HOST_UID=1234 HOST_GID=2345 PORTAL_DB_PORT=15432 docker compose --env-file /dev/null -p rustfs-check -f compose.yaml -f compose.dev.yaml config --format json | python3 -c '
import json, os, sys
services = json.load(sys.stdin)["services"]
assert all(service["container_name"] == "rustfs-check-" + name for name, service in services.items())
for name, target, path in (("api", "/var/www/starter/api/storage", "storage"), ("worker", "/var/www/starter/api/storage", "storage"), ("database", "/var/lib/postgresql/data", "postgres"), ("mailpit", "/data", "mailpit"), ("rustfs", "/data", "rustfs")):
    mount = next(v for v in services[name]["volumes"] if v["target"] == target)
    assert mount["source"] == os.path.abspath("docker/dev-data/" + path) and mount["type"] == "bind"
assert all(service["user"] == "1234:2345" for service in services.values())
'
printf '%s\n' 'Production RustFS Compose configuration validated.'
