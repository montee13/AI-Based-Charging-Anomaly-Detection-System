"""
Unified Flask Application Entrypoint for AI-Based Charging Anomaly Detection System.

Serves both:
- REST API endpoints under `/api/*`
- Built React + Tailwind + Recharts frontend from `frontend/dist` at `/`
"""

from __future__ import annotations

import atexit
import os
from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS

from backend.api.routes import api_bp
from backend.api.device_routes import device_bp
from backend.api.service import MonitoringService


ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FRONTEND_DIST_DIR = os.path.join(ROOT_DIR, "frontend", "dist")


def create_app(tick_interval_sec: float = 1.5) -> Flask:
    app = Flask(__name__, static_folder=FRONTEND_DIST_DIR, static_url_path="")
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    service = MonitoringService(tick_interval_sec=tick_interval_sec)
    app.config["MONITORING_SERVICE"] = service
    app.register_blueprint(api_bp)
    app.register_blueprint(device_bp)

    @app.route("/", defaults={"path": ""})
    @app.route("/<path:path>")
    def serve_frontend(path: str):
        if path.startswith("api/"):
            return jsonify({"error": "API endpoint not found"}), 404
        if not os.path.isdir(FRONTEND_DIST_DIR):
            return (
                jsonify(
                    {
                        "error": "Frontend build not found. Run `npm run build` inside `frontend/`."
                    }
                ),
                503,
            )
        candidate = os.path.join(FRONTEND_DIST_DIR, path)
        if path and os.path.isfile(candidate):
            return send_from_directory(FRONTEND_DIST_DIR, path)
        return send_from_directory(FRONTEND_DIST_DIR, "index.html")

    atexit.register(service.shutdown)
    return app


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    flask_app = create_app(tick_interval_sec=1.5)
    flask_app.run(host="0.0.0.0", port=port, debug=False, use_reloader=False)
