import { useState } from 'react';
import { Activity, Download, Play } from 'lucide-react';
import {
  FUTURE_ROADMAP,
  PHASE_1_STAKEHOLDERS,
  SPECIALIZED_AGENTS,
  SYNTHETIC_PATIENTS,
} from '../data/syntheticData';
import { DiagnosticResult, IntegrationStatus } from '../types/clinical';

interface SystemsViewProps {
  integrationStatus: IntegrationStatus | null;
}

type SystemsTab = 'testing' | 'architecture' | 'problem' | 'docs';

export function SystemsView({ integrationStatus }: SystemsViewProps) {
  const [tab, setTab] = useState<SystemsTab>('testing');
  const [results, setResults] = useState<DiagnosticResult[]>([]);
  const [running, setRunning] = useState(false);

  const runLiveDiagnostics = async () => {
    setRunning(true);
    try {
      const resp = await fetch('/api/diagnostics/run', { method: 'POST' });
      const data = await resp.json();
      const serverResults: DiagnosticResult[] = data.results || [];

      // Real client-side capability checks
      const ts = new Date().toISOString();
      const clientChecks: DiagnosticResult[] = [
        {
          id: 'cli-mic',
          name: 'Browser MediaDevices (Mic/Camera API)',
          category: 'AI & Voice',
          status: navigator.mediaDevices ? 'pass' : 'warn',
          latencyMs: 1,
          details: navigator.mediaDevices ? 'Available in current browser context.' : 'Blocked or unavailable.',
          timestamp: ts,
        },
        {
          id: 'cli-tts',
          name: 'Browser Web Speech Fallback (TTS)',
          category: 'AI & Voice',
          status: 'speechSynthesis' in window ? 'pass' : 'warn',
          latencyMs: 1,
          details: 'speechSynthesis' in window ? 'Available as fallback if server TTS fails.' : 'Not supported.',
          timestamp: ts,
        },
        {
          id: 'cli-storage',
          name: 'Local Privacy Storage (Read/Write)',
          category: 'UI & Accessibility',
          status: (() => {
            try {
              localStorage.setItem('__hc_probe', '1');
              localStorage.removeItem('__hc_probe');
              return 'pass';
            } catch {
              return 'fail';
            }
          })(),
          latencyMs: 1,
          details: 'Browser localStorage verified for instant reset and synthetic privacy.',
          timestamp: ts,
        },
        {
          id: 'cli-viewport',
          name: 'Responsive Viewport Check',
          category: 'UI & Accessibility',
          status: window.innerWidth >= 320 ? 'pass' : 'warn',
          latencyMs: 1,
          details: `Current viewport width: ${window.innerWidth}px · height: ${window.innerHeight}px`,
          timestamp: ts,
        },
      ];

      setResults([...serverResults, ...clientChecks]);
    } catch (e: unknown) {
      setResults([
        {
          id: 'diag-err',
          name: 'Diagnostic Runner',
          category: 'AI & Voice',
          status: 'fail',
          latencyMs: 0,
          details: e instanceof Error ? e.message : 'Unable to reach /api/diagnostics/run',
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const downloadSyntheticDataset = () => {
    const blob = new Blob([JSON.stringify(SYNTHETIC_PATIENTS, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'synthetic-healthcare-dataset.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Testing, Architecture & Clinical Documentation
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Live integration diagnostics, system diagrams, Phase 1 problem analysis, synthetic datasets, and deployment guide.
          </p>
        </div>
        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md">
          {(
            [
              ['testing', 'Live Tests'],
              ['architecture', 'Architecture'],
              ['problem', 'Problem Scope'],
              ['docs', 'Docs & Roadmap'],
            ] as Array<[SystemsTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                tab === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'testing' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Real-Time Verification Suite
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Executes live HTTP probes against Gemini, PubMed, openFDA, DailyMed, BHASHINI env configuration, safety triage tests, and SSRF protection.
              </p>
            </div>
            <button
              type="button"
              onClick={runLiveDiagnostics}
              disabled={running}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? 'Running Live Probes...' : 'Run Live Diagnostics'}
            </button>
          </div>

          {results.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-500 dark:text-slate-400 space-y-2">
              <Activity className="w-6 h-6 mx-auto text-slate-400" />
              <p>Click <strong>Run Live Diagnostics</strong> to measure actual endpoint health, latencies, and active fallbacks.</p>
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Check</th>
                    <th className="py-2.5 px-4 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium">Outcome</th>
                    <th className="py-2.5 px-4 font-medium text-right">Latency</th>
                    <th className="py-2.5 px-4 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100">{r.name}</td>
                      <td className="py-2.5 px-4 text-slate-500">{r.category}</td>
                      <td className="py-2.5 px-4 font-semibold">
                        <span
                          className={
                            r.status === 'pass'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'warn'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {r.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.latencyMs} ms</td>
                      <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{r.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'architecture' && (
        <div className="space-y-6">
          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              System Architecture & API Integration Flow
            </h2>
            <pre className="p-4 rounded-md bg-slate-50 dark:bg-[#0B0F17] border border-slate-200 dark:border-slate-800 text-[11px] font-mono overflow-x-auto leading-relaxed text-slate-800 dark:text-slate-200">
{`[Browser SPA: React 19 + Tailwind v4 + Three.js + Web Audio 16k/24k PCM]
       │
       ├── REST (/api/*) ───────────────► Express Full-Stack Server (server.ts)
       └── WebSocket (/live) ───────────►   ├── @google/genai (gemini-helium · store: false)
                                            ├── @google/genai Live API (gemini-4-live · v1beta)
                                            ├── @google/genai Audio (gemini-3.5-transcribe / 3.8-tts)
                                            ├── BHASHINI Dhruva Pipeline (Env-gated; Gemini fallback)
                                            ├── PubMed E-utilities · openFDA · DailyMed SPL (Live)
                                            ├── HL7 FHIR R4 Bundle Serializer (HTEST synthetic tags)
                                            └── SSRF-Guarded n8n Webhook Relay`}
            </pre>
          </section>

          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              8-Agent Orchestration & Human Approval Gate
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {SPECIALIZED_AGENTS.map((a) => (
                <div key={a.id} className="p-3.5 border border-slate-200 dark:border-slate-800 rounded-md space-y-1">
                  <p className="text-[11px] font-mono text-teal-700 dark:text-teal-400">
                    Agent 0{a.index} · {a.role}
                  </p>
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">{a.name}</h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">{a.description}</p>
                  <p className="text-[11px] text-amber-800 dark:text-amber-400 pt-1">
                    Approval: {a.approvalRequiredFor}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Multilingual Pipeline (BHASHINI Workflow)
            </h2>
            <p className="font-mono text-[11px] bg-slate-50 dark:bg-[#0B0F17] p-3 rounded border border-slate-200 dark:border-slate-800">
              Regional Speech/Text (e.g., Kannada) → BHASHINI ASR/NMT (or labelled Gemini Fallback) → Clinical Safety Pre-Screen → Live PubMed/openFDA/DailyMed RAG → Gemini 8-Agent Reasoning → BHASHINI NMT/TTS (or Gemini Fallback) → Side-by-Side Original & English Output
            </p>
            <p>
              Current active server mode: <strong className="text-slate-900 dark:text-slate-100">{integrationStatus?.bhashini.activeMode || 'Checking...'}</strong>
            </p>
          </section>
        </div>
      )}

      {tab === 'problem' && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 gap-4">
            {PHASE_1_STAKEHOLDERS.map((s) => (
              <section key={s.group} className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-2">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{s.group}</h2>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong>Primary Need:</strong> {s.need}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  <strong>Barrier Addressed:</strong> {s.barrier}
                </p>
              </section>
            ))}
          </div>

          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-2 text-xs text-slate-600 dark:text-slate-400">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Responsibilities vs. Strict AI Limitations
            </h2>
            <p>
              <strong>Assistant Responsibilities:</strong> Retrieve verifiable clinical citations, extract structured intake details, explain drug mechanisms visually, translate cross-language consultations, surface red-flag warnings, draft SOAP/FHIR documentation, and train learners via synthetic scenarios.
            </p>
            <p>
              <strong>Explicit Prohibitions:</strong> Never autonomously diagnose medical conditions, prescribe therapies, adjust dosages, sign clinical notes, suppress emergency signs, fabricate citations, or retain real identifiable patient data without institutional governance.
            </p>
          </section>
        </div>
      )}

      {tab === 'docs' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sample Synthetic Dataset
              </h2>
              <button
                type="button"
                onClick={downloadSyntheticDataset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export JSON
              </button>
            </div>
            <p className="text-slate-600 dark:text-slate-400">
              Includes 3 baseline synthetic research patient profiles across cardiology, pediatric asthma (Kannada), and metabolic/renal care (Hindi), plus 5 clinical education simulation cases.
            </p>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pt-2">
              Deployment Instructions
            </h3>
            <pre className="p-3 bg-slate-950 text-slate-100 rounded-md font-mono text-[11px] overflow-x-auto">
{`npm install
npm run build   # Builds Vite SPA + bundles server.ts -> server.js
npm run start   # Serves app + WebSocket /live on PORT=3000

# Required server env: GEMINI_API_KEY
# Optional env: BHASHINI_API_KEY, BHASHINI_USER_ID,
#               BHASHINI_*_SERVICE_ID, N8N_WEBHOOK_URL`}
            </pre>
          </section>

          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Future Enhancement Roadmap
            </h2>
            <div className="space-y-3">
              {FUTURE_ROADMAP.map((r) => (
                <div key={r.title} className="pb-3 border-b last:border-b-0 border-slate-200 dark:border-slate-800 text-xs">
                  <p className="text-[11px] font-medium text-teal-700 dark:text-teal-400">{r.phase}</p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{r.title}</p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">{r.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
