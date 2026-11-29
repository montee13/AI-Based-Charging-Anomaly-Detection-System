"""
SQLite Database Manager for AI-Based Charging Anomaly Detection System.

Persists:
- Charging sessions (`sessions`)
- Real-time simulated sensor readings + AI predictions (`readings`)
- Real-time anomaly & warning alerts (`alerts`)
"""

from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Generator, List, Optional


DEFAULT_DB_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "data", "charging_monitor.db")
)


class DatabaseManager:
    def __init__(self, db_path: str = DEFAULT_DB_PATH) -> None:
        self.db_path = db_path
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Generator[sqlite3.Connection, None, None]:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.executescript(
                """
                PRAGMA journal_mode=WAL;

                CREATE TABLE IF NOT EXISTS sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_uid TEXT UNIQUE NOT NULL,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    status TEXT NOT NULL DEFAULT 'ACTIVE',
                    initial_soc REAL NOT NULL DEFAULT 0.0,
                    final_soc REAL NOT NULL DEFAULT 0.0,
                    total_readings INTEGER NOT NULL DEFAULT 0,
                    anomaly_count INTEGER NOT NULL DEFAULT 0,
                    warning_count INTEGER NOT NULL DEFAULT 0,
                    max_voltage REAL NOT NULL DEFAULT 0.0,
                    max_current REAL NOT NULL DEFAULT 0.0,
                    peak_temperature REAL NOT NULL DEFAULT 0.0,
                    avg_power REAL NOT NULL DEFAULT 0.0
                );

                CREATE TABLE IF NOT EXISTS readings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id INTEGER NOT NULL,
                    timestamp TEXT NOT NULL,
                    charging_duration INTEGER NOT NULL,
                    voltage REAL NOT NULL,
                    current REAL NOT NULL,
                    temperature REAL NOT NULL,
                    power REAL NOT NULL,
                    soc REAL NOT NULL,
                    delta_voltage REAL NOT NULL DEFAULT 0.0,
                    delta_current REAL NOT NULL DEFAULT 0.0,
                    delta_temperature REAL NOT NULL DEFAULT 0.0,
                    charging_status TEXT NOT NULL,
                    injected_fault TEXT NOT NULL DEFAULT 'normal',
                    classification TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    anomaly_score REAL NOT NULL,
                    raw_if_score REAL NOT NULL,
                    fault_category TEXT NOT NULL,
                    explanation TEXT NOT NULL,
                    is_synthetic INTEGER NOT NULL DEFAULT 1,
                    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS alerts (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id INTEGER NOT NULL,
                    reading_id INTEGER,
                    timestamp TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    fault_category TEXT NOT NULL,
                    anomaly_score REAL NOT NULL,
                    message TEXT NOT NULL,
                    voltage REAL NOT NULL,
                    current REAL NOT NULL,
                    temperature REAL NOT NULL,
                    power REAL NOT NULL,
                    soc REAL NOT NULL,
                    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE,
                    FOREIGN KEY (reading_id) REFERENCES readings(id) ON DELETE SET NULL
                );

                CREATE INDEX IF NOT EXISTS idx_readings_session_id ON readings(session_id);
                CREATE INDEX IF NOT EXISTS idx_readings_timestamp ON readings(timestamp);
                CREATE INDEX IF NOT EXISTS idx_alerts_session_id ON alerts(session_id);
                CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts(severity);
                """
            )
            cols = {row["name"] for row in conn.execute("PRAGMA table_info(sessions)").fetchall()}
            if "battery_name" not in cols:
                conn.execute(
                    "ALTER TABLE sessions ADD COLUMN battery_name TEXT NOT NULL DEFAULT '48V Industrial Li-ion (13S)'"
                )
            if "battery_profile_json" not in cols:
                conn.execute("ALTER TABLE sessions ADD COLUMN battery_profile_json TEXT")

    def create_session(
        self,
        initial_soc: float,
        battery_name: str = "48V Industrial Li-ion (13S)",
        battery_profile: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        session_uid = f"CHG-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}-{uuid.uuid4().hex[:6].upper()}"
        started_at = datetime.now(timezone.utc).isoformat()
        profile_json = json.dumps(battery_profile) if battery_profile else None
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO sessions (session_uid, started_at, status, initial_soc, final_soc, battery_name, battery_profile_json)
                VALUES (?, ?, 'ACTIVE', ?, ?, ?, ?)
                """,
                (session_uid, started_at, initial_soc, initial_soc, battery_name, profile_json),
            )
            session_id = cursor.lastrowid
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        return dict(row)

    def update_session_status(self, session_id: int, status: str, ended: bool = False) -> None:
        ended_at = datetime.now(timezone.utc).isoformat() if ended else None
        with self._connect() as conn:
            if ended:
                conn.execute(
                    "UPDATE sessions SET status = ?, ended_at = ? WHERE id = ?",
                    (status, ended_at, session_id),
                )
            else:
                conn.execute("UPDATE sessions SET status = ? WHERE id = ?", (status, session_id))

    def close_active_sessions(self) -> None:
        now = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE sessions SET status = 'COMPLETED', ended_at = COALESCE(ended_at, ?) WHERE status = 'ACTIVE'",
                (now,),
            )

    def insert_reading_and_alert(
        self,
        session_id: int,
        reading: Dict[str, Any],
        prediction: Dict[str, Any],
    ) -> Dict[str, Any]:
        with self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT INTO readings (
                    session_id, timestamp, charging_duration, voltage, current, temperature,
                    power, soc, delta_voltage, delta_current, delta_temperature,
                    charging_status, injected_fault, classification, severity,
                    anomaly_score, raw_if_score, fault_category, explanation, is_synthetic
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    reading["timestamp"],
                    reading["charging_duration"],
                    reading["voltage"],
                    reading["current"],
                    reading["temperature"],
                    reading["power"],
                    reading["soc"],
                    reading["delta_voltage"],
                    reading["delta_current"],
                    reading["delta_temperature"],
                    reading["charging_status"],
                    reading["injected_fault"],
                    prediction["classification"],
                    prediction["severity"],
                    prediction["anomaly_score"],
                    prediction["raw_if_score"],
                    prediction["fault_category"],
                    prediction["explanation"],
                    1 if reading.get("is_synthetic", True) else 0,
                ),
            )
            reading_id = cursor.lastrowid

            # Update rolling session aggregates
            is_crit = 1 if prediction["severity"] == "CRITICAL" else 0
            is_warn = 1 if prediction["severity"] == "WARNING" else 0
            conn.execute(
                """
                UPDATE sessions
                SET final_soc = ?,
                    total_readings = total_readings + 1,
                    anomaly_count = anomaly_count + ?,
                    warning_count = warning_count + ?,
                    max_voltage = MAX(max_voltage, ?),
                    max_current = MAX(max_current, ?),
                    peak_temperature = MAX(peak_temperature, ?),
                    avg_power = ((avg_power * total_readings) + ?) / (total_readings + 1)
                WHERE id = ?
                """,
                (
                    reading["soc"],
                    is_crit,
                    is_warn,
                    reading["voltage"],
                    reading["current"],
                    reading["temperature"],
                    reading["power"],
                    session_id,
                ),
            )

            alert_row: Optional[Dict[str, Any]] = None
            if prediction["severity"] in ("WARNING", "CRITICAL") or prediction["classification"] == "ANOMALY":
                alert_cursor = conn.execute(
                    """
                    INSERT INTO alerts (
                        session_id, reading_id, timestamp, severity, fault_category,
                        anomaly_score, message, voltage, current, temperature, power, soc
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        session_id,
                        reading_id,
                        reading["timestamp"],
                        prediction["severity"],
                        prediction["fault_category"],
                        prediction["anomaly_score"],
                        prediction["explanation"],
                        reading["voltage"],
                        reading["current"],
                        reading["temperature"],
                        reading["power"],
                        reading["soc"],
                    ),
                )
                fetched = conn.execute(
                    "SELECT * FROM alerts WHERE id = ?", (alert_cursor.lastrowid,)
                ).fetchone()
                if fetched:
                    alert_row = dict(fetched)

            saved_reading = dict(conn.execute("SELECT * FROM readings WHERE id = ?", (reading_id,)).fetchone())
        return {"reading": saved_reading, "alert": alert_row}

    def get_sessions(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM sessions ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def get_session(self, session_id: int) -> Optional[Dict[str, Any]]:
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM sessions WHERE id = ?", (session_id,)).fetchone()
        return dict(row) if row else None

    def get_readings(
        self, session_id: Optional[int] = None, limit: int = 120, ascending: bool = True
    ) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            if session_id is not None:
                rows = conn.execute(
                    "SELECT * FROM readings WHERE session_id = ? ORDER BY id DESC LIMIT ?",
                    (session_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM readings ORDER BY id DESC LIMIT ?", (limit,)
                ).fetchall()
        items = [dict(r) for r in rows]
        if ascending:
            items.reverse()
        return items

    def get_all_readings_for_export(self, session_id: Optional[int] = None) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            if session_id is not None:
                rows = conn.execute(
                    """
                    SELECT r.*, s.session_uid
                    FROM readings r
                    JOIN sessions s ON r.session_id = s.id
                    WHERE r.session_id = ?
                    ORDER BY r.id ASC
                    """,
                    (session_id,),
                ).fetchall()
            else:
                rows = conn.execute(
                    """
                    SELECT r.*, s.session_uid
                    FROM readings r
                    JOIN sessions s ON r.session_id = s.id
                    ORDER BY r.id ASC
                    """
                ).fetchall()
        return [dict(r) for r in rows]

    def get_alerts(
        self,
        session_id: Optional[int] = None,
        severity: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        query = "SELECT a.*, s.session_uid FROM alerts a JOIN sessions s ON a.session_id = s.id WHERE 1=1"
        params: List[Any] = []
        if session_id is not None:
            query += " AND a.session_id = ?"
            params.append(session_id)
        if severity and severity.upper() != "ALL":
            query += " AND a.severity = ?"
            params.append(severity.upper())
        query += " ORDER BY a.id DESC LIMIT ?"
        params.append(limit)
        with self._connect() as conn:
            rows = conn.execute(query, tuple(params)).fetchall()
        return [dict(r) for r in rows]

    # ── Device session methods (Real Device Monitoring) ──────────────────────

    def create_device_session(
        self, serial: str, device_name: str, is_mock: bool = False
    ) -> int:
        """Create a new device monitoring session and return its id."""
        with self._connect() as conn:
            # Ensure table exists
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS device_sessions (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    serial TEXT NOT NULL,
                    device_name TEXT NOT NULL,
                    is_mock INTEGER NOT NULL DEFAULT 0,
                    started_at TEXT NOT NULL,
                    ended_at TEXT,
                    total_readings INTEGER NOT NULL DEFAULT 0,
                    anomaly_count INTEGER NOT NULL DEFAULT 0
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS device_readings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id INTEGER NOT NULL,
                    timestamp TEXT NOT NULL,
                    soc REAL,
                    voltage_v REAL,
                    temperature_c REAL,
                    current_ma REAL,
                    power_w REAL,
                    charge_mah REAL,
                    battery_status TEXT,
                    battery_health TEXT,
                    charging_source TEXT,
                    is_mock INTEGER NOT NULL DEFAULT 0,
                    classification TEXT NOT NULL DEFAULT 'NORMAL',
                    severity TEXT NOT NULL DEFAULT 'NORMAL',
                    anomaly_score REAL NOT NULL DEFAULT 0.0,
                    fault_category TEXT NOT NULL DEFAULT 'Normal Operation',
                    explanation TEXT NOT NULL DEFAULT '',
                    FOREIGN KEY (session_id) REFERENCES device_sessions(id) ON DELETE CASCADE
                )
                """
            )
            started_at = datetime.now(timezone.utc).isoformat()
            cursor = conn.execute(
                "INSERT INTO device_sessions (serial, device_name, is_mock, started_at) VALUES (?, ?, ?, ?)",
                (serial, device_name, 1 if is_mock else 0, started_at),
            )
            return cursor.lastrowid

    def close_device_session(self, session_id: int) -> None:
        ended_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                "UPDATE device_sessions SET ended_at = ? WHERE id = ?",
                (ended_at, session_id),
            )

    def insert_device_reading(
        self,
        session_id: int,
        telemetry: Dict[str, Any],
        prediction: Dict[str, Any],
    ) -> None:
        is_anom = 1 if prediction.get("classification") == "ANOMALY" else 0
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO device_readings (
                    session_id, timestamp, soc, voltage_v, temperature_c, current_ma,
                    power_w, charge_mah, battery_status, battery_health, charging_source,
                    is_mock, classification, severity, anomaly_score, fault_category, explanation
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    session_id,
                    telemetry.get("timestamp", ""),
                    telemetry.get("soc"),
                    telemetry.get("voltage_v"),
                    telemetry.get("temperature_c"),
                    telemetry.get("current_ma"),
                    telemetry.get("power_w"),
                    telemetry.get("charge_mah"),
                    telemetry.get("battery_status", ""),
                    telemetry.get("battery_health", ""),
                    telemetry.get("charging_source", ""),
                    1 if telemetry.get("is_mock") else 0,
                    prediction.get("classification", "NORMAL"),
                    prediction.get("severity", "NORMAL"),
                    prediction.get("anomaly_score", 0.0),
                    prediction.get("fault_category", "Normal Operation"),
                    prediction.get("explanation", ""),
                ),
            )
            conn.execute(
                "UPDATE device_sessions SET total_readings = total_readings + 1, anomaly_count = anomaly_count + ? WHERE id = ?",
                (is_anom, session_id),
            )

    def get_device_sessions(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            try:
                rows = conn.execute(
                    "SELECT * FROM device_sessions ORDER BY id DESC LIMIT ?", (limit,)
                ).fetchall()
                return [dict(r) for r in rows]
            except Exception:  # table may not exist yet
                return []

    def get_device_readings(self, session_id: int, limit: int = 120) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            try:
                rows = conn.execute(
                    "SELECT * FROM device_readings WHERE session_id = ? ORDER BY id DESC LIMIT ?",
                    (session_id, limit),
                ).fetchall()
                return list(reversed([dict(r) for r in rows]))
            except Exception:
                return []

    def get_summary_stats(self) -> Dict[str, Any]:
        with self._connect() as conn:
            row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total_readings,
                    SUM(CASE WHEN classification = 'ANOMALY' THEN 1 ELSE 0 END) AS total_anomalies,
                    SUM(CASE WHEN classification = 'NORMAL' THEN 1 ELSE 0 END) AS total_normal
                FROM readings
                """
            ).fetchone()
            sess_count = conn.execute("SELECT COUNT(*) AS cnt FROM sessions").fetchone()["cnt"]
            alert_count = conn.execute("SELECT COUNT(*) AS cnt FROM alerts").fetchone()["cnt"]
        return {
            "total_readings": row["total_readings"] or 0,
            "total_anomalies": row["total_anomalies"] or 0,
            "total_normal": row["total_normal"] or 0,
            "total_sessions": sess_count or 0,
            "total_alerts": alert_count or 0,
        }
