# Technical Methodology & System Architecture

## 1. Software-Only Smart Sensor Simulation

This project simulates a 48V (13S Li-ion) industrial battery charger and Battery Management System (BMS) entirely in software (`backend/simulation/sensor_simulator.py`). No Arduino, ESP32, physical battery cells, or hardware sensors are required.

### Simulated Parameters
1. **Voltage (V)**: Follows a realistic CC-CV Li-ion open-circuit + internal resistance curve from 41.4 V (0% SOC) to 54.6 V (80–100% SOC).
2. **Current (A)**: Constant Current (CC) bulk charging at ~10.0 A up to 80% SOC, followed by smooth Constant Voltage (CV) exponential taper down to ~0.35 A at 99.8% SOC, and ~0.08 A standby trickle at 100% SOC.
3. **Battery Temperature (°C)**: Models Joule heating ($I^2 R$) and thermal dissipation toward equilibrium above ambient temperature (24.5 °C), with realistic Gaussian measurement noise.
4. **Charging Power (W)**: Instantaneous $V \times I$ electrical power with minor sensor noise.
5. **State of Charge (SOC %)**: Coulomb-counting integration over elapsed time.
6. **Charging Duration (s)**: Elapsed charging seconds in the active session.
7. **Timestamp**: ISO-8601 UTC timestamp for every reading.

### Synthetic Simulation vs. Physical Hardware Sensors
| Aspect | Synthetic Software Simulation (This System) | Physical Hardware Sensors |
|---|---|---|
| Signal Origin | Mathematical CC-CV equations + Gaussian noise | Shunt/Hall current sensor, voltage divider ADC, NTC thermistor |
| Hardware Required | None (100% software) | Microcontroller (ESP32/Arduino), ADC, battery pack |
| Fault Testing | Safe, deterministic, instant injection of 7+ faults | Risky; overvoltage/overheating can damage real Li-ion cells |
| Database Tagging | Marked `is_synthetic = 1` in SQLite | Would be tagged `is_synthetic = 0` from hardware MQTT/Serial |

---

## 2. Unsupervised Machine Learning (Isolation Forest)

The anomaly detector (`backend/models/anomaly_detector.py`) uses Scikit-learn's `IsolationForest` (`n_estimators=300`, `max_samples=512`, `contamination=0.045`) paired with `StandardScaler`.

### Engineered 10-Dimensional Feature Vector
1. `voltage` (V)
2. `current` (A)
3. `temperature` (°C)
4. `soc` (%)
5. `delta_voltage` (step $\Delta V$)
6. `delta_current` (step $\Delta I$)
7. `delta_temperature` (step $\Delta T$)
8. `voltage_residual` ($V - V_{\text{nominal}}(\text{SOC})$)
9. `current_residual` ($I - I_{\text{nominal}}(\text{SOC})$)
10. `thermal_residual` ($T - T_{\text{equilibrium}}(I_{\text{nominal}})$)

The model is trained **exclusively on normal CC-CV charging trajectories** (`data/synthetic_training_data.csv`). During live monitoring, `IsolationForest.predict()` classifies each reading as `NORMAL` (`+1`) or `ANOMALY` (`-1`), while `decision_function()` is mapped via a calibrated sigmoid into a `[0.0, 1.0]` normalized anomaly risk score.

### Engineering Diagnostic Explainer
After the ML model flags an anomaly or near-boundary warning, engineering diagnostic rules analyze the feature vector and temporal deltas to classify the exact fault category:
- **Overvoltage**
- **Overcurrent**
- **Overheating**
- **Sudden Voltage Fluctuation**
- **Abnormal Current Fluctuation**
- **Unexpected Temperature Rise**
- **Multivariate V-I-T Anomaly**

---

## 3. SQLite Persistence & REST API

Every reading, charging session, and warning/critical alert is persisted automatically in `data/charging_monitor.db` (`sessions`, `readings`, `alerts` tables) and exposed through the Flask REST API (`/api/*`), including full CSV telemetry export (`/api/export/csv`).
