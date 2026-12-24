export type LanguageCode =
  | 'en'
  | 'hi'
  | 'te'
  | 'kn'
  | 'ta'
  | 'ml'
  | 'mr'
  | 'bn'
  | 'gu'
  | 'ur';

export interface LanguageOption {
  code: LanguageCode;
  name: string;
  nativeName: string;
  bcp47: string;
  dir: 'ltr' | 'rtl';
}

export type LiteracyLevel = 'plain' | 'intermediate' | 'clinical';
export type ThemeMode = 'light' | 'dark';
export type FontScale = 'base' | 'lg' | 'xl';
export type AppView = 'consult' | 'studio3d' | 'workflows' | 'simulation' | 'systems';
export type InspectorTab = 'evidence' | 'visual3d' | 'agents' | 'documents';

export type Model3DId = 'heart' | 'molecule' | 'lungs';

export type AgentId =
  | 'patient_interaction'
  | 'clinical_intake'
  | 'knowledge_retrieval'
  | 'medication_safety'
  | 'multilingual_comm'
  | 'safety_escalation'
  | 'documentation'
  | 'followup_workflow';

export interface AgentMetadata {
  id: AgentId;
  index: number;
  name: string;
  role: string;
  description: string;
  approvalRequiredFor: string;
}

export interface AgentTraceEntry {
  agentId: AgentId;
  agentName: string;
  action: string;
  outputSummary: string;
  durationMs?: number;
  status: 'completed' | 'escalated' | 'awaiting_approval';
}

export interface EvidenceCitation {
  id: string;
  source: 'PubMed' | 'openFDA' | 'DailyMed' | 'WHO' | 'MedlinePlus' | 'ICMR' | 'CDSCO' | 'NHM' | 'Web Grounding';
  title: string;
  snippet: string;
  url: string;
  identifier?: string;
  year?: string;
  verified: boolean;
}

export interface ExtractedEntities {
  symptoms: string[];
  medications: string[];
  conditions: string[];
  allergies: string[];
  vitals: string[];
  duration?: string;
  redFlags: string[];
}

export interface ProposedAction {
  id: string;
  type: 'escalation' | 'adr_report' | 'fhir_export' | 'webhook_dispatch' | 'appointment';
  title: string;
  rationale: string;
  riskLevel: 'low' | 'medium' | 'high';
  payload: Record<string, unknown>;
  status: 'pending' | 'approved' | 'dismissed';
  createdAt: string;
}

export interface SuggestedVisual {
  modelId: Model3DId;
  partId: string;
  explanation: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  timestamp: string;
  originalText: string;
  originalLanguage: LanguageCode;
  englishText: string;
  translationEngine?: 'BHASHINI Dhruva' | 'Gemini Multilingual Fallback' | 'Direct English';
  intent?: string;
  entities?: ExtractedEntities;
  verifiedFacts?: string[];
  aiInterpretation?: string;
  evidenceLimitations?: string;
  citations?: EvidenceCitation[];
  followUpQuestions?: string[];
  agentsActivated?: AgentTraceEntry[];
  safetyLevel?: 'none' | 'caution' | 'emergency';
  safetyInstructions?: string;
  suggestedVisual?: SuggestedVisual;
  attachmentNames?: string[];
  voiceMode?: boolean;
  error?: boolean;
}

export interface SyntheticPatient {
  id: string;
  alias: string;
  age: number;
  sex: 'Female' | 'Male' | 'Other';
  language: LanguageCode;
  literacy: LiteracyLevel;
  presentingConcern: string;
  conditions: string[];
  medications: Array<{ name: string; dose: string; frequency: string; indication: string }>;
  allergies: string[];
  vitals: {
    bp: string;
    hr: string;
    spo2: string;
    temp: string;
    rr: string;
    egfr?: string;
    hba1c?: string;
  };
  notes: string;
}

export interface UploadedClinicalDoc {
  id: string;
  name: string;
  mimeType: string;
  category: 'prescription' | 'lab_report' | 'discharge_summary' | 'medical_chart' | 'packaging' | 'camera_capture';
  sizeBytes: number;
  uploadedAt: string;
  previewDataUrl?: string;
  verifiedExtracted: string[];
  aiInterpretation: string;
  safetyFlags: string[];
  followUpQuestions: string[];
}

export interface SimulationScenario {
  id: string;
  number: string;
  title: string;
  specialty: string;
  difficulty: 'Foundational' | 'Intermediate' | 'Advanced';
  language: LanguageCode;
  patientPersona: string;
  chiefComplaint: string;
  openingMessage: string;
  learningObjectives: string[];
  hiddenFacts: string[];
  redFlagsToCatch: string[];
  patientProfile: SyntheticPatient;
}

export interface RubricScore {
  dimension:
    | 'Communication Effectiveness'
    | 'Clinical Information Collection'
    | 'Empathy'
    | 'Patient Safety'
    | 'Documentation Completeness'
    | 'Appropriate Escalation';
  score: number;
  feedback: string;
}

export interface SimulationAttempt {
  id: string;
  scenarioId: string;
  scenarioTitle: string;
  completedAt: string;
  turnCount: number;
  overallScore: number;
  rubrics: RubricScore[];
  strengths: string[];
  improvements: string[];
  soapSummary: string;
}

export interface IntegrationStatus {
  gemini: {
    configured: boolean;
    models: {
      reasoning: string;
      liveVoice: string;
      transcribe: string;
      tts: string;
    };
  };
  bhashini: {
    configured: boolean;
    hasApiKey: boolean;
    hasUserId: boolean;
    inferenceUrl: string;
    serviceIds: {
      asr: string;
      nmt: string;
      tts: string;
    };
    activeMode: 'BHASHINI Dhruva' | 'Gemini Multilingual Fallback';
  };
  evidenceApis: {
    pubmed: string;
    openFda: string;
    dailyMed: string;
  };
  n8n: {
    defaultWebhookConfigured: boolean;
  };
}

export interface DiagnosticResult {
  id: string;
  name: string;
  category: 'AI & Voice' | 'Multilingual' | 'Evidence Grounding' | 'Clinical Safety' | 'UI & Accessibility';
  status: 'pass' | 'warn' | 'fail';
  latencyMs: number;
  details: string;
  timestamp: string;
}
