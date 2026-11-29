"""
Software-Only Universal Smart Battery Charging Sensor Simulator.

Simulates realistic CC-CV battery charging telemetry for ANY battery profile
(3.7V cell, 12V LiFePO4, 24V, 36V, 48V, 72V, 400V EV, or custom specs):
- Voltage (V)
- Current (A)
- Battery Temperature (°C)
- Charging Power (W)
- State of Charge (SOC %)
- Charging Duration (seconds)
- Timestamp (ISO-8601 UTC)
"""

from __future__ import annotations

import math
import random
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Dict, Optional

from backend.simulation.battery_profiles import BatteryProfile, DEFAULT_PROFILE


FAULT_MODES = (
    "normal",
    "overvoltage",
    "overcurrent",
    "overheating",
    "voltage_fluctuation",
    "current_fluctuation",
    "unexpected_temp_rise",
    "combined_fault",
    "random_anomaly",
)

RANDOM_POOL = (
    "overvoltage",
    "overcurrent",
    "overheating",
    "voltage_fluctuation",
    "current_fluctuation",
    "unexpected_temp_rise",
    "combined_fault",
)


def compute_nominal_cc_cv(soc: float, profile: BatteryProfile = DEFAULT_PROFILE) -> tuple[float, float]:
    """
    Compute nominal CC-CV voltage (V) and current (A) for ANY battery profile
    given State of Charge (0..100%).
    """
    soc_clamped = max(0.0, min(100.0, soc))
    v_min = profile.v_min
    v_max = profile.v_max
    v_span = profile.v_span
    i_max = profile.i_max
    cv_soc = profile.cv_soc

    if soc_clamped >= 99.8:
        # Fully charged standby / trickle float
        return v_max - 0.012 * v_span, max(0.02, 0.008 * i_max)

    if soc_clamped < cv_soc:
        frac = soc_clamped / cv_soc
        # Realistic non-linear CC charge rise from v_min toward ~99% of v_max
        ocv = v_min + (0.992 * v_span) * (0.28 * frac + 0.72 * math.pow(frac, 0.55))
        current = i_max if soc_clamped >= 3.0 else (0.65 + (soc_clamped / 3.0) * 0.35) * i_max
        return ocv, current

    # Constant-Voltage (CV) taper phase: cv_soc -> 100%
    cv_frac = (soc_clamped - cv_soc) / max(1.0, 100.0 - cv_soc)
    voltage = (v_min + 0.992 * v_span) + (0.008 * v_span) * min(1.0, cv_frac * 2.0)
    current = max(0.035 * i_max, i_max * math.pow(max(0.0, 1.0 - cv_frac), 1.15))
    return voltage, current


def compute_expected_equilibrium_temp(current: float, profile: BatteryProfile = DEFAULT_PROFILE) -> float:
    """
    Compute normalized Joule heating equilibrium temperature (°C) scaled to the
    battery's rated current (`i_max`) and safe temperature margin (`t_span`).
    At 1.0 C-rate (current == i_max), equilibrium settles ~60% of the way
    from ambient toward `t_max_safe` (e.g. ~35.0°C when ambient=24.5, max=42).
    """
    c_ratio = max(0.0, current / max(0.1, profile.i_max))
    rise = profile.t_span * (0.50 * (c_ratio ** 2) + 0.11 * c_ratio)
    return profile.t_ambient + rise


@dataclass
class SensorReading:
    timestamp: str
    voltage: float
    current: float
    temperature: float
    power: float
    soc: float
    charging_duration: int
    charging_status: str
    injected_fault: str
    delta_voltage: float
    delta_current: float
    delta_temperature: float
    battery_id: str
    battery_name: str
    is_synthetic: bool = True

    def to_dict(self) -> Dict:
        return asdict(self)


