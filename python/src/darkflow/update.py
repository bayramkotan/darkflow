"""``darkflow update``: look up the newest release on PyPI and install it."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import urllib.request

from . import __version__

PACKAGE = "darkflowsim"
URL = f"https://pypi.org/pypi/{PACKAGE}/json"


def parse_version(text: str) -> tuple:
    """Numeric part of a version string: '0.0.3' -> (0, 0, 3)."""
    match = re.match(r"\d+(?:\.\d+)*", text.strip())
    if not match:
        raise ValueError(f"not a version number: {text!r}")
    return tuple(int(part) for part in match.group(0).split("."))


def is_newer(latest: str, current: str) -> bool:
    a, b = parse_version(latest), parse_version(current)
    width = max(len(a), len(b))
    return a + (0,) * (width - len(a)) > b + (0,) * (width - len(b))


def latest_version(timeout: float = 10.0) -> str:
    with urllib.request.urlopen(URL, timeout=timeout) as response:  # noqa: S310 (fixed https URL)
        return json.load(response)["info"]["version"]


def install_command() -> list:
    parts = sys.prefix.replace("\\", "/").split("/")
    if "pipx" in parts:
        return ["pipx", "upgrade", PACKAGE]
    return [sys.executable, "-m", "pip", "install", "--upgrade", PACKAGE]


def run_update(check: bool = False) -> int:
    print(f"darkflow {__version__}")
    try:
        latest = latest_version()
    except Exception as exc:  # network down, PyPI unreachable, bad answer
        print(f"darkflow: cannot reach PyPI: {exc}", file=sys.stderr)
        return 2
    if not is_newer(latest, __version__):
        print("You already have the newest version.")
        return 0
    print(f"New version available: {latest}")
    command = install_command()
    shown = " ".join(command)
    if check:
        print(f"Run `darkflow update` to install it ({shown}).")
        return 0
    exe = sys.argv[0].lower().endswith(".exe")
    if sys.platform == "win32" and exe and command[0] != "pipx":
        # Windows cannot replace darkflow.exe while it is running.
        print("Windows cannot replace a running program. Run this instead:")
        print(f"  python -m pip install --upgrade {PACKAGE}")
        return 0
    print(f"Running: {shown}")
    code = subprocess.call(command)
    if code != 0:
        print("The install failed. If pip says the environment is externally managed, use:", file=sys.stderr)
        print(f"  pipx upgrade {PACKAGE}", file=sys.stderr)
        print(f"  pip install --upgrade {PACKAGE} --break-system-packages", file=sys.stderr)
        return code
    print("Updated. Run `darkflow --version` to confirm.")
    return 0
