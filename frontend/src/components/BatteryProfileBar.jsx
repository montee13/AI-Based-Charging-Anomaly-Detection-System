import React, { useState } from 'react';
import { Battery, Check, SlidersHorizontal } from 'lucide-react';

export default function BatteryProfileBar({ activeProfile, presets, busy, onSelectProfile }) {
  const [customOpen, setCustomOpen] = useState(false);
  const [form, setForm] = useState({
    name: 'Custom Battery Pack',
    chemistry: 'Li-ion / Custom',
    v_min: activeProfile?.v_min ?? 41.4,
    v_max: activeProfile?.v_max ?? 54.6,
    i_max: activeProfile?.i_max ?? 10.0,
    t_ambient: activeProfile?.t_ambient ?? 24.5,
    t_max_safe: activeProfile?.t_max_safe ?? 42.0,
  });

  const handlePresetClick = (preset) => {
    setCustomOpen(false);
    onSelectProfile({ id: preset.id });
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    onSelectProfile({
      id: 'custom',
      is_custom: true,
      name: form.name,
      chemistry: form.chemistry,
      v_min: Number(form.v_min),
      v_max: Number(form.v_max),
      i_max: Number(form.i_max),
      t_ambient: Number(form.t_ambient),
      t_max_safe: Number(form.t_max_safe),
    });
    setCustomOpen(false);
  };

  return (
    <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Battery className="w-4 h-4 text-cyan-400" />
          <div>
            <span className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
              Target Battery Profile (Universal Model)
            </span>
            <p className="text-[11px] text-slate-400">
              Active:{' '}
              <span className="text-cyan-300 font-medium">{activeProfile?.name}</span> ·{' '}
              <span className="font-mono-num">
                {activeProfile?.v_min}–{activeProfile?.v_max} V · {activeProfile?.i_max} A · ≤
                {activeProfile?.t_max_safe} °C
              </span>
            </p>
          </div>
        </div>

        <button
          onClick={() => setCustomOpen((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
            customOpen || activeProfile?.id === 'custom'
              ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
          }`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          Custom Battery Specs
        </button>
      </div>

      {/* Preset Chips */}
      <div className="flex flex-wrap gap-2">
        {(presets || []).map((p) => {
          const isSelected = activeProfile?.id === p.id;
          return (
            <button
              key={p.id}
              disabled={busy}
              onClick={() => handlePresetClick(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer disabled:opacity-50 ${
                isSelected
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {p.name}
            </button>
          );
        })}
      </div>

      {/* Custom Specs Form */}
      {customOpen && (
        <form
          onSubmit={handleCustomSubmit}
          className="pt-3 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5 items-end"
        >
          <label className="text-[11px] text-slate-400 space-y-1 col-span-2 sm:col-span-1">
            <span>Battery Name</span>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100"
              required
            />
          </label>
          <label className="text-[11px] text-slate-400 space-y-1">
            <span>V_min (Empty V)</span>
            <input
              type="number"
              step="0.1"
              value={form.v_min}
              onChange={(e) => setForm({ ...form, v_min: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              required
            />
          </label>
          <label className="text-[11px] text-slate-400 space-y-1">
            <span>V_max (Full V)</span>
            <input
              type="number"
              step="0.1"
              value={form.v_max}
              onChange={(e) => setForm({ ...form, v_max: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              required
            />
          </label>
          <label className="text-[11px] text-slate-400 space-y-1">
            <span>Rated Current (A)</span>
            <input
              type="number"
              step="0.1"
              value={form.i_max}
              onChange={(e) => setForm({ ...form, i_max: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              required
            />
          </label>
          <label className="text-[11px] text-slate-400 space-y-1">
            <span>Ambient (°C)</span>
            <input
              type="number"
              step="0.5"
              value={form.t_ambient}
              onChange={(e) => setForm({ ...form, t_ambient: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              required
            />
          </label>
          <label className="text-[11px] text-slate-400 space-y-1">
            <span>Max Safe (°C)</span>
            <input
              type="number"
              step="0.5"
              value={form.t_max_safe}
              onChange={(e) => setForm({ ...form, t_max_safe: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-slate-100 font-mono-num"
              required
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer h-[30px]"
          >
            <Check className="w-3.5 h-3.5" />
            Apply Battery
          </button>
        </form>
      )}
    </div>
  );
}
