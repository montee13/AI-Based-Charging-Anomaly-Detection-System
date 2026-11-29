"""
Smartphone-Specific Anomaly Detection Pipeline.

SEPARATE from the 48V CC-CV Isolation Forest model — that model was trained on
industrial battery charging profiles and must NOT be applied to phone telemetry.

This pipeline uses:
  1. Safety threshold hard-rules (temperature, voltage, SOC drop)
  2. Isolation Forest trained on collected normal smartphone sessions
  3. Fallback heuristic scoring when < MIN_SAMPLES normal readings exist

Features used (all dimensionless / normalised for device-agnostic generality):
  - soc_norm       : SOC / 100
  - voltage_norm   : voltage_v / NOMINAL_PHONE_VOLTAGE (3.85 V)
  - temp_norm      : temperature_c / NOMINAL_TEMP (25 °C)
  - dsoc           : SOC delta since last reading
  - dvoltage       : voltage delta since last reading (V)
  - dtemp          : temperature delta since last reading (°C)
  - current_norm   : current_ma / NOMINAL_CURRENT (1500 mA) — 0 when unavailable
  - charging_flag  : 1.0 if charging, 0.0 otherwise
"""

from __future__ import annotations

import json
import os
import threading
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, List, Optional, Tuple

import numpy as np

try:
    from sklearn.ensemble import IsolationForest
    from sklearn.preprocessing import StandardScaler
    _SKLEARN_OK = True
except ImportError:
    _SKLEARN_OK = False


# ── Constants ────────────────────────────────────────────────────────────────

NOMINAL_PHONE_VOLTAGE = 3.85   # V  (generic Li-ion cell)
NOMINAL_TEMP          = 25.0   # °C
NOMINAL_CURRENT_MA    = 1500.0 # mA typical phone fast-charge

# Safety thresholds (hard rules — override ML)
TEMP_CRITICAL  = 45.0   # °C
TEMP_WARNING   = 40.0   # °C
VOLTAGE_LOW    = 3.0    # V  (cell level — most phones ≈3.0–4.4 V)
VOLTAGE_HIGH   = 4.45   # V
SOC_DROP_CRIT  = -10.0  # % per reading (charging interrupted suddenly)
SOC_DROP_WARN  = -5.0   # %

MIN_SAMPLES_FOR_ML = 30  # minimum normal readings before IF training is useful

HISTORY_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "data", "smartphone_normal_history.json")
)


# ── Feature extraction ────────────────────────────────────────────────────────

def _extract_features(reading: Dict[str, Any], prev: Optional[Dict[str, Any]]) -> np.ndarray:
    soc = reading.get("soc") or 50.0
    voltage = reading.get("voltage_v") or NOMINAL_PHONE_VOLTAGE
    temp = reading.get("temperature_c") or NOMINAL_TEMP
    current = reading.get("current_ma") or 0.0
    is_charging = 1.0 if "charg" in str(reading.get("battery_status", "")).lower() else 0.0

    if prev:
        dsoc     = soc     - (prev.get("soc")           or soc)
        dvoltage = voltage - (prev.get("voltage_v")     or voltage)
        dtemp    = temp    - (prev.get("temperature_c") or temp)
    else:
        dsoc = dvoltage = dtemp = 0.0

    return np.array([
        soc / 100.0,
        voltage / NOMINAL_PHONE_VOLTAGE,
        temp / NOMINAL_TEMP,
        dsoc,
        dvoltage,
        dtemp,
        current / NOMINAL_CURRENT_MA,
        is_charging,
    ], dtype=float)


# ── Hard-rule safety checks ───────────────────────────────────────────────────

