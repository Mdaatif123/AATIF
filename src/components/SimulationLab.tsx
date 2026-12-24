import { useState } from 'react';
import { Award, Play, RotateCcw, Send } from 'lucide-react';
import { SIMULATION_SCENARIOS } from '../data/syntheticData';
import { RubricScore, SimulationAttempt, SimulationScenario } from '../types/clinical';

interface SimulationLabProps {
  attempts: SimulationAttempt[];
  onSaveAttempt: (attempt: SimulationAttempt) => void;
}

function RubricRadar({ rubrics }: { rubrics: RubricScore[] }) {
  const cx = 130;
  const cy = 120;
  const rMax = 80;
  const n = rubrics.length || 6;
  const angleAt = (i: number) => -Math.PI / 2 + (i * Math.PI * 2) / n;

  const polygonPts = (scale: number) =>
    rubrics
      .map((_, i) => {
        const a = angleAt(i);
        return `${cx + Math.cos(a) * rMax * scale},${cy + Math.sin(a) * rMax * scale}`;
      })
      .join(' ');

  const dataPts = rubrics
    .map((r, i) => {
      const a = angleAt(i);
      const s = Math.max(0, Math.min(1, r.score / 100));
      return `${cx + Math.cos(a) * rMax * s},${cy + Math.sin(a) * rMax * s}`;
    })
    .join(' ');

  return (
    <svg viewBox="0 0 260 240" className="w-full max-w-[260px] mx-auto" aria-label="Assessment radar chart">
      {[0.25, 0.5, 0.75, 1].map((s) => (
        <polygon
          key={s}
          points={polygonPts(s)}
          fill="none"
          stroke="currentColor"
          className="text-slate-300 dark:text-slate-700"
          strokeWidth="1"
        />
      ))}
      {rubrics.map((r, i) => {
        const a = angleAt(i);
        const lx = cx + Math.cos(a) * (rMax + 24);
        const ly = cy + Math.sin(a) * (rMax + 18);
        return (
          <g key={r.dimension}>
            <line
              x1={cx}
              y1={cy}
              x2={cx + Math.cos(a) * rMax}
              y2={cy + Math.sin(a) * rMax}
              stroke="currentColor"
              className="text-slate-300 dark:text-slate-700"
              strokeWidth="1"
            />
            <text
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              className="fill-slate-600 dark:fill-slate-400 text-[9px]"
            >
              {r.dimension.split(' ')[0]}
            </text>
          </g>
        );
      })}
      <polygon
        points={dataPts}
        fill="rgba(15, 118, 110, 0.22)"
        stroke="#0f766e"
        strokeWidth="2"
      />
    </svg>
  );
}

