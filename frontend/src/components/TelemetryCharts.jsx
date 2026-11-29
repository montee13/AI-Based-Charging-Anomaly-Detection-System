import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function CustomDot({ cx, cy, payload, baseColor }) {
  if (cx == null || cy == null) return null;
  if (payload?.classification === 'ANOMALY' || payload?.severity === 'CRITICAL') {
    return (
      <g>
        <circle cx={cx} cy={cy} r={6} fill="rgba(244, 63, 94, 0.25)" />
        <circle cx={cx} cy={cy} r={3.5} fill="#f43f5e" stroke="#fff" strokeWidth={1} />
      </g>
    );
  }
  if (payload?.severity === 'WARNING') {
    return <circle cx={cx} cy={cy} r={3.2} fill="#f59e0b" stroke="#0b1220" strokeWidth={1} />;
  }
  return null;
}

function TelemetryTooltip({ active, payload, label, unit }) {
  if (!active || !payload || !payload.length) return null;
  const row = payload[0].payload;
  const isAnom = row.classification === 'ANOMALY';
  const isWarn = row.severity === 'WARNING';

  return (
    <div className="bg-[#090f1c]/95 border border-slate-700 rounded-lg px-3 py-2 shadow-xl text-xs">
      <div className="font-mono-num text-slate-400 mb-1">{label}</div>
      <div className="flex items-center gap-2 font-mono-num font-semibold text-slate-100">
        <span>{payload[0].name}:</span>
        <span className="text-cyan-300">
          {Number(payload[0].value).toFixed(2)} {unit}
        </span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <span
          className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
            isAnom
              ? 'bg-rose-500/20 text-rose-300'
              : isWarn
              ? 'bg-amber-500/20 text-amber-300'
              : 'bg-emerald-500/20 text-emerald-300'
          }`}
        >
          {row.classification}
        </span>
        <span className="text-slate-400 font-mono-num">Score: {Number(row.anomaly_score).toFixed(2)}</span>
      </div>
      {isAnom && (
        <div className="text-[10px] text-rose-300 mt-1 max-w-[220px]">{row.fault_category}</div>
      )}
    </div>
  );
}

export default function TelemetryCharts({ history, batteryProfile }) {
  const vMax = batteryProfile?.v_max ?? 54.6;
  const vMin = batteryProfile?.v_min ?? 41.4;
  const vSpan = Math.max(0.2, vMax - vMin);
  const iMax = batteryProfile?.i_max ?? 10.0;
  const tMaxSafe = batteryProfile?.t_max_safe ?? 42.0;
  const maxPower = Math.round(vMax * iMax * 1.28);

  const charts = [
    {
      key: 'voltage',
      title: 'Voltage vs Time',
      unit: 'V',
      color: '#22d3ee',
      domain: ['auto', 'auto'],
      refLine: {
        y: Number((vMax + 0.12 * vSpan).toFixed(2)),
        label: `Max Safe ${(vMax + 0.12 * vSpan).toFixed(1)}V`,
        color: '#f43f5e',
      },
    },
    {
      key: 'current',
      title: 'Current vs Time',
      unit: 'A',
      color: '#3b82f6',
      domain: [0, 'auto'],
      refLine: {
        y: Number((iMax * 1.35).toFixed(1)),
        label: `Overcurrent ${(iMax * 1.35).toFixed(1)}A`,
        color: '#f43f5e',
      },
    },
    {
      key: 'temperature',
      title: 'Battery Temperature vs Time',
      unit: '°C',
      color: '#f59e0b',
      domain: [18, 'auto'],
      refLine: {
        y: Number((tMaxSafe + 1.0).toFixed(1)),
        label: `Thermal Limit ${(tMaxSafe + 1.0).toFixed(0)}°C`,
        color: '#f43f5e',
      },
    },
    {
      key: 'power',
      title: 'Charging Power vs Time',
      unit: 'W',
      color: '#a78bfa',
      domain: [0, 'auto'],
      refLine: { y: maxPower, label: `${maxPower}W Limit`, color: '#f59e0b' },
    },
  ];

  const chartData = (history || []).map((r) => ({
    ...r,
    timeLabel: new Date(r.timestamp).toLocaleTimeString([], {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  }));

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      {charts.map((cfg) => (
        <div
          key={cfg.key}
          className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4 flex flex-col"
        >
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">{cfg.title}</h3>
              <p className="text-[11px] text-slate-400">
                Real-time telemetry ({cfg.unit}) · Red markers indicate ML-detected anomalies
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 rounded" style={{ backgroundColor: cfg.color }} />
                Stream
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                Anomaly
              </span>
            </div>
          </div>

          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 14, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis
                  dataKey="timeLabel"
                  stroke="#64748b"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                  minTickGap={24}
                />
                <YAxis
                  domain={cfg.domain}
                  stroke="#64748b"
                  tick={{ fontSize: 10, fill: '#94a3b8' }}
                />
                <Tooltip content={<TelemetryTooltip unit={cfg.unit} />} />
                {cfg.refLine && (
                  <ReferenceLine
                    y={cfg.refLine.y}
                    stroke={cfg.refLine.color}
                    strokeDasharray="4 4"
                    strokeOpacity={0.55}
                    label={{
                      value: cfg.refLine.label,
                      position: 'insideTopRight',
                      fill: cfg.refLine.color,
                      fontSize: 10,
                    }}
                  />
                )}
                <Line
                  type="monotone"
                  dataKey={cfg.key}
                  name={cfg.title.split(' vs ')[0]}
                  stroke={cfg.color}
                  strokeWidth={2}
                  isAnimationActive={false}
                  dot={<CustomDot baseColor={cfg.color} />}
                  activeDot={{ r: 5, stroke: '#fff', strokeWidth: 1.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      ))}
    </div>
  );
}
