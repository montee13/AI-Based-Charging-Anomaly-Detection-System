"""
Flask API routes for Real Device Monitoring (Android ADB).

Registered as a separate blueprint at /api/device/* to avoid
any interference with the existing simulation API endpoints.
"""

from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from backend.device.device_monitor import get_device_service


device_bp = Blueprint("device", __name__, url_prefix="/api/device")


def _svc():
    return get_device_service()


@device_bp.route("/scan", methods=["GET"])
def scan_devices():
    """List all connected ADB devices + ADB availability status."""
    return jsonify(_svc().scan_devices())


@device_bp.route("/status", methods=["GET"])
def device_status():
    """Return current monitoring status and latest telemetry snapshot."""
    return jsonify(_svc().get_snapshot())


@device_bp.route("/start", methods=["POST"])
def start_monitoring():
    """
    Start monitoring a specific device.
    Body: { "serial": "...", "use_mock": false }
    """
    payload = request.get_json(silent=True) or {}
    serial = payload.get("serial", "")
    use_mock = bool(payload.get("use_mock", False))

    if not serial and not use_mock:
        return jsonify({"error": "Provide `serial` or set `use_mock: true`."}), 400

    if use_mock:
        serial = "MOCK-DEVICE-001"

    return jsonify(_svc().start_monitoring(serial=serial, use_mock=use_mock))


@device_bp.route("/stop", methods=["POST"])
def stop_monitoring():
    """Stop the active monitoring session."""
    return jsonify(_svc().stop_monitoring())


@device_bp.route("/telemetry", methods=["GET"])
def get_telemetry():
    """Return latest telemetry + history from the active monitoring session."""
    snap = _svc().get_snapshot()
    return jsonify({
        "running": snap["running"],
        "serial": snap["serial"],
        "use_mock": snap["use_mock"],
        "tick": snap["tick"],
        "latest_telemetry": snap["latest_telemetry"],
        "latest_prediction": snap["latest_prediction"],
        "history": snap["history"],
        "anomaly_history": snap["anomaly_history"],
        "baseline_samples": snap["baseline_samples"],
        "session_id": snap["session_id"],
        "start_time": snap["start_time"],
    })


@device_bp.route("/sessions", methods=["GET"])
def list_device_sessions():
    """List all saved device monitoring sessions."""
    svc = _svc()
    limit = request.args.get("limit", default=50, type=int)
    sessions = svc.db.get_device_sessions(limit=limit)
    return jsonify({"sessions": sessions})


@device_bp.route("/sessions/<int:session_id>/readings", methods=["GET"])
def get_session_readings(session_id: int):
    """Return readings for a specific device session."""
    svc = _svc()
    limit = request.args.get("limit", default=120, type=int)
    readings = svc.db.get_device_readings(session_id=session_id, limit=limit)
    return jsonify({"readings": readings, "session_id": session_id})
