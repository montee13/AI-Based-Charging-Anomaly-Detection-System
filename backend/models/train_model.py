"""
Universal Multi-Battery Training & Evaluation Pipeline for Isolation Forest.

Trains a single dimensionless Isolation Forest model across diverse battery
chemistries and voltage/current ratings (3.7V cell, 12V LiFePO4, 24V, 36V,
48V, 72V, 400V EV, and randomized battery specs) and evaluates generalization
on an unseen multi-battery labelled test dataset.
"""

from __future__ import annotations

import json
import os
import random
from datetime import datetime, timezone
from typing import Any, Dict, List

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.preprocessing import StandardScaler

from backend.models.anomaly_detector import (
    DEFAULT_METRICS_PATH,
    DEFAULT_MODEL_PATH,
    DEFAULT_SCALER_PATH,
    FEATURE_COLUMNS,
    _normalize_if_score,
    extract_feature_frame,
)
from backend.simulation.battery_profiles import BatteryProfile, PRESET_PROFILES
from backend.simulation.sensor_simulator import ChargingSimulator


ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
DATA_DIR = os.path.join(ROOT_DIR, "data")


def _random_battery_profile(rng: random.Random, idx: int) -> BatteryProfile:
    v_min = round(rng.uniform(3.0, 320.0), 2)
    v_max = round(v_min * rng.uniform(1.22, 1.40), 2)
    i_max = round(rng.uniform(1.5, 140.0), 2)
    t_ambient = round(rng.uniform(20.0, 28.0), 1)
    t_max_safe = round(rng.uniform(40.0, 48.0), 1)
    cv_soc = round(rng.uniform(78.0, 86.0), 1)
    return BatteryProfile(
        id=f"synth_bat_{idx}",
        name=f"Synthetic Battery #{idx}",
        chemistry="Universal",
        v_min=v_min,
        v_max=v_max,
        i_max=i_max,
        t_ambient=t_ambient,
        t_max_safe=t_max_safe,
        cv_soc=cv_soc,
    )


def generate_normal_training_data(num_episodes: int = 28, seed: int = 42) -> tuple[pd.DataFrame, pd.DataFrame]:
    rng = random.Random(seed)
    presets = list(PRESET_PROFILES.values())
    rows: List[Dict[str, Any]] = []
    feat_rows: List[Dict[str, Any]] = []

    for ep in range(num_episodes):
        prof = presets[ep % len(presets)] if ep < len(presets) * 2 else _random_battery_profile(rng, ep)
        init_soc = rng.uniform(2.0, 45.0)
        sim = ChargingSimulator(profile=prof, initial_soc=init_soc, ambient_temp=prof.t_ambient, seed=seed + ep + 1)
        sim.start()
        sim.set_fault_mode("normal")

        steps = rng.randint(135, 200)
        for _ in range(steps):
            reading = sim.step(dt_seconds=2).to_dict()
            reading["label"] = 0
            reading["true_category"] = "Normal"
            rows.append(reading)
            feat_rec = dict(reading)
            feat_rec["_profile"] = prof
            feat_rows.append(feat_rec)
            if sim.soc >= 100.0 and rng.random() < 0.15:
                break

    return pd.DataFrame(rows), extract_feature_frame(feat_rows)


def generate_labelled_test_dataset(seed: int = 2026) -> tuple[pd.DataFrame, pd.DataFrame]:
    rng = random.Random(seed)
    presets = list(PRESET_PROFILES.values())
    rows: List[Dict[str, Any]] = []
    feat_rows: List[Dict[str, Any]] = []

    # 1. Normal test trajectories across ALL preset & random batteries (~880 samples)
    for ep in range(10):
        prof = presets[ep] if ep < len(presets) else _random_battery_profile(rng, 100 + ep)
        init_soc = rng.uniform(5.0, 50.0)
        sim = ChargingSimulator(profile=prof, initial_soc=init_soc, ambient_temp=prof.t_ambient, seed=seed + ep)
        sim.start()
        for _ in range(90):
            r = sim.step(dt_seconds=2).to_dict()
            r["label"] = 0
            r["true_category"] = "Normal"
            rows.append(r)
            fr = dict(r)
            fr["_profile"] = prof
            feat_rows.append(fr)

    # 2. Labelled abnormal scenarios tested across diverse batteries (3.7V, 12V, 48V, 72V, 400V)
    fault_scenarios = [
        ("overvoltage", "Overvoltage"),
        ("overcurrent", "Overcurrent"),
        ("overheating", "Overheating"),
        ("voltage_fluctuation", "Sudden Voltage Fluctuation"),
        ("current_fluctuation", "Abnormal Current Fluctuation"),
        ("unexpected_temp_rise", "Unexpected Temperature Rise"),
        ("combined_fault", "Multivariate V-I-T Anomaly"),
    ]

    for idx, (mode, label_name) in enumerate(fault_scenarios):
        for trial in range(4):
            prof = presets[(idx + trial) % len(presets)]
            init_soc = rng.uniform(15.0, 82.0)
            sim = ChargingSimulator(
                profile=prof, initial_soc=init_soc, ambient_temp=prof.t_ambient, seed=seed + 100 + idx * 10 + trial
            )
            sim.start()
            for _ in range(8):
                sim.step(dt_seconds=2)

            sim.set_fault_mode(mode)
            for tick in range(15):
                r = sim.step(dt_seconds=2).to_dict()
                if mode == "overheating" and tick < 3 and r["temperature"] < prof.t_max_safe - 2.0:
                    continue
                r["label"] = 1
                r["true_category"] = label_name
                rows.append(r)
                fr = dict(r)
                fr["_profile"] = prof
                feat_rows.append(fr)

    return pd.DataFrame(rows), extract_feature_frame(feat_rows)


