import React, { useEffect, useState } from 'react';
import { AlertOctagon, AlertTriangle, Download, RefreshCw, Search } from 'lucide-react';
import { api } from '../services/api';

export default function AlertHistoryView() {
  const [alerts, setAlerts] = useState([]);
  const [severity, setSeverity] = useState('ALL');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const loadAlerts = async (sev = severity) => {
    setLoading(true);
    try {
      const data = await api.getAlerts(sev, null, 200);
      setAlerts(data.alerts || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts(severity);
  }, [severity]);

  const filtered = alerts.filter((a) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      a.fault_category?.toLowerCase().includes(q) ||
      a.message?.toLowerCase().includes(q) ||
      a.session_uid?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-100">Anomaly & Alert History</h2>
          <p className="text-xs text-slate-400">
            Persisted SQLite log of all warning and critical charging anomalies detected by Isolation Forest
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter fault or session..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div className="flex rounded-lg border border-slate-700 overflow-hidden text-xs">
            {['ALL', 'CRITICAL', 'WARNING'].map((lvl) => (
              <button
                key={lvl}
                onClick={() => setSeverity(lvl)}
                className={`px-3 py-1.5 font-medium transition cursor-pointer ${
                  severity === lvl
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>

          <button
            onClick={() => loadAlerts(severity)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <a
            href={api.getCsvExportUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-medium text-cyan-300 border border-cyan-500/30"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Session</th>
                <th className="px-4 py-3">Fault Category</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Telemetry (V / A / °C)</th>
                <th className="px-4 py-3">Diagnostic Explanation</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    {loading ? 'Loading alert history...' : 'No alerts match your filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((al) => {
                  const isCrit = al.severity === 'CRITICAL';
                  return (
                    <tr key={al.id} className="hover:bg-slate-900/40 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-bold text-[10px] border ${
                            isCrit
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {isCrit ? (
                            <AlertOctagon className="w-3 h-3" />
                          ) : (
                            <AlertTriangle className="w-3 h-3" />
                          )}
                          {al.severity}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-400 whitespace-nowrap">
                        {new Date(al.timestamp).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-300 whitespace-nowrap">
                        {al.session_uid}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-200 whitespace-nowrap">
                        {al.fault_category}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-200 whitespace-nowrap">
                        {Number(al.anomaly_score).toFixed(3)}
                      </td>
                      <td className="px-4 py-3 font-mono-num text-slate-300 whitespace-nowrap">
                        {Number(al.voltage).toFixed(2)}V · {Number(al.current).toFixed(2)}A ·{' '}
                        {Number(al.temperature).toFixed(1)}°C
                      </td>
                      <td className="px-4 py-3 text-slate-300 max-w-md">{al.message}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
