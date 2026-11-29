import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Award, BrainCircuit, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

export default function ModelMetricsView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);

  const loadMetrics = async () => {
    setLoading(true);
    try {
      const res = await api.getModelMetrics();
      setData(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      await api.retrainModel();
      await loadMetrics();
    } catch (e) {
      console.error(e);
    } finally {
      setRetraining(false);
    }
  };

  useEffect(() => {
    loadMetrics();
  }, []);

  if (loading || !data) {
    return (
      <div className="bg-[#0b1220] border border-slate-800 rounded-xl p-10 text-center text-sm text-slate-400">
        Loading Isolation Forest model metrics...
      </div>
    );
  }

  const m = data.metrics || {};
  const cm = data.confusion_matrix || {};
  const live = data.live_distribution || {};
  const livePieData = [
    { name: 'Normal Readings', value: live.total_normal || 0, color: '#10b981' },
    { name: 'Anomalous Readings', value: live.total_anomalies || 0, color: '#f43f5e' },
  ];

  const kpis = [
    { label: 'Precision', value: `${((m.precision || 0) * 100).toFixed(2)}%`, desc: 'Low false-alarm rate' },
    { label: 'Recall', value: `${((m.recall || 0) * 100).toFixed(2)}%`, desc: 'Fault detection sensitivity' },
    { label: 'F1-Score', value: `${((m.f1_score || 0) * 100).toFixed(2)}%`, desc: 'Harmonic mean of P & R' },
    { label: 'Accuracy', value: `${((m.accuracy || 0) * 100).toFixed(2)}%`, desc: 'Overall synthetic test accuracy' },
    { label: 'ROC-AUC', value: `${((m.roc_auc || 0) * 100).toFixed(2)}%`, desc: 'Score ranking separability' },
  ];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
            <BrainCircuit className="w-5 h-5 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              AI Model Performance & Evaluation Metrics
            </h2>
            <p className="text-xs text-slate-400">
              Evaluated on labelled synthetic test dataset (
              {data.dataset_summary?.test_samples || 0} samples: {data.dataset_summary?.test_normal_samples}{' '}
              normal, {data.dataset_summary?.test_anomaly_samples} anomalies across 7 fault types)
            </p>
          </div>
        </div>

        <button
          onClick={handleRetrain}
          disabled={retraining}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-xs font-semibold text-cyan-300 border border-cyan-500/30 disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retraining ? 'animate-spin' : ''}`} />
          {retraining ? 'Retraining Model...' : 'Retrain Isolation Forest'}
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {kpis.map((k) => (
          <div key={k.label} className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-4">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
              <span>{k.label}</span>
              <Award className="w-3.5 h-3.5 text-cyan-400" />
            </div>
            <div className="text-2xl font-bold font-mono-num text-slate-100">{k.value}</div>
            <div className="text-[11px] text-slate-400 mt-1">{k.desc}</div>
          </div>
        ))}
      </div>

      {/* Confusion Matrix + Score Distribution + Live Distribution */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Confusion Matrix (4 cols) */}
        <div className="xl:col-span-4 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Confusion Matrix</h3>
            <p className="text-[11px] text-slate-400">
              Labelled synthetic validation dataset (N = {data.dataset_summary?.test_samples})
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
              <div className="text-[11px] text-emerald-300 font-semibold uppercase">
                True Negative (TN)
              </div>
              <div className="text-3xl font-bold font-mono-num text-slate-100 mt-1">{cm.tn}</div>
              <div className="text-[10px] text-slate-400 mt-1">Normal → Normal</div>
            </div>
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/15 p-4">
              <div className="text-[11px] text-amber-300 font-semibold uppercase">
                False Positive (FP)
              </div>
              <div className="text-3xl font-bold font-mono-num text-slate-100 mt-1">{cm.fp}</div>
              <div className="text-[10px] text-slate-400 mt-1">Normal → Anomaly</div>
            </div>
            <div className="rounded-xl border border-rose-500/30 bg-rose-950/15 p-4">
              <div className="text-[11px] text-rose-300 font-semibold uppercase">
                False Negative (FN)
              </div>
              <div className="text-3xl font-bold font-mono-num text-slate-100 mt-1">{cm.fn}</div>
              <div className="text-[10px] text-slate-400 mt-1">Anomaly → Normal</div>
            </div>
            <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/20 p-4">
              <div className="text-[11px] text-cyan-300 font-semibold uppercase">
                True Positive (TP)
              </div>
              <div className="text-3xl font-bold font-mono-num text-slate-100 mt-1">{cm.tp}</div>
              <div className="text-[10px] text-slate-400 mt-1">Anomaly → Anomaly</div>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800 rounded-lg p-3 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Model trained unsupervised on <strong>{data.dataset_summary?.training_samples}</strong>{' '}
              normal-only CC-CV readings with <strong>{data.hyperparameters?.n_estimators}</strong>{' '}
              isolation trees.
            </span>
          </div>
        </div>

        {/* Anomaly Score Distribution Histogram (5 cols) */}
        <div className="xl:col-span-5 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Normal vs. Anomalous Score Distribution
            </h3>
            <p className="text-[11px] text-slate-400">
              Clear separation across normalized Isolation Forest anomaly score buckets [0.0 – 1.0]
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.score_distribution || []} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} stroke="#64748b" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090f1c',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="normal_count" name="Normal Samples" fill="#10b981" radius={[3, 3, 0, 0]} />
                <Bar dataKey="anomaly_count" name="Anomaly Samples" fill="#f43f5e" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Live SQLite Distribution (3 cols) */}
        <div className="xl:col-span-3 bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">Live Session Distribution</h3>
            <p className="text-[11px] text-slate-400">
              Stored SQLite readings ({live.total_readings || 0} total)
            </p>
          </div>

          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={livePieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={45}
                  outerRadius={70}
                  paddingAngle={3}
                >
                  {livePieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#090f1c',
                    borderColor: '#334155',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-emerald-400">Normal Readings</span>
              <span className="font-mono-num font-semibold text-slate-200">{live.total_normal || 0}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-rose-400">Anomalous Readings</span>
              <span className="font-mono-num font-semibold text-slate-200">{live.total_anomalies || 0}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Per-Category Breakdown Table */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-800/80">
          <h3 className="text-sm font-semibold text-slate-100">
            Per-Fault Category Detection Performance
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 text-slate-400 border-b border-slate-800 uppercase text-[11px]">
              <tr>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3">Test Samples</th>
                <th className="px-5 py-3">Correctly Classified</th>
                <th className="px-5 py-3">Detection / Accuracy Rate</th>
                <th className="px-5 py-3">Avg Anomaly Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {(data.category_breakdown || []).map((row) => (
                <tr key={row.category} className="hover:bg-slate-900/40">
                  <td className="px-5 py-3 font-medium text-slate-200">{row.category}</td>
                  <td className="px-5 py-3 font-mono-num text-slate-300">{row.samples}</td>
                  <td className="px-5 py-3 font-mono-num text-slate-300">
                    {row.correctly_classified}
                  </td>
                  <td className="px-5 py-3 font-mono-num">
                    <span
                      className={`px-2 py-0.5 rounded font-semibold ${
                        row.detection_rate >= 0.85
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {(row.detection_rate * 100).toFixed(1)}%
                    </span>
                  </td>
                  <td className="px-5 py-3 font-mono-num text-slate-300">
                    {Number(row.avg_anomaly_score).toFixed(4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
