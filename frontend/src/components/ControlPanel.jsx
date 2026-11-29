import React from 'react';
import {
  Activity,
  Flame,
  Pause,
  Play,
  PowerOff,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  TrendingUp,
  Waves,
  Zap,
} from 'lucide-react';

const FAULT_BUTTONS = [
  {
    mode: 'normal',
    label: 'Generate Normal Charging',
    icon: ShieldCheck,
    style: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20',
    activeStyle: 'border-emerald-400 bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/50',
  },
  {
    mode: 'overvoltage',
    label: 'Inject Overvoltage Fault',
    icon: Zap,
    style: 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
    activeStyle: 'border-rose-400 bg-rose-500/25 text-white ring-1 ring-rose-400/60',
  },
  {
    mode: 'overcurrent',
    label: 'Inject Overcurrent Fault',
    icon: Activity,
    style: 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20',
    activeStyle: 'border-rose-400 bg-rose-500/25 text-white ring-1 ring-rose-400/60',
  },
  {
    mode: 'overheating',
    label: 'Inject Overheating Fault',
    icon: Flame,
    style: 'border-orange-500/30 bg-orange-500/10 text-orange-300 hover:bg-orange-500/20',
    activeStyle: 'border-orange-400 bg-orange-500/25 text-white ring-1 ring-orange-400/60',
  },
  {
    mode: 'voltage_fluctuation',
    label: 'Inject Voltage Fluctuation',
    icon: Waves,
    style: 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
    activeStyle: 'border-amber-400 bg-amber-500/25 text-white ring-1 ring-amber-400/60',
  },
  {
    mode: 'current_fluctuation',
    label: 'Inject Current Fluctuation',
    icon: Activity,
    style: 'border-amber-500/30 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20',
    activeStyle: 'border-amber-400 bg-amber-500/25 text-white ring-1 ring-amber-400/60',
  },
  {
    mode: 'unexpected_temp_rise',
    label: 'Inject Thermal Spike',
    icon: TrendingUp,
    style: 'border-orange-500/30 bg-orange-500/10 text-orange-300 hover:bg-orange-500/20',
    activeStyle: 'border-orange-400 bg-orange-500/25 text-white ring-1 ring-orange-400/60',
  },
  {
    mode: 'random_anomaly',
    label: 'Inject Random Anomalies',
    icon: Shuffle,
    style: 'border-purple-500/30 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20',
    activeStyle: 'border-purple-400 bg-purple-500/25 text-white ring-1 ring-purple-400/60',
  },
];

export default function ControlPanel({
  simState,
  busy,
  onStart,
  onPause,
  onInterrupt,
  onReset,
  onInjectFault,
}) {
  const isRunning = Boolean(simState?.running);
  const currentFault = simState?.fault_mode || 'normal';

  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">Simulation Control Panel</h3>
          <p className="text-xs text-slate-400">
            Control real-time synthetic charging stream and inject sensor/charger faults
          </p>
        </div>

        {/* Lifecycle Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onStart}
            disabled={busy || isRunning}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              isRunning
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/25 disabled:opacity-50'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            {isRunning ? 'Simulation Running' : 'Start Simulation'}
          </button>

          <button
            onClick={onPause}
            disabled={busy || !isRunning}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 transition cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            Pause
          </button>

          <button
            onClick={onInterrupt}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 disabled:opacity-40 transition cursor-pointer"
          >
            <PowerOff className="w-3.5 h-3.5" />
            Interrupt
          </button>

          <button
            onClick={onReset}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 disabled:opacity-40 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Session
          </button>
        </div>
      </div>

      {/* Fault Injection Controls */}
      <div className="pt-2 border-t border-slate-800/80">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Scenario & Fault Injection
          </span>
          <span className="text-[11px] font-mono-num text-slate-400">
            Active Mode:{' '}
            <span className={currentFault === 'normal' ? 'text-emerald-400' : 'text-rose-400 font-semibold'}>
              {currentFault === 'random_anomaly'
                ? `random (${simState?.active_fault_detail || 'cycling'})`
                : currentFault}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          {FAULT_BUTTONS.map((btn) => {
            const Icon = btn.icon;
            const isActive = currentFault === btn.mode;
            return (
              <button
                key={btn.mode}
                onClick={() => onInjectFault(btn.mode)}
                disabled={busy}
                className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-left text-xs font-medium transition cursor-pointer disabled:opacity-50 ${
                  isActive ? btn.activeStyle : btn.style
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="leading-tight">{btn.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
