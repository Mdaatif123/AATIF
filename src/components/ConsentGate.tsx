import { useState } from 'react';
import { ArrowRight, Globe, Lock, ShieldAlert } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../data/syntheticData';
import { LanguageCode, LiteracyLevel, ThemeMode } from '../types/clinical';

interface ConsentGateProps {
  language: LanguageCode;
  literacy: LiteracyLevel;
  theme: ThemeMode;
  onLanguageChange: (lang: LanguageCode) => void;
  onLiteracyChange: (lvl: LiteracyLevel) => void;
  onToggleTheme: () => void;
  onAccept: () => void;
}

export function ConsentGate({
  language,
  literacy,
  theme,
  onLanguageChange,
  onLiteracyChange,
  onToggleTheme,
  onAccept,
}: ConsentGateProps) {
  const [accepted, setAccepted] = useState(false);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="flex items-center justify-between gap-8 px-6 lg:px-10 h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17]">
        <span className="text-base font-semibold tracking-tight whitespace-nowrap shrink-0">
          HEALTHCARE CONVERSATIONAL AI
        </span>
        <div className="flex items-center gap-4 text-sm text-slate-600 dark:text-slate-400">
          <span className="hidden sm:inline whitespace-nowrap shrink-0">Powered by GenAI Pioneer</span>
          <button
            type="button"
            onClick={onToggleTheme}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
          </button>
        </div>
      </header>

      <main className="flex-1 grid lg:grid-cols-12 items-stretch">
        {/* Left editorial hero image */}
        <div className="relative lg:col-span-5 min-h-[260px] lg:min-h-0 overflow-hidden bg-slate-200 dark:bg-slate-900 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800">
          <img
            src="/src/assets/images/consent_clinical_lab_1797938460803.jpg"
            alt="Modern clinical research atrium and evidence laboratory"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover lg:h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col justify-end p-8 lg:p-10 text-white">
            <p className="text-xs tracking-wide text-teal-200 mb-2">
              Clinical Research and Evidence-Based Medicine Assistant
            </p>
            <h1 className="text-3xl lg:text-4xl font-semibold leading-tight balance-text">
              Multimodal evidence intelligence, grounded in clinical safety.
            </h1>
            <p className="mt-3 text-sm text-slate-200 max-w-md leading-relaxed">
              Voice-enabled research synthesis across 10 languages, live PubMed, openFDA, and DailyMed retrieval, interactive 3D anatomy, and structured simulation training.
            </p>
          </div>
        </div>

        {/* Right informed consent panel */}
        <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-10 lg:p-14">
          <div className="w-full max-w-xl space-y-7">
            <div className="flex items-start gap-4">
              <img
                src="/src/assets/images/clinical_ai_prism_1797938459441.jpg"
                alt="Clinical AI emblem"
                referrerPolicy="no-referrer"
                className="w-14 h-14 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  Informed Consent & Session Setup
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Review safety boundaries and privacy defaults before opening the workspace.
                </p>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg divide-y divide-slate-200 dark:divide-slate-800">
              <div className="p-4 flex gap-3">
                <ShieldAlert className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Not for Autonomous Diagnosis or Prescribing
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    This assistant retrieves published clinical evidence and drafts structured summaries. It cannot diagnose illness, prescribe drugs, or alter medication doses. Always seek qualified clinicians or emergency services for urgent symptoms.
                  </p>
                </div>
              </div>
              <div className="p-4 flex gap-3">
                <Lock className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Synthetic Data by Default · Local Storage Only
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Do not enter real patient identifiers. Session data is stored locally in your browser with one-click reset and deletion. Server-side AI calls disable server prompt retention (<code className="text-xs font-mono">store: false</code>).
                  </p>
                </div>
              </div>
              <div className="p-4 flex gap-3">
                <Globe className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Transparent External Integrations
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    Live PubMed, openFDA, DailyMed, and Gemini services run server-side. When BHASHINI Dhruva credentials are absent, multilingual features transparently label Gemini as the active fallback.
                  </p>
                </div>
              </div>
            </div>

            {/* Language & literacy setup */}
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Preferred Language (10 Supported)
                </span>
                <select
                  value={language}
                  onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
                  className="w-full h-10 px-3 text-sm bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} — {l.nativeName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Communication & Literacy Level
                </span>
                <select
                  value={literacy}
                  onChange={(e) => onLiteracyChange(e.target.value as LiteracyLevel)}
                  className="w-full h-10 px-3 text-sm bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md focus-visible:outline-2 focus-visible:outline-teal-600"
                >
                  <option value="plain">Plain Language (Patient / Caregiver)</option>
                  <option value="intermediate">Intermediate (Student / Educator)</option>
                  <option value="clinical">Clinical Research (Clinician / Pharm)</option>
                </select>
              </label>
            </div>

            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-1 h-4 w-4 accent-teal-700 rounded cursor-pointer"
              />
              <span className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                I understand the educational research scope, safety limitations, and local synthetic-data policy, and consent to begin this session.
              </span>
            </label>

            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Synthetic Patient Profiles · Zero Real PHI
              </span>
              <button
                type="button"
                disabled={!accepted}
                onClick={onAccept}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-md bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                Enter Clinical Workspace
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