def train_and_evaluate() -> Dict[str, Any]:
    os.makedirs(DATA_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(DEFAULT_MODEL_PATH), exist_ok=True)

    train_df, X_train_df = generate_normal_training_data()
    test_df, X_test_df = generate_labelled_test_dataset()

    train_csv_path = os.path.join(DATA_DIR, "synthetic_training_data.csv")
    test_csv_path = os.path.join(DATA_DIR, "synthetic_test_data.csv")
    train_df.to_csv(train_csv_path, index=False)
    test_df.to_csv(test_csv_path, index=False)

    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train_df)

    model = IsolationForest(
        n_estimators=300,
        max_samples=512,
        contamination=0.025,
        max_features=1.0,
        random_state=42,
        n_jobs=-1,
    )
    model.fit(X_train_scaled)

    X_test_scaled = scaler.transform(X_test_df)
    raw_preds = model.predict(X_test_scaled)
    y_pred = np.where(raw_preds == -1, 1, 0)
    y_true = test_df["label"].to_numpy(dtype=int)

    raw_scores = model.decision_function(X_test_scaled)
    norm_scores = np.array([_normalize_if_score(float(s)) for s in raw_scores])

    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = int(cm[0, 0]), int(cm[0, 1]), int(cm[1, 0]), int(cm[1, 1])

    precision = float(precision_score(y_true, y_pred, zero_division=0))
    recall = float(recall_score(y_true, y_pred, zero_division=0))
    f1 = float(f1_score(y_true, y_pred, zero_division=0))
    accuracy = float(accuracy_score(y_true, y_pred))
    roc_auc = float(roc_auc_score(y_true, norm_scores))

    test_df = test_df.copy()
    test_df["pred"] = y_pred
    test_df["norm_score"] = norm_scores
    category_stats = []
    for cat, group in test_df.groupby("true_category"):
        total = int(len(group))
        correct = int((group["pred"] == 0).sum()) if cat == "Normal" else int((group["pred"] == 1).sum())
        category_stats.append(
            {
                "category": str(cat),
                "samples": total,
                "correctly_classified": correct,
                "detection_rate": round(correct / max(1, total), 4),
                "avg_anomaly_score": round(float(group["norm_score"].mean()), 4),
            }
        )

    bins = np.linspace(0.0, 1.0, 11)
    normal_hist, _ = np.histogram(norm_scores[y_true == 0], bins=bins)
    anomaly_hist, _ = np.histogram(norm_scores[y_true == 1], bins=bins)
    score_distribution = [
        {
            "bucket": f"{bins[i]:.1f}-{bins[i+1]:.1f}",
            "normal_count": int(normal_hist[i]),
            "anomaly_count": int(anomaly_hist[i]),
        }
        for i in range(len(bins) - 1)
    ]

    metrics: Dict[str, Any] = {
        "model_name": "Universal Isolation Forest (Battery-Agnostic)",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "data_source_note": "Trained across multiple battery chemistries and voltage/current tiers (3.7V to 400V) using dimensionless normalized features on synthetic CC-CV simulation data.",
        "features": FEATURE_COLUMNS,
        "hyperparameters": {
            "n_estimators": 300,
            "max_samples": 512,
            "contamination": 0.025,
            "random_state": 42,
        },
        "dataset_summary": {
            "training_samples": int(len(train_df)),
            "test_samples": int(len(test_df)),
            "test_normal_samples": int((y_true == 0).sum()),
            "test_anomaly_samples": int((y_true == 1).sum()),
        },
        "confusion_matrix": {
            "tn": tn,
            "fp": fp,
            "fn": fn,
            "tp": tp,
            "matrix": [[tn, fp], [fn, tp]],
        },
        "metrics": {
            "accuracy": round(accuracy, 4),
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1_score": round(f1, 4),
            "roc_auc": round(roc_auc, 4),
        },
        "category_breakdown": category_stats,
        "score_distribution": score_distribution,
    }

    joblib.dump(model, DEFAULT_MODEL_PATH)
    joblib.dump(scaler, DEFAULT_SCALER_PATH)
    with open(DEFAULT_METRICS_PATH, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    return metrics


if __name__ == "__main__":
    result = train_and_evaluate()
    print(json.dumps(result["metrics"], indent=2))
    print("Confusion Matrix:", result["confusion_matrix"]["matrix"])
