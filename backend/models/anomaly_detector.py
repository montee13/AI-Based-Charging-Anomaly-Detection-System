"""
Universal Battery-Agnostic Isolation Forest Anomaly Detector & Diagnostic Explainer.

Uses dimensionless normalized features conditioned on any `BatteryProfile`
(`v_min`, `v_max`, `i_max`, `t_ambient`, `t_max_safe`, `cv_soc`), enabling a single
trained Isolation Forest model to detect charging anomalies across ANY battery
chemistry, voltage tier (3.7V, 12V, 24V, 36V, 48V, 72V, 400V, custom), or C-rate.
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd

from backend.simulation.battery_profiles import BatteryProfile, DEFAULT_PROFILE, parse_profile
from backend.simulation.sensor_simulator import compute_expected_equilibrium_temp, compute_nominal_cc_cv


MODELS_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_MODEL_PATH = os.path.join(MODELS_DIR, "isolation_forest.joblib")
DEFAULT_SCALER_PATH = os.path.join(MODELS_DIR, "scaler.joblib")
DEFAULT_METRICS_PATH = os.path.join(MODELS_DIR, "model_metrics.json")

FEATURE_COLUMNS: List[str] = [
    "v_norm",
    "i_norm",
    "t_norm",
    "soc_norm",
    "dv_norm",
    "di_norm",
    "dt_norm",
    "v_res_norm",
    "i_res_norm",
    "t_res_norm",
]


def extract_features_dict(
    reading: Dict[str, Any],
    profile: BatteryProfile | Dict[str, Any] | None = None,
) -> Dict[str, float]:
    """
    Convert raw sensor values into dimensionless features normalized to the target battery's specs.
    """
    prof = parse_profile(profile)
    soc = float(reading["soc"])
    voltage = float(reading["voltage"])
    current = float(reading["current"])
    temperature = float(reading["temperature"])

    nom_v, nom_i = compute_nominal_cc_cv(soc, prof)
    eq_temp = compute_expected_equilibrium_temp(nom_i, prof)

    v_span = prof.v_span
    i_max = max(0.1, prof.i_max)
    t_span = prof.t_span

    return {
        "v_norm": (voltage - prof.v_min) / v_span,
        "i_norm": current / i_max,
        "t_norm": (temperature - prof.t_ambient) / t_span,
        "soc_norm": soc / 100.0,
        "dv_norm": float(reading.get("delta_voltage", 0.0)) / v_span,
        "di_norm": float(reading.get("delta_current", 0.0)) / i_max,
        "dt_norm": float(reading.get("delta_temperature", 0.0)) / t_span,
        "v_res_norm": (voltage - nom_v) / v_span,
        "i_res_norm": (current - nom_i) / i_max,
        "t_res_norm": max(0.0, (temperature - eq_temp) / t_span),
    }


def extract_feature_frame(
    readings: List[Dict[str, Any]],
    default_profile: BatteryProfile | Dict[str, Any] | None = None,
) -> pd.DataFrame:
    rows = []
    for r in readings:
        row_prof = r.get("_profile") or default_profile
        rows.append(extract_features_dict(r, row_prof))
    return pd.DataFrame(rows, columns=FEATURE_COLUMNS)


def _normalize_if_score(raw_score: float) -> float:
    prob = 1.0 / (1.0 + float(np.exp(raw_score * 16.0)))
    return round(float(np.clip(prob, 0.0, 1.0)), 4)


def explain_anomaly(
    reading: Dict[str, Any],
    features: Dict[str, float],
    severity: str,
    profile: BatteryProfile,
) -> tuple[str, str]:
    """
    Battery-agnostic engineering diagnostics executed AFTER Isolation Forest flags an anomaly/warning.
    """
    v = float(reading["voltage"])
    i = float(reading["current"])
    t = float(reading["temperature"])
    p = float(reading.get("power", v * i))
    soc = float(reading["soc"])
    dv = float(reading.get("delta_voltage", 0.0))
    di = float(reading.get("delta_current", 0.0))
    dt = float(reading.get("delta_temperature", 0.0))

    v_norm = features["v_norm"]
    i_norm = features["i_norm"]
    t_norm = features["t_norm"]
    dv_norm = features["dv_norm"]
    di_norm = features["di_norm"]
    dt_norm = features["dt_norm"]
    v_res_norm = features["v_res_norm"]
    i_res_norm = features["i_res_norm"]

    if severity == "NORMAL":
        if soc >= 99.8:
            return (
                "Normal (Standby)",
                f"{profile.name} is fully charged ({soc:.1f}% SOC) with float voltage {v:.2f} V and trickle current {i:.2f} A.",
            )
        return (
            "Normal Operation",
            f"All parameters within learned CC-CV manifold for {profile.name} (V={v:.2f} V, I={i:.2f} A, T={t:.1f} °C, SOC={soc:.1f}%).",
        )

    multi_v = v_norm > 1.045 or abs(v_res_norm) > 0.14
    multi_i = i_norm > 1.22 or i_res_norm > 0.24
    multi_t = t_norm > 0.97 or dt_norm > 0.045

    if multi_v and multi_i and multi_t and v_norm < 1.23 and i_norm < 1.52 and t_norm < 1.35:
        return (
            "Multivariate V-I-T Anomaly",
            f"Anomaly detected ({profile.name}): Unusual joint combination of voltage ({v:.2f} V), current ({i:.2f} A), and temperature ({t:.1f} °C) at {soc:.1f}% SOC.",
        )

    if v_norm >= 1.18 or (v_res_norm >= 0.26 and abs(dv_norm) < 0.65 and v_norm >= 1.07):
        return (
            "Overvoltage",
            f"Anomaly detected ({profile.name}): Pack voltage ({v:.2f} V) exceeds safe {profile.v_max:.2f} V ceiling (+{v - profile.v_max:.2f} V over max).",
        )

    if i_norm >= 1.45 or (i_res_norm >= 0.40 and i_norm > 1.30):
        return (
            "Overcurrent",
            f"Anomaly detected ({profile.name}): Charging current surged to {i:.2f} A (rated max {profile.i_max:.1f} A), pushing power to {p:.1f} W.",
        )

    if abs(dv_norm) >= 0.20:
        return (
            "Sudden Voltage Fluctuation",
            f"Anomaly detected ({profile.name}): Sudden voltage swing (ΔV = {dv:+.2f} V, reading {v:.2f} V) indicates unstable supply or BMS contact.",
        )

    if abs(di_norm) >= 0.30 and abs(dv_norm) < 0.20:
        return (
            "Abnormal Current Fluctuation",
            f"Anomaly detected ({profile.name}): Erratic charging current oscillation (ΔI = {di:+.2f} A, reading {i:.2f} A) indicates converter/PWM instability.",
        )

    if dt_norm >= 0.055 and t_norm < 1.28:
        return (
            "Unexpected Temperature Rise",
            f"Anomaly detected ({profile.name}): Battery temperature is rising abnormally (ΔT = {dt:+.2f} °C/step, now {t:.1f} °C) while current is {i:.2f} A.",
        )

    if t_norm >= 1.05 or t >= profile.t_max_safe + 1.0:
        return (
            "Overheating",
            f"Anomaly detected ({profile.name}): Battery temperature reached {t:.1f} °C (safe limit ≤ {profile.t_max_safe:.1f} °C).",
        )

    if v_norm < -0.05:
        return (
            "Undervoltage Fault",
            f"Anomaly detected ({profile.name}): Pack voltage ({v:.2f} V) dropped below minimum safe threshold ({profile.v_min:.2f} V).",
        )

    if multi_v and multi_i:
        return (
            "Multivariate V-I-T Anomaly",
            f"Anomaly detected ({profile.name}): Coordinated deviation in voltage ({v:.2f} V) and current ({i:.2f} A) at {soc:.1f}% SOC.",
        )

    if severity == "WARNING":
        return (
            "Boundary Drift Warning",
            f"Warning ({profile.name}): Telemetry near Isolation Forest decision boundary (V={v:.2f} V, I={i:.2f} A, T={t:.1f} °C).",
        )

    return (
        "Multivariate Pattern Anomaly",
        f"Anomaly detected ({profile.name}): Isolation Forest flagged unusual normalized pattern (V={v:.2f} V, I={i:.2f} A, T={t:.1f} °C, SOC={soc:.1f}%).",
    )


class ChargingAnomalyDetector:
    """Universal battery-agnostic Isolation Forest detector."""

    def __init__(
        self,
        model_path: str = DEFAULT_MODEL_PATH,
        scaler_path: str = DEFAULT_SCALER_PATH,
        metrics_path: str = DEFAULT_METRICS_PATH,
    ) -> None:
        self.model_path = model_path
        self.scaler_path = scaler_path
        self.metrics_path = metrics_path
        self.model = None
        self.scaler = None
        self.metrics: Dict[str, Any] = {}
        self.load()

    def load(self) -> bool:
        if os.path.exists(self.model_path) and os.path.exists(self.scaler_path):
            self.model = joblib.load(self.model_path)
            self.scaler = joblib.load(self.scaler_path)
            if os.path.exists(self.metrics_path):
                with open(self.metrics_path, "r", encoding="utf-8") as f:
                    self.metrics = json.load(f)
            return True
        return False

    def is_ready(self) -> bool:
        return self.model is not None and self.scaler is not None

    def predict(
        self,
        reading: Dict[str, Any],
        profile: BatteryProfile | Dict[str, Any] | None = None,
    ) -> Dict[str, Any]:
        if not self.is_ready():
            raise RuntimeError("Isolation Forest model is not trained/loaded. Run train_model.py first.")

        prof = parse_profile(profile)

        if reading.get("charging_status") == "Charging interrupted":
            v = float(reading["voltage"])
            t = float(reading["temperature"])
            if t < prof.t_max_safe + 2.0 and v < prof.v_max + 0.12 * prof.v_span:
                return {
                    "classification": "NORMAL",
                    "severity": "NORMAL",
                    "anomaly_score": 0.05,
                    "raw_if_score": 0.18,
                    "fault_category": "Charging Interrupted (Standby)",
                    "explanation": f"Charging circuit interrupted for {prof.name} (I = 0.00 A, V = {v:.2f} V, T = {t:.1f} °C).",
                }

        feat_dict = extract_features_dict(reading, prof)
        feat_df = pd.DataFrame([feat_dict], columns=FEATURE_COLUMNS)
        scaled = self.scaler.transform(feat_df)

        pred_label = int(self.model.predict(scaled)[0])
        raw_score = float(self.model.decision_function(scaled)[0])
        norm_score = _normalize_if_score(raw_score)

        if pred_label == -1:
            classification = "ANOMALY"
            severity = "CRITICAL" if raw_score <= -0.008 or norm_score >= 0.53 else "WARNING"
        elif (
            feat_dict["v_norm"] >= 1.18
            or feat_dict["v_norm"] <= -0.10
            or feat_dict["i_norm"] >= 1.45
            or feat_dict["t_norm"] >= 1.10
        ):
            # Defense-in-depth safety envelope for single-point external readings
            classification = "ANOMALY"
            severity = "CRITICAL"
            norm_score = max(norm_score, 0.78)
        else:
            if raw_score < 0.025:
                classification = "NORMAL"
                severity = "WARNING"
            else:
                classification = "NORMAL"
                severity = "NORMAL"

        fault_category, explanation = explain_anomaly(reading, feat_dict, severity, prof)

        return {
            "classification": classification,
            "severity": severity,
            "anomaly_score": norm_score,
            "raw_if_score": round(raw_score, 4),
            "fault_category": fault_category,
            "explanation": explanation,
        }

    def get_metrics(self) -> Dict[str, Any]:
        return self.metrics
