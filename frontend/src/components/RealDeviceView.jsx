import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Info,
  Plug,
  RefreshCw,
  Smartphone,
  Square,
  Thermometer,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { deviceApi } from '../services/api';

// ── Helpers ──────────────────────────────────────────────────────────────────

function Badge({ children, color = 'slate' }) {
  const colors = {
    slate: 'bg-slate-800 text-slate-300 border-slate-700',
    emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    rose: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    amber: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  };
  return (
    <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${colors[color]}`}>
      {children}
    </span>
  );
}

function MetricCard({ label, value, unit, sub, color = 'slate', icon: Icon }) {
  const textColors = {
    slate: 'text-slate-100',
    cyan: 'text-cyan-300',
    emerald: 'text-emerald-300',
    rose: 'text-rose-300',
    amber: 'text-amber-300',
  };
  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4 flex flex-col gap-1.5">
      <div className="flex items-center gap-2 text-xs text-slate-400">
        {Icon && <Icon className="w-3.5 h-3.5" />}
        {label}
      </div>
      <div className={`text-2xl font-bold font-mono-num ${textColors[color]}`}>
        {value !== null && value !== undefined ? (
          <>
            {typeof value === 'number' ? value.toFixed(value < 10 ? 2 : 1) : value}
            {unit && <span className="text-sm font-normal text-slate-400 ml-1">{unit}</span>}
          </>
        ) : (
          <span className="text-slate-600 text-lg">—</span>
        )}
      </div>
      {sub && <div className="text-[10px] text-slate-500">{sub}</div>}
    </div>
  );
}

// ── Device Scanner Panel ──────────────────────────────────────────────────────

function DeviceScanPanel({ onStartReal, onStartMock, scanning, scanResult }) {
  const devices = scanResult?.devices || [];
  const adbOk = scanResult?.adb_available;

  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Smartphone className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Android Device Scanner</h3>
            <p className="text-[11px] text-slate-400">USB + ADB · Android only · Read-only safe commands</p>
          </div>
        </div>
        <Badge color={adbOk ? 'emerald' : 'rose'}>
          {adbOk ? `ADB ${scanResult?.adb_version || 'OK'}` : 'ADB not found'}
        </Badge>
      </div>

      {!adbOk && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-4 py-3 text-xs text-amber-200 space-y-1">
          <div className="font-semibold flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5" /> ADB not installed or not in PATH</div>
          <div>Install Android SDK Platform Tools and add <code className="bg-slate-900 px-1 rounded">adb</code> to your system PATH, then rescan.</div>
          <div className="text-amber-400 mt-1">You can still test with <strong>Mock Device Mode</strong> below.</div>
        </div>
      )}

      {/* Device list */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
          Connected Devices ({devices.length})
        </div>
        {devices.length === 0 ? (
          <div className="border border-dashed border-slate-800 rounded-lg py-6 text-center text-xs text-slate-500">
            No Android devices detected.{' '}
            {adbOk ? 'Connect a phone via USB and enable USB debugging.' : 'Install ADB first.'}
          </div>
        ) : (
          devices.map((d) => (
            <div
              key={d.serial}
              className="flex items-center justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-900/50 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-slate-100">
                    {d.model || d.serial}
                  </span>
                  {d.manufacturer && (
                    <span className="text-xs text-slate-400">{d.manufacturer}</span>
                  )}
                  <Badge color={d.authorized ? 'emerald' : 'amber'}>
                    {d.authorized ? 'Authorized' : d.state}
                  </Badge>
                  {d.android_version && (
                    <Badge color="slate">Android {d.android_version}</Badge>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5 font-mono-num">{d.serial}</div>
                {!d.authorized && (
                  <div className="text-[11px] text-amber-400 mt-1">
                    ⚠ Tap "Allow USB debugging" on your phone screen.
                  </div>
                )}
              </div>
              {d.authorized && (
                <button
                  onClick={() => onStartReal(d.serial)}
                  disabled={scanning}
                  className="shrink-0 px-3 py-1.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs font-medium hover:bg-cyan-500/25 transition cursor-pointer disabled:opacity-50"
                >
                  Monitor
                </button>
              )}
            </div>
          ))
        )}
      </div>

      {/* Mock mode */}
      <div className="border-t border-slate-800/60 pt-4">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-300">Mock Device Mode</div>
            <div className="text-[11px] text-slate-500">
              Simulated Google Pixel 7 — test AI pipeline without a physical phone
            </div>
          </div>
          <button
            onClick={onStartMock}
            disabled={scanning}
            className="px-3 py-1.5 rounded-lg bg-violet-500/15 border border-violet-500/30 text-violet-300 text-xs font-medium hover:bg-violet-500/25 transition cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
          >
            <FlaskConical className="w-3.5 h-3.5" />
            Use Mock
          </button>
        </div>
      </div>

      <div className="text-[10px] text-slate-600 border-t border-slate-800/60 pt-3">
        ℹ iPhone and non-Android USB devices are not supported by ADB. Only Android devices with USB debugging enabled are monitored.
      </div>
    </div>
  );
}

// ── Live Telemetry Grid ───────────────────────────────────────────────────────

function TelemetryGrid({ telemetry, prediction }) {
  if (!telemetry) return null;

  const statusColor =
    telemetry.battery_status?.toLowerCase().includes('charg') ? 'emerald'
    : telemetry.battery_status?.toLowerCase().includes('full') ? 'cyan'
    : 'slate';

  const tempColor =
    (telemetry.temperature_c || 0) >= 45 ? 'rose'
    : (telemetry.temperature_c || 0) >= 40 ? 'amber'
    : 'emerald';

  const voltageColor =
    (telemetry.voltage_v || 0) > 4.35 || (telemetry.voltage_v || 0) < 3.1 ? 'rose' : 'cyan';

  return (
    <div className="space-y-3">
      {telemetry.is_mock && (
        <div className="rounded-lg border border-violet-500/30 bg-violet-950/20 px-3 py-2 text-xs text-violet-300 flex items-center gap-2">
          <FlaskConical className="w-3.5 h-3.5" />
          <strong>Mock Data</strong> — simulated Google Pixel 7. Connect a real Android phone to see actual readings.
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        <MetricCard
          label="Battery Level"
          value={telemetry.soc}
          unit="%"
          icon={Zap}
          color="cyan"
          sub="State of charge"
        />
        <MetricCard
          label="Voltage"
          value={telemetry.voltage_v}
          unit="V"
          icon={Activity}
          color={voltageColor}
          sub="Battery-side"
        />
        <MetricCard
          label="Temperature"
          value={telemetry.temperature_c}
          unit="°C"
          icon={Thermometer}
          color={tempColor}
          sub="Battery cell"
        />
        <MetricCard
          label="Current"
          value={telemetry.current_ma}
          unit="mA"
          icon={Plug}
          color="slate"
          sub={telemetry.current_ma != null ? 'Charge inflow' : 'Not reported'}
        />
        <MetricCard
          label="Power"
          value={telemetry.power_w}
          unit="W"
          icon={Cpu}
          color="slate"
          sub="Estimated"
        />
        <MetricCard
          label="Charge Counter"
          value={telemetry.charge_mah}
          unit="mAh"
          icon={Activity}
          color="slate"
          sub="Remaining capacity"
        />
      </div>

      {/* Status row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 mb-1.5">Charging Status</div>
          <div className={`text-sm font-semibold ${statusColor === 'emerald' ? 'text-emerald-300' : statusColor === 'cyan' ? 'text-cyan-300' : 'text-slate-300'}`}>
            {telemetry.battery_status || '—'}
          </div>
        </div>
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 mb-1.5">Battery Health</div>
          <div className={`text-sm font-semibold ${telemetry.battery_health === 'Good' ? 'text-emerald-300' : 'text-amber-300'}`}>
            {telemetry.battery_health || '—'}
          </div>
        </div>
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 mb-1.5">Charging Source</div>
          <div className="text-sm font-semibold text-slate-200">{telemetry.charging_source || '—'}</div>
          <div className="text-[10px] text-slate-500 mt-0.5">Charger-side USB</div>
        </div>
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4">
          <div className="text-[11px] text-slate-400 mb-1.5">Technology</div>
          <div className="text-sm font-semibold text-slate-200">{telemetry.technology || '—'}</div>
        </div>
      </div>
    </div>
  );
}

// ── AI Detection Panel ────────────────────────────────────────────────────────

function AiPanel({ prediction, baselineSamples }) {
  if (!prediction) return null;

  const cls = prediction.classification || 'NORMAL';
  const severity = prediction.severity || 'NORMAL';
  const score = prediction.anomaly_score ?? 0;
  const scorePct = Math.min(100, Math.max(0, Math.round(score * 100)));

  const config =
    severity === 'CRITICAL'
      ? { box: 'border-rose-500/50 bg-rose-950/25', Icon: AlertOctagon, iconColor: 'text-rose-400', title: 'CRITICAL ANOMALY', badge: 'rose' }
      : severity === 'WARNING'
      ? { box: 'border-amber-500/50 bg-amber-950/20', Icon: AlertTriangle, iconColor: 'text-amber-400', title: 'WARNING', badge: 'amber' }
      : { box: 'border-emerald-500/35 bg-emerald-950/15', Icon: CheckCircle2, iconColor: 'text-emerald-400', title: 'NORMAL', badge: 'emerald' };

  const { Icon } = config;

  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <BrainCircuit className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Smartphone AI Detector</h3>
            <p className="text-[11px] text-slate-400">
              Separate pipeline · Isolation Forest ·{' '}
              <span className={baselineSamples >= 30 ? 'text-emerald-400' : 'text-amber-400'}>
                {baselineSamples} baseline samples
                {baselineSamples < 30 ? ` / 30 needed for ML` : ' — ML active'}
              </span>
            </p>
          </div>
        </div>
        <Badge color={config.badge}>{cls}</Badge>
      </div>

      {/* Score bar */}
      <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3.5 space-y-2">
        <div className="flex justify-between text-xs">
          <span className="text-slate-400">Anomaly Score</span>
          <span className="font-mono-num font-bold text-slate-100">{score.toFixed(4)}</span>
        </div>
        <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${score >= 0.6 ? 'bg-rose-500' : score >= 0.4 ? 'bg-amber-400' : 'bg-emerald-400'}`}
            style={{ width: `${scorePct}%` }}
          />
        </div>
        <div className="flex justify-between text-[10px] text-slate-500 font-mono-num">
          <span>0.00 (Normal)</span><span>0.50 (Boundary)</span><span>1.00 (Severe)</span>
        </div>
      </div>

      {/* Alert banner */}
      <div className={`rounded-xl border p-3.5 flex items-start gap-3 ${config.box}`}>
        <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${config.iconColor}`} />
        <div className="min-w-0">
          <div className="text-xs font-bold tracking-wide text-slate-100 mb-1">{config.title}</div>
          <p className="text-xs text-slate-200 leading-relaxed">{prediction.explanation}</p>
          <div className="mt-2 text-[10px] text-slate-500 flex items-center gap-1">
            <Info className="w-3 h-3" />
            {prediction.source === 'hard_rule' ? 'Safety threshold rule'
              : prediction.source === 'isolation_forest' ? 'Isolation Forest ML'
              : 'Heuristic fallback'}
            {' '} · Category: {prediction.fault_category}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── History Chart (mini) ──────────────────────────────────────────────────────

function HistoryStrip({ history }) {
  if (!history || history.length < 2) return null;

  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
        <Activity className="w-4 h-4 text-cyan-400" /> Recent Readings
      </h3>
      <div className="overflow-x-auto">
        <table className="w-full text-xs font-mono-num">
          <thead>
            <tr className="text-slate-500 border-b border-slate-800">
              <th className="text-left pb-2 pr-4">#</th>
              <th className="text-right pb-2 pr-4">SOC%</th>
              <th className="text-right pb-2 pr-4">V</th>
              <th className="text-right pb-2 pr-4">°C</th>
              <th className="text-right pb-2 pr-4">mA</th>
              <th className="text-right pb-2 pr-4">Status</th>
              <th className="text-right pb-2">AI</th>
            </tr>
          </thead>
          <tbody>
            {history.slice(-15).reverse().map((r, i) => {
              const isAnom = r.classification === 'ANOMALY';
              return (
                <tr key={i} className="border-b border-slate-800/40">
                  <td className="py-1.5 pr-4 text-slate-500">{r.tick || (history.length - i)}</td>
                  <td className={`text-right pr-4 ${(r.soc || 0) < 20 ? 'text-amber-400' : 'text-slate-300'}`}>
                    {r.soc != null ? r.soc.toFixed(1) : '—'}
                  </td>
                  <td className="text-right pr-4 text-slate-300">
                    {r.voltage_v != null ? r.voltage_v.toFixed(3) : '—'}
                  </td>
                  <td className={`text-right pr-4 ${(r.temperature_c || 0) >= 40 ? 'text-rose-400' : 'text-slate-300'}`}>
                    {r.temperature_c != null ? r.temperature_c.toFixed(1) : '—'}
                  </td>
                  <td className="text-right pr-4 text-slate-300">
                    {r.current_ma != null ? r.current_ma.toFixed(0) : '—'}
                  </td>
                  <td className="text-right pr-4 text-slate-400">
                    {r.battery_status || '—'}
                  </td>
                  <td className="text-right">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${isAnom ? 'bg-rose-500/25 text-rose-300' : 'bg-emerald-500/15 text-emerald-300'}`}>
                      {r.classification || 'NORMAL'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Main View ─────────────────────────────────────────────────────────────────

export default function RealDeviceView() {
  const [phase, setPhase] = useState('scan'); // 'scan' | 'monitoring'
  const [scanResult, setScanResult] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const pollRef = useRef(null);

  const doScan = useCallback(async () => {
    setScanning(true);
    setError('');
    try {
      const res = await deviceApi.scan();
      setScanResult(res);
    } catch (e) {
      setError('Failed to reach backend: ' + e.message);
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    doScan();
  }, [doScan]);

  const startPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const snap = await deviceApi.getStatus();
        setSnapshot(snap);
        if (!snap.running) {
          clearInterval(pollRef.current);
          setPhase('scan');
        }
      } catch (_) {}
    }, 3000);
  }, []);

  useEffect(() => () => clearInterval(pollRef.current), []);

  const handleStartReal = async (serial) => {
    setError('');
    try {
      const snap = await deviceApi.start(serial, false);
      setSnapshot(snap);
      setPhase('monitoring');
      startPolling();
    } catch (e) {
      setError('Failed to start monitoring: ' + e.message);
    }
  };

  const handleStartMock = async () => {
    setError('');
    try {
      const snap = await deviceApi.start('MOCK-DEVICE-001', true);
      setSnapshot(snap);
      setPhase('monitoring');
      startPolling();
    } catch (e) {
      setError('Failed to start mock monitoring: ' + e.message);
    }
  };

  const handleStop = async () => {
    clearInterval(pollRef.current);
    try {
      await deviceApi.stop();
    } catch (_) {}
    setPhase('scan');
    setSnapshot(null);
    doScan();
  };

  const telemetry = snapshot?.latest_telemetry || null;
  const prediction = snapshot?.latest_prediction || null;
  const history = snapshot?.history || [];
  const baselineSamples = snapshot?.baseline_samples || 0;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Smartphone className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-100">Real Device Monitoring</h2>
            <p className="text-xs text-slate-400">
              Android USB · ADB · Battery telemetry · Smartphone-specific AI anomaly detection
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {phase === 'monitoring' && snapshot?.running && (
            <div className="flex items-center gap-1.5 text-xs text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Live · {snapshot?.serial}
              {snapshot?.use_mock && <Badge color="amber">MOCK</Badge>}
            </div>
          )}

          {phase === 'scan' ? (
            <button
              onClick={doScan}
              disabled={scanning}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 text-xs hover:bg-slate-700 transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              Rescan
            </button>
          ) : (
            <button
              onClick={handleStop}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs hover:bg-rose-500/25 transition cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Monitoring
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Scanner phase */}
      {phase === 'scan' && (
        <DeviceScanPanel
          onStartReal={handleStartReal}
          onStartMock={handleStartMock}
          scanning={scanning}
          scanResult={scanResult}
        />
      )}

      {/* Monitoring phase */}
      {phase === 'monitoring' && (
        <>
          <TelemetryGrid telemetry={telemetry} prediction={prediction} />
          <AiPanel prediction={prediction} baselineSamples={baselineSamples} />
          <HistoryStrip history={history} />
        </>
      )}

      {/* Instructions */}
      {phase === 'scan' && (
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
            <Info className="w-4 h-4 text-cyan-400" /> How to connect your Android phone
          </h3>
          <ol className="text-xs text-slate-400 space-y-1.5 list-decimal list-inside">
            <li>Enable <strong className="text-slate-200">Developer Options</strong> on your Android phone (tap Build Number 7 times in Settings → About Phone).</li>
            <li>Enable <strong className="text-slate-200">USB Debugging</strong> in Developer Options.</li>
            <li>Connect your phone to this computer via USB cable.</li>
            <li>Tap <strong className="text-slate-200">Allow</strong> on the USB debugging authorization dialog on your phone.</li>
            <li>Click <strong className="text-slate-200">Rescan</strong> above and your device should appear.</li>
            <li>Click <strong className="text-slate-200">Monitor</strong> to start real-time battery telemetry and AI anomaly detection.</li>
          </ol>
          <div className="text-[11px] text-slate-500 border-t border-slate-800/60 pt-3">
            ⚠ Only safe read-only ADB commands are used (<code className="bg-slate-900 px-1 rounded">adb devices</code>, <code className="bg-slate-900 px-1 rounded">adb shell dumpsys battery</code>). No data is modified on your device.
          </div>
        </div>
      )}
    </div>
  );
}
