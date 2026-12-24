import { useRef, useState } from 'react';
import {
  Camera,
  Check,
  ExternalLink,
  FileText,
  Mic,
  MicOff,
  Paperclip,
  Send,
  ShieldAlert,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../data/syntheticData';
import { useGeminiLive } from '../hooks/useGeminiLive';
import {
  ChatMessage,
  InspectorTab,
  IntegrationStatus,
  LanguageCode,
  LiteracyLevel,
  Model3DId,
  ProposedAction,
  SyntheticPatient,
  UploadedClinicalDoc,
} from '../types/clinical';
import { ThreeClinicalStage } from './ThreeClinicalStage';
import { VoiceWaveform } from './VoiceWaveform';

interface ConsultHubProps {
  patients: SyntheticPatient[];
  activePatient: SyntheticPatient;
  onSelectPatient: (id: string) => void;
  language: LanguageCode;
  literacy: LiteracyLevel;
  onLanguageChange: (l: LanguageCode) => void;
  onLiteracyChange: (lvl: LiteracyLevel) => void;
  messages: ChatMessage[];
  onSendMessage: (text: string, opts?: { voiceMode?: boolean }) => Promise<void>;
  onAppendLiveTranscript: (role: 'user' | 'assistant', text: string) => void;
  isSending: boolean;
  summary: string;
  documents: UploadedClinicalDoc[];
  onUploadDocument: (file: {
    name: string;
    mimeType: string;
    sizeBytes: number;
    dataBase64: string;
    category: UploadedClinicalDoc['category'];
    question?: string;
  }) => Promise<void>;
  isAnalyzingDoc: boolean;
  pendingActions: ProposedAction[];
  onResolveAction: (id: string, status: 'approved' | 'dismissed') => void;
  inspectorTab: InspectorTab;
  onInspectorTabChange: (t: InspectorTab) => void;
  model3DId: Model3DId;
  part3DId: string;
  sync3DNote: string;
  onSelectModel3D: (m: Model3DId) => void;
  onSelectPart3D: (p: string) => void;
  onOpenFull3D: () => void;
  integrationStatus: IntegrationStatus | null;
  darkMode: boolean;
  speakingRate: number;
  onSpeakingRateChange: (r: number) => void;
}

export function ConsultHub({
  patients,
  activePatient,
  onSelectPatient,
  language,
  literacy,
  messages,
  onSendMessage,
  onAppendLiveTranscript,
  isSending,
  summary,
  documents,
  onUploadDocument,
  isAnalyzingDoc,
  pendingActions,
  onResolveAction,
  inspectorTab,
  onInspectorTabChange,
  model3DId,
  part3DId,
  sync3DNote,
  onSelectModel3D,
  onSelectPart3D,
  onOpenFull3D,
  integrationStatus,
  darkMode,
  speakingRate,
  onSpeakingRateChange,
}: ConsultHubProps) {
  const [input, setInput] = useState('');
  const [showSideBySide, setShowSideBySide] = useState(true);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [docCategory, setDocCategory] = useState<UploadedClinicalDoc['category']>('lab_report');
  const [dictating, setDictating] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const live = useGeminiLive({
    language,
    literacy,
    speakingRate,
    onUserTranscript: (t) => onAppendLiveTranscript('user', t),
    onAssistantTranscript: (t) => onAppendLiveTranscript('assistant', t),
  });

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    await onSendMessage(trimmed);
  };

  // Turn-based microphone recording -> /api/audio/transcribe (fallback when Live WS isn't used)
  const toggleDictation = async () => {
    if (dictating) {
      mediaRecRef.current?.stop();
      setDictating(false);
      return;
    }
    setVoiceNote('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = String(reader.result || '');
          setVoiceNote('Transcribing via Gemini 3.5 Transcribe...');
          try {
            const resp = await fetch('/api/audio/transcribe', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ audioBase64: dataUrl, mimeType: blob.type || 'audio/webm', language }),
            });
            const data = await resp.json();
            if (!resp.ok) throw new Error(data.error || 'Transcription error');
            if (data.transcript) {
              setInput((prev) => (prev ? `${prev} ${data.transcript}` : data.transcript));
              setVoiceNote(`Transcribed using ${data.engine}`);
            }
          } catch (err: unknown) {
            setVoiceNote(err instanceof Error ? err.message : 'Transcription failed.');
          }
        };
        reader.readAsDataURL(blob);
      };
      rec.start();
      mediaRecRef.current = rec;
      setDictating(true);
      setVoiceNote('Recording dictation... click mic again to transcribe.');
    } catch {
      setVoiceNote('Microphone access denied.');
    }
  };

  // Text-to-speech playback via server Gemini 3.8 TTS (honest fallback to Web Speech API)
  const speakMessage = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id) {
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
      setSpeakingMsgId(null);
      return;
    }
    setSpeakingMsgId(msg.id);
    try {
      const resp = await fetch('/api/audio/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: msg.originalText, language: msg.originalLanguage }),
      });
      const data = await resp.json();
      if (resp.ok && data.audioBase64) {
        const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
        audio.playbackRate = speakingRate;
        audioRef.current = audio;
        audio.onended = () => setSpeakingMsgId(null);
        await audio.play();
        return;
      }
      throw new Error(data.error || 'TTS unavailable');
    } catch {
      // Honest browser SpeechSynthesis fallback
      if ('speechSynthesis' in window) {
        const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === msg.originalLanguage);
        const utter = new SpeechSynthesisUtterance(msg.originalText);
        utter.lang = langObj?.bcp47 || 'en-US';
        utter.rate = speakingRate;
        utter.onend = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingMsgId(null);
      }
    }
  };

  // File upload handler (image or PDF)
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = async () => {
      await onUploadDocument({
        name: file.name,
        mimeType: file.type || 'image/png',
        sizeBytes: file.size,
        dataBase64: String(reader.result || ''),
        category: docCategory,
      });
      onInspectorTabChange('documents');
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Live Camera snapshot modal
  const openCamera = async () => {
    setCameraOpen(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      mediaStreamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setVoiceNote('Camera access denied or unavailable.');
      setCameraOpen(false);
    }
  };
  const closeCamera = () => {
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setCameraOpen(false);
  };
  const captureSnapshot = async () => {
    const v = videoRef.current;
    if (!v) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth || 640;
    canvas.height = v.videoHeight || 480;
    canvas.getContext('2d')?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    closeCamera();
    await onUploadDocument({
      name: `camera-capture-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      sizeBytes: dataUrl.length,
      dataBase64: dataUrl,
      category: 'camera_capture',
    });
    onInspectorTabChange('documents');
  };

  const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  const allCitations = messages.flatMap((m) => m.citations || []).slice(-10).reverse();
  const latestAgents = latestAssistant?.agentsActivated || [];
  const activeLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === language) || SUPPORTED_LANGUAGES[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 h-full min-h-[calc(100vh-124px)]">
      {/* LEFT COLUMN: Patient Context & Intake Summary */}
      <aside className="lg:col-span-3 flex flex-col gap-4 min-w-0">
        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Active Patient Profile
            </h2>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Synthetic</span>
          </div>

          <select
            value={activePatient.id}
            onChange={(e) => onSelectPatient(e.target.value)}
            aria-label="Select synthetic patient profile"
            className="w-full h-9 px-2.5 text-xs bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.alias}
              </option>
            ))}
          </select>

          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-medium text-slate-900 dark:text-slate-100">
              {activePatient.age} y/o {activePatient.sex} · {activeLangObj.name}
            </p>
            <p>{activePatient.presentingConcern}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 font-mono text-[11px] tabular-nums">
            <div>
              <span className="text-slate-400 block">BP</span>
              <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.bp}</span>
            </div>
            <div>
              <span className="text-slate-400 block">HR</span>
              <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.hr}</span>
            </div>
            <div>
              <span className="text-slate-400 block">SpO₂</span>
              <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.spo2}</span>
            </div>
            <div>
              <span className="text-slate-400 block">Temp</span>
              <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.temp}</span>
            </div>
            {activePatient.vitals.egfr && (
              <div>
                <span className="text-slate-400 block">eGFR</span>
                <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.egfr}</span>
              </div>
            )}
            {activePatient.vitals.hba1c && (
              <div>
                <span className="text-slate-400 block">HbA1c</span>
                <span className="text-slate-900 dark:text-slate-100">{activePatient.vitals.hba1c}</span>
              </div>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-xs space-y-1.5">
            <p className="font-medium text-slate-800 dark:text-slate-200">Medications</p>
            <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-400">
              {activePatient.medications.map((m, i) => (
                <li key={i}>
                  <span className="text-slate-900 dark:text-slate-100 font-medium">{m.name}</span> {m.dose} · {m.frequency}
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-amber-800 dark:text-amber-400 pt-1">
              Allergies: {activePatient.allergies.join(', ')}
            </p>
          </div>
        </section>

        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-4 space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Session Summary
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {summary || 'No turns recorded yet. Ask a clinical research question, upload a prescription or lab report, or start a live voice consultation.'}
          </p>
          {latestAssistant?.entities && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px] space-y-1 text-slate-600 dark:text-slate-400">
              {latestAssistant.entities.symptoms.length > 0 && (
                <p><strong className="text-slate-800 dark:text-slate-200">Symptoms:</strong> {latestAssistant.entities.symptoms.join(', ')}</p>
              )}
              {latestAssistant.entities.medications.length > 0 && (
                <p><strong className="text-slate-800 dark:text-slate-200">Drugs noted:</strong> {latestAssistant.entities.medications.join(', ')}</p>
              )}
              {latestAssistant.entities.redFlags.length > 0 && (
                <p className="text-red-700 dark:text-red-400 font-medium">
                  Red flags: {latestAssistant.entities.redFlags.join(', ')}
                </p>
              )}
            </div>
          )}
        </section>
      </aside>

      {/* CENTER COLUMN: Conversational & Live Voice Workspace */}
      <section className="lg:col-span-5 flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg overflow-hidden min-w-0">
        {/* Persona + Live Waveform Bar */}
        <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50/70 dark:bg-[#0B0F17]">
          <img
            src="/src/assets/images/clinical_ai_prism_1797938459441.jpg"
            alt="Clinical assistant persona"
            referrerPolicy="no-referrer"
            className={`w-10 h-10 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 transition-transform duration-200 ${
              live.voiceState === 'speaking' || isSending ? 'scale-105' : ''
            }`}
          />
          <div className="flex-1 min-w-0">
            <VoiceWaveform
              state={isSending ? 'thinking' : live.voiceState}
              analyserRef={live.analyserRef}
              darkMode={darkMode}
            />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {live.voiceState === 'listening' || live.voiceState === 'speaking' || live.voiceState === 'connecting' ? (
              <>
                <button
                  type="button"
                  onClick={() => live.setIsMuted((m) => !m)}
                  aria-label={live.isMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className="h-8 w-8 inline-flex items-center justify-center border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {live.isMuted ? <MicOff className="w-3.5 h-3.5 text-amber-600" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={live.interrupt}
                  title="Interrupt playback"
                  className="h-8 px-2 text-xs border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Interrupt
                </button>
                <button
                  type="button"
                  onClick={live.disconnect}
                  aria-label="Stop Gemini Live session"
                  className="h-8 w-8 inline-flex items-center justify-center bg-red-700 text-white rounded-md hover:bg-red-800 cursor-pointer"
                >
                  <Square className="w-3 h-3" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={live.connect}
                className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer whitespace-nowrap"
              >
                <Mic className="w-3.5 h-3.5" />
                Live Voice
              </button>
            )}
          </div>
        </div>

        {/* Multilingual Engine Strip */}
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
          <span>
            Translation layer:{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              {integrationStatus?.bhashini.activeMode || 'Checking...'}
            </strong>
            {live.activeEngine && ` · Voice: ${live.activeEngine}`}
          </span>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={showSideBySide}
                onChange={(e) => setShowSideBySide(e.target.checked)}
                className="accent-teal-700"
              />
              Side-by-side transcripts
            </label>
            <label className="inline-flex items-center gap-1">
              <span>Speed</span>
              <select
                value={speakingRate}
                onChange={(e) => onSpeakingRateChange(Number(e.target.value))}
                className="bg-transparent border border-slate-200 dark:border-slate-700 rounded px-1 py-0.5 font-mono text-[11px]"
              >
                <option value={0.75}>0.75x</option>
                <option value={1}>1.0x</option>
                <option value={1.25}>1.25x</option>
                <option value={1.5}>1.5x</option>
              </select>
            </label>
          </div>
        </div>

        {(live.errorMessage || voiceNote) && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-300 flex items-center justify-between gap-2">
            <span>{live.errorMessage || voiceNote}</span>
            <button
              type="button"
              onClick={() => setVoiceNote('')}
              className="text-amber-700 dark:text-amber-400 cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col justify-center items-center text-center px-4 py-8 space-y-4">
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Start an Evidence-Grounded Clinical Consultation
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md leading-relaxed">
                Ask about drug mechanisms, guidelines, trial evidence, lab reports, or multilingual patient counselling.
              </p>
              <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                {[
                  'Explain DAPT + ibuprofen GI bleeding risk with PubMed & FDA evidence',
                  'How does atorvastatin interact at the molecular level?',
                  'What are red flags after pneumonia-related sepsis discharge?',
                  'ನನ್ನ ಮಗಳಿಗೆ ರಾತ್ರಿ ಕೆಮ್ಮು ಇದೆ, ಸ್ಟೀರಾಯ್ಡ್ ಇನ್ಹೇಲರ್ ಸುರಕ್ಷಿತವೇ?',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => onSendMessage(prompt)}
                    className="px-3 py-1.5 text-xs text-left border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`space-y-2 ${m.role === 'user' ? 'pl-8' : 'pr-4'}`}
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    <strong className="text-slate-700 dark:text-slate-200">
                      {m.role === 'user' ? 'User' : 'Clinical Assistant'}
                    </strong>
                    {' · '}
                    <span className="font-mono tabular-nums">{m.timestamp}</span>
                    {m.translationEngine && m.translationEngine !== 'Direct English' && (
                      <>
                        {' · '}
                        <span>{m.translationEngine}</span>
                      </>
                    )}
                    {m.voiceMode && ' · Voice'}
                  </span>
                  {m.role === 'assistant' && !m.error && (
                    <button
                      type="button"
                      onClick={() => speakMessage(m)}
                      className="inline-flex items-center gap-1 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      {speakingMsgId === m.id ? 'Stop' : 'Speak'}
                    </button>
                  )}
                </div>

                {/* Emergency Escalation Alert */}
                {m.safetyLevel === 'emergency' && (
                  <div className="p-3 rounded-md border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-900 dark:text-red-200 flex gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-red-700 dark:text-red-400" />
                    <div>
                      <p className="font-semibold">Emergency Warning Signs Detected</p>
                      <p className="mt-0.5 leading-relaxed">
                        {m.safetyInstructions || 'Seek immediate emergency medical care or call local emergency services (e.g., 108/112 in India, 911 in US). Do not rely on AI for emergencies.'}
                      </p>
                    </div>
                  </div>
                )}

                <div
                  className={`p-3.5 rounded-lg border text-sm leading-relaxed ${
                    m.error
                      ? 'border-red-300 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300'
                      : m.role === 'user'
                        ? 'border-teal-200 dark:border-teal-900 bg-teal-50/60 dark:bg-teal-950/30 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {/* Side-by-side transcripts when multilingual */}
                  {showSideBySide && m.originalText !== m.englishText ? (
                    <div className="grid sm:grid-cols-2 gap-3 text-xs leading-relaxed">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Original ({m.originalLanguage.toUpperCase()})
                        </p>
                        <p dir={m.originalLanguage === 'ur' ? 'rtl' : 'ltr'}>{m.originalText}</p>
                      </div>
                      <div className="sm:border-l sm:border-slate-200 dark:sm:border-slate-700 sm:pl-3">
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                          Clinical English
                        </p>
                        <p>{m.englishText}</p>
                      </div>
                    </div>
                  ) : (
                    <p dir={m.originalLanguage === 'ur' ? 'rtl' : 'ltr'}>{m.originalText}</p>
                  )}

                  {/* Strict separation: Verified Facts vs AI Interpretation */}
                  {m.role === 'assistant' && (m.verifiedFacts?.length || m.aiInterpretation) && (
                    <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                      {m.verifiedFacts && m.verifiedFacts.length > 0 && (
                        <div>
                          <p className="font-semibold text-emerald-800 dark:text-emerald-400">
                            Verified Retrieved Evidence
                          </p>
                          <ul className="list-disc pl-4 mt-1 space-y-0.5 text-slate-700 dark:text-slate-300">
                            {m.verifiedFacts.map((vf, i) => (
                              <li key={i}>{vf}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {m.aiInterpretation && (
                        <div>
                          <p className="font-semibold text-amber-800 dark:text-amber-400">
                            AI-Generated Interpretation (Non-Diagnostic)
                          </p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-400">{m.aiInterpretation}</p>
                        </div>
                      )}
                      {m.evidenceLimitations && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          <strong>Limitations:</strong> {m.evidenceLimitations}
                        </p>
                      )}
                    </div>
                  )}

                  {m.followUpQuestions && m.followUpQuestions.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {m.followUpQuestions.map((fq, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => onSendMessage(fq)}
                          className="px-2.5 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:border-teal-600 text-slate-700 dark:text-slate-300 cursor-pointer text-left"
                        >
                          {fq}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {isSending && (
            <div className="text-xs text-slate-500 dark:text-slate-400 py-2">
              Querying PubMed, openFDA, DailyMed and orchestrating specialized agents...
            </div>
          )}
        </div>

        {/* Multimodal Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] space-y-2"
        >
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={handleFileChange}
            />
            <select
              value={docCategory}
              onChange={(e) => setDocCategory(e.target.value as UploadedClinicalDoc['category'])}
              aria-label="Document upload category"
              className="h-8 px-2 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            >
              <option value="lab_report">Lab Report</option>
              <option value="prescription">Prescription</option>
              <option value="discharge_summary">Discharge Summary</option>
              <option value="medical_chart">Medical Chart</option>
              <option value="packaging">Drug Packaging</option>
            </select>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzingDoc}
              className="h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Paperclip className="w-3.5 h-3.5" />
              {isAnalyzingDoc ? 'Analyzing...' : 'Upload'}
            </button>
            <button
              type="button"
              onClick={openCamera}
              className="h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-3.5 h-3.5" />
              Camera
            </button>
            <button
              type="button"
              onClick={toggleDictation}
              className={`h-8 px-2.5 inline-flex items-center gap-1 text-[11px] font-medium border rounded-md cursor-pointer whitespace-nowrap ${
                dictating
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {dictating ? 'Stop' : 'Dictate'}
            </button>
          </div>
          <div className="flex items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder={`Ask a clinical research question in ${activeLangObj.name} or English...`}
              className="flex-1 resize-none px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md focus-visible:outline-2 focus-visible:outline-teal-600"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="h-10 px-4 inline-flex items-center gap-1.5 text-sm font-semibold bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 dark:disabled:bg-slate-700 text-white rounded-md cursor-pointer whitespace-nowrap shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </div>
        </form>
      </section>

      {/* RIGHT COLUMN: Synchronized Contextual Inspector */}
      <aside className="lg:col-span-4 flex flex-col border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg overflow-hidden min-w-0">
        <div className="flex items-center border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0F17] p-1 gap-1 overflow-x-auto">
          {(
            [
              ['evidence', 'Evidence'],
              ['visual3d', '3D View'],
              ['agents', `Agents${pendingActions.filter((a) => a.status === 'pending').length ? ` (${pendingActions.filter((a) => a.status === 'pending').length})` : ''}`],
              ['documents', `Docs (${documents.length})`],
            ] as Array<[InspectorTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onInspectorTabChange(id)}
              className={`flex-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                inspectorTab === id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {inspectorTab === 'evidence' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real citations retrieved live from PubMed E-utilities, openFDA, DailyMed, and Google Search grounding. Zero fabricated references.
              </p>
              {allCitations.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-500 dark:text-slate-400">
                  Evidence citations appear here automatically when you send a clinical or medication query.
                </div>
              ) : (
                allCitations.map((c) => (
                  <article key={c.id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-md space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        {c.source}
                        {c.identifier ? ` · ${c.identifier}` : ''}
                      </span>
                      <span>{c.verified ? 'Verified URL' : 'Unverified'}</span>
                    </div>
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {c.title}
                    </h4>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {c.snippet}
                    </p>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Open primary record <ExternalLink className="w-3 h-3" />
                    </a>
                  </article>
                ))
              )}
            </div>
          )}

          {inspectorTab === 'visual3d' && (
            <div className="space-y-3">
              <ThreeClinicalStage
                modelId={model3DId}
                selectedPartId={part3DId}
                onSelectModel={onSelectModel3D}
                onSelectPart={onSelectPart3D}
                syncNote={sync3DNote}
                darkMode={darkMode}
                compact
                onExpandFull={onOpenFull3D}
              />
              {sync3DNote && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-3">
                  <strong className="text-slate-900 dark:text-slate-100">Synced Explanation:</strong> {sync3DNote}
                </p>
              )}
            </div>
          )}

          {inspectorTab === 'agents' && (
            <div className="space-y-4">
              {/* Human Approval Queue */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Human Approval Queue
                </h3>
                {pendingActions.filter((a) => a.status === 'pending').length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No consequential clinical actions awaiting approval.
                  </p>
                ) : (
                  pendingActions
                    .filter((a) => a.status === 'pending')
                    .map((act) => (
                      <div key={act.id} className="p-3 border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/25 rounded-md space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{act.title}</span>
                          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-400 uppercase">
                            {act.riskLevel} risk
                          </span>
                        </div>
                        <p className="text-slate-600 dark:text-slate-300">{act.rationale}</p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => onResolveAction(act.id, 'approved')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-teal-700 text-white rounded hover:bg-teal-800 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => onResolveAction(act.id, 'dismissed')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Dismiss
                          </button>
                        </div>
                      </div>
                    ))
                )}
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Latest Turn Agent Trace
                </h3>
                {latestAgents.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Run a consultation turn to inspect which of the 8 specialized agents participated.
                  </p>
                ) : (
                  latestAgents.map((ag, i) => (
                    <div key={`${ag.agentId}-${i}`} className="p-2.5 border border-slate-200 dark:border-slate-800 rounded-md text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{ag.agentName}</span>
                        <span className="text-[11px] text-teal-700 dark:text-teal-400">{ag.status.replace('_', ' ')}</span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{ag.action}</p>
                      <p className="text-[11px] text-slate-700 dark:text-slate-300">{ag.outputSummary}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {inspectorTab === 'documents' && (
            <div className="space-y-3">
              {documents.length === 0 ? (
                <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-500 dark:text-slate-400 space-y-2">
                  <FileText className="w-6 h-6 mx-auto text-slate-400" />
                  <p>Upload prescriptions, lab reports, discharge summaries, charts, or capture drug packaging with the camera.</p>
                </div>
              ) : (
                documents.map((doc) => (
                  <article key={doc.id} className="p-3 border border-slate-200 dark:border-slate-800 rounded-md space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">{doc.name}</span>
                      <span className="text-[11px] text-slate-500 shrink-0">{doc.category.replace('_', ' ')}</span>
                    </div>
                    {doc.previewDataUrl && doc.mimeType.startsWith('image/') && (
                      <img
                        src={doc.previewDataUrl}
                        alt={doc.name}
                        className="w-full h-28 object-cover rounded border border-slate-200 dark:border-slate-700"
                      />
                    )}
                    <div>
                      <p className="font-semibold text-emerald-800 dark:text-emerald-400 text-[11px]">
                        Verified Extracted Values
                      </p>
                      <ul className="list-disc pl-4 text-[11px] text-slate-700 dark:text-slate-300 mt-0.5 space-y-0.5">
                        {doc.verifiedExtracted.map((v, i) => (
                          <li key={i}>{v}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="font-semibold text-amber-800 dark:text-amber-400 text-[11px]">
                        AI Interpretation
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">{doc.aiInterpretation}</p>
                    </div>
                    {doc.safetyFlags.length > 0 && (
                      <p className="text-[11px] text-red-700 dark:text-red-400 font-medium">
                        Safety flags: {doc.safetyFlags.join(' · ')}
                      </p>
                    )}
                  </article>
                ))
              )}
            </div>
          )}
        </div>
      </aside>

      {/* Camera Snapshot Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-lg max-w-lg w-full overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold">Live Camera Capture</h3>
              <button type="button" onClick={closeCamera} className="cursor-pointer" aria-label="Close camera">
                <X className="w-4 h-4" />
              </button>
            </div>
            <video ref={videoRef} autoPlay playsInline className="w-full bg-black aspect-video object-cover" />
            <div className="p-3 flex justify-end gap-2">
              <button type="button" onClick={closeCamera} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded-md cursor-pointer">
                Cancel
              </button>
              <button type="button" onClick={captureSnapshot} className="px-3 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-md cursor-pointer">
                Capture & Analyze
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
