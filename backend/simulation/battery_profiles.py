"""
Universal Battery Profile definitions for battery-agnostic simulation and
dimensionless Isolation Forest feature normalization.

Supports any battery chemistry, cell count, voltage range, and current rating
(3.7V single cell, 12V LiFePO4, 24V UPS, 36V E-Bike, 48V Industrial, 72V EV,
400V Automotive EV, or arbitrary custom battery specs).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any, Dict


@dataclass(frozen=True)
class BatteryProfile:
    id: str
    name: str
    chemistry: str
    v_min: float
    v_max: float
    i_max: float
    t_ambient: float = 24.5
    t_max_safe: float = 42.0
    cv_soc: float = 80.0

    @property
    def v_span(self) -> float:
        return max(0.2, self.v_max - self.v_min)

    @property
    def t_span(self) -> float:
        return max(5.0, self.t_max_safe - self.t_ambient)

    @property
    def max_nominal_power(self) -> float:
        return round(self.v_max * self.i_max, 1)

    def to_dict(self) -> Dict[str, Any]:
        d = asdict(self)
        d["max_nominal_power"] = self.max_nominal_power
        return d


PRESET_PROFILES: Dict[str, BatteryProfile] = {
    "48v_liion": BatteryProfile(
        id="48v_liion",
        name="48V Industrial Li-ion (13S)",
        chemistry="Li-ion NMC",
        v_min=41.4,
        v_max=54.6,
        i_max=10.0,
        t_ambient=24.5,
        t_max_safe=42.0,
        cv_soc=80.0,
    ),
    "3_7v_cell": BatteryProfile(
        id="3_7v_cell",
        name="3.7V Single Li-ion Cell (1S)",
        chemistry="Li-ion 18650/21700",
        v_min=3.0,
        v_max=4.2,
        i_max=2.5,
        t_ambient=24.0,
        t_max_safe=45.0,
        cv_soc=80.0,
    ),
    "12v_lifepo4": BatteryProfile(
        id="12v_lifepo4",
        name="12V LiFePO4 Pack (4S)",
        chemistry="LiFePO4",
        v_min=12.0,
        v_max=14.6,
        i_max=20.0,
        t_ambient=25.0,
        t_max_safe=45.0,
        cv_soc=85.0,
    ),
    "24v_liion": BatteryProfile(
        id="24v_liion",
        name="24V Robotics / UPS (7S)",
        chemistry="Li-ion NMC",
        v_min=22.4,
        v_max=29.4,
        i_max=15.0,
        t_ambient=24.5,
        t_max_safe=43.0,
        cv_soc=80.0,
    ),
    "36v_ebike": BatteryProfile(
        id="36v_ebike",
        name="36V E-Bike Battery (10S)",
        chemistry="Li-ion NMC",
        v_min=31.0,
        v_max=42.0,
        i_max=4.0,
        t_ambient=24.0,
        t_max_safe=42.0,
        cv_soc=80.0,
    ),
    "72v_ev": BatteryProfile(
        id="72v_ev",
        name="72V Scooter / EV Pack (20S)",
        chemistry="Li-ion NMC",
        v_min=62.0,
        v_max=84.0,
        i_max=25.0,
        t_ambient=25.5,
        t_max_safe=45.0,
        cv_soc=80.0,
    ),
    "400v_ev": BatteryProfile(
        id="400v_ev",
        name="400V Automotive EV Pack (96S)",
        chemistry="Li-ion Automotive",
        v_min=310.0,
        v_max=403.2,
        i_max=125.0,
        t_ambient=25.0,
        t_max_safe=45.0,
        cv_soc=80.0,
    ),
}

DEFAULT_PROFILE = PRESET_PROFILES["48v_liion"]


def parse_profile(data: Dict[str, Any] | BatteryProfile | None) -> BatteryProfile:
    """Resolve a profile ID string, dict payload, or BatteryProfile instance."""
    if data is None:
        return DEFAULT_PROFILE
    if isinstance(data, BatteryProfile):
        return data
    pid = str(data.get("id", "")).strip()
    if pid in PRESET_PROFILES and not data.get("is_custom"):
        return PRESET_PROFILES[pid]

    v_min = float(data.get("v_min", DEFAULT_PROFILE.v_min))
    v_max = float(data.get("v_max", DEFAULT_PROFILE.v_max))
    if v_max <= v_min:
        raise ValueError("v_max must be strictly greater than v_min")
    i_max = float(data.get("i_max", DEFAULT_PROFILE.i_max))
    if i_max <= 0:
        raise ValueError("i_max must be greater than 0")
    t_ambient = float(data.get("t_ambient", 24.5))
    t_max_safe = float(data.get("t_max_safe", 42.0))
    if t_max_safe <= t_ambient + 4.0:
        raise ValueError("t_max_safe must be at least 4 °C above t_ambient")
    cv_soc = float(data.get("cv_soc", 80.0))
    cv_soc = max(50.0, min(95.0, cv_soc))

    return BatteryProfile(
        id=pid or "custom",
        name=str(data.get("name") or f"Custom {round((v_min + v_max) / 2, 1)}V Pack"),
        chemistry=str(data.get("chemistry") or "Custom"),
        v_min=round(v_min, 3),
        v_max=round(v_max, 3),
        i_max=round(i_max, 3),
        t_ambient=round(t_ambient, 2),
        t_max_safe=round(t_max_safe, 2),
        cv_soc=round(cv_soc, 1),
    )
