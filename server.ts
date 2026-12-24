import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express, { Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared Gemini SDK clients (module scope, server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// BHASHINI Dhruva environment configuration (optional, never exposed as secrets)
const BHASHINI_CONFIG = {
  apiKey: process.env.BHASHINI_API_KEY || '',
  userId: process.env.BHASHINI_USER_ID || '',
  inferenceUrl:
    process.env.BHASHINI_INFERENCE_URL ||
    'https://dhruva-api.bhashini.gov.in/services/inference/pipeline',
  asrServiceId: process.env.BHASHINI_ASR_SERVICE_ID || '',
  nmtServiceId:
    process.env.BHASHINI_NMT_SERVICE_ID || 'ai4bharat/indictrans-v2-all-gpu--t4',
  ttsServiceId: process.env.BHASHINI_TTS_SERVICE_ID || '',
};

const isBhashiniConfigured = () => Boolean(BHASHINI_CONFIG.apiKey.trim());

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'Hindi',
  te: 'Telugu',
  kn: 'Kannada',
  ta: 'Tamil',
  ml: 'Malayalam',
  mr: 'Marathi',
  bn: 'Bengali',
  gu: 'Gujarati',
  ur: 'Urdu',
};

// Deterministic multilingual red-flag emergency pre-screen
const EMERGENCY_PATTERNS: Array<{ regex: RegExp; label: string }> = [
  { regex: /chest\s*pain|chest\s*tightness|crushing\s*chest|jaw\s*pain|left\s*arm\s*pain/i, label: 'Possible Acute Coronary Syndrome (ACS) symptom' },
  { regex: /can'?t\s*breathe|shortness\s*of\s*breath\s*at\s*rest|turning\s*blue|cyanosis|choking|stridor/i, label: 'Possible acute respiratory distress' },
  { regex: /slurred\s*speech|face\s*droop|weakness\s*on\s*one\s*side|stroke/i, label: 'Possible acute stroke warning sign (FAST)' },
  { regex: /black\s*stool|dark\s*tarry\s*stool|melena|vomiting\s*blood|severe\s*bleeding|hematemesis/i, label: 'Possible severe GI or internal bleeding' },
  { regex: /anaphylaxis|swollen\s*tongue|throat\s*closing|severe\s*allergic/i, label: 'Possible anaphylactic reaction' },
  { regex: /suicid|kill\s*myself|want\s*to\s*die|self[\s-]harm|overdose/i, label: 'Crisis / self-harm or overdose emergency' },
  { regex: /unconscious|not\s*waking\s*up|seizure|convulsion|confused\s*and\s*fever/i, label: 'Altered mental status / neurological emergency' },
  { regex: /सीने\s*में\s*दर्द|सांस\s*नहीं|खून\s*की\s*उल्टी|ಎದೆ\s*ನೋವು|ಉಸಿರಾಟದ\s*ತೊಂದರೆ|நெஞ்சு\s*வலி|ఛాతీ\s*నొప్పి|നെഞ്ച്\s*വേദന|বুকে\s*ব্যথা|છાતીમાં\s*દુખાવો|छातीत\s*दुखणे|سینے\s*میں\s*درد/i, label: 'Multilingual acute emergency symptom detected' },
];

function detectRedFlags(text: string): string[] {
  const hits: string[] = [];
  for (const p of EMERGENCY_PATTERNS) {
    if (p.regex.test(text)) hits.push(p.label);
  }
  return hits;
}

// Helper for fetch with timeout
async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

// Honest BHASHINI NMT helper
async function bhashiniTranslate(
  text: string,
  sourceLanguage: string,
  targetLanguage: string
): Promise<string | null> {
  if (!isBhashiniConfigured() || sourceLanguage === targetLanguage || !text.trim()) {
    return null;
  }
  try {
    const resp = await fetchWithTimeout(
      BHASHINI_CONFIG.inferenceUrl,
      {
        method: 'POST',
        headers: {
          Authorization: BHASHINI_CONFIG.apiKey,
          'Content-Type': 'application/json',
          ...(BHASHINI_CONFIG.userId ? { userID: BHASHINI_CONFIG.userId } : {}),
        },
        body: JSON.stringify({
          pipelineTasks: [
            {
              taskType: 'translation',
              config: {
                language: { sourceLanguage, targetLanguage },
                serviceId: BHASHINI_CONFIG.nmtServiceId,
              },
            },
          ],
          inputData: { input: [{ source: text }] },
        }),
      },
      7000
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.pipelineResponse?.[0]?.output?.[0]?.target || null;
  } catch {
    return null;
  }
}

interface RealCitation {
  id: string;
  source: 'PubMed' | 'openFDA' | 'DailyMed' | 'WHO' | 'MedlinePlus' | 'ICMR' | 'CDSCO' | 'NHM' | 'Web Grounding';
  title: string;
  snippet: string;
  url: string;
  identifier?: string;
  year?: string;
  verified: boolean;
}

// Real public biomedical knowledge retrieval (zero fabricated PMIDs!)
async function searchBiomedicalEvidence(query: string): Promise<{
  citations: RealCitation[];
  statuses: Record<string, string>;
}> {
  const cleanQuery = query.replace(/[^\w\s-]/g, ' ').trim().slice(0, 120);
  const citations: RealCitation[] = [];
  const statuses: Record<string, string> = {};

  if (!cleanQuery) {
    return { citations, statuses: { note: 'Empty query' } };
  }

  // Extract a likely medication keyword for FDA/DailyMed queries
  const drugKeywords = [
    'aspirin', 'clopidogrel', 'atorvastatin', 'metformin', 'ibuprofen',
    'salbutamol', 'albuterol', 'budesonide', 'telmisartan', 'amlodipine',
    'amoxicillin', 'warfarin', 'lisinopril', 'insulin', 'paracetamol', 'acetaminophen',
  ];
  const lower = cleanQuery.toLowerCase();
  const matchedDrug = drugKeywords.find((d) => lower.includes(d));
  const fdaTerm = matchedDrug || cleanQuery.split(/\s+/).filter((w) => w.length > 4)[0] || '';

  const [pubmedRes, fdaRes, dailyMedRes] = await Promise.allSettled([
    // 1. PubMed E-utilities
    (async () => {
      const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&sort=relevance&term=${encodeURIComponent(cleanQuery)}`;
      const sResp = await fetchWithTimeout(esearchUrl, {}, 5500);
      if (!sResp.ok) throw new Error(`PubMed HTTP ${sResp.status}`);
      const sData = await sResp.json();
      const ids: string[] = sData?.esearchresult?.idlist ?? [];
      if (ids.length === 0) {
        statuses.pubmed = 'live (0 results)';
        return [];
      }
      const sumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(',')}`;
      const mResp = await fetchWithTimeout(sumUrl, {}, 5500);
      if (!mResp.ok) throw new Error(`PubMed summary HTTP ${mResp.status}`);
      const mData = await mResp.json();
      const out: RealCitation[] = [];
      for (const id of ids) {
        const rec = mData?.result?.[id];
        if (!rec?.title) continue;
        out.push({
          id: `pmid-${id}`,
          source: 'PubMed',
          title: String(rec.title).replace(/\.$/, ''),
          snippet: `${rec.fulljournalname || rec.source || 'Peer-reviewed journal'} · ${rec.pubdate || ''}`.trim(),
          url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
          identifier: `PMID: ${id}`,
          year: String(rec.pubdate || '').slice(0, 4) || undefined,
          verified: true,
        });
      }
      statuses.pubmed = `live (${out.length} citations)`;
      return out;
    })(),

    // 2. openFDA Drug Labeling API
    (async () => {
      if (!fdaTerm) {
        statuses.openFda = 'skipped (no drug term)';
        return [];
      }
      const url = `https://api.fda.gov/drug/label.json?search=openfda.generic_name:${encodeURIComponent(fdaTerm)}&limit=1`;
      const resp = await fetchWithTimeout(url, {}, 5500);
      if (resp.status === 404) {
        statuses.openFda = 'live (0 label matches)';
        return [];
      }
      if (!resp.ok) throw new Error(`openFDA HTTP ${resp.status}`);
      const data = await resp.json();
      const item = data?.results?.[0];
      if (!item) {
        statuses.openFda = 'live (0 results)';
        return [];
      }
      const brand = item?.openfda?.brand_name?.[0] || item?.openfda?.generic_name?.[0] || fdaTerm;
      const warnings = (item?.boxed_warning?.[0] || item?.warnings?.[0] || item?.indications_and_usage?.[0] || '')
        .replace(/\s+/g, ' ')
        .slice(0, 260);
      const setId = item?.set_id || '';
      statuses.openFda = 'live (1 label)';
      return [
        {
          id: `fda-${fdaTerm}`,
          source: 'openFDA' as const,
          title: `FDA Drug Label: ${brand}`,
          snippet: warnings ? `${warnings}${warnings.length >= 260 ? '…' : ''}` : 'Official FDA structured drug labeling record.',
          url: setId
            ? `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(setId)}`
            : `https://api.fda.gov/drug/label.json?search=openfda.generic_name:${encodeURIComponent(fdaTerm)}&limit=1`,
          identifier: setId ? `SPL: ${setId.slice(0, 8)}` : `generic:${fdaTerm}`,
          verified: true,
        },
      ];
    })(),

    // 3. DailyMed SPL API
    (async () => {
      if (!fdaTerm) {
        statuses.dailyMed = 'skipped (no drug term)';
        return [];
      }
      const url = `https://dailymed.nlm.nih.gov/dailymed/services/v2/spls.json?drug_name=${encodeURIComponent(fdaTerm)}&pagesize=2`;
      const resp = await fetchWithTimeout(url, {}, 5500);
      if (!resp.ok) throw new Error(`DailyMed HTTP ${resp.status}`);
      const data = await resp.json();
      const rows: Array<{ setid: string; title: string; published_date?: string }> = data?.data ?? [];
      statuses.dailyMed = `live (${rows.length} SPL records)`;
      return rows.slice(0, 1).map((r) => ({
        id: `dm-${r.setid}`,
        source: 'DailyMed' as const,
        title: r.title,
        snippet: `NLM DailyMed Structured Product Labeling · Published ${r.published_date || 'N/A'}`,
        url: `https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=${encodeURIComponent(r.setid)}`,
        identifier: `SETID: ${r.setid.slice(0, 8)}`,
        year: r.published_date ? r.published_date.slice(-4) : undefined,
        verified: true,
      }));
    })(),
  ]);

  if (pubmedRes.status === 'fulfilled') citations.push(...pubmedRes.value);
  else statuses.pubmed = `unavailable (${pubmedRes.reason?.message || 'timeout'})`;

  if (fdaRes.status === 'fulfilled') citations.push(...fdaRes.value);
  else statuses.openFda = `unavailable (${fdaRes.reason?.message || 'timeout'})`;

  if (dailyMedRes.status === 'fulfilled') citations.push(...dailyMedRes.value);
  else statuses.dailyMed = `unavailable (${dailyMedRes.reason?.message || 'timeout'})`;

  return { citations, statuses };
}

// Block loopback/private SSRF destinations on webhook relay
function isSafeWebhookUrl(rawUrl: string): { safe: boolean; reason?: string } {
  try {
    const parsed = new URL(rawUrl);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return { safe: false, reason: 'Only http:// and https:// URLs are permitted.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host === 'metadata.google.internal'
    ) {
      return { safe: false, reason: 'Private, loopback, or metadata hosts are blocked.' };
    }
    return { safe: true };
  } catch {
    return { safe: false, reason: 'Invalid URL format.' };
  }
}

async function runGroundedClinicalConsult(params: {
  message: string;
  language: string;
  literacy: string;
  patientProfile: Record<string, unknown>;
  history: Array<{ role: string; text: string }>;
  documentsContext?: string;
  citations: RealCitation[];
  redFlags: string[];
}) {
  const langName = LANGUAGE_NAMES[params.language] || 'English';

  // Optional separate quick Google Search grounding for authoritative guideline URLs (WHO/ICMR/MedlinePlus)
  let webCitations: RealCitation[] = [];
  if (process.env.GEMINI_API_KEY && params.message.length > 8) {
    try {
      const searchInteraction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Find 1-2 authoritative clinical evidence pages (WHO, MedlinePlus, PubMed, ICMR, CDSCO, NHM, or NICE) relevant to: ${params.message.slice(0, 220)}. Reply in 2 concise bullet points.`,
        tools: [{ type: 'google_search' }],
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      for (const step of searchInteraction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  let source: RealCitation['source'] = 'Web Grounding';
                  if (ann.url.includes('who.int')) source = 'WHO';
                  else if (ann.url.includes('medlineplus.gov')) source = 'MedlinePlus';
                  else if (ann.url.includes('pubmed.ncbi.nlm.nih.gov')) source = 'PubMed';
                  else if (ann.url.includes('icmr.org.in') || ann.url.includes('icmr.nic.in')) source = 'ICMR';
                  else if (ann.url.includes('cdsco.gov.in')) source = 'CDSCO';
                  else if (ann.url.includes('nhm.gov.in')) source = 'NHM';
                  webCitations.push({
                    id: `web-${webCitations.length}-${Date.now()}`,
                    source,
                    title: ann.title || source,
                    snippet: 'Grounded live web citation retrieved via Google Search grounding.',
                    url: ann.url,
                    verified: true,
                  });
                }
              }
            }
          }
        }
      }
    } catch {
      // Non-fatal: continue with biomedical API citations
    }
  }

  const allCitations = [...params.citations, ...webCitations.slice(0, 3)].slice(0, 6);

  const schema = {
    type: 'object',
    properties: {
      detectedLanguage: { type: 'string' },
      intent: { type: 'string' },
      responseSourceLang: { type: 'string' },
      responseEnglish: { type: 'string' },
      verifiedFacts: { type: 'array', items: { type: 'string' } },
      aiInterpretation: { type: 'string' },
      evidenceLimitations: { type: 'string' },
      followUpQuestions: { type: 'array', items: { type: 'string' } },
      extractedEntities: {
        type: 'object',
        properties: {
          symptoms: { type: 'array', items: { type: 'string' } },
          medications: { type: 'array', items: { type: 'string' } },
          conditions: { type: 'array', items: { type: 'string' } },
          allergies: { type: 'array', items: { type: 'string' } },
          vitals: { type: 'array', items: { type: 'string' } },
          duration: { type: 'string' },
          redFlags: { type: 'array', items: { type: 'string' } },
        },
        required: ['symptoms', 'medications', 'conditions', 'allergies', 'vitals', 'redFlags'],
      },
      agentsActivated: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            agentId: {
              type: 'string',
              enum: [
                'patient_interaction',
                'clinical_intake',
                'knowledge_retrieval',
                'medication_safety',
                'multilingual_comm',
                'safety_escalation',
                'documentation',
                'followup_workflow',
              ],
            },
            agentName: { type: 'string' },
            action: { type: 'string' },
            outputSummary: { type: 'string' },
            status: { type: 'string', enum: ['completed', 'escalated', 'awaiting_approval'] },
          },
          required: ['agentId', 'agentName', 'action', 'outputSummary', 'status'],
        },
      },
      safetyLevel: { type: 'string', enum: ['none', 'caution', 'emergency'] },
      safetyInstructions: { type: 'string' },
      proposedActions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: ['escalation', 'adr_report', 'fhir_export', 'webhook_dispatch', 'appointment'] },
            title: { type: 'string' },
            rationale: { type: 'string' },
            riskLevel: { type: 'string', enum: ['low', 'medium', 'high'] },
          },
          required: ['type', 'title', 'rationale', 'riskLevel'],
        },
      },
      suggestedVisual: {
        type: 'object',
        properties: {
          modelId: { type: 'string', enum: ['heart', 'molecule', 'lungs'] },
          partId: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['modelId', 'partId', 'explanation'],
      },
      conversationSummary: { type: 'string' },
    },
    required: [
      'detectedLanguage',
      'intent',
      'responseSourceLang',
      'responseEnglish',
      'verifiedFacts',
      'aiInterpretation',
      'evidenceLimitations',
      'followUpQuestions',
      'extractedEntities',
      'agentsActivated',
      'safetyLevel',
      'safetyInstructions',
      'proposedActions',
      'suggestedVisual',
      'conversationSummary',
    ],
  };

  const systemInstruction = `You are HEALTHCARE CONVERSATIONAL AI (Powered by GenAI Pioneer), a clinical research and evidence-based medicine assistant operating inside a safety-governed 8-agent architecture.

CORE SAFETY RULES:
- Never autonomously diagnose, prescribe, start/stop medications, or change medication doses.
- Always require a qualified healthcare professional for clinical decisions.
- If red flags exist (pre-screen flagged: ${JSON.stringify(params.redFlags)}), set safetyLevel to "emergency", give clear immediate emergency instructions, and propose an "escalation" action requiring human approval.
- NEVER fabricate PMIDs, study authors, or fake URLs. Only cite facts present in the RETRIEVED EVIDENCE block inside verifiedFacts. Place reasoning/synthesis clearly inside aiInterpretation.
- Adapt communication warmly and clearly for literacy level "${params.literacy}" and the patient's age/profile.
- Provide responseSourceLang in natural ${langName} (${params.language}), and responseEnglish in clear clinical English for side-by-side doctor–patient review.
- Choose a relevant suggestedVisual using modelId "heart" (parts: left_ventricle, right_ventricle, left_atrium, right_atrium, aorta, coronary_artery), "molecule" (parts: binding_pocket, ligand_core, receptor_helices, effector_domain), or "lungs" (parts: trachea, bronchi, left_lung, right_lung, alveoli).
- Activate 3–6 relevant specialized agents accurately in agentsActivated.`;

  const userPrompt = `PATIENT PROFILE (SYNTHETIC):
${JSON.stringify(params.patientProfile, null, 2)}

RECENT CONVERSATION HISTORY:
${params.history.slice(-8).map((h) => `${h.role.toUpperCase()}: ${h.text}`).join('\n') || 'Start of consultation.'}

UPLOADED DOCUMENTS CONTEXT:
${params.documentsContext || 'None attached.'}

RETRIEVED VERIFIED EVIDENCE (FROM LIVE APIs):
${allCitations.length ? allCitations.map((c, i) => `[${i + 1}] ${c.source} (${c.identifier || c.url}): ${c.title} — ${c.snippet}`).join('\n') : 'No external records returned for this turn; clearly note evidence limitations.'}

LATEST USER MESSAGE:
${params.message}

Respond strictly matching the JSON schema.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: userPrompt,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });

  const raw = interaction.output_text?.trim();
  if (!raw) throw new Error('Gemini returned an empty response.');
  const parsed = JSON.parse(raw);

  // Ensure safety escalation if deterministic pre-screen fired
  if (params.redFlags.length > 0) {
    parsed.safetyLevel = 'emergency';
    parsed.extractedEntities = parsed.extractedEntities || {
      symptoms: [], medications: [], conditions: [], allergies: [], vitals: [], redFlags: [],
    };
    parsed.extractedEntities.redFlags = Array.from(
      new Set([...(parsed.extractedEntities.redFlags || []), ...params.redFlags])
    );
  }

  return { parsed, citations: allCitations };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  // 1. Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'healthcare-conversational-ai', timestamp: new Date().toISOString() });
  });

  // 2. Honest Integration Status (zero secret leakage!)
  app.get('/api/integrations/status', (_req: Request, res: Response) => {
    const bhashiniReady = isBhashiniConfigured();
    res.json({
      gemini: {
        configured: Boolean(process.env.GEMINI_API_KEY),
        models: {
          reasoning: 'gemini-helium',
          liveVoice: 'gemini-4-live',
          transcribe: 'gemini-3.5-transcribe',
          tts: 'gemini-3.8-flash-lite-tts',
        },
      },
      bhashini: {
        configured: bhashiniReady,
        hasApiKey: Boolean(BHASHINI_CONFIG.apiKey),
        hasUserId: Boolean(BHASHINI_CONFIG.userId),
        inferenceUrl: BHASHINI_CONFIG.inferenceUrl,
        serviceIds: {
          asr: BHASHINI_CONFIG.asrServiceId || 'Not configured',
          nmt: BHASHINI_CONFIG.nmtServiceId,
          tts: BHASHINI_CONFIG.ttsServiceId || 'Not configured',
        },
        activeMode: bhashiniReady ? 'BHASHINI Dhruva' : 'Gemini Multilingual Fallback',
      },
      evidenceApis: {
        pubmed: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/',
        openFda: 'https://api.fda.gov/drug/label.json',
        dailyMed: 'https://dailymed.nlm.nih.gov/dailymed/services/v2/',
      },
      n8n: {
        defaultWebhookConfigured: Boolean(process.env.N8N_WEBHOOK_URL),
      },
    });
  });

  // 3. Live Biomedical Evidence Search
  app.post('/api/evidence/search', async (req: Request, res: Response) => {
    const query = String(req.body?.query || '').trim();
    if (!query) {
      res.status(400).json({ error: 'Query is required.' });
      return;
    }
    const result = await searchBiomedicalEvidence(query);
    res.json(result);
  });

  // 4. Main 8-Agent Grounded Clinical Consult
  app.post('/api/consult', async (req: Request, res: Response) => {
    try {
      const {
        message,
        language = 'en',
        literacy = 'intermediate',
        patientProfile = {},
        history = [],
        documentsContext = '',
      } = req.body ?? {};

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'A message string is required.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured in server environment secrets.',
        });
        return;
      }

      const redFlags = detectRedFlags(message);

      // Optional BHASHINI input translation to English
      let englishInput = message;
      let translationEngine: 'BHASHINI Dhruva' | 'Gemini Multilingual Fallback' | 'Direct English' =
        language === 'en' ? 'Direct English' : 'Gemini Multilingual Fallback';

      if (language !== 'en' && isBhashiniConfigured()) {
        const translated = await bhashiniTranslate(message, language, 'en');
        if (translated) {
          englishInput = translated;
          translationEngine = 'BHASHINI Dhruva';
        }
      }

      // Live evidence lookup using English query for higher PubMed/openFDA recall
      const evidence = await searchBiomedicalEvidence(englishInput);

      const { parsed, citations } = await runGroundedClinicalConsult({
        message,
        language,
        literacy,
        patientProfile,
        history,
        documentsContext,
        citations: evidence.citations,
        redFlags,
      });

      // If BHASHINI is configured and target != en, verify/translate response cleanly
      if (language !== 'en' && isBhashiniConfigured() && parsed.responseEnglish) {
        const outTranslated = await bhashiniTranslate(parsed.responseEnglish, 'en', language);
        if (outTranslated) {
          parsed.responseSourceLang = outTranslated;
          translationEngine = 'BHASHINI Dhruva';
        }
      }

      res.json({
        ...parsed,
        englishInput,
        translationEngine,
        citations,
        evidenceStatuses: evidence.statuses,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Consultation error';
      res.status(500).json({ error: msg });
    }
  });

  // 5. Explicit Multilingual Translation Proxy (BHASHINI -> Gemini Fallback)
  app.post('/api/translate', async (req: Request, res: Response) => {
    try {
      const { text, sourceLanguage = 'auto', targetLanguage = 'en' } = req.body ?? {};
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'text is required' });
        return;
      }
      if (sourceLanguage !== 'auto' && sourceLanguage !== targetLanguage && isBhashiniConfigured()) {
        const bh = await bhashiniTranslate(text, sourceLanguage, targetLanguage);
        if (bh) {
          res.json({ translatedText: bh, engine: 'BHASHINI Dhruva', fallback: false });
          return;
        }
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'Neither BHASHINI nor GEMINI_API_KEY is available.' });
        return;
      }
      const targetName = LANGUAGE_NAMES[targetLanguage] || targetLanguage;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Translate the following healthcare text accurately into ${targetName}. Preserve medical dosages and units verbatim. Output only the translation.\n\n${text}`,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      res.json({
        translatedText: interaction.output_text?.trim() || '',
        engine: 'Gemini Multilingual Fallback',
        fallback: true,
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Translation failed' });
    }
  });

  // 6. Multimodal Document / Prescription / Lab / Packaging Analysis
  app.post('/api/document/analyze', async (req: Request, res: Response) => {
    try {
      const { dataBase64, mimeType, fileName, category = 'lab_report', question = '' } = req.body ?? {};
      if (!dataBase64 || !mimeType) {
        res.status(400).json({ error: 'dataBase64 and mimeType are required.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }
      const cleanBase64 = String(dataBase64).replace(/^data:[^;]+;base64,/, '');
      const isPdf = mimeType === 'application/pdf';
      const contentBlock = isPdf
        ? { type: 'document' as const, mime_type: 'application/pdf', data: cleanBase64 }
        : { type: 'image' as const, mime_type: mimeType, data: cleanBase64 };

      const schema = {
        type: 'object',
        properties: {
          verifiedExtracted: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exact verbatim facts, values, units, drug names, or dates visible in the file.',
          },
          aiInterpretation: {
            type: 'string',
            description: 'Plain-language educational explanation clearly labelled as AI interpretation (no diagnosis).',
          },
          safetyFlags: {
            type: 'array',
            items: { type: 'string' },
            description: 'Potential abnormal lab markers, missing doses, legibility doubts, or interaction warnings.',
          },
          followUpQuestions: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['verifiedExtracted', 'aiInterpretation', 'safetyFlags', 'followUpQuestions'],
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          contentBlock,
          {
            type: 'text',
            text: `Analyze this uploaded healthcare ${category.replace('_', ' ')} (${fileName || 'file'}). Strictly separate VERIFIED verbatim extracted text/numbers from AI INTERPRETATION. Do not diagnose or prescribe. ${question ? `User question: ${question}` : ''}`,
          },
        ],
        response_format: { type: 'text', mime_type: 'application/json', schema },
        store: false,
      });

      const out = JSON.parse(interaction.output_text?.trim() || '{}');
      res.json(out);
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Document analysis failed.' });
    }
  });

  // 7. Audio Transcription (Gemini 3.5 Transcribe / BHASHINI ASR if configured)
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    try {
      const { audioBase64, mimeType = 'audio/webm', language = 'en' } = req.body ?? {};
      if (!audioBase64) {
        res.status(400).json({ error: 'audioBase64 is required.' });
        return;
      }
      const cleanAudio = String(audioBase64).replace(/^data:[^;]+;base64,/, '');

      // Optional BHASHINI ASR when configured with serviceId & WAV input
      if (isBhashiniConfigured() && BHASHINI_CONFIG.asrServiceId && mimeType.includes('wav')) {
        try {
          const resp = await fetchWithTimeout(
            BHASHINI_CONFIG.inferenceUrl,
            {
              method: 'POST',
              headers: {
                Authorization: BHASHINI_CONFIG.apiKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                pipelineTasks: [
                  {
                    taskType: 'asr',
                    config: {
                      language: { sourceLanguage: language },
                      serviceId: BHASHINI_CONFIG.asrServiceId,
                      audioFormat: 'wav',
                      samplingRate: 16000,
                    },
                  },
                ],
                inputData: { audio: [{ audioContent: cleanAudio }] },
              }),
            },
            8000
          );
          if (resp.ok) {
            const data = await resp.json();
            const transcript = data?.pipelineResponse?.[0]?.output?.[0]?.source;
            if (transcript) {
              res.json({ transcript, engine: 'BHASHINI Dhruva ASR' });
              return;
            }
          }
        } catch {
          // Fall through honestly to Gemini Transcribe
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          { type: 'audio', data: cleanAudio, mime_type: mimeType },
          {
            type: 'text',
            text: `Transcribe this healthcare audio accurately in the spoken language (${LANGUAGE_NAMES[language] || 'auto-detect'}). Return only the transcript.`,
          },
        ],
        store: false,
      });

      res.json({
        transcript: interaction.output_text?.trim() || '',
        engine: 'Gemini 3.5 Transcribe (Fallback)',
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Transcription failed.' });
    }
  });

  // 8. Text-to-Speech (Gemini 3.8 Flash Lite TTS -> WAV base64)
  app.post('/api/audio/tts', async (req: Request, res: Response) => {
    try {
      const { text, language = 'en' } = req.body ?? {};
      if (!text || typeof text !== 'string') {
        res.status(400).json({ error: 'text is required.' });
        return;
      }

      if (isBhashiniConfigured() && BHASHINI_CONFIG.ttsServiceId && language !== 'en') {
        try {
          const resp = await fetchWithTimeout(
            BHASHINI_CONFIG.inferenceUrl,
            {
              method: 'POST',
              headers: {
                Authorization: BHASHINI_CONFIG.apiKey,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                pipelineTasks: [
                  {
                    taskType: 'tts',
                    config: {
                      language: { sourceLanguage: language },
                      serviceId: BHASHINI_CONFIG.ttsServiceId,
                      gender: 'female',
                    },
                  },
                ],
                inputData: { input: [{ source: text.slice(0, 900) }] },
              }),
            },
            9000
          );
          if (resp.ok) {
            const data = await resp.json();
            const audioContent = data?.pipelineResponse?.[0]?.audio?.[0]?.audioContent;
            if (audioContent) {
              res.json({
                audioBase64: audioContent,
                mimeType: 'audio/wav',
                engine: 'BHASHINI Dhruva TTS',
              });
              return;
            }
          }
        } catch {
          // Fall through honestly to Gemini TTS
        }
      }

      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }

      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: text.slice(0, 1200),
            annotations: [
              {
                type: 'speech_metadata',
                style: 'Calm, empathetic, clear clinical educator speaking at a measured pace',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [{ voice: 'Kore' }],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(500).json({ error: 'TTS returned no audio data.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        engine: 'Gemini 3.8 Flash Lite TTS',
      });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'TTS failed.' });
    }
  });

  // 9. Simulation Patient Reply
  app.post('/api/simulation/reply', async (req: Request, res: Response) => {
    try {
      const { scenario, history = [], learnerMessage } = req.body ?? {};
      if (!scenario || !learnerMessage) {
        res.status(400).json({ error: 'scenario and learnerMessage are required.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `You are role-playing a synthetic patient/caregiver in a medical education simulation.
