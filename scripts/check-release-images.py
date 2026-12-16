#!/usr/bin/env python3
"""Check local labels of an already-pulled API/web pair; not a signature verifier."""
import argparse
import json
import re
import subprocess


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision", help="reviewed full Git commit SHA")
    parser.add_argument("api_image", help="already-pulled API image, by repository@sha256:digest")
    parser.add_argument("web_image", help="already-pulled web image, by repository@sha256:digest")
    parser.add_argument("--platform", choices=("linux/amd64", "linux/arm64"),
                        help="also verify the installed images match the intended deployment platform")
    args = parser.parse_args()
    if not re.fullmatch(r"[0-9a-f]{40}", args.revision):
        parser.error("Expected the full reviewed Git commit SHA.")

    images = (("api", args.api_image), ("web", args.web_image))
    digests = set()
    for component, ref in images:
        digest = re.fullmatch(r"[a-z0-9][a-z0-9._:/-]*@sha256:([0-9a-f]{64})", ref)
        if not digest or digest.group(1) in digests:
            parser.error(f"Expected a distinct immutable {component} image reference.")
        digests.add(digest.group(1))

    for component, ref in images:
        try:
            result = subprocess.run(
                ["docker", "image", "inspect", "--format", "{{json .}}", ref],
                capture_output=True, text=True, check=False,
            )
        except FileNotFoundError:
            parser.error("Docker CLI is required for the local pairing check.")
        if result.returncode:
            parser.error(f"The {component} image is not available locally.")
        try:
            image = json.loads(result.stdout)
        except ValueError:
            parser.error(f"Unable to read {component} release metadata.")
        if not isinstance(image, dict):
            parser.error(f"Unable to read {component} release metadata.")
        config = image.get("Config")
        labels = config.get("Labels") if isinstance(config, dict) else None
        if not isinstance(labels, dict) or labels.get("org.opencontainers.image.revision") != args.revision:
            parser.error(f"The {component} image does not match the reviewed revision.")
        if labels.get("io.starter-kit.component") != component:
            parser.error(f"The {component} image is labeled for a different component.")

        if args.platform and (image.get("Os"), image.get("Architecture")) != tuple(args.platform.split("/")):
            parser.error(f"The locally installed {component} image is not for {args.platform}.")

    print("Local API/web label checks passed. Signatures, provenance and SBOM were not verified.")


if __name__ == "__main__":
    main()
