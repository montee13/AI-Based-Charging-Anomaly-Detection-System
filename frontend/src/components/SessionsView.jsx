import React, { useEffect, useState } from 'react';
import { Database, Download, Eye, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import TelemetryCharts from './TelemetryCharts';

export default function SessionsView() {
  const [sessions, setSessions] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const res = await api.getSessions(50);
      const list = res.sessions || [];
      setSessions(list);
      if (list.length > 0 && !selectedDetail) {
        const detail = await api.getSessionDetail(list[0].id);
        setSelectedDetail(detail);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const inspectSession = async (sessionId) => {
    try {
      const detail = await api.getSessionDetail(sessionId);
      setSelectedDetail(detail);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    loadSessions();
  }, []);

  return (
    <div className="space-y-4">
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Database className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Charging Session History & SQLite Export
            </h2>
            <p className="text-xs text-slate-400">
              Inspect stored charging sessions, replay sensor curves, and export telemetry as CSV
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={loadSessions}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Sessions
          </button>
          <a
            href={api.getCsvExportUrl()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download All Readings (CSV)
          </a>
        </div>
      </div>

      {/* Sessions Table */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
              <tr>
                <th className="px-4 py-3">Session UID</th>
                <th className="px-4 py-3">Battery Profile</th>
                <th className="px-4 py-3">Started</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">SOC Range</th>
                <th className="px-4 py-3">Readings</th>
                <th className="px-4 py-3">Anomalies</th>
                <th className="px-4 py-3">Max V / A / °C</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {sessions.map((s) => {
                const active = selectedDetail?.session?.id === s.id;
                return (
                  <tr
                    key={s.id}
                    className={`transition-colors ${
                      active ? 'bg-cyan-950/20' : 'hover:bg-slate-900/40'
                    }`}
                  >
                    <td className="px-4 py-3 font-mono-num font-semibold text-cyan-300">
                      {s.session_uid}
                    </td>
                    <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                      {s.battery_name || '48V Industrial Li-ion (13S)'}
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-400">
                      {new Date(s.started_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                          s.status === 'ACTIVE'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : s.status === 'INTERRUPTED'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-200">
                      {Number(s.initial_soc).toFixed(1)}% → {Number(s.final_soc).toFixed(1)}%
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-300">{s.total_readings}</td>
                    <td className="px-4 py-3 font-mono-num">
                      <span
                        className={
                          s.anomaly_count > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'
                        }
                      >
                        {s.anomaly_count}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono-num text-slate-300">
                      {Number(s.max_voltage).toFixed(1)}V · {Number(s.max_current).toFixed(1)}A ·{' '}
                      {Number(s.peak_temperature).toFixed(1)}°C
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                      <button
                        onClick={() => inspectSession(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Inspect
                      </button>
                      <a
                        href={api.getCsvExportUrl(s.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30"
                      >
                        <Download className="w-3 h-3" />
                        CSV
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Selected Session Detail Replay */}
      {selectedDetail && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-slate-200">
              Session Telemetry Inspection:{' '}
              <span className="font-mono-num text-cyan-400">
                {selectedDetail.session.session_uid}
              </span>{' '}
              ({selectedDetail.readings.length} readings)
            </h3>
            <a
              href={api.getCsvExportUrl(selectedDetail.session.id)}
              className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              Export This Session CSV
            </a>
          </div>
          <TelemetryCharts history={selectedDetail.readings} />
        </div>
      )}
    </div>
  );
}
