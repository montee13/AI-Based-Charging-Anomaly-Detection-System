"""
Thread-safe Simulation, Universal ML Inference, and SQLite Persistence Coordinator.
"""

from __future__ import annotations

import threading
import time
from typing import Any, Dict, List, Optional

from backend.database.db import DatabaseManager
from backend.models.anomaly_detector import ChargingAnomalyDetector
from backend.models.train_model import train_and_evaluate
from backend.simulation.battery_profiles import (
    BatteryProfile,
    DEFAULT_PROFILE,
    PRESET_PROFILES,
    parse_profile,
)
from backend.simulation.sensor_simulator import ChargingSimulator, FAULT_MODES


class MonitoringService:
    def __init__(self, tick_interval_sec: float = 1.5) -> None:
        self.tick_interval_sec = tick_interval_sec
        self.lock = threading.RLock()
        self.db = DatabaseManager()
        self.detector = ChargingAnomalyDetector()
        if not self.detector.is_ready():
            train_and_evaluate()
            self.detector.load()

        self.profile: BatteryProfile = DEFAULT_PROFILE
        self.simulator = ChargingSimulator(profile=self.profile, initial_soc=24.0)
        self.db.close_active_sessions()
        self.current_session = self.db.create_session(
            initial_soc=self.simulator.soc,
            battery_name=self.profile.name,
            battery_profile=self.profile.to_dict(),
        )
        self.latest_combined: Optional[Dict[str, Any]] = None

        self._step_locked(advance_even_if_paused=True)

        self._stop_event = threading.Event()
        self._thread = threading.Thread(target=self._background_loop, daemon=True, name="sim-loop")
        self._thread.start()

    def _background_loop(self) -> None:
        while not self._stop_event.is_set():
            time.sleep(self.tick_interval_sec)
            with self.lock:
                if self.simulator.running:
                    self._step_locked()

    def _step_locked(self, advance_even_if_paused: bool = False) -> Dict[str, Any]:
        reading_obj = self.simulator.step(dt_seconds=2, advance_even_if_paused=advance_even_if_paused)
        reading_dict = reading_obj.to_dict()
        prediction = self.detector.predict(reading_dict, profile=self.profile)

        if prediction["classification"] == "ANOMALY" and reading_dict["charging_status"] != "Charging interrupted":
            reading_dict["charging_status"] = "Abnormal charging"

        persisted = self.db.insert_reading_and_alert(
            session_id=self.current_session["id"],
            reading=reading_dict,
            prediction=prediction,
        )
        saved_reading = persisted["reading"]
        self.latest_combined = saved_reading
        self.current_session = self.db.get_session(self.current_session["id"]) or self.current_session
        return saved_reading

    def start(self) -> Dict[str, Any]:
        with self.lock:
            self.simulator.start()
            self.db.update_session_status(self.current_session["id"], "ACTIVE")
            self._step_locked()
            return self.get_live_snapshot()

    def pause(self) -> Dict[str, Any]:
        with self.lock:
            self.simulator.pause()
            self.db.update_session_status(self.current_session["id"], "PAUSED")
            return self.get_live_snapshot()

    def interrupt(self) -> Dict[str, Any]:
        with self.lock:
            self.simulator.interrupt()
            self.db.update_session_status(self.current_session["id"], "INTERRUPTED")
            self._step_locked(advance_even_if_paused=False)
            return self.get_live_snapshot()

    def reset(self, initial_soc: float = 24.0, auto_start: bool = False) -> Dict[str, Any]:
        with self.lock:
            self.db.update_session_status(self.current_session["id"], "COMPLETED", ended=True)
            self.simulator.reset(initial_soc=initial_soc)
            if auto_start:
                self.simulator.start()
            self.current_session = self.db.create_session(
                initial_soc=self.simulator.soc,
                battery_name=self.profile.name,
                battery_profile=self.profile.to_dict(),
            )
            self._step_locked(advance_even_if_paused=True)
            return self.get_live_snapshot()

    def set_profile(self, profile_payload: Dict[str, Any], initial_soc: float = 24.0) -> Dict[str, Any]:
        new_prof = parse_profile(profile_payload)
        with self.lock:
            was_running = self.simulator.running
            self.db.update_session_status(self.current_session["id"], "COMPLETED", ended=True)
            self.profile = new_prof
            self.simulator.set_profile(new_prof, initial_soc=initial_soc)
            if was_running:
                self.simulator.start()
            self.current_session = self.db.create_session(
                initial_soc=self.simulator.soc,
                battery_name=self.profile.name,
                battery_profile=self.profile.to_dict(),
            )
            self._step_locked(advance_even_if_paused=True)
            return self.get_live_snapshot()

    def set_fault_mode(self, mode: str) -> Dict[str, Any]:
        if mode not in FAULT_MODES:
            raise ValueError(f"Unsupported fault mode '{mode}'. Must be one of {FAULT_MODES}")
        with self.lock:
            self.simulator.set_fault_mode(mode)
            if not self.simulator.running and not self.simulator.interrupted:
                self._step_locked(advance_even_if_paused=True)
            else:
                self._step_locked()
            return self.get_live_snapshot()

    def manual_step(self) -> Dict[str, Any]:
        with self.lock:
            self._step_locked(advance_even_if_paused=True)
            return self.get_live_snapshot()

    def analyze_external(
        self,
        readings: List[Dict[str, Any]],
        profile_payload: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        prof = parse_profile(profile_payload) if profile_payload else self.profile
        results: List[Dict[str, Any]] = []
        prev_v: Optional[float] = None
        prev_i: Optional[float] = None
        prev_t: Optional[float] = None
        anomaly_count = 0

        for idx, raw in enumerate(readings):
            v = float(raw["voltage"])
            i = float(raw["current"])
            t = float(raw["temperature"])
            soc = float(raw.get("soc", 50.0))
            power = float(raw.get("power", round(v * i, 2)))

            dv = float(raw["delta_voltage"]) if "delta_voltage" in raw and raw["delta_voltage"] != "" else (v - prev_v if prev_v is not None else 0.0)
            di = float(raw["delta_current"]) if "delta_current" in raw and raw["delta_current"] != "" else (i - prev_i if prev_i is not None else 0.0)
            dt = float(raw["delta_temperature"]) if "delta_temperature" in raw and raw["delta_temperature"] != "" else (t - prev_t if prev_t is not None else 0.0)

            prev_v, prev_i, prev_t = v, i, t

            item = {
                "index": idx + 1,
                "timestamp": raw.get("timestamp") or f"Row {idx + 1}",
                "voltage": round(v, 3),
                "current": round(i, 3),
                "temperature": round(t, 2),
                "power": round(power, 2),
                "soc": round(soc, 2),
                "delta_voltage": round(dv, 3),
                "delta_current": round(di, 3),
                "delta_temperature": round(dt, 3),
                "charging_status": raw.get("charging_status", "Charging"),
            }
            pred = self.detector.predict(item, profile=prof)
            if pred["classification"] == "ANOMALY":
                anomaly_count += 1
            results.append({**item, **pred})

        return {
            "battery_profile": prof.to_dict(),
            "total_analyzed": len(results),
            "anomaly_count": anomaly_count,
            "normal_count": len(results) - anomaly_count,
            "results": results,
        }

    def get_profiles(self) -> Dict[str, Any]:
        with self.lock:
            return {
                "active_profile": self.profile.to_dict(),
                "presets": [p.to_dict() for p in PRESET_PROFILES.values()],
            }

    def get_live_snapshot(self, history_limit: int = 60, alerts_limit: int = 25) -> Dict[str, Any]:
        with self.lock:
            session_id = self.current_session["id"]
            session = self.db.get_session(session_id) or self.current_session
            history = self.db.get_readings(session_id=session_id, limit=history_limit, ascending=True)
            alerts = self.db.get_alerts(limit=alerts_limit)
            summary = self.db.get_summary_stats()
            latest = self.latest_combined or (history[-1] if history else None)

            return {
                "battery_profile": self.profile.to_dict(),
                "presets": [p.to_dict() for p in PRESET_PROFILES.values()],
                "simulation_state": {
                    "running": self.simulator.running,
                    "interrupted": self.simulator.interrupted,
                    "fault_mode": self.simulator.fault_mode,
                    "active_fault_detail": (
                        self.simulator.active_random_fault
                        if self.simulator.fault_mode == "random_anomaly"
                        else self.simulator.fault_mode
                    ),
                    "tick_count": self.simulator.tick_count,
                    "session_id": session_id,
                    "session_uid": session["session_uid"],
                },
                "latest": latest,
                "history": history,
                "alerts": alerts,
                "session": session,
                "summary": summary,
                "model_status": {
                    "ready": self.detector.is_ready(),
                    "algorithm": "Universal Isolation Forest",
                    "n_estimators": self.detector.metrics.get("hyperparameters", {}).get("n_estimators", 300),
                },
            }

    def retrain_model(self) -> Dict[str, Any]:
        with self.lock:
            metrics = train_and_evaluate()
            self.detector.load()
            return metrics

    def shutdown(self) -> None:
        self._stop_event.set()