def _safety_check(reading: Dict[str, Any], prev: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Return a forced anomaly result if hard safety thresholds are exceeded, else None."""
    temp = reading.get("temperature_c")
    voltage = reading.get("voltage_v")
    soc = reading.get("soc")

    reasons: List[str] = []
    severity = "NORMAL"
    score = 0.0

    if temp is not None:
        if temp >= TEMP_CRITICAL:
            reasons.append(f"Battery temperature {temp:.1f}°C exceeds critical threshold ({TEMP_CRITICAL}°C).")
            severity = "CRITICAL"
            score = max(score, 0.92)
        elif temp >= TEMP_WARNING:
            reasons.append(f"Battery temperature {temp:.1f}°C is elevated (warning threshold {TEMP_WARNING}°C).")
            if severity == "NORMAL":
                severity = "WARNING"
            score = max(score, 0.65)

    if voltage is not None:
        if voltage > VOLTAGE_HIGH:
            reasons.append(f"Cell voltage {voltage:.3f}V exceeds safe maximum ({VOLTAGE_HIGH}V).")
            severity = "CRITICAL"
            score = max(score, 0.95)
        elif voltage < VOLTAGE_LOW:
            reasons.append(f"Cell voltage {voltage:.3f}V is critically low ({VOLTAGE_LOW}V).")
            severity = "CRITICAL"
            score = max(score, 0.88)

    if soc is not None and prev and prev.get("soc") is not None:
        dsoc = soc - prev["soc"]
        if dsoc <= SOC_DROP_CRIT:
            reasons.append(f"SOC dropped {dsoc:.1f}% in one reading — possible charging interruption or battery fault.")
            severity = "CRITICAL"
            score = max(score, 0.85)
        elif dsoc <= SOC_DROP_WARN:
            reasons.append(f"Unusual SOC drop of {dsoc:.1f}% while monitoring is active.")
            if severity == "NORMAL":
                severity = "WARNING"
            score = max(score, 0.60)

    if not reasons:
        return None

    return {
        "classification": "ANOMALY",
        "severity": severity,
        "anomaly_score": round(score, 4),
        "fault_category": "Safety Threshold Exceeded",
        "explanation": " | ".join(reasons) + " ⚠️ Potential abnormality detected — not a confirmed hardware failure.",
        "source": "hard_rule",
    }


# ── Isolation Forest wrapper ──────────────────────────────────────────────────

class SmartphoneAnomalyDetector:
    """
    Device-specific unsupervised anomaly detector for smartphone battery telemetry.

    Maintains a rolling history of normal readings per device (keyed by serial).
    Trains an Isolation Forest when enough samples are available.
    Falls back to heuristic scoring otherwise.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        # {serial: deque of feature vectors (normal readings)}
        self._normal_history: Dict[str, Deque[np.ndarray]] = {}
        # {serial: (IsolationForest, StandardScaler)}
        self._models: Dict[str, Tuple[Any, Any]] = {}
        self._load_history()

    # ── Persistence ──────────────────────────────────────────────────────────

    def _load_history(self) -> None:
        try:
            if os.path.exists(HISTORY_PATH):
                with open(HISTORY_PATH, "r", encoding="utf-8") as f:
                    data = json.load(f)
                for serial, vecs in data.items():
                    self._normal_history[serial] = deque(
                        [np.array(v, dtype=float) for v in vecs], maxlen=2000
                    )
        except Exception:  # noqa: BLE001
            pass

    def _save_history(self) -> None:
        try:
            os.makedirs(os.path.dirname(HISTORY_PATH), exist_ok=True)
            snapshot = {
                serial: [v.tolist() for v in dq]
                for serial, dq in self._normal_history.items()
            }
            with open(HISTORY_PATH, "w", encoding="utf-8") as f:
                json.dump(snapshot, f)
        except Exception:  # noqa: BLE001
            pass

    # ── Training ─────────────────────────────────────────────────────────────

    def _fit(self, serial: str) -> None:
        """Train/retrain IF on accumulated normal readings for this serial."""
        if not _SKLEARN_OK:
            return
        history = self._normal_history.get(serial, deque())
        if len(history) < MIN_SAMPLES_FOR_ML:
            return
        X = np.vstack(list(history))
        scaler = StandardScaler()
        X_scaled = scaler.fit_transform(X)
        clf = IsolationForest(
            n_estimators=100,
            contamination=0.05,
            random_state=42,
            max_samples=min(256, len(X)),
        )
        clf.fit(X_scaled)
        self._models[serial] = (clf, scaler)

    def record_normal(self, serial: str, reading: Dict[str, Any], prev: Optional[Dict[str, Any]] = None) -> None:
        """Add a confirmed-normal reading to this device's baseline."""
        feat = _extract_features(reading, prev)
        with self._lock:
            if serial not in self._normal_history:
                self._normal_history[serial] = deque(maxlen=2000)
            self._normal_history[serial].append(feat)
            # Retrain every 10 new samples
            if len(self._normal_history[serial]) % 10 == 0:
                self._fit(serial)
            self._save_history()

    def normal_sample_count(self, serial: str) -> int:
        with self._lock:
            return len(self._normal_history.get(serial, []))

    # ── Prediction ───────────────────────────────────────────────────────────

    def predict(
        self,
        serial: str,
        reading: Dict[str, Any],
        prev: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """
        Analyse a single telemetry reading.
        Returns standardised prediction dict.
        """
        # 1. Hard safety rules first
        hard = _safety_check(reading, prev)
        if hard:
            return hard

        feat = _extract_features(reading, prev)

        with self._lock:
            model_pair = self._models.get(serial)
            n_samples = len(self._normal_history.get(serial, []))

        # 2. If trained model available → use IF
        if model_pair is not None and _SKLEARN_OK:
            clf, scaler = model_pair
            x = scaler.transform(feat.reshape(1, -1))
            pred = clf.predict(x)[0]          # 1=normal, -1=anomaly
            raw_score = clf.decision_function(x)[0]  # higher = more normal
            # Map decision_function to [0, 1] anomaly score (1=worst)
            anomaly_score = float(np.clip(0.5 - raw_score / 2.0, 0.0, 1.0))

            if pred == -1:
                explanation = _build_explanation(reading, prev, anomaly_score)
                return {
                    "classification": "ANOMALY",
                    "severity": "CRITICAL" if anomaly_score >= 0.75 else "WARNING",
                    "anomaly_score": round(anomaly_score, 4),
                    "fault_category": "Unusual Charging Pattern",
                    "explanation": explanation + " ⚠️ Potential abnormality — not a confirmed hardware failure.",
                    "source": "isolation_forest",
                }
            return _normal_result(anomaly_score, n_samples)

        # 3. Heuristic fallback (insufficient baseline)
        score, reasons = _heuristic_score(reading, prev)
        if score >= 0.5:
            return {
                "classification": "ANOMALY",
                "severity": "WARNING",
                "anomaly_score": round(score, 4),
                "fault_category": "Heuristic Anomaly",
                "explanation": (" | ".join(reasons) if reasons else "Unusual readings detected.")
                              + f" (Heuristic — only {n_samples}/{MIN_SAMPLES_FOR_ML} baseline samples collected.)"
                              + " ⚠️ Potential abnormality — not a confirmed hardware failure.",
                "source": "heuristic",
            }
        return _normal_result(score, n_samples)


def _normal_result(score: float, n_samples: int) -> Dict[str, Any]:
    return {
        "classification": "NORMAL",
        "severity": "NORMAL",
        "anomaly_score": round(max(0.0, score), 4),
        "fault_category": "Normal Operation",
        "explanation": f"Battery telemetry within expected parameters. Baseline: {n_samples} normal samples.",
        "source": "isolation_forest" if n_samples >= MIN_SAMPLES_FOR_ML else "heuristic",
    }


def _heuristic_score(reading: Dict[str, Any], prev: Optional[Dict[str, Any]]) -> Tuple[float, List[str]]:
    """Simple rule-based score when ML model is not ready."""
    score = 0.0
    reasons: List[str] = []

    temp = reading.get("temperature_c")
    if temp is not None:
        if temp > 38:
            score += 0.3
            reasons.append(f"Temperature elevated at {temp:.1f}°C.")
        if temp > 42:
            score += 0.3
            reasons.append(f"Temperature high at {temp:.1f}°C.")

    voltage = reading.get("voltage_v")
    if voltage is not None:
        if voltage > 4.35 or voltage < 3.1:
            score += 0.4
            reasons.append(f"Voltage {voltage:.3f}V outside typical phone range.")

    if prev:
        soc = reading.get("soc")
        p_soc = prev.get("soc")
        if soc is not None and p_soc is not None:
            dsoc = soc - p_soc
            if dsoc < -3:
                score += 0.3
                reasons.append(f"SOC dropped {dsoc:.1f}% unexpectedly.")

    return min(1.0, score), reasons


def _build_explanation(reading: Dict[str, Any], prev: Optional[Dict[str, Any]], score: float) -> str:
    parts: List[str] = []
    temp = reading.get("temperature_c")
    voltage = reading.get("voltage_v")
    soc = reading.get("soc")
    current = reading.get("current_ma")

    if temp and temp > 38:
        parts.append(f"Temperature {temp:.1f}°C is elevated.")
    if voltage:
        if voltage > 4.35:
            parts.append(f"Voltage {voltage:.3f}V is unusually high for a phone cell.")
        elif voltage < 3.2:
            parts.append(f"Voltage {voltage:.3f}V is low.")
    if prev and soc is not None and prev.get("soc") is not None:
        dsoc = soc - prev["soc"]
        if dsoc < -2:
            parts.append(f"SOC changed by {dsoc:.1f}%.")
    if current and current > 3000:
        parts.append(f"Unusually high current {current:.0f} mA detected.")

    if not parts:
        parts.append(f"Isolation Forest anomaly score {score:.2f} exceeds learned normal boundary.")

    return " ".join(parts)


# ── Module-level singleton ────────────────────────────────────────────────────

_detector = SmartphoneAnomalyDetector()


def get_detector() -> SmartphoneAnomalyDetector:
    return _detector
