import { useState } from 'react';
import { Download, Printer, Send } from 'lucide-react';
import {
  ChatMessage,
  IntegrationStatus,
  ProposedAction,
  SyntheticPatient,
  UploadedClinicalDoc,
} from '../types/clinical';

interface WorkflowsViewProps {
  patient: SyntheticPatient;
  messages: ChatMessage[];
  documents: UploadedClinicalDoc[];
  summary: string;
  integrationStatus: IntegrationStatus | null;
  pendingActions: ProposedAction[];
  onQueueAction: (action: Omit<ProposedAction, 'id' | 'status' | 'createdAt'>) => void;
}

const WORKFLOW_ITEMS = [
  { id: 'registration', title: 'Patient Registration', detail: 'Synthetic intake header, demographics, preferred language, and consent record.' },
  { id: 'history', title: 'Medical History Collection', detail: 'Structured chief concern, active conditions, allergies, and baseline vitals.' },
  { id: 'appointment', title: 'Appointment Assistance', detail: 'Drafts specialty referral rationale and pre-visit preparation checklist.' },
  { id: 'med_counselling', title: 'Medication Counselling', detail: 'Plain-language indication, adherence tips, and FDA/DailyMed safety notes.' },
  { id: 'adr', title: 'ADR Reporting Draft', detail: 'Structured suspected adverse drug reaction draft requiring human sign-off.' },
  { id: 'discharge', title: 'Discharge Counselling', detail: 'Antibiotic completion guidance, warning signs, and return-to-ED criteria.' },
  { id: 'rehab', title: 'Rehabilitation Guidance', detail: 'Paced recovery milestones and multidisciplinary therapy coordination.' },
  { id: 'followup', title: 'Follow-Up Reminders', detail: 'Lab monitoring schedule (e.g., eGFR, HbA1c, lipid panel) and review date.' },
  { id: 'escalation', title: 'Healthcare Professional Escalation', detail: 'Urgent clinician handoff packet containing red flags and transcript excerpt.' },
];