class ChargingSimulator:
    """
    Stateful real-time universal smart charging simulator (software-only).
    """

    def __init__(
        self,
        profile: BatteryProfile = DEFAULT_PROFILE,
        initial_soc: float = 24.0,
        ambient_temp: Optional[float] = None,
        seed: Optional[int] = None,
    ):
        self.rng = random.Random(seed)
        self.profile = profile
        self.initial_soc = initial_soc
        self.ambient_temp = ambient_temp if ambient_temp is not None else profile.t_ambient
        self.reset(initial_soc=initial_soc)

    def set_profile(self, profile: BatteryProfile, initial_soc: float = 24.0) -> None:
        self.profile = profile
        self.ambient_temp = profile.t_ambient
        self.reset(initial_soc=initial_soc)

    def reset(self, initial_soc: Optional[float] = None) -> None:
        if initial_soc is not None:
            self.initial_soc = initial_soc
        self.soc: float = float(self.initial_soc)
        nom_v, nom_i = compute_nominal_cc_cv(self.soc, self.profile)
        self.voltage: float = round(nom_v, 3)
        self.current: float = round(nom_i, 3)
        warm_offset = self.profile.t_span * (0.09 + min(0.38, (self.soc / 100.0) * 0.45))
        self.temperature: float = round(self.ambient_temp + warm_offset, 2)
        self.charging_duration: int = 0
        self.running: bool = False
        self.interrupted: bool = False
        self.fault_mode: str = "normal"
        self.active_random_fault: str = "overvoltage"
        self.tick_count: int = 0
        self.fault_ticks: int = 0
        self._fluctuation_sign: int = 1
        self.prev_voltage: float = self.voltage
        self.prev_current: float = self.current
        self.prev_temperature: float = self.temperature

    def start(self) -> None:
        self.running = True
        self.interrupted = False

    def pause(self) -> None:
        self.running = False

    def interrupt(self) -> None:
        self.running = False
        self.interrupted = True

    def set_fault_mode(self, mode: str) -> str:
        if mode not in FAULT_MODES:
            raise ValueError(f"Unsupported fault mode: {mode}. Valid modes: {FAULT_MODES}")
        was_fault = self.fault_mode != "normal"
        self.fault_mode = mode
        self.fault_ticks = 0
        if mode == "random_anomaly":
            self.active_random_fault = self.rng.choice(RANDOM_POOL)
        if mode == "normal" and was_fault:
            nom_v, nom_i = compute_nominal_cc_cv(self.soc, self.profile)
            eq_temp = compute_expected_equilibrium_temp(nom_i, self.profile)
            self.voltage = round(nom_v, 3)
            self.current = round(nom_i, 3)
            self.temperature = round(eq_temp, 2)
            self.prev_voltage = self.voltage
            self.prev_current = self.current
            self.prev_temperature = self.temperature
        if mode != "normal" and self.interrupted:
            self.interrupted = False
        return self.fault_mode

    def _effective_fault(self) -> str:
        if self.fault_mode == "random_anomaly":
            if self.fault_ticks > 0 and self.fault_ticks % 5 == 0:
                self.active_random_fault = self.rng.choice(RANDOM_POOL)
            return self.active_random_fault
        return self.fault_mode

    def step(self, dt_seconds: int = 2, advance_even_if_paused: bool = False) -> SensorReading:
        self.tick_count += 1
        effective_fault = self._effective_fault()
        p = self.profile
        v_span = p.v_span
        i_max = p.i_max
        t_span = p.t_span

        if self.interrupted and not advance_even_if_paused:
            new_v = (
                max(p.v_min, self.voltage - 0.01 * v_span)
                if self.voltage > p.v_min + 0.6 * v_span
                else self.voltage + self.rng.gauss(0, 0.002 * v_span)
            )
            new_i = 0.0
            new_t = self.temperature + (self.ambient_temp - self.temperature) * 0.05 + self.rng.gauss(0, 0.05)
            dv = new_v - self.voltage
            di = new_i - self.current
            dt = new_t - self.temperature
            self.prev_voltage, self.prev_current, self.prev_temperature = self.voltage, self.current, self.temperature
            self.voltage = round(new_v, 3)
            self.current = round(new_i, 3)
            self.temperature = round(new_t, 2)
            power = round(self.voltage * self.current, 2)
            return SensorReading(
                timestamp=datetime.now(timezone.utc).isoformat(),
                voltage=self.voltage,
                current=self.current,
                temperature=self.temperature,
                power=power,
                soc=round(self.soc, 2),
                charging_duration=self.charging_duration,
                charging_status="Charging interrupted",
                injected_fault=self.fault_mode,
                delta_voltage=round(dv, 3),
                delta_current=round(di, 3),
                delta_temperature=round(dt, 3),
                battery_id=p.id,
                battery_name=p.name,
            )

        if self.soc < 100.0:
            self.charging_duration += dt_seconds

        nom_v, nom_i = compute_nominal_cc_cv(self.soc, p)
        if self.soc < 100.0:
            soc_gain = (max(0.02 * i_max, self.current) / max(0.1, i_max)) * 0.42
            self.soc = min(100.0, self.soc + soc_gain)
            nom_v, nom_i = compute_nominal_cc_cv(self.soc, p)

        target_v = nom_v + self.rng.gauss(0.0, 0.004 * v_span)
        target_i = nom_i + (
            self.rng.gauss(0.0, 0.008 * i_max) if nom_i > 0.02 * i_max else self.rng.gauss(0.0, 0.001 * i_max)
        )
        eq_temp = compute_expected_equilibrium_temp(target_i, p)
        target_t = self.temperature + (eq_temp - self.temperature) * 0.035 + self.rng.gauss(0.0, 0.06)

        if effective_fault != "normal":
            self.fault_ticks += 1

        # Scale all fault magnitudes proportionally to the battery profile
        if effective_fault == "overvoltage":
            surge = (0.32 + min(0.28, self.fault_ticks * 0.04) + self.rng.uniform(0.03, 0.09)) * v_span
            target_v = max(p.v_max + 0.24 * v_span, nom_v + surge)
            target_i = max(0.05 * i_max, nom_i * 1.12 + self.rng.gauss(0, 0.015 * i_max))
            target_t = self.temperature + 0.02 * t_span + self.rng.gauss(0, 0.08)

        elif effective_fault == "overcurrent":
            target_i = (1.58 + min(0.48, self.fault_ticks * 0.05) + self.rng.uniform(-0.04, 0.08)) * i_max
            target_v = nom_v + 0.045 * v_span + self.rng.gauss(0, 0.008 * v_span)
            eq_temp_fault = compute_expected_equilibrium_temp(target_i, p)
            target_t = self.temperature + min(0.08 * t_span, max(0.02 * t_span, (eq_temp_fault - self.temperature) * 0.08))

        elif effective_fault == "overheating":
            heat_step = (0.10 if self.temperature < p.t_max_safe + 10.0 else 0.045) * t_span
            target_t = min(
                p.t_max_safe + 1.5 * t_span,
                max(self.temperature + heat_step, p.t_max_safe + 0.32 * t_span) + self.rng.uniform(0.2, 0.7),
            )
            target_v = nom_v - 0.012 * v_span + self.rng.gauss(0, 0.006 * v_span)
            target_i = max(0.10 * i_max, nom_i + self.rng.gauss(0, 0.012 * i_max))

        elif effective_fault == "voltage_fluctuation":
            self._fluctuation_sign *= -1
            swing = self._fluctuation_sign * self.rng.uniform(0.32, 0.58) * v_span
            target_v = max(0.75 * p.v_min, nom_v + swing)
            target_i = max(0.05 * i_max, nom_i + self._fluctuation_sign * self.rng.uniform(0.08, 0.22) * i_max)

        elif effective_fault == "current_fluctuation":
            self._fluctuation_sign *= -1
            if self._fluctuation_sign > 0:
                target_i = max(1.35 * i_max, nom_i + self.rng.uniform(0.45, 0.72) * i_max)
            else:
                target_i = max(0.04 * i_max, nom_i - self.rng.uniform(0.50, 0.80) * i_max)
            target_v = nom_v + self._fluctuation_sign * self.rng.uniform(0.045, 0.11) * v_span

        elif effective_fault == "unexpected_temp_rise":
            target_t = min(
                p.t_max_safe + 1.3 * t_span,
                max(self.temperature + self.rng.uniform(0.13, 0.20) * t_span, p.t_max_safe - 0.03 * t_span),
            )
            target_i = max(0.65 * i_max, nom_i + self.rng.gauss(0, 0.015 * i_max))

        elif effective_fault == "combined_fault":
            target_v = max(p.v_max + 0.12 * v_span, nom_v + (0.21 + self.rng.uniform(0.01, 0.05)) * v_span)
            target_i = max(1.35 * i_max, nom_i + (0.36 + self.rng.uniform(0.01, 0.08)) * i_max)
            target_t = min(
                p.t_max_safe + 1.0 * t_span,
                max(self.temperature + 0.08 * t_span, p.t_max_safe + 0.12 * t_span) + self.rng.uniform(0.1, 0.5),
            )

        else:
            if abs(self.voltage - target_v) > 0.09 * v_span:
                target_v = self.voltage + (target_v - self.voltage) * 0.65
            if abs(self.current - target_i) > 0.15 * i_max:
                target_i = self.current + (target_i - self.current) * 0.65

        dv = target_v - self.voltage
        di = target_i - self.current
        dt = target_t - self.temperature

        self.prev_voltage, self.prev_current, self.prev_temperature = self.voltage, self.current, self.temperature
        self.voltage = round(max(0.0, target_v), 3)
        self.current = round(max(0.0, target_i), 3)
        self.temperature = round(max(5.0, target_t), 2)

        power = round(self.voltage * self.current + self.rng.gauss(0.0, 0.0008 * p.v_max * i_max), 2)
        power = max(0.0, power)

        if self.soc >= 99.8 and effective_fault == "normal":
            charging_status = "Fully charged"
        elif effective_fault != "normal":
            charging_status = "Abnormal charging"
        else:
            charging_status = "Charging"

        return SensorReading(
            timestamp=datetime.now(timezone.utc).isoformat(),
            voltage=self.voltage,
            current=self.current,
            temperature=self.temperature,
            power=power,
            soc=round(self.soc, 2),
            charging_duration=self.charging_duration,
            charging_status=charging_status,
            injected_fault=self.fault_mode,
            delta_voltage=round(dv, 3),
            delta_current=round(di, 3),
            delta_temperature=round(dt, 3),
            battery_id=p.id,
            battery_name=p.name,
            is_synthetic=True,
        )
