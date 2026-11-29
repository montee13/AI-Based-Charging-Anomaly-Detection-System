"""
Flask REST API Blueprint for AI-Based Charging Anomaly Detection System.
"""

from __future__ import annotations

import csv
import io
import json
from flask import Blueprint, Response, current_app, jsonify, request


api_bp = Blueprint("api", __name__, url_prefix="/api")


def _service():
    return current_app.config["MONITORING_SERVICE"]


@api_bp.route("/health", methods=["GET"])
def health_check():
    svc = _service()
    return jsonify(
        {
            "status": "ok",
            "model_ready": svc.detector.is_ready(),
            "database": svc.db.db_path,
            "software_only": True,
            "active_battery": svc.profile.to_dict(),
        }
    )


@api_bp.route("/profiles", methods=["GET"])
def list_profiles():
    return jsonify(_service().get_profiles())


@api_bp.route("/simulation/profile", methods=["POST"])
def select_profile():
    svc = _service()
    payload = request.get_json(silent=True) or {}
    initial_soc = float(payload.get("initial_soc", 24.0))
    try:
        return jsonify(svc.set_profile(payload, initial_soc=initial_soc))
    except (ValueError, TypeError) as exc:
        return jsonify({"error": str(exc)}), 400


@api_bp.route("/analyze", methods=["POST"])
def analyze_external_battery():
    """
    Universal Anomaly Analyzer endpoint for ANY battery telemetry.

    Supports:
    1) JSON `{ "profile": {...}, "reading": {...} }` or `{ "profile": {...}, "readings": [...] }`
    2) Multipart form upload with `file` (.csv) and optional `profile` JSON string.
    """
    svc = _service()
    try:
        if request.files and "file" in request.files:
            file_storage = request.files["file"]
            raw_text = file_storage.read().decode("utf-8-sig")
            reader = csv.DictReader(io.StringIO(raw_text))
            readings = []
            for row in reader:
                norm = {k.strip().lower(): v.strip() for k, v in row.items() if k}
                if "voltage" not in norm or "current" not in norm or "temperature" not in norm:
                    return (
                        jsonify(
                            {
                                "error": "CSV must contain columns: voltage, current, temperature (and optionally soc)."
                            }
                        ),
                        400,
                    )
                readings.append(norm)
            if not readings:
                return jsonify({"error": "Uploaded CSV has no rows."}), 400
            prof_raw = request.form.get("profile")
            profile_payload = json.loads(prof_raw) if prof_raw else None
            return jsonify(svc.analyze_external(readings, profile_payload=profile_payload))

        payload = request.get_json(silent=True) or {}
        profile_payload = payload.get("profile")
        if "readings" in payload and isinstance(payload["readings"], list):
            readings = payload["readings"]
        elif "reading" in payload and isinstance(payload["reading"], dict):
            readings = [payload["reading"]]
        elif {"voltage", "current", "temperature"}.issubset(payload.keys()):
            readings = [payload]
        else:
            return (
                jsonify(
                    {
                        "error": "Provide `reading`, `readings`, or CSV `file` with voltage, current, temperature."
                    }
                ),
                400,
            )

        return jsonify(svc.analyze_external(readings, profile_payload=profile_payload))
    except (ValueError, KeyError, TypeError, json.JSONDecodeError) as exc:
        return jsonify({"error": str(exc)}), 400


@api_bp.route("/telemetry/live", methods=["GET"])
def get_live_telemetry():
    svc = _service()
    limit = request.args.get("limit", default=60, type=int)
    alerts_limit = request.args.get("alerts_limit", default=25, type=int)
    return jsonify(svc.get_live_snapshot(history_limit=limit, alerts_limit=alerts_limit))


@api_bp.route("/simulation/start", methods=["POST"])
def start_simulation():
    return jsonify(_service().start())


@api_bp.route("/simulation/pause", methods=["POST"])
def pause_simulation():
    return jsonify(_service().pause())


@api_bp.route("/simulation/interrupt", methods=["POST"])
def interrupt_simulation():
    return jsonify(_service().interrupt())


@api_bp.route("/simulation/reset", methods=["POST"])
def reset_simulation():
    svc = _service()
    payload = request.get_json(silent=True) or {}
    initial_soc = float(payload.get("initial_soc", 24.0))
    auto_start = bool(payload.get("auto_start", False))
    return jsonify(svc.reset(initial_soc=initial_soc, auto_start=auto_start))


@api_bp.route("/simulation/fault", methods=["POST"])
def inject_fault():
    svc = _service()
    payload = request.get_json(silent=True) or {}
    mode = payload.get("mode", "normal")
    try:
        snapshot = svc.set_fault_mode(mode)
        return jsonify(snapshot)
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400


@api_bp.route("/simulation/step", methods=["POST"])
def step_simulation():
    return jsonify(_service().manual_step())


@api_bp.route("/readings", methods=["GET"])
def list_readings():
    svc = _service()
    session_id = request.args.get("session_id", default=None, type=int)
    limit = request.args.get("limit", default=120, type=int)
    return jsonify({"readings": svc.db.get_readings(session_id=session_id, limit=limit, ascending=True)})


@api_bp.route("/sessions", methods=["GET"])
def list_sessions():
    svc = _service()
    limit = request.args.get("limit", default=50, type=int)
    return jsonify({"sessions": svc.db.get_sessions(limit=limit)})


@api_bp.route("/sessions/<int:session_id>", methods=["GET"])
def get_session_detail(session_id: int):
    svc = _service()
    session = svc.db.get_session(session_id)
    if not session:
        return jsonify({"error": "Session not found"}), 404
    readings = svc.db.get_readings(session_id=session_id, limit=500, ascending=True)
    alerts = svc.db.get_alerts(session_id=session_id, limit=200)
    return jsonify({"session": session, "readings": readings, "alerts": alerts})


@api_bp.route("/alerts", methods=["GET"])
def list_alerts():
    svc = _service()
    session_id = request.args.get("session_id", default=None, type=int)
    severity = request.args.get("severity", default="ALL", type=str)
    limit = request.args.get("limit", default=100, type=int)
    return jsonify({"alerts": svc.db.get_alerts(session_id=session_id, severity=severity, limit=limit)})


@api_bp.route("/model/metrics", methods=["GET"])
def get_model_metrics():
    svc = _service()
    metrics = dict(svc.detector.get_metrics())
    metrics["live_distribution"] = svc.db.get_summary_stats()
    return jsonify(metrics)


@api_bp.route("/model/retrain", methods=["POST"])
def retrain_model():
    return jsonify(_service().retrain_model())


@api_bp.route("/export/csv", methods=["GET"])
def export_csv():
    svc = _service()
    session_id = request.args.get("session_id", default=None, type=int)
    rows = svc.db.get_all_readings_for_export(session_id=session_id)

    output = io.StringIO()
    fieldnames = [
        "id",
        "session_id",
        "session_uid",
        "timestamp",
        "charging_duration",
        "voltage",
        "current",
        "temperature",
        "power",
        "soc",
        "delta_voltage",
        "delta_current",
        "delta_temperature",
        "charging_status",
        "injected_fault",
        "classification",
        "severity",
        "anomaly_score",
        "raw_if_score",
        "fault_category",
        "explanation",
        "is_synthetic",
    ]
    writer = csv.DictWriter(output, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        writer.writerow({k: row.get(k, "") for k in fieldnames})

    filename = f"charging_telemetry_session_{session_id}.csv" if session_id else "charging_telemetry_all.csv"
    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
