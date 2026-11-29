import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Info,
} from 'lucide-react';

export default function AiMonitorAndAlerts({ latest, alerts, modelStatus, onOpenAllAlerts }) {
  const classification = latest?.classification || 'NORMAL';
  const severity = latest?.severity || 'NORMAL';
  const anomalyScore = latest?.anomaly_score ?? 0;
  const rawScore = latest?.raw_if_score ?? 0;
  const faultCategory = latest?.fault_category || 'Normal Operation';
  const explanation =
    latest?.explanation || 'Waiting for telemetry readings from simulation engine.';
  const timestamp = latest?.timestamp ? new Date(latest.timestamp).toLocaleString() : '—';

  const scorePct = Math.min(100, Math.max(0, Math.round(anomalyScore * 100)));

  const alertBannerConfig =
    severity === 'CRITICAL'
      ? {
          box: 'border-rose-500/50 bg-rose-950/25',
          badge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
          icon: AlertOctagon,
          iconColor: 'text-rose-400',
          title: 'CRITICAL ANOMALY DETECTED',
        }
      : severity === 'WARNING'
      ? {
          box: 'border-amber-500/50 bg-amber-950/20',
          badge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
          icon: AlertTriangle,
          iconColor: 'text-amber-400',
          title: 'WARNING CONDITION',
        }
      : {
          box: 'border-emerald-500/35 bg-emerald-950/15',
          badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
          icon: CheckCircle2,
          iconColor: 'text-emerald-400',
          title: 'ALL SYSTEMS NORMAL',
        };

  const BannerIcon = alertBannerConfig.icon;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* AI Monitoring Panel (5 cols) */}
      <div className="xl:col-span-5 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
              <BrainCircuit className="w-5 h-5 text-cyan-400" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-100">AI Monitoring Panel</h3>
              <p className="text-[11px] text-slate-400">
                {modelStatus?.algorithm || 'Isolation Forest'} ·{' '}
                {modelStatus?.n_estimators || 300} trees ·{' '}
                <span className="text-emerald-400">
                  {modelStatus?.ready ? 'Model Active' : 'Loading'}
                </span>
              </p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-md text-xs font-bold font-mono-num border ${
              classification === 'ANOMALY'
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
            }`}
          >
            {classification}
          </span>
        </div>

        {/* Anomaly Score Bar */}
        <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">Normalized Anomaly Score</span>
            <span className="font-mono-num font-bold text-slate-100">
              {anomalyScore.toFixed(4)}{' '}
              <span className="text-slate-500 font-normal">(IF raw: {rawScore.toFixed(4)})</span>
            </span>
          </div>
          <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                anomalyScore >= 0.6
                  ? 'bg-rose-500'
                  : anomalyScore >= 0.4
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
              }`}
              style={{ width: `${scorePct}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-slate-500 font-mono-num">
            <span>0.00 (Normal)</span>
            <span>0.50 (Boundary)</span>
            <span>1.00 (Severe)</span>
          </div>
        </div>

        {/* Fault Category + Explanation */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
            <span className="text-slate-400">Detected Fault Category</span>
            <span
              className={`font-semibold ${
                classification === 'ANOMALY'
                  ? 'text-rose-300'
                  : severity === 'WARNING'
                  ? 'text-amber-300'
                  : 'text-emerald-300'
              }`}
            >
              {faultCategory}
            </span>
          </div>

          <div className="rounded-lg bg-slate-900/60 border border-slate-800/80 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300 mb-1">
              <Info className="w-3.5 h-3.5 text-cyan-400" />
              Diagnostic Explanation
            </div>
            <p className="text-slate-300 leading-relaxed">{explanation}</p>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span className="flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Detection Timestamp
            </span>
            <span className="font-mono-num text-slate-300">{timestamp}</span>
          </div>
        </div>
      </div>

      {/* Real-time Alert Panel + Recent Feed (7 cols) */}
      <div className="xl:col-span-7 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-col space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Real-Time Alert System</h3>
            <p className="text-[11px] text-slate-400">
              Live Green / Yellow / Red health state & automated anomaly event stream
            </p>
          </div>
          <button
            onClick={onOpenAllAlerts}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300 transition cursor-pointer"
          >
            View Full History →
          </button>
        </div>

        {/* Active Live Alert Banner */}
        <div className={`rounded-xl border p-3.5 flex items-start gap-3 ${alertBannerConfig.box}`}>
          <BannerIcon className={`w-5 h-5 shrink-0 mt-0.5 ${alertBannerConfig.iconColor}`} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold tracking-wide text-slate-100">
                {alertBannerConfig.title}
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${alertBannerConfig.badge}`}
              >
                {severity}
              </span>
            </div>
            <p className="text-xs text-slate-200 mt-1 leading-relaxed">{explanation}</p>
          </div>
        </div>

        {/* Recent Alert History List */}
        <div className="flex-1 min-h-[190px] max-h-[250px] overflow-y-auto space-y-2 pr-1">
          {!alerts || alerts.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-500 py-8 border border-dashed border-slate-800 rounded-lg">
              No warnings or anomalies recorded yet. Inject a fault to test real-time alerts.
            </div>
          ) : (
            alerts.slice(0, 12).map((al) => {
              const isCrit = al.severity === 'CRITICAL';
              return (
                <div
                  key={al.id}
                  className={`rounded-lg border px-3 py-2.5 text-xs flex items-start justify-between gap-3 ${
                    isCrit
                      ? 'border-rose-500/30 bg-rose-950/15'
                      : 'border-amber-500/30 bg-amber-950/15'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          isCrit ? 'bg-rose-500/25 text-rose-300' : 'bg-amber-500/25 text-amber-300'
                        }`}
                      >
                        {al.severity}
                      </span>
                      <span className="font-semibold text-slate-200">{al.fault_category}</span>
                      <span className="font-mono-num text-[11px] text-slate-400">
                        Score {Number(al.anomaly_score).toFixed(2)}
                      </span>
                    </div>
                    <p className="text-slate-300 mt-1 leading-snug">{al.message}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono-num text-[10px] text-slate-400 space-y-0.5">
                    <div>{new Date(al.timestamp).toLocaleTimeString()}</div>
                    <div>
                      {Number(al.voltage).toFixed(1)}V · {Number(al.current).toFixed(1)}A ·{' '}
                      {Number(al.temperature).toFixed(1)}°C
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
