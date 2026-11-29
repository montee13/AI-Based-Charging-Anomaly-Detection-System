import React from 'react';
import { Cpu, GitBranch, HardDrive, Layers, ShieldAlert, Zap } from 'lucide-react';

export default function ArchitectureDocsView() {
  return (
    <div className="space-y-5">
      {/* Methodology Banner */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-cyan-400" />
          <h2 className="text-lg font-bold text-slate-100">
            Methodology, System Architecture & Isolation Forest ML
          </h2>
        </div>
        <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
          <strong>VoltGuard AI (AI-Based Charging Anomaly Detection System)</strong> is a 100%
          software-only smart sensor and predictive diagnostics platform. It models realistic
          48V (13S Li-ion) Constant-Current / Constant-Voltage (CC-CV) battery charging physics,
          streams synthetic sensor measurements to a Flask REST API, evaluates each sample in a
          10-dimensional feature space using a trained Scikit-learn <strong>Isolation Forest</strong>,
          explains detected faults using domain engineering rules, and persists every event in SQLite.
        </p>
      </div>

      {/* Synthetic Simulation vs Physical Hardware Sensor Measurements */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-slate-100">
            Synthetic Simulation Data vs. Physical Hardware Sensor Measurements
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/10 p-4 space-y-2">
            <div className="font-semibold text-cyan-300 uppercase tracking-wider text-[11px]">
              1. Synthetic Software Simulation (Active in This Project)
            </div>
            <ul className="space-y-1.5 text-slate-300 list-disc pl-4">
              <li>
                Generated purely in Python (`ChargingSimulator`) using deterministic CC-CV OCV
                curves, Joule thermal dynamics ($I^2R$), and calibrated Gaussian sensor noise.
              </li>
              <li>
                Requires zero physical microcontrollers (no Arduino, ESP32, INA219, or DS18B20).
              </li>
              <li>
                Enables safe, repeatable fault injection (overvoltage, overcurrent, thermal runaway,
                oscillations) without risking physical Li-ion battery damage.
              </li>
              <li>
                Every database row is explicitly tagged with <code>is_synthetic = 1</code>.
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-slate-700/80 bg-slate-900/50 p-4 space-y-2">
            <div className="font-semibold text-slate-300 uppercase tracking-wider text-[11px]">
              2. Physical Hardware Sensor Measurements (Production Adaptation)
            </div>
            <ul className="space-y-1.5 text-slate-400 list-disc pl-4">
              <li>
                Measured from real shunt/Hall-effect current sensors, ADC voltage dividers, and
                NTC/digital thermistors mounted on live battery packs.
              </li>
              <li>
                Subject to electromagnetic interference (EMI), ADC quantization drift, cable
                resistance offsets, and ambient environmental swings.
              </li>
              <li>
                In production, the Flask REST ingestion layer would swap the simulator feed for
                MQTT/Serial telemetry frames while keeping the exact same ML pipeline and UI.
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* System Architecture Diagram (Clean SVG) */}
      <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-cyan-400" />
          <h3 className="text-sm font-semibold text-slate-100">System Architecture Diagram</h3>
        </div>

        <div className="overflow-x-auto pb-2">
          <svg
            viewBox="0 0 980 260"
            className="w-full min-w-[760px] h-auto"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
              <marker id="arrow-amber" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#f59e0b" />
              </marker>
            </defs>

            {/* Box 1: Simulator */}
            <rect x="16" y="45" width="165" height="90" rx="10" fill="#0f172a" stroke="#0ea5e9" strokeWidth="1.5" />
            <text x="98" y="72" textAnchor="middle" fill="#38bdf8" fontSize="12" fontWeight="700">1. Sensor Simulator</text>
            <text x="98" y="92" textAnchor="middle" fill="#cbd5e1" fontSize="10">CC-CV Battery Physics</text>
            <text x="98" y="108" textAnchor="middle" fill="#94a3b8" fontSize="10">V, I, T, P, SOC, Δt</text>
            <text x="98" y="124" textAnchor="middle" fill="#f43f5e" fontSize="9.5">+ Fault Injection Engine</text>

            {/* Arrow 1->2 */}
            <line x1="181" y1="90" x2="225" y2="90" stroke="#38bdf8" strokeWidth="1.6" markerEnd="url(#arrow)" />

            {/* Box 2: Feature Engineering */}
            <rect x="228" y="45" width="165" height="90" rx="10" fill="#0f172a" stroke="#6366f1" strokeWidth="1.5" />
            <text x="310" y="72" textAnchor="middle" fill="#a5b4fc" fontSize="12" fontWeight="700">2. Feature Pipeline</text>
            <text x="310" y="92" textAnchor="middle" fill="#cbd5e1" fontSize="10">10-D Feature Vector</text>
            <text x="310" y="108" textAnchor="middle" fill="#94a3b8" fontSize="10">ΔV, ΔI, ΔT + Residuals</text>
            <text x="310" y="124" textAnchor="middle" fill="#94a3b8" fontSize="9.5">StandardScaler Transform</text>

            {/* Arrow 2->3 */}
            <line x1="393" y1="90" x2="437" y2="90" stroke="#38bdf8" strokeWidth="1.6" markerEnd="url(#arrow)" />

            {/* Box 3: Isolation Forest */}
            <rect x="440" y="45" width="175" height="90" rx="10" fill="#0f172a" stroke="#10b981" strokeWidth="1.5" />
            <text x="527" y="72" textAnchor="middle" fill="#34d399" fontSize="12" fontWeight="700">3. Isolation Forest ML</text>
            <text x="527" y="92" textAnchor="middle" fill="#cbd5e1" fontSize="10">300 Random Trees</text>
            <text x="527" y="108" textAnchor="middle" fill="#94a3b8" fontSize="10">NORMAL vs ANOMALY</text>
            <text x="527" y="124" textAnchor="middle" fill="#94a3b8" fontSize="9.5">+ Diagnostic Explainer</text>

            {/* Arrow 3->4 */}
            <line x1="615" y1="90" x2="659" y2="90" stroke="#38bdf8" strokeWidth="1.6" markerEnd="url(#arrow)" />

            {/* Box 4: Flask REST API */}
            <rect x="662" y="45" width="140" height="90" rx="10" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
            <text x="732" y="72" textAnchor="middle" fill="#38bdf8" fontSize="12" fontWeight="700">4. Flask REST API</text>
            <text x="732" y="92" textAnchor="middle" fill="#cbd5e1" fontSize="10">/api/telemetry/live</text>
            <text x="732" y="108" textAnchor="middle" fill="#94a3b8" fontSize="10">/api/simulation/*</text>
            <text x="732" y="124" textAnchor="middle" fill="#94a3b8" fontSize="9.5">/api/export/csv</text>

            {/* Arrow 4->5 */}
            <line x1="802" y1="90" x2="842" y2="90" stroke="#38bdf8" strokeWidth="1.6" markerEnd="url(#arrow)" />

            {/* Box 5: React UI */}
            <rect x="845" y="45" width="120" height="90" rx="10" fill="#0f172a" stroke="#a855f7" strokeWidth="1.5" />
            <text x="905" y="72" textAnchor="middle" fill="#c084fc" fontSize="12" fontWeight="700">5. React UI</text>
            <text x="905" y="92" textAnchor="middle" fill="#cbd5e1" fontSize="10">Live Recharts</text>
            <text x="905" y="108" textAnchor="middle" fill="#94a3b8" fontSize="10">Alert Console</text>
            <text x="905" y="124" textAnchor="middle" fill="#94a3b8" fontSize="9.5">Model Metrics</text>

            {/* SQLite DB below Box 3 & 4 */}
            <line x1="527" y1="135" x2="527" y2="176" stroke="#f59e0b" strokeWidth="1.5" markerEnd="url(#arrow-amber)" />
            <line x1="732" y1="176" x2="732" y2="138" stroke="#f59e0b" strokeWidth="1.5" markerEnd="url(#arrow-amber)" />
            <rect x="440" y="178" width="362" height="62" rx="10" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
            <text x="621" y="203" textAnchor="middle" fill="#fbbf24" fontSize="12" fontWeight="700">SQLite Persistence Layer (charging_monitor.db)</text>
            <text x="621" y="223" textAnchor="middle" fill="#94a3b8" fontSize="10">Tables: sessions · readings · alerts (Automatic Recording & CSV Export)</text>
          </svg>
        </div>
      </div>

      {/* ML Algorithm Explanation */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              How Isolation Forest Detects Anomalies
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Unlike rule-based thresholds that check one sensor at a time, <strong>Isolation Forest</strong>{' '}
            builds an ensemble of 300 random binary partition trees over normal charging telemetry.
            Normal CC-CV readings reside in dense regions and require many random splits to isolate
            (deep path length). Abnormal readings—whether an extreme spike or a subtle multivariate
            mismatch across voltage, current, temperature, and SOC—are isolated near the root of
            the trees (short average path length), yielding a negative <code>decision_function</code>{' '}
            score and <code>-1</code> classification.
          </p>
          <div className="text-[11px] font-mono-num bg-slate-900/80 border border-slate-800 rounded-lg p-3 text-slate-300">
            10 Universal Normalized Features (any battery): v_norm, i_norm, t_norm, soc_norm,
            dv_norm, di_norm, dt_norm, v_res_norm, i_res_norm, t_res_norm
          </div>
        </div>

        <div className="bg-[#0b1220] border border-slate-800/80 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            <h3 className="text-sm font-semibold text-slate-100">
              Engineering Diagnostic Layer (Explainability)
            </h3>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Once the Isolation Forest flags a reading as <strong>ANOMALY</strong> (or near-boundary{' '}
            <strong>WARNING</strong>), an engineering diagnostic analyzer inspects feature residuals
            and temporal derivatives (<code>ΔV</code>, <code>ΔI</code>, <code>ΔT</code>) to assign
            an actionable fault category:
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-300">
            <li className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-rose-400" /> Overvoltage / Overcurrent
            </li>
            <li className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-orange-400" /> Overheating / Thermal Rise
            </li>
            <li className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-amber-400" /> Voltage / Current Fluctuation
            </li>
            <li className="flex items-center gap-1.5">
              <HardDrive className="w-3 h-3 text-purple-400" /> Multivariate V-I-T Mismatch
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