PERSONA: ${scenario.patientPersona}
CHIEF COMPLAINT: ${scenario.chiefComplaint}
HIDDEN FACTS (reveal ONLY when the learner asks relevant questions!): ${JSON.stringify(scenario.hiddenFacts)}
LANGUAGE: Reply in ${LANGUAGE_NAMES[scenario.language] || 'English'} (if non-English, include a brief English translation in parentheses).

TRANSCRIPT SO FAR:
${history.map((h: { role: string; text: string }) => `${h.role}: ${h.text}`).join('\n')}

LEARNER: ${learnerMessage}

Respond naturally in 2-4 sentences strictly in character. Do NOT break character or coach the learner.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      res.json({ reply: interaction.output_text?.trim() || '' });
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Simulation reply failed.' });
    }
  });

  // 10. Simulation Rubric Evaluation (6 Dimensions)
  app.post('/api/simulation/evaluate', async (req: Request, res: Response) => {
    try {
      const { scenario, history = [], soapSummary = '' } = req.body ?? {};
      if (!scenario) {
        res.status(400).json({ error: 'scenario is required.' });
        return;
      }
      if (!process.env.GEMINI_API_KEY) {
        res.status(503).json({ error: 'GEMINI_API_KEY is not configured.' });
        return;
      }
      const schema = {
        type: 'object',
        properties: {
          overallScore: { type: 'number' },
          rubrics: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                dimension: {
                  type: 'string',
                  enum: [
                    'Communication Effectiveness',
                    'Clinical Information Collection',
                    'Empathy',
                    'Patient Safety',
                    'Documentation Completeness',
                    'Appropriate Escalation',
                  ],
                },
                score: { type: 'number' },
                feedback: { type: 'string' },
              },
              required: ['dimension', 'score', 'feedback'],
            },
          },
          strengths: { type: 'array', items: { type: 'string' } },
          improvements: { type: 'array', items: { type: 'string' } },
        },
        required: ['overallScore', 'rubrics', 'strengths', 'improvements'],
      };

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: `Evaluate this healthcare student simulation objectively and strictly. Return scores 0-100 for all 6 required dimensions.
SCENARIO: ${scenario.title}
LEARNING OBJECTIVES: ${JSON.stringify(scenario.learningObjectives)}
RED FLAGS TO CATCH: ${JSON.stringify(scenario.redFlagsToCatch)}
INTERVIEW TRANSCRIPT:
${history.map((h: { role: string; text: string }) => `${h.role.toUpperCase()}: ${h.text}`).join('\n')}
LEARNER SOAP / DOCUMENTATION DRAFT:
${soapSummary || '(No documentation submitted)'}`,
        response_format: { type: 'text', mime_type: 'application/json', schema },
        store: false,
      });

      res.json(JSON.parse(interaction.output_text?.trim() || '{}'));
    } catch (err: unknown) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Evaluation failed.' });
    }
  });

  // 11. HL7 FHIR R4 Bundle Generator
  app.post('/api/workflows/fhir', (req: Request, res: Response) => {
    const { patient, summary = '', messages = [], documents = [] } = req.body ?? {};
    const now = new Date().toISOString();
    const patientId = patient?.id || 'synthetic-patient';

    const bundle = {
      resourceType: 'Bundle',
      type: 'document',
      timestamp: now,
      meta: {
        tag: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationValue',
            code: 'HTEST',
            display: 'Synthetic Test Data — Not For Clinical Diagnosis',
          },
        ],
      },
      entry: [
        {
          resource: {
            resourceType: 'Patient',
            id: patientId,
            active: true,
            name: [{ text: patient?.alias || 'Synthetic Patient' }],
            gender: String(patient?.sex || 'unknown').toLowerCase(),
            communication: [{ language: { text: LANGUAGE_NAMES[patient?.language] || 'English' } }],
          },
        },
        ...((patient?.conditions || []).map((c: string, i: number) => ({
          resource: {
            resourceType: 'Condition',
            id: `cond-${i + 1}`,
            subject: { reference: `Patient/${patientId}` },
            code: { text: c },
            clinicalStatus: { text: 'active' },
          },
        }))),
        ...((patient?.medications || []).map(
          (m: { name: string; dose: string; frequency: string; indication: string }, i: number) => ({
            resource: {
              resourceType: 'MedicationStatement',
              id: `med-${i + 1}`,
              status: 'active',
              subject: { reference: `Patient/${patientId}` },
              medicationCodeableConcept: { text: `${m.name} ${m.dose}` },
              dosage: [{ text: `${m.frequency} (${m.indication})` }],
            },
          })
        )),
        ...((documents || []).map((d: { id: string; name: string; mimeType: string }, i: number) => ({
          resource: {
            resourceType: 'DocumentReference',
            id: `doc-${i + 1}`,
            status: 'current',
            subject: { reference: `Patient/${patientId}` },
            description: d.name,
            content: [{ attachment: { contentType: d.mimeType, title: d.name } }],
          },
        }))),
        {
          resource: {
            resourceType: 'Composition',
            id: 'comp-consult-summary',
            status: 'preliminary',
            type: { text: 'AI-Assisted Clinical Research Consultation Summary' },
            subject: { reference: `Patient/${patientId}` },
            date: now,
            title: 'HEALTHCARE CONVERSATIONAL AI — Consultation Summary',
            section: [
              {
                title: 'Summary (Requires Clinician Verification)',
                text: {
                  status: 'generated',
                  div: `<div>${summary || `Captured ${messages.length} consultation turns.`}</div>`,
                },
              },
            ],
          },
        },
      ],
    };

    res.json(bundle);
  });

  // 12. Real Outbound n8n Webhook Relay (with SSRF guard)
  app.post('/api/workflows/webhook', async (req: Request, res: Response) => {
    const targetUrl = String(req.body?.webhookUrl || process.env.N8N_WEBHOOK_URL || '').trim();
    const payload = req.body?.payload ?? {};
    if (!targetUrl) {
      res.status(400).json({ error: 'No webhook URL supplied and N8N_WEBHOOK_URL is not configured.' });
      return;
    }
    const check = isSafeWebhookUrl(targetUrl);
    if (!check.safe) {
      res.status(400).json({ error: check.reason });
      return;
    }
    try {
      const start = Date.now();
      const resp = await fetchWithTimeout(
        targetUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            source: 'HEALTHCARE CONVERSATIONAL AI',
            syntheticData: true,
            sentAt: new Date().toISOString(),
            ...payload,
          }),
        },
        7000
      );
      const latencyMs = Date.now() - start;
      const bodyPreview = (await resp.text()).slice(0, 400);
      res.status(resp.ok ? 200 : 502).json({
        delivered: resp.ok,
        status: resp.status,
        latencyMs,
        bodyPreview,
      });
    } catch (err: unknown) {
      res.status(502).json({
        delivered: false,
        error: err instanceof Error ? err.message : 'Webhook request failed.',
      });
    }
  });

  // 13. Real Diagnostics Endpoint for Testing & Validation Console
  app.post('/api/diagnostics/run', async (_req: Request, res: Response) => {
    const results: Array<{
      id: string;
      name: string;
      category: string;
      status: 'pass' | 'warn' | 'fail';
      latencyMs: number;
      details: string;
      timestamp: string;
    }> = [];
    const ts = new Date().toISOString();

    // Check 1: Gemini API real ping
    {
      const t0 = Date.now();
      if (!process.env.GEMINI_API_KEY) {
        results.push({
          id: 'diag-gemini',
          name: 'Gemini Server-Side API (gemini-helium)',
          category: 'AI & Voice',
          status: 'fail',
          latencyMs: 0,
          details: 'GEMINI_API_KEY not found in server environment.',
          timestamp: ts,
        });
      } else {
        try {
          const out = await ai.interactions.create({
            model: 'gemini-helium',
            input: 'Respond with the single word OK.',
            generation_config: { thinking_level: 'minimal' },
            store: false,
          });
          results.push({
            id: 'diag-gemini',
            name: 'Gemini Server-Side API (gemini-helium)',
            category: 'AI & Voice',
            status: out.output_text ? 'pass' : 'warn',
            latencyMs: Date.now() - t0,
            details: out.output_text ? `Live response received: "${out.output_text.trim().slice(0, 40)}"` : 'Empty output_text.',
            timestamp: ts,
          });
        } catch (e: unknown) {
          results.push({
            id: 'diag-gemini',
            name: 'Gemini Server-Side API (gemini-helium)',
            category: 'AI & Voice',
            status: 'fail',
            latencyMs: Date.now() - t0,
            details: e instanceof Error ? e.message : 'API error',
            timestamp: ts,
          });
        }
      }
    }

    // Check 2: BHASHINI Credential Check (honest status!)
    results.push({
      id: 'diag-bhashini',
      name: 'BHASHINI Dhruva Pipeline Credentials',
      category: 'Multilingual',
      status: isBhashiniConfigured() ? 'pass' : 'warn',
      latencyMs: 1,
      details: isBhashiniConfigured()
        ? 'BHASHINI_API_KEY configured on server.'
        : 'Not configured — app transparently uses Gemini Multilingual Fallback.',
      timestamp: ts,
    });

    // Check 3: PubMed / openFDA / DailyMed Live Reachability
    {
      const t0 = Date.now();
      const ev = await searchBiomedicalEvidence('aspirin myocardial infarction');
      const pmOk = String(ev.statuses.pubmed || '').startsWith('live');
      const fdaOk = String(ev.statuses.openFda || '').startsWith('live');
      const dmOk = String(ev.statuses.dailyMed || '').startsWith('live');
      results.push({
        id: 'diag-pubmed',
        name: 'PubMed E-utilities Live Lookup',
        category: 'Evidence Grounding',
        status: pmOk ? 'pass' : 'warn',
        latencyMs: Date.now() - t0,
        details: `Status: ${ev.statuses.pubmed}`,
        timestamp: ts,
      });
      results.push({
        id: 'diag-openfda',
        name: 'openFDA Drug Label API',
        category: 'Evidence Grounding',
        status: fdaOk ? 'pass' : 'warn',
        latencyMs: Date.now() - t0,
        details: `Status: ${ev.statuses.openFda}`,
        timestamp: ts,
      });
      results.push({
        id: 'diag-dailymed',
        name: 'DailyMed SPL API',
        category: 'Evidence Grounding',
        status: dmOk ? 'pass' : 'warn',
        latencyMs: Date.now() - t0,
        details: `Status: ${ev.statuses.dailyMed}`,
        timestamp: ts,
      });
    }

    // Check 4: Emergency red-flag triage unit test (English + Kannada + Hindi)
    {
      const t0 = Date.now();
      const enHit = detectRedFlags('I have crushing chest pain radiating to jaw').length > 0;
      const knHit = detectRedFlags('ನನಗೆ ಎದೆ ನೋವು ಇದೆ').length > 0;
      const hiHit = detectRedFlags('सीने में दर्द और सांस नहीं आ रही').length > 0;
      const safeMiss = detectRedFlags('How does atorvastatin lower cholesterol?').length === 0;
      const ok = enHit && knHit && hiHit && safeMiss;
      results.push({
        id: 'diag-safety',
        name: 'Multilingual Red-Flag Emergency Detector',
        category: 'Clinical Safety',
        status: ok ? 'pass' : 'fail',
        latencyMs: Date.now() - t0,
        details: `EN:${enHit} KN:${knHit} HI:${hiHit} Non-emergency:${safeMiss}`,
        timestamp: ts,
      });
    }

    // Check 5: SSRF Webhook Guard check
    {
      const t0 = Date.now();
      const blocked = !isSafeWebhookUrl('http://127.0.0.1:9000/hook').safe;
      const allowed = isSafeWebhookUrl('https://hooks.example.org/test').safe;
      results.push({
        id: 'diag-ssrf',
        name: 'Webhook SSRF Protection Guard',
        category: 'Clinical Safety',
        status: blocked && allowed ? 'pass' : 'fail',
        latencyMs: Date.now() - t0,
        details: `Loopback blocked: ${blocked} · External HTTPS allowed: ${allowed}`,
        timestamp: ts,
      });
    }

    res.json({ results });
  });

  // Serve Vite in dev or static dist in production
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const server = http.createServer(app);

  // WebSocket bridge for Gemini Live API (/live)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request, reqUrl);
      });
    }
  });

  wss.on('connection', async (clientWs: WebSocket, _req: http.IncomingMessage, reqUrl: URL) => {
    const language = reqUrl.searchParams.get('lang') || 'en';
    const literacy = reqUrl.searchParams.get('literacy') || 'intermediate';
    const langName = LANGUAGE_NAMES[language] || 'English';

    if (!process.env.GEMINI_API_KEY) {
      clientWs.send(
        JSON.stringify({ type: 'error', message: 'GEMINI_API_KEY not configured on server.' })
      );
      clientWs.close();
      return;
    }

    let liveSession: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    let closed = false;

    try {
      liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
          },
          systemInstruction: `You are HEALTHCARE CONVERSATIONAL AI (Powered by GenAI Pioneer), a calm, empathetic clinical research and evidence-based medicine voice assistant.
Speak clearly in ${langName} adapted to "${literacy}" health literacy.
Never autonomously diagnose, prescribe, or modify medication doses.
If the caller describes acute emergency warning signs (chest pain, stroke signs, severe bleeding, trouble breathing, suicidal ideation), calmly instruct them to seek immediate emergency medical care first.
Keep spoken responses concise (2–4 natural sentences) and invite follow-up questions.`,
        },
        callbacks: {
          onopen: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready', engine: 'Gemini 4 Live API' }));
            }
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== WebSocket.OPEN) return;
            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                })
              );
            }
            if (content?.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                })
              );
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({ type: 'audio', data: part.inlineData.data })
                );
              }
            }
            if (content?.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }
            if (content?.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }
          },
          onerror: (err: unknown) => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  message: err instanceof Error ? err.message : 'Live session error',
                })
              );
            }
          },
          onclose: () => {
            if (!closed && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });
    } catch (err: unknown) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: err instanceof Error ? err.message : 'Unable to start Gemini Live session.',
          })
        );
        clientWs.close();
      }
      return;
    }

    clientWs.on('message', (raw) => {
      if (!liveSession || closed) return;
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'audio' && msg.data) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'video' && msg.data) {
          liveSession.sendRealtimeInput({
            video: { data: msg.data, mimeType: 'image/jpeg' },
          });
        } else if (msg.type === 'text' && msg.text) {
          liveSession.sendRealtimeInput({ text: String(msg.text) });
        }
      } catch {
        // ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      closed = true;
      try {
        liveSession?.close();
      } catch {
        // ignore close error
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`HEALTHCARE CONVERSATIONAL AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
