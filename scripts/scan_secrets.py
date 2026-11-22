"""Scan Git-visible source and history without scanning installed dependencies."""

import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    scanner = shutil.which("gitleaks")
    if scanner is None:
        print("Gitleaks must be available on PATH.", file=sys.stderr)
        return 1
    result = subprocess.run(
        ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        cwd=root,
        capture_output=True,
        check=True,
    )
    cache = root / ".cache"
    cache.mkdir(exist_ok=True)
    flags = [
        "--config",
        str(root / ".gitleaks.toml"),
        "--redact=100",
        "--no-banner",
        "--ignore-gitleaks-allow",
    ]
    with tempfile.TemporaryDirectory(prefix="secret-scan-", dir=cache) as directory:
        snapshot = Path(directory).resolve()
        if not snapshot.is_relative_to(cache.resolve()):
            raise RuntimeError("Invalid scan snapshot location.")
        for entry in set(result.stdout.split(b"\0")) - {b""}:
            relative = Path(os.fsdecode(entry))
            source = root / relative
            if not source.resolve().is_relative_to(root) or source.is_symlink():
                raise RuntimeError("Source path escapes the workspace or is a symlink.")
            if not source.is_file():
                continue  # Deleted tracked files are absent from the working tree.
            target = snapshot / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
        scan = subprocess.run([scanner, "dir", *flags, str(snapshot)], cwd=root)
        if scan.returncode:
            return scan.returncode
    return subprocess.run(
        [scanner, "git", "--log-opts=--all", *flags, str(root)],
        cwd=root,
    ).returncode


if __name__ == "__main__":
    sys.exit(main())
