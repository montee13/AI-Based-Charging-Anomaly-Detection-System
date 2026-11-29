"""
ADB Manager — wraps Android Debug Bridge CLI calls via subprocess.

Safe read-only commands only. Never executes destructive ADB commands.
Handles: missing ADB, unauthorized devices, disconnections, manufacturer differences.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import threading
from typing import Any, Dict, List, Optional


ADB_TIMEOUT_SEC = 5  # max seconds per ADB command


def _run_adb(*args: str, timeout: int = ADB_TIMEOUT_SEC) -> tuple[int, str, str]:
    """Run an ADB command. Returns (returncode, stdout, stderr)."""
    adb_bin = shutil.which("adb") or "adb"
    try:
        result = subprocess.run(
            [adb_bin, *args],
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return result.returncode, result.stdout.strip(), result.stderr.strip()
    except FileNotFoundError:
        return -1, "", "ADB not found. Install Android SDK Platform Tools and add to PATH."
    except subprocess.TimeoutExpired:
        return -2, "", f"ADB command timed out after {timeout}s."
    except Exception as exc:  # noqa: BLE001
        return -3, "", str(exc)


def adb_available() -> bool:
    """Return True if ADB binary is reachable."""
    code, _, _ = _run_adb("version", timeout=3)
    return code == 0


def adb_version() -> Optional[str]:
    code, out, _ = _run_adb("version", timeout=3)
    if code != 0:
        return None
    m = re.search(r"Android Debug Bridge version (.+)", out)
    return m.group(1).strip() if m else out.split("\n")[0]


def list_devices() -> List[Dict[str, Any]]:
    """
    Return list of connected devices parsed from `adb devices -l`.

    Each entry:
        serial, state, authorized, model, product, transport_id
    """
    code, out, err = _run_adb("devices", "-l")
    if code != 0:
        return []

    devices: List[Dict[str, Any]] = []
    for line in out.splitlines():
        line = line.strip()
        if not line or line.startswith("List of"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        serial = parts[0]
        state = parts[1]  # "device", "unauthorized", "offline", "no permissions"
        authorized = state == "device"

        # Parse key:value pairs (product:xxx model:xxx device:xxx transport_id:N)
        kv: Dict[str, str] = {}
        for token in parts[2:]:
            if ":" in token:
                k, _, v = token.partition(":")
                kv[k] = v

        devices.append(
            {
                "serial": serial,
                "state": state,
                "authorized": authorized,
                "model": kv.get("model", "Unknown").replace("_", " "),
                "product": kv.get("product", ""),
                "device_code": kv.get("device", ""),
                "transport_id": kv.get("transport_id", ""),
            }
        )
    return devices


def get_device_model(serial: str) -> str:
    """Read ro.product.model from the device."""
    code, out, _ = _run_adb("-s", serial, "shell", "getprop", "ro.product.model")
    return out.strip() if code == 0 and out.strip() else "Unknown"


def get_device_manufacturer(serial: str) -> str:
    code, out, _ = _run_adb("-s", serial, "shell", "getprop", "ro.product.manufacturer")
    return out.strip() if code == 0 and out.strip() else "Unknown"


def get_android_version(serial: str) -> str:
    code, out, _ = _run_adb("-s", serial, "shell", "getprop", "ro.build.version.release")
    return out.strip() if code == 0 and out.strip() else "Unknown"


def dumpsys_battery(serial: str) -> Optional[Dict[str, Any]]:
    """
    Run `adb shell dumpsys battery` on the target device.
    Returns a raw key-value dict. Never fabricates missing fields.
    """
    code, out, err = _run_adb("-s", serial, "shell", "dumpsys", "battery")
    if code != 0 or not out:
        return None

    parsed: Dict[str, Any] = {}
    for line in out.splitlines():
        line = line.strip()
        if ":" not in line:
            continue
        key, _, val = line.partition(":")
        key = key.strip().lower().replace(" ", "_")
        val = val.strip()
        parsed[key] = val

    return parsed if parsed else None


# ── Mock data for offline testing ───────────────────────────────────────────

MOCK_DEVICE = {
    "serial": "MOCK-DEVICE-001",
    "state": "device",
    "authorized": True,
    "model": "Google Pixel 7 (Mock)",
    "product": "mock_panther",
    "device_code": "panther",
    "transport_id": "1",
    "is_mock": True,
}

_mock_tick = 0
_mock_lock = threading.Lock()


def mock_dumpsys_battery() -> Dict[str, Any]:
    """Generate realistic-looking mock battery dump for offline testing."""
    import math
    import random

    global _mock_tick
    with _mock_lock:
        _mock_tick += 1
        t = _mock_tick

    soc = min(100, 20 + (t * 0.4))
    voltage_mv = int(3600 + soc * 12 + random.uniform(-20, 20))
    temperature_c = 24.0 + (soc / 100) * 8 + random.uniform(-0.3, 0.3)
    current_ua = int(-980_000 + random.uniform(-20000, 20000)) if soc < 95 else int(-150_000 + random.uniform(-5000, 5000))
    charge_counter = int(soc * 29.5)  # ~2950 mAh capacity

    return {
        "ac_powered": "false",
        "usb_powered": "true",
        "wireless_powered": "false",
        "max_charging_current": "900000",
        "max_charging_voltage": "5000000",
        "charge_counter": str(charge_counter * 1000),
        "status": "2",           # 2=Charging, 3=Discharging, 4=Not charging, 5=Full
        "health": "2",           # 2=Good
        "present": "true",
        "level": str(int(soc)),
        "scale": "100",
        "voltage": str(voltage_mv),
        "temperature": str(int(temperature_c * 10)),
        "technology": "Li-ion",
        "current_now": str(current_ua),
        "_is_mock": "true",
    }
