import React from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Cpu,
  Database,
  FileText,
  ScanSearch,
  ShieldCheck,
  Smartphone,
  Zap,
} from 'lucide-react';

const NAV_ITEMS = [
  { id: 'monitor', label: 'Live Monitor', icon: Activity },
  { id: 'device', label: 'Real Device Monitoring', icon: Smartphone, highlight: true },
  { id: 'analyze', label: 'Any Battery Analyzer', icon: ScanSearch },
  { id: 'alerts', label: 'Alert History', icon: AlertTriangle },
  { id: 'sessions', label: 'Sessions & Data', icon: Database },
  { id: 'metrics', label: 'AI Model & Metrics', icon: BarChart3 },
  { id: 'docs', label: 'Architecture & Docs', icon: FileText },
];

export default function Sidebar({ activeTab, setActiveTab, backendConnected, simState, alertCount }) {
  return (
    <aside className="w-full lg:w-64 shrink-0 bg-[#090f1c] border-b lg:border-b-0 lg:border-r border-slate-800/80 flex flex-col justify-between">
      <div>
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-slate-800/80 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-500/40 flex items-center justify-center shadow-lg shadow-cyan-950/30">
            <Zap className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-sm font-bold tracking-wide text-slate-100 uppercase">
              VoltGuard AI
            </h1>
            <p className="text-[11px] text-slate-400">Charging Anomaly Platform</p>
          </div>
        </div>

        {/* Software-only indicator */}
        <div className="px-4 pt-4">
          <div className="rounded-lg bg-slate-900/90 border border-slate-800 px-3 py-2.5 flex items-center gap-2.5">
            <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-cyan-300 uppercase tracking-wider">
                Software Simulation
              </div>
              <div className="text-[10px] text-slate-400 truncate">
                Synthetic 48V Li-ion Telemetry
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 py-4 space-y-1 flex lg:flex-col overflow-x-auto lg:overflow-visible gap-1 lg:gap-0">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/30 shadow-sm'
                    : item.highlight
                    ? 'text-violet-300 hover:text-violet-200 hover:bg-violet-900/30 border border-violet-500/20 hover:border-violet-500/40'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 ${active ? 'text-cyan-400' : item.highlight ? 'text-violet-400' : 'text-slate-400'}`} />
                  {item.label}
                </span>
                {item.id === 'alerts' && alertCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-mono-num rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                    {alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Engine Health */}
      <div className="hidden lg:block p-4 border-t border-slate-800/80 space-y-2.5 text-xs">
        <div className="flex items-center justify-between text-slate-400">
          <span>API & ML Engine</span>
          <span className="flex items-center gap-1.5 font-medium">
            <span
              className={`w-2 h-2 rounded-full ${
                backendConnected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
              }`}
            />
            <span className={backendConnected ? 'text-emerald-400' : 'text-rose-400'}>
              {backendConnected ? 'Online' : 'Offline'}
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between text-slate-400">
          <span>Simulation Stream</span>
          <span
            className={`font-mono-num font-medium ${
              simState?.running
                ? 'text-cyan-400'
                : simState?.interrupted
                ? 'text-amber-400'
                : 'text-slate-400'
            }`}
          >
            {simState?.running ? 'RUNNING' : simState?.interrupted ? 'INTERRUPTED' : 'PAUSED'}
          </span>
        </div>
        <div className="pt-1 flex items-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-slate-500" />
          <span>SQLite + Isolation Forest</span>
        </div>
      </div>
    </aside>
  );
}