export function SimulationLab({ attempts, onSaveAttempt }: SimulationLabProps) {
  const [activeScenario, setActiveScenario] = useState<SimulationScenario | null>(null);
  const [history, setHistory] = useState<Array<{ role: 'patient' | 'learner'; text: string }>>([]);
  const [input, setInput] = useState('');
  const [soapDraft, setSoapDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [latestEval, setLatestEval] = useState<SimulationAttempt | null>(null);
  const [error, setError] = useState('');

  const startScenario = (s: SimulationScenario) => {
    setActiveScenario(s);
    setHistory([{ role: 'patient', text: s.openingMessage }]);
    setSoapDraft('');
    setLatestEval(null);
    setError('');
  };

  const sendTurn = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeScenario || !input.trim() || busy) return;
    const learnerMessage = input.trim();
    const nextHist = [...history, { role: 'learner' as const, text: learnerMessage }];
    setHistory(nextHist);
    setInput('');
    setBusy(true);
    setError('');

    try {
      const resp = await fetch('/api/simulation/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: activeScenario,
          history: nextHist,
          learnerMessage,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Simulation reply error');
      setHistory((prev) => [...prev, { role: 'patient', text: data.reply }]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach simulation service.');
    } finally {
      setBusy(false);
    }
  };

  const evaluateSession = async () => {
    if (!activeScenario || evaluating) return;
    setEvaluating(true);
    setError('');
    try {
      const resp = await fetch('/api/simulation/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: activeScenario,
          history,
          soapSummary: soapDraft,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Evaluation failed');
      const attempt: SimulationAttempt = {
        id: `att-${Date.now()}`,
        scenarioId: activeScenario.id,
        scenarioTitle: activeScenario.title,
        completedAt: new Date().toLocaleString(),
        turnCount: history.length,
        overallScore: Math.round(data.overallScore || 0),
        rubrics: data.rubrics || [],
        strengths: data.strengths || [],
        improvements: data.improvements || [],
        soapSummary: soapDraft,
      };
      setLatestEval(attempt);
      onSaveAttempt(attempt);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to evaluate session.');
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Clinical Simulation & Assessment Lab
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Five synthetic patient scenarios for interviewing, safety escalation, counselling, and SOAP documentation feedback.
          </p>
        </div>
        {activeScenario && (
          <button
            type="button"
            onClick={() => setActiveScenario(null)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Change Scenario
          </button>
        )}
      </div>

      {!activeScenario ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {SIMULATION_SCENARIOS.map((s) => (
              <article
                key={s.id}
                className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Scenario {s.number} · {s.specialty}</span>
                    <span>{s.difficulty}</span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                    {s.title}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {s.patientPersona}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startScenario(s)}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" /> Start Simulation
                </button>
              </article>
            ))}
          </div>

          {/* Saved Assessment Dashboard */}
          {attempts.length > 0 && (
            <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Completed Assessment History ({attempts.length})
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="py-2 pr-4 font-medium">Scenario</th>
                      <th className="py-2 pr-4 font-medium">Completed</th>
                      <th className="py-2 pr-4 font-medium text-right">Turns</th>
                      <th className="py-2 font-medium text-right">Overall</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {attempts.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{a.scenarioTitle}</td>
                        <td className="py-2.5 pr-4 text-slate-500 font-mono tabular-nums">{a.completedAt}</td>
                        <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{a.turnCount}</td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                          {a.overallScore}/100
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Active Patient Interview */}
          <section className="lg:col-span-7 border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg flex flex-col min-h-[540px] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17]">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeScenario.number}. {activeScenario.title}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeScenario.patientPersona}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {history.map((h, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-lg border text-sm leading-relaxed ${
                    h.role === 'learner'
                      ? 'ml-10 border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/25'
                      : 'mr-10 border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0B0F17]'
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                    {h.role === 'learner' ? 'You (Clinician / Student)' : 'Synthetic Patient'}
                  </p>
                  <p>{h.text}</p>
                </div>
              ))}
              {busy && <p className="text-xs text-slate-500">Patient is responding...</p>}
              {error && <p className="text-xs text-red-700 dark:text-red-400">{error}</p>}
            </div>

            <form onSubmit={sendTurn} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a history question, screen red flags, or counsel the patient..."
                className="flex-1 h-10 px-3 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="h-10 px-4 inline-flex items-center gap-1.5 text-sm font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer"
              >
                <Send className="w-4 h-4" /> Ask
              </button>
            </form>
          </section>

          {/* SOAP Draft + Objectives + Live Rubric Results */}
          <aside className="lg:col-span-5 space-y-4">
            <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-4 space-y-2.5 text-xs">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Learning Objectives & Patient Chart
              </h3>
              <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-400">
                {activeScenario.learningObjectives.map((obj, i) => (
                  <li key={i}>{obj}</li>
                ))}
              </ul>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                BP {activeScenario.patientProfile.vitals.bp} · HR {activeScenario.patientProfile.vitals.hr} · SpO₂ {activeScenario.patientProfile.vitals.spo2}
              </div>
            </section>

            <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Structured Documentation (SOAP Draft)
              </h3>
              <textarea
                rows={4}
                value={soapDraft}
                onChange={(e) => setSoapDraft(e.target.value)}
                placeholder="S: Subjective · O: Objective · A: Assessment (non-autonomous) · P: Plan & escalation..."
                className="w-full p-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
              />
              <button
                type="button"
                disabled={evaluating || history.length < 2}
                onClick={evaluateSession}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white rounded-md cursor-pointer"
              >
                <Award className="w-4 h-4" />
                {evaluating ? 'Evaluating Rubric...' : 'Submit for 6-Dimension Feedback'}
              </button>
            </section>

            {latestEval && (
              <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Evaluation Dashboard
                  </h3>
                  <span className="font-mono text-base font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                    {latestEval.overallScore}/100
                  </span>
                </div>
                <RubricRadar rubrics={latestEval.rubrics} />
                <div className="space-y-2">
                  {latestEval.rubrics.map((r) => (
                    <div key={r.dimension} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{r.dimension}</span>
                        <span className="font-mono tabular-nums">{r.score}/100</span>
                      </div>
                      <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-teal-700 dark:bg-teal-400" style={{ width: `${Math.min(100, r.score)}%` }} />
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{r.feedback}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
