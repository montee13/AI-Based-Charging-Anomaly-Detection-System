import React, { useCallback, useEffect, useState } from 'react';
import Sidebar from './components/Sidebar';
import BatteryProfileBar from './components/BatteryProfileBar';
import OverviewCards from './components/OverviewCards';
import TelemetryCharts from './components/TelemetryCharts';
import ControlPanel from './components/ControlPanel';
import AiMonitorAndAlerts from './components/AiMonitorAndAlerts';
import UniversalAnalyzerView from './components/UniversalAnalyzerView';
import AlertHistoryView from './components/AlertHistoryView';
import SessionsView from './components/SessionsView';
import ModelMetricsView from './components/ModelMetricsView';
import ArchitectureDocsView from './components/ArchitectureDocsView';
import RealDeviceView from './components/RealDeviceView';
import { api } from './services/api';

export default function App() {
  const [activeTab, setActiveTab] = useState('monitor');
  const [snapshot, setSnapshot] = useState(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchLive = useCallback(async () => {
    try {
      const data = await api.getLiveTelemetry(60, 25);
      setSnapshot(data);
      setBackendConnected(true);
      setErrorMsg('');
    } catch (err) {
      setBackendConnected(false);
      setErrorMsg('Unable to reach Flask backend at /api. Ensure backend server is running on port 5000.');
    }
  }, []);

  useEffect(() => {
    fetchLive();
    const timer = setInterval(fetchLive, 1500);
    return () => clearInterval(timer);
  }, [fetchLive]);

  const runAction = async (fn) => {
    setBusy(true);
    try {
      const data = await fn();
      setSnapshot(data);
      setBackendConnected(true);
      setErrorMsg('');
    } catch (err) {
      setErrorMsg(err.message || 'Action failed');
    } finally {
      setBusy(false);
    }
  };

  const simState = snapshot?.simulation_state || {};
  const latest = snapshot?.latest || null;
  const history = snapshot?.history || [];
  const alerts = snapshot?.alerts || [];
  const modelStatus = snapshot?.model_status || {};
  const summary = snapshot?.summary || {};
  const batteryProfile = snapshot?.battery_profile || null;
  const presets = snapshot?.presets || [];

  return (
    <div className="min-h-screen bg-[#060b14] text-slate-100 flex flex-col lg:flex-row">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        backendConnected={backendConnected}
        simState={simState}
        alertCount={summary.total_alerts || alerts.length || 0}
      />

      <main className="flex-1 min-w-0 flex flex-col">
        <header className="px-5 py-4 border-b border-slate-800/80 bg-[#080e1a]/90 backdrop-blur flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-100">
              AI-Based Charging Anomaly Detection System
            </h2>
            <p className="text-xs text-slate-400">
              Universal Smart Sensor Telemetry · Battery-Agnostic Isolation Forest · SQLite Storage
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-mono-num">
              <span>Readings: {summary.total_readings ?? 0}</span>
              <span className="text-slate-600">|</span>
              <span className="text-rose-400">Anomalies: {summary.total_anomalies ?? 0}</span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full font-medium border ${
                backendConnected
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              }`}
            >
              {backendConnected ? 'Live API Connected' : 'API Disconnected'}
            </span>
          </div>
        </header>

        <div className="p-4 sm:p-6 space-y-5 max-w-[1600px] w-full mx-auto">
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 px-4 py-3 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {activeTab === 'monitor' && (
            <>
              <BatteryProfileBar
                activeProfile={batteryProfile}
                presets={presets}
                busy={busy}
                onSelectProfile={(profilePayload) => runAction(() => api.setProfile(profilePayload))}
              />
              <OverviewCards
                latest={latest}
                simState={simState}
                batteryProfile={batteryProfile}
              />
              <ControlPanel
                simState={simState}
                busy={busy}
                onStart={() => runAction(api.startSimulation)}
                onPause={() => runAction(api.pauseSimulation)}
                onInterrupt={() => runAction(api.interruptSimulation)}
                onReset={() => runAction(() => api.resetSimulation(24.0, false))}
                onInjectFault={(mode) => runAction(() => api.injectFault(mode))}
              />
              <TelemetryCharts history={history} batteryProfile={batteryProfile} />
              <AiMonitorAndAlerts
                latest={latest}
                alerts={alerts}
                modelStatus={modelStatus}
                onOpenAllAlerts={() => setActiveTab('alerts')}
              />
            </>
          )}

          {activeTab === 'analyze' && (
            <UniversalAnalyzerView presets={presets} activeProfile={batteryProfile} />
          )}
          {activeTab === 'alerts' && <AlertHistoryView />}
          {activeTab === 'sessions' && <SessionsView />}
          {activeTab === 'metrics' && <ModelMetricsView />}
          {activeTab === 'docs' && <ArchitectureDocsView />}
          {activeTab === 'device' && <RealDeviceView />}
        </div>
      </main>
    </div>
  );
}
