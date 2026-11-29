import React, { useState } from 'react';
import {
  AlertOctagon,
  BatteryCharging,
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  Play,
  Upload,
} from 'lucide-react';
import { api } from '../services/api';

export default function UniversalAnalyzerView({ presets, activeProfile }) {
  const [profile, setProfile] = useState(
    activeProfile || {
      id: '12v_lifepo4',
      name: '12V LiFePO4 Pack (4S)',
      v_min: 12.0,
      v_max: 14.6,
      i_max: 20.0,
      t_ambient: 25.0,
      t_max_safe: 45.0,
    }
  );
  const [reading, setReading] = useState({
    voltage: 13.6,
    current: 20.0,
    temperature: 32.0,
    soc: 50.0,
    delta_voltage: 0.02,
    delta_current: 0.05,
    delta_temperature: 0.05,
  });
  const [singleResult, setSingleResult] = useState(null);
  const [batchResult, setBatchResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const selectPreset = (presetId) => {
    const found = (presets || []).find((p) => p.id === presetId);
    if (!found) return;
    setProfile(found);
    setReading({
      voltage: Number(((found.v_min + found.v_max) * 0.52).toFixed(2)),
      current: found.i_max,
      temperature: Number((found.t_ambient + (found.t_max_safe - found.t_ambient) * 0.5).toFixed(1)),
      soc: 45.0,
      delta_voltage: 0.02,
      delta_current: 0.0,
      delta_temperature: 0.05,
    });
    setSingleResult(null);
  };

  const applySampleFault = (kind) => {
    const vSpan = Math.max(0.5, profile.v_max - profile.v_min);
    if (kind === 'normal') {
      setReading({
        voltage: Number((profile.v_min + 0.65 * vSpan).toFixed(2)),
        current: Number(profile.i_max),
        temperature: Number((profile.t_ambient + 0.5 * (profile.t_max_safe - profile.t_ambient)).toFixed(1)),
        soc: 45.0,
        delta_voltage: 0.02,
        delta_current: 0.0,
        delta_temperature: 0.04,
      });
    } else if (kind === 'overvoltage') {
      setReading({
        ...reading,
        voltage: Number((profile.v_max + 0.35 * vSpan).toFixed(2)),
        delta_voltage: Number((0.25 * vSpan).toFixed(2)),
      });
    } else if (kind === 'overcurrent') {
      setReading({
        ...reading,
        current: Number((profile.i_max * 1.75).toFixed(2)),
        delta_current: Number((profile.i_max * 0.55).toFixed(2)),
      });
    } else if (kind === 'overheating') {
      setReading({
        ...reading,
        temperature: Number((profile.t_max_safe + 9.0).toFixed(1)),
        delta_temperature: 1.8,
      });
    }
  };

  const runSingleAnalysis = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payloadProfile = {
        ...profile,
        is_custom: true,
        v_min: Number(profile.v_min),
        v_max: Number(profile.v_max),
        i_max: Number(profile.i_max),
        t_ambient: Number(profile.t_ambient),
        t_max_safe: Number(profile.t_max_safe),
      };
      const payloadReading = {
        voltage: Number(reading.voltage),
        current: Number(reading.current),
        temperature: Number(reading.temperature),
        soc: Number(reading.soc),
        delta_voltage: Number(reading.delta_voltage),
        delta_current: Number(reading.delta_current),
        delta_temperature: Number(reading.delta_temperature),
      };
      const res = await api.analyzeReading(payloadProfile, payloadReading);
      setSingleResult(res.results?.[0] || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const payloadProfile = {
        ...profile,
        is_custom: true,
        v_min: Number(profile.v_min),
        v_max: Number(profile.v_max),
        i_max: Number(profile.i_max),
        t_ambient: Number(profile.t_ambient),
        t_max_safe: Number(profile.t_max_safe),
      };
      const res = await api.analyzeCsvFile(file, payloadProfile);
      setBatchResult(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <Cpu className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Universal Battery Anomaly Analyzer (Any Battery / Any Sensor Data)
            </h2>
            <p className="text-xs text-slate-400">
              Define any battery pack (3.7V cell, 12V LiFePO4, 48V, 400V EV, or custom specs) and test
              manual readings or upload any CSV log through the dimensionless Isolation Forest model.
            </p>
          </div>
        </div>

        {/* Battery Specs Row */}
        <div className="pt-2 border-t border-slate-800/80 space-y-3">
          <div className="flex flex-wrap gap-2">
            {(presets || []).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p.id)}
                className={`px-2.5 py-1 rounded-md text-xs border transition cursor-pointer ${
                  profile.id === p.id
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>Battery Name</span>
              <input
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, id: 'custom', name: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>V_min (V)</span>
              <input
                type="number"
                step="0.1"
                value={profile.v_min}
                onChange={(e) => setProfile({ ...profile, id: 'custom', v_min: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>V_max (V)</span>
              <input
                type="number"
                step="0.1"
                value={profile.v_max}
                onChange={(e) => setProfile({ ...profile, id: 'custom', v_max: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>Rated Max Current (A)</span>
              <input
                type="number"
                step="0.1"
                value={profile.i_max}
                onChange={(e) => setProfile({ ...profile, id: 'custom', i_max: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>Ambient Temp (°C)</span>
              <input
                type="number"
                step="0.5"
                value={profile.t_ambient}
                onChange={(e) => setProfile({ ...profile, id: 'custom', t_ambient: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>Max Safe Temp (°C)</span>
              <input
                type="number"
                step="0.5"
                value={profile.t_max_safe}
                onChange={(e) => setProfile({ ...profile, id: 'custom', t_max_safe: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              />
            </label>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Single Reading Tester */}
        <form
          onSubmit={runSingleAnalysis}
          className="xl:col-span-6 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BatteryCharging className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-100">Test Any Sensor Reading</h3>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => applySampleFault('normal')}
                className="px-2 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 cursor-pointer"
              >
                Sample Normal
              </button>
              <button
                type="button"
                onClick={() => applySampleFault('overvoltage')}
                className="px-2 py-1 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 cursor-pointer"
              >
                Overvoltage
              </button>
              <button
                type="button"
                onClick={() => applySampleFault('overcurrent')}
                className="px-2 py-1 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 cursor-pointer"
              >
                Overcurrent
              </button>
              <button
                type="button"
                onClick={() => applySampleFault('overheating')}
                className="px-2 py-1 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30 cursor-pointer"
              >
                Overheat
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <label className="text-xs text-slate-400 space-y-1">
              <span>Voltage (V)</span>
              <input
                type="number"
                step="0.01"
                value={reading.voltage}
                onChange={(e) => setReading({ ...reading, voltage: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>Current (A)</span>
              <input
                type="number"
                step="0.01"
                value={reading.current}
                onChange={(e) => setReading({ ...reading, current: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>Temperature (°C)</span>
              <input
                type="number"
                step="0.1"
                value={reading.temperature}
                onChange={(e) => setReading({ ...reading, temperature: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>SOC (%)</span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={reading.soc}
                onChange={(e) => setReading({ ...reading, soc: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>ΔV (Step Change)</span>
              <input
                type="number"
                step="0.01"
                value={reading.delta_voltage}
                onChange={(e) => setReading({ ...reading, delta_voltage: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>ΔI (Step Change)</span>
              <input
                type="number"
                step="0.01"
                value={reading.delta_current}
                onChange={(e) => setReading({ ...reading, delta_current: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <label className="text-xs text-slate-400 space-y-1">
              <span>ΔT (Step Change)</span>
              <input
                type="number"
                step="0.05"
                value={reading.delta_temperature}
                onChange={(e) => setReading({ ...reading, delta_temperature: e.target.value })}
                className="w-full px-2.5 py-2 rounded bg-slate-900 border border-slate-700 text-slate-100 font-mono-num"
              />
            </label>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={loading}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold cursor-pointer h-[38px]"
              >
                <Play className="w-3.5 h-3.5" />
                Analyze Reading
              </button>
            </div>
          </div>

          {singleResult && (
            <div
              className={`rounded-xl border p-4 space-y-2 ${
                singleResult.classification === 'ANOMALY'
                  ? 'border-rose-500/50 bg-rose-950/25'
                  : 'border-emerald-500/40 bg-emerald-950/15'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  {singleResult.classification === 'ANOMALY' ? (
                    <AlertOctagon className="w-5 h-5 text-rose-400" />
                  ) : (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                  )}
                  <span className="text-sm font-bold text-slate-100">
                    {singleResult.classification} · {singleResult.fault_category}
                  </span>
                </div>
                <span className="font-mono-num text-xs text-slate-300">
                  Score: {Number(singleResult.anomaly_score).toFixed(4)}
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">{singleResult.explanation}</p>
            </div>
          )}
        </form>

        {/* CSV Batch Upload Analyzer */}
        <div className="xl:col-span-6 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-col space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Scan Any Battery CSV Log (Batch Detection)
              </h3>
            </div>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-xs font-semibold text-cyan-300 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload CSV
              <input type="file" accept=".csv" onChange={handleCsvUpload} className="hidden" />
            </label>
          </div>

          <p className="text-xs text-slate-400">
            Upload any CSV with columns <code>voltage, current, temperature</code> (plus optional{' '}
            <code>soc, timestamp</code>). Deltas (<code>ΔV, ΔI, ΔT</code>) are computed automatically
            row-by-row and evaluated against the selected battery profile.
          </p>

          {batchResult ? (
            <div className="space-y-3 flex-1 flex flex-col">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-slate-900 border border-slate-800 p-2.5">
                  <div className="text-slate-400">Rows Scanned</div>
                  <div className="text-lg font-bold font-mono-num text-slate-100">
                    {batchResult.total_analyzed}
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-950/20 border border-emerald-500/30 p-2.5">
                  <div className="text-emerald-300">Normal</div>
                  <div className="text-lg font-bold font-mono-num text-emerald-300">
                    {batchResult.normal_count}
                  </div>
                </div>
                <div className="rounded-lg bg-rose-950/25 border border-rose-500/40 p-2.5">
                  <div className="text-rose-300">Anomalies Flagged</div>
                  <div className="text-lg font-bold font-mono-num text-rose-300">
                    {batchResult.anomaly_count}
                  </div>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto border border-slate-800 rounded-lg">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-900 text-slate-400 sticky top-0">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">V / A / °C</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-3 py-2">Score</th>
                      <th className="px-3 py-2">Category</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {batchResult.results.slice(0, 100).map((r) => (
                      <tr key={r.index} className="hover:bg-slate-900/50">
                        <td className="px-3 py-1.5 font-mono-num text-slate-400">{r.index}</td>
                        <td className="px-3 py-1.5 font-mono-num text-slate-200">
                          {r.voltage}V · {r.current}A · {r.temperature}°C
                        </td>
                        <td className="px-3 py-1.5">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold ${
                              r.classification === 'ANOMALY'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/15 text-emerald-300'
                            }`}
                          >
                            {r.classification}
                          </span>
                        </td>
                        <td className="px-3 py-1.5 font-mono-num text-slate-300">
                          {Number(r.anomaly_score).toFixed(3)}
                        </td>
                        <td className="px-3 py-1.5 text-slate-300">{r.fault_category}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center border border-dashed border-slate-800 rounded-lg p-8 text-xs text-slate-500 text-center">
              Select a battery profile above and upload a CSV file to run universal batch anomaly detection.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
