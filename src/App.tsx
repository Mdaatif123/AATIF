/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useState } from 'react';
import { Eye, Moon, ShieldAlert, Sun, Trash2, X } from 'lucide-react';
import { ConsentGate } from './components/ConsentGate';
import { ConsultHub } from './components/ConsultHub';
import { SimulationLab } from './components/SimulationLab';
import { SystemsView } from './components/SystemsView';
import { ThreeClinicalStage } from './components/ThreeClinicalStage';
import { WorkflowsView } from './components/WorkflowsView';
import { MODEL_3D_CATALOG, SUPPORTED_LANGUAGES, SYNTHETIC_PATIENTS } from './data/syntheticData';
import {
  AppView,
  ChatMessage,
  FontScale,
  InspectorTab,
  IntegrationStatus,
  LanguageCode,
  LiteracyLevel,
  Model3DId,
  ProposedAction,
  SimulationAttempt,
  ThemeMode,
  UploadedClinicalDoc,
} from './types/clinical';

const STORAGE_KEY = 'hc_ai_session_v1';

interface PersistedState {
  consented: boolean;
  theme: ThemeMode;
  fontScale: FontScale;
  highContrast: boolean;
  reducedMotion: boolean;
  language: LanguageCode;
  literacy: LiteracyLevel;
  speakingRate: number;
  activePatientId: string;
  messages: ChatMessage[];
  summary: string;
  documents: UploadedClinicalDoc[];
  pendingActions: ProposedAction[];
  attempts: SimulationAttempt[];
}

