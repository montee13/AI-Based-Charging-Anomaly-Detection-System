import React from 'react';
import {
  Activity,
  BatteryCharging,
  Clock,
  Flame,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from 'lucide-react';

export function formatDuration(seconds = 0) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((v) => String(v).padStart(2, '0')).join(':');
}

export default function OverviewCards({ latest, simState, batteryProfile }) {
  const voltage = latest?.voltage ?? 0;
  const current = latest?.current ?? 0;
  const temp = latest?.temperature ?? 0;
  const power = latest?.power ?? 0;
  const soc = latest?.soc ?? 0;
  const duration = latest?.charging_duration ?? 0;
  const chargingStatus = latest?.charging_status ?? 'Charging';
  const severity = latest?.severity ?? 'NORMAL';

  const vMin = batteryProfile?.v_min ?? 41.4;
  const vMax = batteryProfile?.v_max ?? 54.6;
  const iMax = batteryProfile?.i_max ?? 10.0;
  const tMaxSafe = batteryProfile?.t_max_safe ?? 42.0;
  const maxNomPower = batteryProfile?.max_nominal_power ?? Math.round(vMax * iMax);
  const cvSoc = batteryProfile?.cv_soc ?? 80.0;
  const vSpan = Math.max(0.2, vMax - vMin);

  const statusStyles = {
    'Charging': {
      badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
      dot: 'bg-cyan-400',
    },
    'Fully charged': {
      badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-400',
    },
    'Charging interrupted': {
      badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400',
    },
    'Abnormal charging': {
      badge: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
      dot: 'bg-rose-500 animate-ping',
    },
  };

  const activeStatusStyle = statusStyles[chargingStatus] || statusStyles['Charging'];

  const cards = [
    {
      title: 'Pack Voltage',
      value: `${voltage.toFixed(2)}`,
      unit: 'V',
      sub: `Nominal ${vMin} – ${vMax} V`,
      icon: Zap,
      accent:
        voltage > vMax + 0.12 * vSpan ||
        (latest?.delta_voltage && Math.abs(latest.delta_voltage) >= 0.2 * vSpan)
          ? 'text-rose-400 border-rose-500/40 bg-rose-950/15'
          : 'text-cyan-400 border-slate-800/80 bg-[#0b1220]',
    },
    {
      title: 'Charging Current',
      value: `${current.toFixed(2)}`,
      unit: 'A',
      sub: `CC Target ${iMax.toFixed(1)} A`,
      icon: Activity,
      accent:
        current > iMax * 1.35 ||
        (latest?.delta_current && Math.abs(latest.delta_current) >= iMax * 0.3)
          ? 'text-rose-400 border-rose-500/40 bg-rose-950/15'
          : 'text-blue-400 border-slate-800/80 bg-[#0b1220]',
    },
    {
      title: 'Battery Temp',
      value: `${temp.toFixed(1)}`,
      unit: '°C',
      sub: `Safe Limit ≤ ${tMaxSafe.toFixed(1)} °C`,
      icon: Flame,
      accent:
        temp >= tMaxSafe + 1.0 || (latest?.delta_temperature && latest.delta_temperature >= 0.85)
          ? 'text-rose-400 border-rose-500/40 bg-rose-950/15'
          : temp >= tMaxSafe - 3.0
          ? 'text-amber-400 border-amber-500/40 bg-amber-950/10'
          : 'text-amber-300 border-slate-800/80 bg-[#0b1220]',
    },
    {
      title: 'Charging Power',
      value: `${power.toFixed(1)}`,
      unit: 'W',
      sub: `Peak Nominal ~${maxNomPower} W`,
      icon: Gauge,
      accent:
        power > maxNomPower * 1.28
          ? 'text-rose-400 border-rose-500/40 bg-rose-950/15'
          : 'text-violet-400 border-slate-800/80 bg-[#0b1220]',
    },
    {
      title: 'Battery SOC',
      value: `${soc.toFixed(1)}`,
      unit: '%',
      sub: soc >= 99.8 ? 'Charge Complete' : soc >= cvSoc ? 'CV Taper Phase' : 'CC Bulk Phase',
      icon: BatteryCharging,
      accent: 'text-emerald-400 border-slate-800/80 bg-[#0b1220]',
      progress: soc,
    },
  ];

  return (
    <div className="space-y-3">
      {/* Top Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#0b1220] border border-slate-800/80 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold border ${activeStatusStyle.badge}`}
          >
            <span className={`w-2 h-2 rounded-full ${activeStatusStyle.dot}`} />
            {chargingStatus}
          </span>

          <span className="text-xs text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            Duration:{' '}
            <span className="font-mono-num text-slate-200 font-medium">
              {formatDuration(duration)}
            </span>
          </span>

          {simState?.session_uid && (
            <span className="text-xs text-slate-500 font-mono-num hidden sm:inline">
              Session: {simState.session_uid}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-xs">
          <span className="px-2 py-0.5 rounded bg-slate-800/90 text-slate-300 border border-slate-700/70">
            Simulated Sensor Feed
          </span>
          {latest?.timestamp && (
            <span className="font-mono-num text-slate-400">
              {new Date(latest.timestamp).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {/* 6 Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3.5">
        {cards.map((c) => {
          const Icon = c.icon;
          const isAlert = c.accent.includes('rose');
          const borderBg = isAlert
            ? 'border-rose-500/40 bg-rose-950/15'
            : c.accent.includes('amber-950')
            ? 'border-amber-500/40 bg-amber-950/10'
            : 'border-slate-800/80 bg-[#0b1220]';

          return (
            <div
              key={c.title}
              className={`rounded-xl border p-4 transition-colors ${borderBg}`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-slate-400">{c.title}</span>
                <Icon className={`w-4 h-4 ${c.accent.split(' ')[0]}`} />
              </div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl font-bold font-mono-num text-slate-100">{c.value}</span>
                <span className="text-xs font-medium text-slate-400">{c.unit}</span>
              </div>
              {typeof c.progress === 'number' ? (
                <div className="mt-2.5">
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, c.progress))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1">{c.sub}</div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-400 mt-2">{c.sub}</div>
              )}
            </div>
          );
        })}

        {/* 6th Card: System Status */}
        <div
          className={`rounded-xl border p-4 flex flex-col justify-between ${
            severity === 'CRITICAL'
              ? 'border-rose-500/50 bg-rose-950/25'
              : severity === 'WARNING'
              ? 'border-amber-500/50 bg-amber-950/20'
              : 'border-emerald-500/30 bg-emerald-950/10'
          }`}
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-400">System Status</span>
            {severity === 'NORMAL' ? (
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
            ) : (
              <ShieldAlert
                className={`w-4 h-4 ${
                  severity === 'CRITICAL' ? 'text-rose-400 animate-pulse' : 'text-amber-400'
                }`}
              />
            )}
          </div>
          <div>
            <div
              className={`text-lg font-bold tracking-tight ${
                severity === 'CRITICAL'
                  ? 'text-rose-400'
                  : severity === 'WARNING'
                  ? 'text-amber-300'
                  : 'text-emerald-400'
              }`}
            >
              {severity === 'CRITICAL'
                ? 'ANOMALY ALERT'
                : severity === 'WARNING'
                ? 'WARNING'
                : 'NORMAL'}
            </div>
            <div className="text-[11px] text-slate-300 mt-1 truncate" title={latest?.fault_category}>
              {latest?.fault_category || 'Normal Operation'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
