#!/usr/bin/env python3
"""Verify the labels of an already-pulled immutable API/web release pair."""
import argparse
import json
import re
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="reviewed full Git commit SHA")
    parser.add_argument("api_image", help="already-pulled API image, by repository@sha256:digest")
    parser.add_argument("web_image", help="already-pulled web image, by repository@sha256:digest")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.revision):
        parser.error("Expected the full reviewed Git commit SHA.")

    digests = set()
    for component, ref in (("api", args.api_image), ("web", args.web_image)):
        digest = re.fullmatch(r"[a-z0-9][a-z0-9._:/-]*@sha256:([0-9a-f]{64})", ref)
        if not digest or digest.group(1) in digests:
            parser.error(f"Expected a distinct immutable {component} image reference.")
        digests.add(digest.group(1))

        result = subprocess.run(
            ["docker", "image", "inspect", "--format", "{{json .Config.Labels}}", ref],
            capture_output=True, text=True, check=False,
        )
        if result.returncode:
            parser.error(f"The {component} image is not available locally.")
        try:
            labels = json.loads(result.stdout)
        except ValueError:
            parser.error(f"Unable to read {component} release metadata.")
        if not isinstance(labels, dict) or labels.get("org.opencontainers.image.revision") != args.revision:
            parser.error(f"The {component} image does not match the reviewed revision.")
        if labels.get("io.starter-kit.component") != component:
            parser.error(f"The {component} image is labeled for a different component.")

    print("The API and web image digests match the reviewed revision and component labels.")


if __name__ == "__main__":
    main()