export function WorkflowsView({
  patient,
  messages,
  documents,
  summary,
  integrationStatus,
  onQueueAction,
}: WorkflowsViewProps) {
  const [selectedWorkflow, setSelectedWorkflow] = useState(WORKFLOW_ITEMS[0].id);
  const [fhirBundle, setFhirBundle] = useState<string>('');
  const [generatingFhir, setGeneratingFhir] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookResult, setWebhookResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sendingWebhook, setSendingWebhook] = useState(false);

  const generateFhir = async () => {
    setGeneratingFhir(true);
    try {
      const resp = await fetch('/api/workflows/fhir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ patient, messages, documents, summary }),
      });
      const json = await resp.json();
      setFhirBundle(JSON.stringify(json, null, 2));
    } catch (e: unknown) {
      setFhirBundle(JSON.stringify({ error: e instanceof Error ? e.message : 'Failed' }, null, 2));
    } finally {
      setGeneratingFhir(false);
    }
  };

  const downloadFile = (filename: string, content: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadMarkdownReport = () => {
    const md = [
      '# HEALTHCARE CONVERSATIONAL AI — Consultation Report',
      '> Powered by GenAI Pioneer · Synthetic Data Only · Requires Clinician Verification',
      '',
      `## Patient Profile: ${patient.alias}`,
      `- Age/Sex: ${patient.age} y/o ${patient.sex}`,
      `- Presenting Concern: ${patient.presentingConcern}`,
      `- Conditions: ${patient.conditions.join(', ')}`,
      `- Medications: ${patient.medications.map((m) => `${m.name} ${m.dose} (${m.frequency})`).join('; ')}`,
      `- Allergies: ${patient.allergies.join(', ')}`,
      `- Vitals: BP ${patient.vitals.bp}, HR ${patient.vitals.hr}, SpO2 ${patient.vitals.spo2}, Temp ${patient.vitals.temp}`,
      '',
      '## Running Summary',
      summary || 'No clinical turns recorded yet.',
      '',
      '## Conversation Transcript',
      ...messages.map((m) => `### ${m.role.toUpperCase()} (${m.timestamp})\n${m.originalText}${m.englishText !== m.originalText ? `\n\n*Clinical English:* ${m.englishText}` : ''}\n`),
      '## Uploaded Documents',
      ...(documents.length
        ? documents.map((d) => `- **${d.name}** (${d.category}): ${d.aiInterpretation}`)
        : ['None attached.']),
    ].join('\n');
    downloadFile(`healthcare-ai-report-${patient.id}.md`, md, 'text/markdown');
  };

  const sendWebhook = async () => {
    setSendingWebhook(true);
    setWebhookResult(null);
    try {
      const resp = await fetch('/api/workflows/webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          webhookUrl: webhookUrl.trim() || undefined,
          payload: {
            workflowType: selectedWorkflow,
            patientAlias: patient.alias,
            summary: summary || patient.presentingConcern,
            messageCount: messages.length,
            documentCount: documents.length,
          },
        }),
      });
      const data = await resp.json();
      if (resp.ok && data.delivered) {
        setWebhookResult({
          ok: true,
          text: `Delivered HTTP ${data.status} in ${data.latencyMs} ms.`,
        });
      } else {
        setWebhookResult({
          ok: false,
          text: data.error || `Webhook returned HTTP ${data.status || resp.status}.`,
        });
      }
    } catch (err: unknown) {
      setWebhookResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Network error sending webhook.',
      });
    } finally {
      setSendingWebhook(false);
    }
  };

  const activeWf = WORKFLOW_ITEMS.find((w) => w.id === selectedWorkflow) || WORKFLOW_ITEMS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Clinical Workflows & Interoperability
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Structured outputs, HL7 FHIR R4 Bundle generation, downloadable reports, BHASHINI pipeline status, and n8n webhook relay.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={downloadMarkdownReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" /> Download Report
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white dark:bg-[#0F172A] border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap no-print"
          >
            <Printer className="w-3.5 h-3.5" /> Print
          </button>
        </div>
      </div>

      {/* 9 Workflow Templates Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {WORKFLOW_ITEMS.map((wf) => (
          <button
            key={wf.id}
            type="button"
            onClick={() => setSelectedWorkflow(wf.id)}
            className={`p-4 text-left border rounded-lg transition-colors cursor-pointer ${
              selectedWorkflow === wf.id
                ? 'border-teal-600 bg-teal-50/50 dark:bg-teal-950/25'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] hover:bg-slate-50 dark:hover:bg-slate-800/60'
            }`}
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{wf.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">{wf.detail}</p>
          </button>
        ))}
      </section>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* HL7 FHIR R4 Bundle Generator */}
        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                HL7 FHIR R4 Bundle Exporter
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tagged <code className="font-mono">HTEST</code> (synthetic test data) with Patient, Condition, MedicationStatement, DocumentReference, and Composition.
              </p>
            </div>
            <button
              type="button"
              onClick={generateFhir}
              disabled={generatingFhir}
              className="px-3 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              {generatingFhir ? 'Generating...' : 'Build FHIR JSON'}
            </button>
          </div>

          {fhirBundle ? (
            <div className="space-y-2">
              <pre className="p-3 rounded-md bg-slate-950 text-slate-100 text-[11px] font-mono max-h-72 overflow-auto">
                {fhirBundle}
              </pre>
              <button
                type="button"
                onClick={() => downloadFile(`fhir-bundle-${patient.id}.json`, fhirBundle, 'application/json')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Download FHIR JSON
              </button>
            </div>
          ) : (
            <div className="p-6 text-center border border-dashed border-slate-200 dark:border-slate-700 rounded-md text-xs text-slate-500 dark:text-slate-400">
              Click <strong>Build FHIR JSON</strong> to serialize the active patient, consultation turns, and attached documents into an R4 Bundle.
            </div>
          )}
        </section>

        {/* n8n Webhook Relay + Human Approval Queue Trigger */}
        <div className="space-y-6">
          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              n8n Webhook Dispatch ({activeWf.title})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sends a real outbound POST from the server (SSRF-guarded; private/loopback hosts blocked). Or queue it in the Human Approval Queue first.
            </p>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder={
                integrationStatus?.n8n.defaultWebhookConfigured
                  ? 'Using N8N_WEBHOOK_URL from server env (or override here)'
                  : 'https://your-n8n-instance.example/webhook/clinical-event'
              }
              className="w-full h-9 px-3 text-xs font-mono bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={sendWebhook}
                disabled={sendingWebhook}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-teal-700 hover:bg-teal-800 text-white rounded-md cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {sendingWebhook ? 'Sending...' : 'Send Test Webhook'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onQueueAction({
                    type: selectedWorkflow === 'adr' ? 'adr_report' : selectedWorkflow === 'escalation' ? 'escalation' : 'webhook_dispatch',
                    title: `Approve ${activeWf.title}`,
                    rationale: `Human review required before transmitting synthetic ${activeWf.title} payload externally.`,
                    riskLevel: selectedWorkflow === 'escalation' || selectedWorkflow === 'adr' ? 'high' : 'medium',
                    payload: { workflow: selectedWorkflow, patientId: patient.id },
                  })
                }
                className="px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Queue for Human Approval
              </button>
            </div>
            {webhookResult && (
              <p
                className={`text-xs font-medium ${
                  webhookResult.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                }`}
              >
                {webhookResult.text}
              </p>
            )}
          </section>

          {/* BHASHINI Read-Only Server Configuration Inspector */}
          <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] rounded-lg p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                BHASHINI Dhruva Configuration
              </h2>
              <span className="text-xs font-medium text-amber-800 dark:text-amber-400">
                {integrationStatus?.bhashini.configured ? 'Live Env Configured' : 'Fallback Active'}
              </span>
            </div>
            <div className="text-xs space-y-1.5 text-slate-600 dark:text-slate-400 font-mono">
              <p>Mode: <span className="text-slate-900 dark:text-slate-100">{integrationStatus?.bhashini.activeMode || 'Unknown'}</span></p>
              <p>Endpoint: <span className="text-slate-900 dark:text-slate-100 break-all">{integrationStatus?.bhashini.inferenceUrl || '—'}</span></p>
              <p>ASR serviceId: <span className="text-slate-900 dark:text-slate-100">{integrationStatus?.bhashini.serviceIds.asr || 'Not configured'}</span></p>
              <p>NMT serviceId: <span className="text-slate-900 dark:text-slate-100">{integrationStatus?.bhashini.serviceIds.nmt || '—'}</span></p>
              <p>TTS serviceId: <span className="text-slate-900 dark:text-slate-100">{integrationStatus?.bhashini.serviceIds.tts || 'Not configured'}</span></p>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Credentials are read exclusively from server environment variables (<code className="font-mono">BHASHINI_API_KEY</code>, <code className="font-mono">BHASHINI_USER_ID</code>). Never enter API keys into the browser UI.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