function loadState(): Partial<PersistedState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Partial<PersistedState>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const initial = loadState();
  const [consented, setConsented] = useState<boolean>(Boolean(initial.consented));
  const [theme, setTheme] = useState<ThemeMode>(initial.theme === 'dark' ? 'dark' : 'light');
  const [fontScale, setFontScale] = useState<FontScale>(initial.fontScale || 'base');
  const [highContrast, setHighContrast] = useState<boolean>(Boolean(initial.highContrast));
  const [reducedMotion, setReducedMotion] = useState<boolean>(Boolean(initial.reducedMotion));
  const [language, setLanguage] = useState<LanguageCode>(initial.language || 'en');
  const [literacy, setLiteracy] = useState<LiteracyLevel>(initial.literacy || 'intermediate');
  const [speakingRate, setSpeakingRate] = useState<number>(initial.speakingRate || 1);
  const [activeView, setActiveView] = useState<AppView>('consult');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('evidence');
  const [activePatientId, setActivePatientId] = useState<string>(
    initial.activePatientId || SYNTHETIC_PATIENTS[0].id
  );
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages || []);
  const [summary, setSummary] = useState<string>(initial.summary || '');
  const [documents, setDocuments] = useState<UploadedClinicalDoc[]>(initial.documents || []);
  const [pendingActions, setPendingActions] = useState<ProposedAction[]>(
    initial.pendingActions || []
  );
  const [attempts, setAttempts] = useState<SimulationAttempt[]>(initial.attempts || []);

  const [isSending, setIsSending] = useState(false);
  const [isAnalyzingDoc, setIsAnalyzingDoc] = useState(false);
  const [integrationStatus, setIntegrationStatus] = useState<IntegrationStatus | null>(null);

  const [model3DId, setModel3DId] = useState<Model3DId>('heart');
  const [part3DId, setPart3DId] = useState<string>(MODEL_3D_CATALOG.heart.parts[0].id);
  const [sync3DNote, setSync3DNote] = useState<string>('');

  const [a11yOpen, setA11yOpen] = useState(false);
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);

  const activePatient =
    SYNTHETIC_PATIENTS.find((p) => p.id === activePatientId) || SYNTHETIC_PATIENTS[0];

  // Sync Tailwind dark class + accessibility attributes on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    root.dataset.fontScale = fontScale;
    root.dataset.highContrast = String(highContrast);
    root.dataset.reducedMotion = String(reducedMotion);
  }, [theme, fontScale, highContrast, reducedMotion]);

  // Persist local session safely (strip large image data URLs to stay well inside quota)
  useEffect(() => {
    try {
      const payload: PersistedState = {
        consented,
        theme,
        fontScale,
        highContrast,
        reducedMotion,
        language,
        literacy,
        speakingRate,
        activePatientId,
        messages: messages.slice(-40),
        summary,
        documents: documents.map((d) => ({ ...d, previewDataUrl: undefined })),
        pendingActions,
        attempts: attempts.slice(-25),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore storage quota errors gracefully
    }
  }, [
    consented,
    theme,
    fontScale,
    highContrast,
    reducedMotion,
    language,
    literacy,
    speakingRate,
    activePatientId,
    messages,
    summary,
    documents,
    pendingActions,
    attempts,
  ]);

  // Fetch honest server integration status
  useEffect(() => {
    fetch('/api/integrations/status')
      .then((r) => r.json())
      .then((data) => setIntegrationStatus(data))
      .catch(() => setIntegrationStatus(null));
  }, []);

  const handleQueueAction = useCallback(
    (act: Omit<ProposedAction, 'id' | 'status' | 'createdAt'>) => {
      setPendingActions((prev) => [
        {
          ...act,
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          status: 'pending',
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setActiveView('consult');
      setInspectorTab('agents');
    },
    []
  );

  const handleResolveAction = useCallback((id: string, status: 'approved' | 'dismissed') => {
    setPendingActions((prev) => prev.map((a) => (a.id === id ? { ...a, status } : a)));
  }, []);

  const handleAppendLiveTranscript = useCallback(
    (role: 'user' | 'assistant', text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === role && last.voiceMode) {
          const updated = {
            ...last,
            originalText: `${last.originalText} ${trimmed}`.trim(),
            englishText: `${last.englishText} ${trimmed}`.trim(),
          };
          return [...prev.slice(0, -1), updated];
        }
        return [
          ...prev,
          {
            id: `live-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            originalText: trimmed,
            originalLanguage: language,
            englishText: trimmed,
            translationEngine:
              language === 'en' ? 'Direct English' : 'Gemini Multilingual Fallback',
            voiceMode: true,
          },
        ];
      });
    },
    [language]
  );

  const handleSendMessage = useCallback(
    async (text: string, opts?: { voiceMode?: boolean }) => {
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        timestamp: now,
        originalText: text,
        originalLanguage: language,
        englishText: text,
        voiceMode: opts?.voiceMode,
      };
      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);

      try {
        const docsContext = documents
          .map((d) => `${d.name} (${d.category}): Verified=[${d.verifiedExtracted.join('; ')}], Interpretation=${d.aiInterpretation}`)
          .join('\n');

        const resp = await fetch('/api/consult', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            language,
            literacy,
            patientProfile: activePatient,
            history: messages.slice(-8).map((m) => ({ role: m.role, text: m.englishText })),
            documentsContext: docsContext,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Consultation request failed.');

        // Update user message with English translation if multilingual
        if (data.englishInput && data.englishInput !== text) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === userMsg.id
                ? { ...m, englishText: data.englishInput, translationEngine: data.translationEngine }
                : m
            )
          );
        }

        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          originalText: data.responseSourceLang || data.responseEnglish || '',
          originalLanguage: language,
          englishText: data.responseEnglish || data.responseSourceLang || '',
          translationEngine: data.translationEngine,
          intent: data.intent,
          entities: data.extractedEntities,
          verifiedFacts: data.verifiedFacts,
          aiInterpretation: data.aiInterpretation,
          evidenceLimitations: data.evidenceLimitations,
          citations: data.citations || [],
          followUpQuestions: data.followUpQuestions || [],
          agentsActivated: data.agentsActivated || [],
          safetyLevel: data.safetyLevel || 'none',
          safetyInstructions: data.safetyInstructions,
          suggestedVisual: data.suggestedVisual,
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (data.conversationSummary) setSummary(data.conversationSummary);

        // Sync 3D model automatically
        if (data.suggestedVisual?.modelId) {
          const mid = data.suggestedVisual.modelId as Model3DId;
          setModel3DId(mid);
          if (data.suggestedVisual.partId) setPart3DId(data.suggestedVisual.partId);
          setSync3DNote(data.suggestedVisual.explanation || '');
        }

        // Queue proposed actions requiring human approval
        if (Array.isArray(data.proposedActions) && data.proposedActions.length > 0) {
          const newActs: ProposedAction[] = data.proposedActions.map(
            (pa: { type: ProposedAction['type']; title: string; rationale: string; riskLevel: ProposedAction['riskLevel'] }, idx: number) => ({
              id: `pa-${Date.now()}-${idx}`,
              type: pa.type,
              title: pa.title,
              rationale: pa.rationale,
              riskLevel: pa.riskLevel,
              payload: { sourceMessageId: assistantMsg.id, patientId: activePatient.id },
              status: 'pending',
              createdAt: new Date().toISOString(),
            })
          );
          setPendingActions((prev) => [...newActs, ...prev]);
        }
      } catch (err: unknown) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            originalText:
              err instanceof Error ? err.message : 'Unable to complete consultation request.',
            originalLanguage: 'en',
            englishText:
              err instanceof Error ? err.message : 'Unable to complete consultation request.',
            error: true,
          },
        ]);
      } finally {
        setIsSending(false);
      }
    },
    [activePatient, documents, language, literacy, messages]
  );

  const handleUploadDocument = useCallback(
    async (file: {
      name: string;
      mimeType: string;
      sizeBytes: number;
      dataBase64: string;
      category: UploadedClinicalDoc['category'];
      question?: string;
    }) => {
      setIsAnalyzingDoc(true);
      try {
        const resp = await fetch('/api/document/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataBase64: file.dataBase64,
            mimeType: file.mimeType,
            fileName: file.name,
            category: file.category,
            question: file.question,
          }),
        });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data.error || 'Document analysis failed.');

        const doc: UploadedClinicalDoc = {
          id: `doc-${Date.now()}`,
          name: file.name,
          mimeType: file.mimeType,
          category: file.category,
          sizeBytes: file.sizeBytes,
          uploadedAt: new Date().toISOString(),
          previewDataUrl: file.mimeType.startsWith('image/') ? file.dataBase64 : undefined,
          verifiedExtracted: data.verifiedExtracted || [],
          aiInterpretation: data.aiInterpretation || 'No interpretation returned.',
          safetyFlags: data.safetyFlags || [],
          followUpQuestions: data.followUpQuestions || [],
        };
        setDocuments((prev) => [doc, ...prev]);
      } catch (err: unknown) {
        setMessages((prev) => [
          ...prev,
          {
            id: `docerr-${Date.now()}`,
            role: 'assistant',
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            originalText: `Document analysis error: ${err instanceof Error ? err.message : 'Failed'}`,
            originalLanguage: 'en',
            englishText: `Document analysis error: ${err instanceof Error ? err.message : 'Failed'}`,
            error: true,
          },
        ]);
      } finally {
        setIsAnalyzingDoc(false);
      }
    },
    []
  );

  const handleResetAllData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setMessages([]);
    setSummary('');
    setDocuments([]);
    setPendingActions([]);
    setAttempts([]);
    setSync3DNote('');
    setResetOpen(false);
    setConsented(false);
  };

  if (!consented) {
    return (
      <ConsentGate
        language={language}
        literacy={literacy}
        theme={theme}
        onLanguageChange={setLanguage}
        onLiteracyChange={setLiteracy}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onAccept={() => setConsented(true)}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 px-4 lg:px-6 flex items-center justify-between gap-8 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F17] no-print">
        <span className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
          HEALTHCARE CONVERSATIONAL AI
        </span>

        <nav className="flex items-center gap-5 overflow-x-auto text-sm font-medium">
          {(
            [
              ['consult', 'Consult'],
              ['studio3d', '3D Studio'],
              ['workflows', 'Workflows'],
              ['simulation', 'Simulation'],
              ['systems', 'Systems'],
            ] as Array<[AppView, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveView(id)}
              className={`h-14 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === id
                  ? 'border-teal-700 text-teal-800 dark:border-teal-400 dark:text-teal-300'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={() => setEscalateOpen(true)}
          className="px-3.5 py-1.5 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Escalate
        </button>
      </header>

      {/* Secondary Workspace Controls Toolbar */}
      <div className="px-4 lg:px-6 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] flex flex-wrap items-center justify-between gap-3 text-xs no-print">
        <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
          <span className="whitespace-nowrap">Powered by GenAI Pioneer</span>
          <span aria-hidden="true">·</span>
          <label className="inline-flex items-center gap-1.5">
            <span>Language</span>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              aria-label="Active language"
              className="h-7 px-2 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.nativeName})
                </option>
              ))}
            </select>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span>Literacy</span>
            <select
              value={literacy}
              onChange={(e) => setLiteracy(e.target.value as LiteracyLevel)}
              aria-label="Health literacy level"
              className="h-7 px-2 bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
            >
              <option value="plain">Plain</option>
              <option value="intermediate">Intermediate</option>
              <option value="clinical">Clinical</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setA11yOpen(true)}
            className="h-7 px-2.5 inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-3.5 h-3.5" /> Accessibility
          </button>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
            className="h-7 px-2.5 inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            {theme === 'light' ? 'Dark' : 'Light'}
          </button>
          <button
            type="button"
            onClick={() => setResetOpen(true)}
            className="h-7 px-2.5 inline-flex items-center gap-1 border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F172A] rounded hover:text-red-700 dark:hover:text-red-400 cursor-pointer whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Main Active Workspace */}
      <main className="flex-1 p-4 lg:p-5 max-w-[1600px] w-full mx-auto">
        {activeView === 'consult' && (
          <ConsultHub
            patients={SYNTHETIC_PATIENTS}
            activePatient={activePatient}
            onSelectPatient={(id) => {
              setActivePatientId(id);
              const found = SYNTHETIC_PATIENTS.find((p) => p.id === id);
              if (found) {
                setLanguage(found.language);
                setLiteracy(found.literacy);
              }
            }}
            language={language}
            literacy={literacy}
            onLanguageChange={setLanguage}
            onLiteracyChange={setLiteracy}
            messages={messages}
            onSendMessage={handleSendMessage}
            onAppendLiveTranscript={handleAppendLiveTranscript}
            isSending={isSending}
            summary={summary}
            documents={documents}
            onUploadDocument={handleUploadDocument}
            isAnalyzingDoc={isAnalyzingDoc}
            pendingActions={pendingActions}
            onResolveAction={handleResolveAction}
            inspectorTab={inspectorTab}
            onInspectorTabChange={setInspectorTab}
            model3DId={model3DId}
            part3DId={part3DId}
            sync3DNote={sync3DNote}
            onSelectModel3D={setModel3DId}
            onSelectPart3D={setPart3DId}
            onOpenFull3D={() => setActiveView('studio3d')}
            integrationStatus={integrationStatus}
            darkMode={theme === 'dark'}
            speakingRate={speakingRate}
            onSpeakingRateChange={setSpeakingRate}
          />
        )}

        {activeView === 'studio3d' && (
          <ThreeClinicalStage
            modelId={model3DId}
            selectedPartId={part3DId}
            onSelectModel={setModel3DId}
            onSelectPart={setPart3DId}
            syncNote={sync3DNote}
            darkMode={theme === 'dark'}
          />
        )}

        {activeView === 'workflows' && (
          <WorkflowsView
            patient={activePatient}
            messages={messages}
            documents={documents}
            summary={summary}
            integrationStatus={integrationStatus}
            pendingActions={pendingActions}
            onQueueAction={handleQueueAction}
          />
        )}

        {activeView === 'simulation' && (
          <SimulationLab
            attempts={attempts}
            onSaveAttempt={(att) => setAttempts((prev) => [att, ...prev])}
          />
        )}

        {activeView === 'systems' && <SystemsView integrationStatus={integrationStatus} />}
      </main>

      {/* Emergency Escalation & Human Handoff Modal */}
      {escalateOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-red-300 dark:border-red-900 rounded-lg max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
                <ShieldAlert className="w-5 h-5" />
                <h2 className="text-base font-semibold">Healthcare Professional Escalation</h2>
              </div>
              <button type="button" onClick={() => setEscalateOpen(false)} className="cursor-pointer" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              For chest pain, difficulty breathing, stroke warning signs, severe bleeding, anaphylaxis, or crisis emergencies, contact emergency services immediately:
            </p>
            <div className="p-3 rounded-md bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900 text-xs font-mono space-y-1 text-red-900 dark:text-red-200">
              <p>India Emergency: 112 / Ambulance: 108</p>
              <p>Mental Health Helpline (India Tele-MANAS): 14416</p>
              <p>US / Canada Emergency: 911</p>
              <p>UK Emergency: 999 · EU: 112</p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEscalateOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  handleQueueAction({
                    type: 'escalation',
                    title: 'Urgent Clinician Review Handoff',
                    rationale: `Escalation triggered manually for ${activePatient.alias}. Review conversation and vitals prior to handoff.`,
                    riskLevel: 'high',
                    payload: { patientId: activePatient.id, messageCount: messages.length },
                  });
                  setEscalateOpen(false);
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded-md cursor-pointer"
              >
                Queue Clinician Handoff
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Accessibility Controls Modal */}
      {a11yOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg max-w-sm w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">Accessibility Controls</h2>
              <button type="button" onClick={() => setA11yOpen(false)} className="cursor-pointer" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <p className="font-medium mb-1.5">Text Size</p>
                <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md">
                  {(['base', 'lg', 'xl'] as FontScale[]).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setFontScale(s)}
                      className={`flex-1 py-1 rounded cursor-pointer ${
                        fontScale === s ? 'bg-white dark:bg-slate-900 font-semibold shadow-sm' : ''
                      }`}
                    >
                      {s === 'base' ? '100%' : s === 'lg' ? '112%' : '125%'}
                    </button>
                  ))}
                </div>
              </div>
              <label className="flex items-center justify-between cursor-pointer">
                <span>High-contrast hairline borders</span>
                <input
                  type="checkbox"
                  checked={highContrast}
                  onChange={(e) => setHighContrast(e.target.checked)}
                  className="accent-teal-700"
                />
              </label>
              <label className="flex items-center justify-between cursor-pointer">
                <span>Reduced motion</span>
                <input
                  type="checkbox"
                  checked={reducedMotion}
                  onChange={(e) => setReducedMotion(e.target.checked)}
                  className="accent-teal-700"
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {/* Session Reset & Data Deletion Confirmation */}
      {resetOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg max-w-sm w-full p-5 space-y-4">
            <h2 className="text-base font-semibold">Reset Session & Delete Local Data?</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This permanently clears your local conversation history, uploaded document summaries, approval queue, and simulation attempts from this browser, and returns to Informed Consent.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetOpen(false)}
                className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetAllData}
                className="px-3 py-1.5 text-xs font-semibold bg-red-700 hover:bg-red-800 text-white rounded-md cursor-pointer"
              >
                Delete All & Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
