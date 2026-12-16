"""Offline checks of the local release pairing gate; no daemon or registry."""
import contextlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location(
    "release_images", Path(__file__).resolve().parents[2] / "scripts" / "check-release-images.py",
)
RELEASE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(RELEASE)

REVISION = "f" * 40
API = "registry.example.test/starter/api@sha256:" + "a" * 64
WEB = "registry.example.test/starter/web@sha256:" + "b" * 64


def inspect(component, revision=REVISION, architecture="arm64"):
    return subprocess.CompletedProcess([], 0, json.dumps({
        "Os": "linux",
        "Architecture": architecture,
        "Config": {"Labels": {
            "org.opencontainers.image.revision": revision,
            "io.starter-kit.component": component,
        }},
    }), "")


class ReleasePairingTest(unittest.TestCase):
    def run_gate(self, args, results, error=None):
        output, errors = io.StringIO(), io.StringIO()
        with (
            patch("sys.argv", ["check-release-images.py", *args]),
            patch.object(RELEASE.subprocess, "run", side_effect=results) as run,
            contextlib.redirect_stdout(output),
            contextlib.redirect_stderr(errors),
        ):
            if error is None:
                RELEASE.main()
            else:
                with self.assertRaises(SystemExit) as exit_status:
                    RELEASE.main()
                self.assertEqual(exit_status.exception.code, 2)
                self.assertIn(error, errors.getvalue())
            return output.getvalue(), run.call_args_list

    def test_valid_pair_reports_the_limit_and_uses_only_local_inspection(self):
        output, calls = self.run_gate(
            [REVISION, API, WEB, "--platform", "linux/arm64"],
            [inspect("api"), inspect("web")],
        )
        self.assertIn("Signatures, provenance and SBOM were not verified", output)
        self.assertEqual([call.args[0] for call in calls], [
            ["docker", "image", "inspect", "--format", "{{json .}}", API],
            ["docker", "image", "inspect", "--format", "{{json .}}", WEB],
        ])

    def test_rejects_same_digest_or_mutable_reference_before_inspecting(self):
        for bad_web in [API, "registry.example.test/starter/web:latest"]:
            with self.subTest(ref=bad_web):
                _, calls = self.run_gate(
                    [REVISION, API, bad_web], [], "Expected a distinct immutable web image reference",
                )
                self.assertEqual(calls, [])

    def test_rejects_wrong_reviewed_revision_and_swapped_components(self):
        for image, complaint in [
            (inspect("web", revision="e" * 40), "does not match the reviewed revision"),
            (inspect("api"), "labeled for a different component"),
        ]:
            with self.subTest(complaint=complaint):
                self.run_gate([REVISION, API, WEB], [inspect("api"), image], complaint)

    def test_rejects_platform_mismatch(self):
        self.run_gate(
            [REVISION, API, WEB, "--platform", "linux/amd64"],
            [inspect("api")],
            "not for linux/amd64",
        )

    def test_fails_without_a_valid_local_image(self):
        for error, complaint in [
            (FileNotFoundError(), "Docker CLI is required"),
            (subprocess.CompletedProcess([], 1, "", ""), "not available locally"),
            (subprocess.CompletedProcess([], 0, "broken", ""), "Unable to read api release metadata"),
        ]:
            with self.subTest(complaint=complaint):
                self.run_gate([REVISION, API, WEB], [error], complaint)


if __name__ == "__main__":
    unittest.main()
