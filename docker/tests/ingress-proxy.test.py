#!/usr/bin/env python3
"""Check the production ingress policy with synthetic inputs, never a deployed service."""

import http.client
import os
import pathlib
import shutil
import socket
import subprocess
import tempfile
import time


nginx = shutil.which(os.environ.get("NGINX_BIN", "nginx"))
root = pathlib.Path(__file__).resolve().parents[2]
renderer = root / "docker/nginx/16-configure-ingress.sh"
# Use the exact production map; the temporary server exposes only test variables.
tls_mapping = (root / "docker/nginx/site.conf").read_text().split("# Avoid raw", 1)[0]


def render(peer):
    return subprocess.run(
        ["sh", str(renderer), "--render"],
        env={**os.environ, "INGRESS_PROXY_IP": peer},
        text=True, capture_output=True,
    )


def browser_response(port, **headers):
    client = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        client.request("GET", "/", headers=headers)
        response = client.getresponse()
        assert response.status == 200, response.status
        return response.read().decode()
    finally:
        client.close()


def assert_nginx_behavior(conf, trusted):
    with tempfile.TemporaryDirectory() as directory:
        prefix = pathlib.Path(directory)
        (prefix / "ingress.conf").write_text(conf)
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        config = prefix / "test.conf"
        config.write_text(f"""
daemon off;
pid {prefix}/nginx.pid;
error_log {prefix}/error.log;
events {{}}
http {{
  access_log off;
  {tls_mapping}
  include {prefix}/ingress.conf;
  server {{
    listen 127.0.0.1:{port};
    location / {{ return 200 "$portal_https $remote_addr"; }}
  }}
}}
""")
        proc = subprocess.Popen([nginx, "-e", "stderr", "-c", str(config), "-p", directory], stdout=subprocess.DEVNULL)
        try:
            for _ in range(80):
                if proc.poll() is not None:
                    raise RuntimeError((prefix / "error.log").read_text())
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.1):
                        break
                except OSError:
                    time.sleep(0.025)
            assert browser_response(port) == "off 127.0.0.1"
            assert browser_response(port, **{"X-Forwarded-Proto": "https", "X-Real-IP": "192.0.2.7"}) == (
                "on 192.0.2.7" if trusted else "off 127.0.0.1"
            )
            assert browser_response(port, **{"X-Forwarded-For": "192.0.2.7", "Forwarded": "proto=https"}) == "off 127.0.0.1"
            assert browser_response(port, **{"X-Forwarded-Proto": "https,http"}) == "off 127.0.0.1"
            assert browser_response(port, **{"X-Forwarded-Proto": "HTTPS"}) == "off 127.0.0.1"
            if trusted:
                assert browser_response(port, **{"X-Forwarded-Proto": "https", "X-Real-IP": "192.0.2.8"}) == "on 192.0.2.8"
        finally:
            proc.terminate()
            proc.wait(timeout=4)


for bad in ("*", "0.0.0.0", "0.0.0.0/0", "192.0.2.1/32", "proxy.example.test", "unix:", "::", "::/0",
            "1:::2", "2001::a::b", "192.0.2.256", "012.0.0.1", "192.0.2.1\ninclude private;", " 192.0.2.1"):
    out = render(bad)
    assert out.returncode != 0 and not out.stdout, bad

default = render("")
assert default.returncode == 0 and "set_real_ip_from" not in default.stdout
for good in ("127.0.0.1", "192.0.2.1", "::1", "2001:db8::a", "2001:db8:0:0:1:0:0:42"):
    out = render(good)
    assert out.returncode == 0 and f"set_real_ip_from {good};" in out.stdout, good
print("Ingress peer renderer: safe default, exact IPv4/IPv6, invalid values rejected")

if nginx:
    assert_nginx_behavior(default.stdout, trusted=False)
    assert_nginx_behavior(render("2001:db8::1").stdout, trusted=False)
    assert_nginx_behavior(render("127.0.0.1").stdout, trusted=True)
    print("Isolated Nginx: default/untrusted headers ignored; exact proxy restores distinct client addresses and TLS")
else:
    print("Nginx behavior skipped: executable not installed; use NGINX_BIN to exercise the loopback fixture")
