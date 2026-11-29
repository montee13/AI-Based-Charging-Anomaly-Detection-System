"""
Device Monitor Service — thread-safe background polling loop for a connected
Android device via ADB. Integrates with the existing DatabaseManager and the
new SmartphoneAnomalyDetector.

Responsibilities:
  - Detect / list connected ADB devices
  - Poll `dumpsys battery` at configurable interval
  - Parse telemetry, run anomaly detection, persist to DB
  - Provide thread-safe snapshot for the Flask API
  - Handle disconnections / unauthorized states gracefully
  - Support mock mode when no physical device is available
"""

from __future__ import annotations

import threading
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from backend.database.db import DatabaseManager
from backend.device.adb_manager import (
    adb_available,
    adb_version,
    dumpsys_battery,
    get_android_version,
    get_device_manufacturer,
    get_device_model,
    list_devices,
    mock_dumpsys_battery,
    MOCK_DEVICE,
)
from backend.device.battery_telemetry import parse_battery_telemetry
from backend.device.smartphone_anomaly_detector import get_detector


POLL_INTERVAL_SEC = 3.0   # how often to poll the device


class DeviceMonitorService:
    """Thread-safe service for real Android device battery monitoring."""

    def __init__(self, db: Optional[DatabaseManager] = None) -> None:
        self._lock = threading.RLock()
        self.db = db or DatabaseManager()
        self.detector = get_detector()

        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None

        self._active_serial: Optional[str] = None
        self._use_mock: bool = False
        self._session_id: Optional[int] = None
        self._session_uid: Optional[str] = None
        self._running: bool = False

        self._latest_telemetry: Optional[Dict[str, Any]] = None
        self._latest_prediction: Optional[Dict[str, Any]] = None
        self._prev_telemetry: Optional[Dict[str, Any]] = None
        self._history: List[Dict[str, Any]] = []  # last 60 readings
        self._anomaly_history: List[Dict[str, Any]] = []  # last 50 anomalies
        self._tick: int = 0
        self._start_time: Optional[str] = None

    # ── Device discovery ─────────────────────────────────────────────────────

    def scan_devices(self) -> Dict[str, Any]:
        """Return ADB availability + list of connected devices."""
        available = adb_available()
        version = adb_version() if available else None
        devices = list_devices() if available else []

        # Enrich each authorised device with model/manufacturer
        for d in devices:
            if d.get("authorized"):
                serial = d["serial"]
                if not d["model"] or d["model"] == "Unknown":
                    d["model"] = get_device_model(serial)
                d["manufacturer"] = get_device_manufacturer(serial)
                d["android_version"] = get_android_version(serial)
            else:
                d["manufacturer"] = ""
                d["android_version"] = ""

        return {
            "adb_available": available,
            "adb_version": version,
            "devices": devices,
            "mock_available": True,
        }

    # ── Start / Stop ─────────────────────────────────────────────────────────

    def start_monitoring(self, serial: str, use_mock: bool = False) -> Dict[str, Any]:
        """Start background polling for the given device serial."""
        with self._lock:
            if self._running:
                self.stop_monitoring()

            self._active_serial = serial
            self._use_mock = use_mock
            self._running = True
            self._tick = 0
            self._prev_telemetry = None
            self._history = []
            self._start_time = datetime.now(timezone.utc).isoformat()

            # Create a DB session for this monitoring run
            device_name = "Mock Device" if use_mock else serial
            self._session_id = self.db.create_device_session(
                serial=serial,
                device_name=device_name,
                is_mock=use_mock,
            )
            self._session_uid = self._session_id  # use id as uid for now

            self._stop_event.clear()
            self._thread = threading.Thread(
                target=self._poll_loop, daemon=True, name=f"adb-poll-{serial[:8]}"
            )
            self._thread.start()

        return self.get_snapshot()

    def stop_monitoring(self) -> Dict[str, Any]:
        """Stop background polling cleanly."""
        with self._lock:
            self._stop_event.set()
            self._running = False
            if self._session_id:
                self.db.close_device_session(self._session_id)
            self._session_id = None

        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=5.0)
        return self.get_snapshot()

    # ── Background polling ───────────────────────────────────────────────────

    def _poll_loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self._do_poll()
            except Exception:  # noqa: BLE001
                pass
            self._stop_event.wait(timeout=POLL_INTERVAL_SEC)

    def _do_poll(self) -> None:
        serial = self._active_serial
        use_mock = self._use_mock

        # Fetch raw dumpsys
        if use_mock:
            raw = mock_dumpsys_battery()
            is_mock = True
        else:
            raw = dumpsys_battery(serial)
            is_mock = False

        if raw is None:
            # Device disconnected or error — stop monitoring
            with self._lock:
                self._running = False
                self._stop_event.set()
            return

        telemetry = parse_battery_telemetry(raw, is_mock=is_mock)

        with self._lock:
            prev = self._prev_telemetry
            prediction = self.detector.predict(serial, telemetry, prev)
            self._tick += 1

            # Add tick metadata
            telemetry["tick"] = self._tick
            telemetry["session_id"] = self._session_id
            telemetry["serial"] = serial

            # Keep rolling history
            self._history.append({**telemetry, **prediction})
            if len(self._history) > 60:
                self._history = self._history[-60:]

            if prediction["classification"] == "ANOMALY":
                self._anomaly_history.append({
                    "tick": self._tick,
                    "timestamp": telemetry["timestamp"],
                    **{k: telemetry.get(k) for k in ("soc", "voltage_v", "temperature_c", "current_ma")},
                    **prediction,
                })
                if len(self._anomaly_history) > 50:
                    self._anomaly_history = self._anomaly_history[-50:]

            self._latest_telemetry = telemetry
            self._latest_prediction = prediction
            self._prev_telemetry = telemetry

        # Persist to DB
        if self._session_id:
            self.db.insert_device_reading(self._session_id, telemetry, prediction)

        # Accumulate confirmed-normal readings for baseline
        if prediction["classification"] == "NORMAL":
            self.detector.record_normal(serial, telemetry, prev)

    # ── Snapshot ─────────────────────────────────────────────────────────────

    def get_snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "running": self._running,
                "serial": self._active_serial,
                "use_mock": self._use_mock,
                "tick": self._tick,
                "session_id": self._session_id,
                "start_time": self._start_time,
                "latest_telemetry": self._latest_telemetry,
                "latest_prediction": self._latest_prediction,
                "history": list(self._history[-60:]),
                "anomaly_history": list(self._anomaly_history[-20:]),
                "baseline_samples": self.detector.normal_sample_count(
                    self._active_serial or ""
                ),
            }

    def is_running(self) -> bool:
        with self._lock:
            return self._running


# ── Module-level singleton ────────────────────────────────────────────────────

_service: Optional[DeviceMonitorService] = None
_service_lock = threading.Lock()


def get_device_service() -> DeviceMonitorService:
    global _service
    with _service_lock:
        if _service is None:
            _service = DeviceMonitorService()
    return _service
