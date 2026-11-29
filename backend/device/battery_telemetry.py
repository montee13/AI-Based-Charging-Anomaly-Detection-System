"""
Battery Telemetry Parser — converts raw `dumpsys battery` output into
structured, typed telemetry. Handles manufacturer-specific differences.

Design rules:
  - Never fabricate a value. Missing fields → None.
  - Clearly separate battery-side measurements from charger-side USB data.
  - All physical units are explicit in field names (_mv, _c, _ua, _mah).
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, Optional


# Android battery status codes → human-readable
_STATUS_MAP = {
    "1": "Unknown",
    "2": "Charging",
    "3": "Discharging",
    "4": "Not charging",
    "5": "Full",
}

# Android battery health codes → human-readable
_HEALTH_MAP = {
    "1": "Unknown",
    "2": "Good",
    "3": "Overheat",
    "4": "Dead",
    "5": "Over voltage",
    "6": "Unspecified failure",
    "7": "Cold",
}


def _parse_int(val: Optional[str]) -> Optional[int]:
    if val is None:
        return None
    try:
        return int(val)
    except (ValueError, TypeError):
        return None


def _parse_float(val: Optional[str]) -> Optional[float]:
    if val is None:
        return None
    try:
        return float(val)
    except (ValueError, TypeError):
        return None


def _parse_bool(val: Optional[str]) -> Optional[bool]:
    if val is None:
        return None
    return val.strip().lower() == "true"


def parse_battery_telemetry(raw: Dict[str, Any], is_mock: bool = False) -> Dict[str, Any]:
    """
    Convert raw dumpsys key-value dict → structured telemetry dict.

    Returns a dict with explicit None for unavailable fields.
    Never invents values.
    """
    if not raw:
        return _empty_telemetry(is_mock)

    # ── Battery level / SOC ───────────────────────────────────────────────
    level_raw = _parse_int(raw.get("level"))
    scale_raw = _parse_int(raw.get("scale")) or 100
    soc: Optional[float] = round((level_raw / scale_raw) * 100, 1) if level_raw is not None else None

    # ── Voltage (dumpsys reports mV) ──────────────────────────────────────
    voltage_mv_raw = _parse_int(raw.get("voltage"))
    voltage_v: Optional[float] = round(voltage_mv_raw / 1000.0, 3) if voltage_mv_raw is not None else None

    # ── Temperature (dumpsys reports tenths of Celsius) ───────────────────
    temp_raw = _parse_int(raw.get("temperature"))
    temperature_c: Optional[float] = round(temp_raw / 10.0, 1) if temp_raw is not None else None

    # ── Current (µA, may be negative = charging inflow on some OEMs) ──────
    current_ua_raw = _parse_int(raw.get("current_now"))
    current_ma: Optional[float] = round(current_ua_raw / 1000.0, 2) if current_ua_raw is not None else None
    # Normalise sign: positive = charging current flowing in
    if current_ma is not None and current_ma < 0:
        current_ma = abs(current_ma)

    # ── Charge counter (µAh on most OEMs) ─────────────────────────────────
    charge_ctr_raw = _parse_int(raw.get("charge_counter"))
    charge_mah: Optional[float] = round(charge_ctr_raw / 1000.0, 1) if charge_ctr_raw is not None else None

    # ── Status / Health ───────────────────────────────────────────────────
    status_code = raw.get("status", "")
    health_code = raw.get("health", "")
    status_str = _STATUS_MAP.get(status_code, f"Unknown ({status_code})")
    health_str = _HEALTH_MAP.get(health_code, f"Unknown ({health_code})")

    # ── Charging source ───────────────────────────────────────────────────
    ac_powered = _parse_bool(raw.get("ac_powered"))
    usb_powered = _parse_bool(raw.get("usb_powered"))
    wireless_powered = _parse_bool(raw.get("wireless_powered"))

    if ac_powered:
        charging_source = "AC Adapter"
    elif usb_powered:
        charging_source = "USB"
    elif wireless_powered:
        charging_source = "Wireless"
    else:
        charging_source = "None / Unknown"

    # ── Max charging current/voltage (charger-side, µA / µV) ─────────────
    max_current_ua = _parse_int(raw.get("max_charging_current"))
    max_current_ma: Optional[float] = round(max_current_ua / 1000.0, 1) if max_current_ua is not None else None

    max_voltage_uv = _parse_int(raw.get("max_charging_voltage"))
    max_voltage_v: Optional[float] = round(max_voltage_uv / 1_000_000.0, 2) if max_voltage_uv is not None else None

    # ── Power estimate (battery-side) ─────────────────────────────────────
    power_w: Optional[float] = None
    if voltage_v is not None and current_ma is not None:
        power_w = round(voltage_v * current_ma / 1000.0, 3)  # W

    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        # Battery-side measurements
        "soc": soc,                        # %
        "voltage_v": voltage_v,            # V
        "temperature_c": temperature_c,    # °C
        "current_ma": current_ma,          # mA (abs, inflow positive)
        "power_w": power_w,                # W estimate
        "charge_mah": charge_mah,          # mAh remaining
        "technology": raw.get("technology"),
        "battery_status": status_str,
        "battery_health": health_str,
        "battery_present": _parse_bool(raw.get("present")),
        # Charger-side measurements (clearly labelled)
        "charging_source": charging_source,
        "charger_max_current_ma": max_current_ma,
        "charger_max_voltage_v": max_voltage_v,
        "ac_powered": ac_powered,
        "usb_powered": usb_powered,
        "wireless_powered": wireless_powered,
        # Meta
        "is_mock": is_mock or (raw.get("_is_mock") == "true"),
        "raw_status_code": status_code,
        "raw_health_code": health_code,
    }


def _empty_telemetry(is_mock: bool = False) -> Dict[str, Any]:
    return {
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "soc": None,
        "voltage_v": None,
        "temperature_c": None,
        "current_ma": None,
        "power_w": None,
        "charge_mah": None,
        "technology": None,
        "battery_status": "Unknown",
        "battery_health": "Unknown",
        "battery_present": None,
        "charging_source": "None / Unknown",
        "charger_max_current_ma": None,
        "charger_max_voltage_v": None,
        "ac_powered": None,
        "usb_powered": None,
        "wireless_powered": None,
        "is_mock": is_mock,
        "raw_status_code": "",
        "raw_health_code": "",
    }
