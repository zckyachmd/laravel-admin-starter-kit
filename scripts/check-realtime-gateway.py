#!/usr/bin/env python3
"""Smoke-test the HTTPS WebSocket edge of an authorized staging/test instance."""
import argparse
import http.client
import re
import ssl
from urllib.parse import urlsplit


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("origin", help="canonical HTTPS origin, with no trailing slash")
    parser.add_argument("public_key", help="browser-visible Reverb app key (never the secret)")
    parser.add_argument("--ca-file", help="test CA PEM for a private TLS endpoint")
    args = parser.parse_args()
    if not re.fullmatch(r"https://[a-z0-9.-]+(?::[1-9][0-9]{0,4})?", args.origin):
        parser.error("origin must match the canonical HTTPS origin")
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", args.public_key):
        parser.error("expected the public Reverb app key")
    host = urlsplit(args.origin)
    if not host.hostname:
        parser.error("invalid origin hostname")
    try:
        port = host.port
    except ValueError:
        parser.error("invalid origin port")
    context = ssl.create_default_context(cafile=args.ca_file)
    key = args.public_key
    path = "/realtime/app/" + key
    wrong_key = next(candidate for candidate in ("0" * 16, "1" * 16) if candidate != key)
    wrong_origin_port = 8443 if port != 8443 else 9443
    handshake = {
        "Origin": args.origin,
        "Connection": "Upgrade",
        "Upgrade": "websocket",
        "Sec-WebSocket-Version": "13",
        "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
    }
    tests = (
        ("HTTP health", "GET", "/api/v1/health", {}, 200),
        ("valid WebSocket", "GET", path + "?protocol=7&client=js", handshake, 101),
        ("missing Origin", "GET", path, {**handshake, "Origin": ""}, 403),
        ("foreign Origin", "GET", path, {**handshake, "Origin": "https://other.invalid"}, 403),
        ("foreign port", "GET", path, {**handshake, "Origin": f"https://{host.hostname}:{wrong_origin_port}"}, 403),
        ("foreign Host", "GET", path, {**handshake, "Host": "other.invalid"}, 403),
        ("wrong public key", "GET", "/realtime/app/" + wrong_key, handshake, 404),
        ("encoded path", "GET", f"/realtime/app/%{ord(key[0]):02x}{key[1:]}", handshake, 404),
        ("missing Upgrade", "GET", path, {"Origin": args.origin}, 426),
        ("wrong method", "POST", path, handshake, 405),
        ("private publishing path", "POST", "/apps/qa-do-not-publish/events", handshake, 404),
    )
    for label, method, route, headers, expected in tests:
        connection = http.client.HTTPSConnection(host.hostname, port, timeout=5, context=context)
        try:
            connection.request(method, route, headers=headers)
            actual = connection.getresponse().status
            if actual != expected:
                raise SystemExit(f"{label}: expected {expected}, got {actual}")
            print(f"{label}: {actual}", flush=True)
        finally:
            connection.close()


if __name__ == "__main__":
    main()
