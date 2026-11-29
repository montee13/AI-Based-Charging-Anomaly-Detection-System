"""
End-to-End Integration Test for AI-Based Charging Anomaly Detection System.

Verifies:
1. Trained Isolation Forest model readiness & evaluation metrics
2. Flask REST API endpoints (/health, /telemetry/live, /simulation/*, /sessions, /alerts, /model/metrics, /export/csv)
3. Every fault injection scenario triggers real ML anomaly detection
4. SQLite persistence records readings, sessions, and alerts
5. CSV export produces valid tabular output
"""

from __future__ import annotations

import csv
import io
import os
import tempfile

from backend.app import create_app


def run_tests() -> None:
    app = create_app(tick_interval_sec=60.0)  # disable rapid background race during deterministic assertions
    service = app.config["MONITORING_SERVICE"]
    client = app.test_client()

    try:
        # 0. Unified frontend serving check
        root_res = client.get("/")
        assert root_res.status_code == 200, root_res.data
        assert b"VoltGuard AI" in root_res.data
        print("[PASS] / serves built React frontend")

        # 1. Health check
        res = client.get("/api/health")
        assert res.status_code == 200, res.data
        health = res.get_json()
        assert health["status"] == "ok" and health["model_ready"] is True
        print("[PASS] /api/health")

        # 2. Live telemetry snapshot
        res = client.get("/api/telemetry/live")
        assert res.status_code == 200
        snap = res.get_json()
        assert snap["latest"] is not None
        assert snap["latest"]["classification"] == "NORMAL"
        print("[PASS] /api/telemetry/live baseline NORMAL")

        # 3. Start, step, pause, interrupt
        assert client.post("/api/simulation/start").status_code == 200
        assert client.post("/api/simulation/step").status_code == 200
        res = client.post("/api/simulation/pause")
        assert res.status_code == 200 and res.get_json()["simulation_state"]["running"] is False

        res = client.post("/api/simulation/interrupt")
        assert res.status_code == 200
        assert res.get_json()["latest"]["charging_status"] == "Charging interrupted"
        print("[PASS] Start / Pause / Interrupt lifecycle")

        # 4. Reset session
        res = client.post("/api/simulation/reset", json={"initial_soc": 30.0, "auto_start": False})
        assert res.status_code == 200
        reset_data = res.get_json()
        session_id = reset_data["simulation_state"]["session_id"]
        assert reset_data["latest"]["classification"] == "NORMAL"
        print(f"[PASS] /api/simulation/reset -> new session_id={session_id}")

        # 5. Test every anomaly injection mode
        fault_modes = [
            "overvoltage",
            "overcurrent",
            "overheating",
            "voltage_fluctuation",
            "current_fluctuation",
            "unexpected_temp_rise",
            "combined_fault",
            "random_anomaly",
        ]
        for mode in fault_modes:
            # Reset to clean normal step first so deltas & baseline are isolated
            client.post("/api/simulation/fault", json={"mode": "normal"})
            detected = False
            last_snap = None
            # Step up to 4 times (e.g. overheating ramps up over 2-3 ticks)
            for _ in range(4):
                r = client.post("/api/simulation/fault", json={"mode": mode})
                assert r.status_code == 200, r.data
                last_snap = r.get_json()
                if last_snap["latest"]["classification"] == "ANOMALY":
                    detected = True
                    break
            assert detected, f"Fault mode '{mode}' was not detected as ANOMALY: {last_snap['latest']}"
            print(
                f"[PASS] Fault '{mode}' -> {last_snap['latest']['fault_category']} "
                f"(score={last_snap['latest']['anomaly_score']})"
            )

        # 6. Return to normal charging
        client.post("/api/simulation/fault", json={"mode": "normal"})
        for _ in range(4):
            res = client.post("/api/simulation/step")
        assert res.get_json()["latest"]["classification"] == "NORMAL"
        print("[PASS] Recovery to NORMAL charging")

        # 7. Sessions & alerts persistence in SQLite
        sessions_res = client.get("/api/sessions").get_json()
        assert len(sessions_res["sessions"]) >= 2
        detail_res = client.get(f"/api/sessions/{session_id}").get_json()
        assert len(detail_res["readings"]) >= 10
        alerts_res = client.get("/api/alerts").get_json()
        crit_alerts = client.get("/api/alerts?severity=CRITICAL").get_json()
        assert len(alerts_res["alerts"]) >= 8
        assert len(crit_alerts["alerts"]) >= 6
        print(
            f"[PASS] SQLite persistence verified: {len(sessions_res['sessions'])} sessions, "
            f"{len(detail_res['readings'])} readings in session {session_id}, "
            f"{len(alerts_res['alerts'])} alerts ({len(crit_alerts['alerts'])} critical)"
        )

        # 8. Model metrics endpoint
        metrics = client.get("/api/model/metrics").get_json()
        assert "confusion_matrix" in metrics and "metrics" in metrics
        assert metrics["metrics"]["f1_score"] > 0.85
        print(f"[PASS] /api/model/metrics F1={metrics['metrics']['f1_score']}")

        # 9. CSV export endpoint
        csv_res = client.get(f"/api/export/csv?session_id={session_id}")
        assert csv_res.status_code == 200
        assert "text/csv" in csv_res.content_type
        reader = list(csv.DictReader(io.StringIO(csv_res.data.decode("utf-8"))))
        assert len(reader) >= 10
        assert "anomaly_score" in reader[0] and "fault_category" in reader[0]
        print(f"[PASS] /api/export/csv exported {len(reader)} rows")

        # 10. Universal multi-battery profile switching & custom battery /api/analyze
        for prof_payload, expected_name in [
            ({"id": "12v_lifepo4"}, "12V LiFePO4 Pack (4S)"),
            ({"id": "400v_ev"}, "400V Automotive EV Pack (96S)"),
            (
                {
                    "id": "custom",
                    "is_custom": True,
                    "name": "Custom 60V Pack",
                    "v_min": 52.0,
                    "v_max": 67.2,
                    "i_max": 18.0,
                    "t_ambient": 25.0,
                    "t_max_safe": 44.0,
                },
                "Custom 60V Pack",
            ),
        ]:
            pr = client.post("/api/simulation/profile", json=prof_payload)
            assert pr.status_code == 200, pr.data
            pdata = pr.get_json()
            assert pdata["battery_profile"]["name"] == expected_name
            assert pdata["latest"]["classification"] == "NORMAL", (
                f"Expected NORMAL for {expected_name}, got {pdata['latest']}"
            )
            fr = client.post("/api/simulation/fault", json={"mode": "overvoltage"})
            assert fr.status_code == 200 and fr.get_json()["latest"]["classification"] == "ANOMALY"
            print(f"[PASS] Multi-battery '{expected_name}' -> baseline NORMAL, overvoltage ANOMALY")

        # External single-reading /api/analyze on 3.7V cell & 12V battery
        an_norm = client.post(
            "/api/analyze",
            json={
                "profile": {"id": "3_7v_cell"},
                "reading": {"voltage": 3.85, "current": 2.5, "temperature": 31.0, "soc": 45.0},
            },
        )
        assert an_norm.status_code == 200 and an_norm.get_json()["results"][0]["classification"] == "NORMAL"
        an_fault = client.post(
            "/api/analyze",
            json={
                "profile": {"id": "3_7v_cell"},
                "reading": {"voltage": 4.75, "current": 2.5, "temperature": 33.0, "soc": 45.0, "delta_voltage": 0.4},
            },
        )
        assert an_fault.status_code == 200 and an_fault.get_json()["results"][0]["classification"] == "ANOMALY"
        print("[PASS] /api/analyze universal single-cell & multi-battery inference")

        # Restore default 48V profile for live user session
        client.post("/api/simulation/profile", json={"id": "48v_liion"})

        print("\nALL END-TO-END TESTS PASSED SUCCESSFULLY.")
    finally:
        service.shutdown()


if __name__ == "__main__":
    run_tests()
