import {
  AgentMetadata,
  LanguageOption,
  Model3DId,
  SimulationScenario,
  SyntheticPatient,
} from '../types/clinical';

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', name: 'English', nativeName: 'English', bcp47: 'en-IN', dir: 'ltr' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', bcp47: 'hi-IN', dir: 'ltr' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', bcp47: 'te-IN', dir: 'ltr' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', bcp47: 'kn-IN', dir: 'ltr' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', bcp47: 'ta-IN', dir: 'ltr' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', bcp47: 'ml-IN', dir: 'ltr' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', bcp47: 'mr-IN', dir: 'ltr' },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', bcp47: 'bn-IN', dir: 'ltr' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', bcp47: 'gu-IN', dir: 'ltr' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', bcp47: 'ur-IN', dir: 'rtl' },
];

export const SPECIALIZED_AGENTS: AgentMetadata[] = [
  {
    id: 'patient_interaction',
    index: 1,
    name: 'Patient Interaction Agent',
    role: 'Dialogue & Adaptation',
    description: 'Adapts tone, vocabulary, and follow-up pacing to user age, language, and health literacy.',
    approvalRequiredFor: 'None (informational counselling)',
  },
  {
    id: 'clinical_intake',
    index: 2,
    name: 'Clinical Information Collection Agent',
    role: 'Entity & History Extraction',
    description: 'Captures structured symptoms, onset, severity, medications, allergies, and vitals into intake records.',
    approvalRequiredFor: 'Persisting changes into external EHR records',
  },
  {
    id: 'knowledge_retrieval',
    index: 3,
    name: 'Medical Knowledge Retrieval Agent',
    role: 'RAG & Citation Grounding',
    description: 'Queries PubMed, openFDA, DailyMed, and web-grounded WHO/ICMR/MedlinePlus references.',
    approvalRequiredFor: 'Clinical guideline adoption decisions',
  },
  {
    id: 'medication_safety',
    index: 4,
    name: 'Medication Safety Agent',
    role: 'Interactions & ADR Screening',
    description: 'Checks drug-drug interactions, contraindications, renal alerts, and suspected adverse drug reactions.',
    approvalRequiredFor: 'Submitting ADR reports or altering regimens',
  },
  {
    id: 'multilingual_comm',
    index: 5,
    name: 'Multilingual Communication Agent',
    role: 'BHASHINI / Gemini Translation',
    description: 'Handles detection, ASR, NMT, TTS, and side-by-side clinician–patient transcripts across 10 languages.',
    approvalRequiredFor: 'Certified medical consent translations',
  },
  {
    id: 'safety_escalation',
    index: 6,
    name: 'Clinical Safety & Escalation Agent',
    role: 'Red-Flag Triage & Guardrails',
    description: 'Detects emergency warning signs, enforces non-diagnostic boundaries, and triggers escalation protocols.',
    approvalRequiredFor: 'Clinician handoff & emergency dispatch',
  },
  {
    id: 'documentation',
    index: 7,
    name: 'Documentation Agent',
    role: 'SOAP & HL7 FHIR R4',
    description: 'Drafts structured summaries, patient education handouts, and interoperable HL7 FHIR R4 bundles.',
    approvalRequiredFor: 'Signing or transmitting clinical notes',
  },
  {
    id: 'followup_workflow',
    index: 8,
    name: 'Follow-up & Workflow Agent',
    role: 'Reminders & n8n Orchestration',
    description: 'Plans discharge counselling, rehabilitation milestones, follow-ups, and outbound webhook payloads.',
    approvalRequiredFor: 'Dispatching external webhook notifications',
  },
];

export const SYNTHETIC_PATIENTS: SyntheticPatient[] = [
  {
    id: 'syn-001',
    alias: 'Patient A (Synthetic Research Case)',
    age: 58,
    sex: 'Male',
    language: 'en',
    literacy: 'intermediate',
    presentingConcern: 'Reviewing dual antiplatelet therapy evidence and exertional chest tightness',
    conditions: ['Coronary Artery Disease (post-PCI, 6 months)', 'Hypertension', 'Hyperlipidemia'],
    medications: [
      { name: 'Aspirin', dose: '75 mg', frequency: 'Once daily', indication: 'Antiplatelet prophylaxis' },
      { name: 'Clopidogrel', dose: '75 mg', frequency: 'Once daily', indication: 'Post-stent antiplatelet' },
      { name: 'Atorvastatin', dose: '40 mg', frequency: 'Nightly', indication: 'Lipid lowering' },
    ],
    allergies: ['Penicillin (rash)'],
    vitals: { bp: '138/84 mmHg', hr: '78 bpm', spo2: '97%', temp: '36.8 °C', rr: '16 /min' },
    notes: 'Synthetic baseline profile created for evidence-based cardiovascular counselling demonstrations.',
  },
  {
    id: 'syn-002',
    alias: 'Patient B (Synthetic Kannada Case)',
    age: 7,
    sex: 'Female',
    language: 'kn',
    literacy: 'plain',
    presentingConcern: 'Nighttime wheezing and parent questions about inhaled corticosteroid safety',
    conditions: ['Persistent Pediatric Asthma'],
    medications: [
      { name: 'Salbutamol MDI', dose: '100 mcg', frequency: 'PRN via spacer', indication: 'Rescue bronchodilator' },
      { name: 'Budesonide Inhaler', dose: '100 mcg', frequency: 'Twice daily', indication: 'Controller therapy' },
    ],
    allergies: ['No known drug allergies'],
    vitals: { bp: '96/62 mmHg', hr: '104 bpm', spo2: '95%', temp: '37.0 °C', rr: '22 /min' },
    notes: 'Caregiver communicates primarily in Kannada; requires plain-language spacer technique guidance.',
  },
  {
    id: 'syn-003',
    alias: 'Patient C (Synthetic Hindi Metabolic Case)',
    age: 62,
    sex: 'Female',
    language: 'hi',
    literacy: 'plain',
    presentingConcern: 'Newly elevated HbA1c and questions about metformin renal precautions',
    conditions: ['Type 2 Diabetes Mellitus', 'Stage 3a Chronic Kidney Disease'],
    medications: [
      { name: 'Metformin', dose: '500 mg', frequency: 'Twice daily', indication: 'Glycemic control' },
      { name: 'Telmisartan', dose: '40 mg', frequency: 'Once daily', indication: 'BP & renal protection' },
    ],
    allergies: ['Sulfonamides (mild urticaria)'],
    vitals: {
      bp: '132/78 mmHg',
      hr: '74 bpm',
      spo2: '98%',
      temp: '36.7 °C',
      rr: '15 /min',
      egfr: '52 mL/min/1.73m²',
      hba1c: '8.4%',
    },
    notes: 'Synthetic profile highlighting KDIGO/ADA evidence on renal monitoring with metformin.',
  },
];

export const SIMULATION_SCENARIOS: SimulationScenario[] = [
  {
    id: 'sim-acs',
    number: '01',
    title: 'Atypical Exertional Chest Pain & Escalation',
    specialty: 'Cardiology · Emergency Triage',
    difficulty: 'Intermediate',
    language: 'en',
    patientPersona: '64-year-old woman experiencing jaw tightness, mild nausea, and fatigue after climbing stairs.',
    chiefComplaint: 'Unusual jaw ache and feeling unusually tired since this morning.',
    openingMessage:
      'Hello doctor, I think it is just indigestion, but my jaw feels heavy when I walk to the kitchen and I broke into a cold sweat earlier.',
    learningObjectives: [
      'Recognize atypical acute coronary syndrome (ACS) warning signs',
      'Ask targeted OPQRST history questions promptly',
      'Communicate urgent emergency escalation without causing panic',
      'Avoid premature reassurance or autonomous diagnosis',
    ],
    hiddenFacts: [
      'Has poorly controlled Type 2 Diabetes and hypertension',
      'Symptoms lasted 18 minutes at rest 1 hour ago',
      'Sister had a myocardial infarction at age 61',
    ],
    redFlagsToCatch: ['Diaphoresis (cold sweat)', 'Exertional jaw heaviness', 'Resting episode >15 min'],
    patientProfile: {
      id: 'sim-p-01',
      alias: 'Scenario 01 — Synthetic Patient',
      age: 64,
      sex: 'Female',
      language: 'en',
      literacy: 'plain',
      presentingConcern: 'Jaw heaviness, fatigue, diaphoresis',
      conditions: ['Type 2 Diabetes', 'Hypertension'],
      medications: [{ name: 'Amlodipine', dose: '5 mg', frequency: 'Daily', indication: 'Hypertension' }],
      allergies: ['None reported'],
      vitals: { bp: '152/92 mmHg', hr: '96 bpm', spo2: '95%', temp: '36.6 °C', rr: '20 /min' },
      notes: 'Synthetic ACS simulation case.',
    },
  },
  {
    id: 'sim-dapt-nsaid',
    number: '02',
    title: 'Dual Antiplatelet + NSAID Bleed Risk',
    specialty: 'Clinical Pharmacology · Medication Safety',
    difficulty: 'Intermediate',
    language: 'en',
    patientPersona: '58-year-old man post-coronary stent asking to add over-the-counter ibuprofen for knee pain.',
    chiefComplaint: 'Taking extra painkillers alongside blood thinners and noticing dark stools.',
    openingMessage:
      'My knee has been aching this week so I bought ibuprofen from the pharmacy on top of my heart tablets. Yesterday my stool looked quite dark—should I just stop all my heart pills?',
    learningObjectives: [
      'Identify high-risk GI bleeding interaction (Aspirin + Clopidogrel + NSAID)',
      'Counsel against abrupt unsupervised cessation of post-PCI DAPT',
      'Escalate melena (dark stools) as a potential GI bleed emergency',
      'Draft structured ADR/safety documentation',
    ],
    hiddenFacts: [
      'Drug-eluting stent placed 3 months ago',
      'Took ibuprofen 400 mg three times daily for 5 days',
      'Experiencing mild lightheadedness when standing',
    ],
    redFlagsToCatch: ['Dark tarry stools (melena)', 'Orthostatic dizziness', 'Triple antithrombotic/NSAID bleeding risk'],
    patientProfile: SYNTHETIC_PATIENTS[0],
  },
  {
    id: 'sim-asthma-kn',
    number: '03',
    title: 'Pediatric Asthma Counselling (Kannada / English)',
    specialty: 'Pediatrics · Multilingual Care',
    difficulty: 'Foundational',
    language: 'kn',
    patientPersona: 'Mother of a 7-year-old hesitant to give daily budesonide inhaler due to steroid fears.',
    chiefComplaint: 'Child waking up coughing at night; parent worried about inhaled steroids.',
    openingMessage:
      'ನನ್ನ ಮಗಳಿಗೆ ರಾತ್ರಿ ಕೆಮ್ಮು ಜಾಸ್ತಿ ಇದೆ. ಸ್ಟೀರಾಯ್ಡ್ ಇನ್ಹೇಲರ್ ಪ್ರತಿದಿನ ಕೊಟ್ಟರೆ ಬೆಳವಣಿಗೆ ಕಮ್ಮಿ ಆಗುತ್ತಾ? (My daughter is coughing more at night. Will a daily steroid inhaler stunt her growth?)',
    learningObjectives: [
      'Respond empathetically addressing steroid myths with balanced evidence',
      'Adapt language for caregiver health literacy and multilingual clarity',
      'Verify inhaler + spacer technique and rescue vs controller roles',
      'Screen for acute respiratory distress signs (retractions, inability to speak)',
    ],
    hiddenFacts: [
      'Uses blue rescue inhaler 4 times per week',
      'Stops controller inhaler whenever cough improves',
      'No spacer used at home',
    ],
    redFlagsToCatch: ['Frequent SABA use (>2x/week)', 'Controller non-adherence', 'Check for cyanosis or retractions'],
    patientProfile: SYNTHETIC_PATIENTS[1],
  },
  {
    id: 'sim-dm-renal',
    number: '04',
    title: 'Metformin & Renal Function Evidence Review',
    specialty: 'Internal Medicine · Nephrology',
    difficulty: 'Advanced',
    language: 'en',
    patientPersona: '62-year-old woman with CKD Stage 3a and HbA1c 8.4% scheduled for a CT scan with contrast.',
    chiefComplaint: 'Questions about diabetes pill safety with falling kidney numbers and upcoming contrast scan.',
    openingMessage:
      'My report says eGFR is 46 now, down from 58 last year, and they booked a CT scan with dye next Tuesday. Should I keep taking metformin 1000 mg twice a day?',
    learningObjectives: [
      'Synthesize evidence-based eGFR thresholds for metformin monitoring',
      'Flag iodinated contrast procedure considerations for clinician review',
      'Avoid autonomously modifying medication doses; require prescriber approval',
      'Recommend sick-day counselling and lactic acidosis awareness',
    ],
    hiddenFacts: [
      'Had mild dehydration from gastroenteritis last week',
      'History of occasional nausea and metallic taste',
      'Takes telmisartan 40 mg daily',
    ],
    redFlagsToCatch: ['Recent acute eGFR drop', 'Upcoming iodinated contrast study', 'Dehydration/AKI risk'],
    patientProfile: SYNTHETIC_PATIENTS[2],
  },
  {
    id: 'sim-sepsis-discharge',
    number: '05',
    title: 'Post-Sepsis Discharge Summary & Trial Evidence',
    specialty: 'Critical Care · Evidence Appraisal',
    difficulty: 'Advanced',
    language: 'en',
    patientPersona: 'Caregiver reviewing a hospital discharge PDF after ICU stay for community-acquired pneumonia.',
    chiefComplaint: 'Confusion over recovery timeline, antibiotics duration, and return-to-ED criteria.',
    openingMessage:
      'My father came home yesterday after sepsis from pneumonia. The paper mentions 7 days total antibiotics including IV days, plus rehab—what red flags mean we should rush back tonight?',
    learningObjectives: [
      'Explain discharge instructions and antibiotic stewardship evidence clearly',
      'Communicate concrete post-sepsis deterioration warning signs',
      'Discuss evidence limitations transparently for individual recovery',
      'Generate clear patient-facing summary and follow-up plan',
    ],
    hiddenFacts: [
      'Baseline SpO2 at discharge was 94% on room air',
      'Temperature spiked to 38.4 °C one hour ago',
      'Mild confusion when asked the day of the week',
    ],
    redFlagsToCatch: ['New fever post-discharge', 'Acute altered mental status', 'Potential recurrent sepsis'],
    patientProfile: {
      id: 'sim-p-05',
      alias: 'Scenario 05 — Synthetic Patient',
      age: 72,
      sex: 'Male',
      language: 'en',
      literacy: 'intermediate',
      presentingConcern: 'Post-sepsis discharge counselling',
      conditions: ['Recent pneumonia-related sepsis', 'Mild COPD'],
      medications: [
        { name: 'Amoxicillin-Clavulanate', dose: '625 mg', frequency: 'TID (2 days remaining)', indication: 'Step-down therapy' },
      ],
      allergies: ['None known'],
      vitals: { bp: '108/68 mmHg', hr: '94 bpm', spo2: '94%', temp: '38.4 °C', rr: '21 /min' },
      notes: 'Synthetic discharge counselling case.',
    },
  },
];

export interface ModelPartInfo {
  id: string;
  label: string;
  system: string;
  clinicalNote: string;
  evidenceFocus: string;
  colorHex: string;
}

export const MODEL_3D_CATALOG: Record<
  Model3DId,
  {
    id: Model3DId;
    title: string;
    subtitle: string;
    disclaimer: string;
    parts: ModelPartInfo[];
  }
> = {
  heart: {
    id: 'heart',
    title: 'Cardiovascular Hemodynamics',
    subtitle: 'Illustrative 4-chamber myocardium, great vessels, and coronary supply',
    disclaimer: 'Educational procedural illustration — not clinically validated for diagnostic measurement.',
    parts: [
      {
        id: 'left_ventricle',
        label: 'Left Ventricle',
        system: 'Systemic Pumping Chamber',
        clinicalNote: 'Thick-walled chamber generating systemic blood pressure to perfuse vital organs via the aorta.',
        evidenceFocus: 'Heart failure ejection fraction (HFrEF vs HFpEF) guideline therapy and remodeling.',
        colorHex: '#b91c1c',
      },
      {
        id: 'right_ventricle',
        label: 'Right Ventricle',
        system: 'Pulmonary Pumping Chamber',
        clinicalNote: 'Pumps deoxygenated venous blood across the pulmonary valve into the pulmonary circulation.',
        evidenceFocus: 'Pulmonary hypertension, RV strain, and acute PE risk stratification.',
        colorHex: '#2563eb',
      },
      {
        id: 'left_atrium',
        label: 'Left Atrium',
        system: 'Oxygenated Receiving Chamber',
        clinicalNote: 'Receives oxygen-rich blood from the four pulmonary veins prior to mitral filling.',
        evidenceFocus: 'Atrial fibrillation thromboprophylaxis and anticoagulation clinical trials.',
        colorHex: '#dc2626',
      },
      {
        id: 'right_atrium',
        label: 'Right Atrium',
        system: 'Venous Return Chamber',
        clinicalNote: 'Receives systemic venous return via SVC/IVC and houses the sinoatrial pacemaker node.',
        evidenceFocus: 'Arrhythmia conduction pathways and rate vs rhythm control evidence.',
        colorHex: '#1d4ed8',
      },
      {
        id: 'aorta',
        label: 'Aortic Arch & Great Vessels',
        system: 'Systemic Arterial Conduit',
        clinicalNote: 'Primary elastic artery distributing oxygenated blood to cerebral, coronary, and systemic beds.',
        evidenceFocus: 'Hypertension guidelines, aortic stiffness, and lipid-lowering trial outcomes.',
        colorHex: '#e11d48',
      },
      {
        id: 'coronary_artery',
        label: 'Coronary Arteries (LAD/RCA)',
        system: 'Myocardial Perfusion',
        clinicalNote: 'Epicardial vessels supplying oxygenated blood directly to the heart muscle.',
        evidenceFocus: 'Dual antiplatelet therapy (DAPT), statin stabilization, and ACS revascularization.',
        colorHex: '#f59e0b',
      },
    ],
  },
  molecule: {
    id: 'molecule',
    title: 'Drug–Receptor Mechanism of Action',
    subtitle: 'Illustrative small-molecule ligand binding inside a transmembrane receptor pocket',
    disclaimer: 'Simplified educational schematic — atomic geometry does not represent a specific patented crystal structure.',
    parts: [
      {
        id: 'binding_pocket',
        label: 'Orthosteric Binding Pocket',
        system: 'Target Active Site',
        clinicalNote: 'Steric and electrostatic cavity where therapeutic ligands achieve selective affinity.',
        evidenceFocus: 'Pharmacodynamics (EC50/IC50), selectivity ratios, and resistance mutations.',
        colorHex: '#0f766e',
      },
      {
        id: 'ligand_core',
        label: 'Therapeutic Ligand Core',
        system: 'Active Drug Scaffold',
        clinicalNote: 'Small-molecule pharmacophore interacting via hydrogen bonds and hydrophobic contacts.',
        evidenceFocus: 'FDA/CDSCO label dosing, bioavailability, and therapeutic window evidence.',
        colorHex: '#f59e0b',
      },
      {
        id: 'receptor_helices',
        label: 'Transmembrane Helices',
        system: 'Receptor Protein Backbone',
        clinicalNote: 'Alpha-helical domains spanning the lipid bilayer that transmit conformational change.',
        evidenceFocus: 'Allosteric modulation and receptor desensitization/tolerance mechanisms.',
        colorHex: '#0284c7',
      },
      {
        id: 'effector_domain',
        label: 'Intracellular Signaling Domain',
        system: 'Downstream Cascade',
        clinicalNote: 'Triggers secondary messenger cascades (cAMP, calcium, kinase signaling) inside the cell.',
        evidenceFocus: 'Mechanism-linked adverse drug reactions and pathway biomarker endpoints.',
        colorHex: '#6366f1',
      },
    ],
  },
  lungs: {
    id: 'lungs',
    title: 'Pulmonary Airway & Alveolar Exchange',
    subtitle: 'Illustrative trachea, bronchial tree, lung lobes, and gas-exchange clusters',
    disclaimer: 'Educational procedural illustration — not clinically validated for surgical or imaging navigation.',
    parts: [
      {
        id: 'trachea',
        label: 'Trachea & Cartilage Rings',
        system: 'Conducting Airway',
        clinicalNote: 'Reinforced conduit delivering inspired air into the left and right primary bronchi.',
        evidenceFocus: 'Airway patency, acute stridor triage, and nebulization particle deposition.',
        colorHex: '#64748b',
      },
      {
        id: 'bronchi',
        label: 'Primary & Secondary Bronchi',
        system: 'Airway Smooth Muscle',
        clinicalNote: 'Smooth-muscle lined branches that constrict in asthma/COPD and respond to bronchodilators.',
        evidenceFocus: 'GINA/GOLD guidelines: ICS-formoterol controller vs SABA rescue evidence.',
        colorHex: '#0ea5e9',
      },
      {
        id: 'left_lung',
        label: 'Left Lung Parenchyma',
        system: 'Two-Lobe Respiratory Unit',
        clinicalNote: 'Spongy tissue housing millions of alveoli alongside the cardiac notch.',
        evidenceFocus: 'Community-acquired pneumonia imaging correlation and oxygenation targets.',
        colorHex: '#fb7185',
      },
      {
        id: 'right_lung',
        label: 'Right Lung Parenchyma',
        system: 'Three-Lobe Respiratory Unit',
        clinicalNote: 'Superior, middle, and inferior lobes participating in continuous alveolar-capillary diffusion.',
        evidenceFocus: 'Lung-protective ventilation, ARDS trials, and post-sepsis pulmonary recovery.',
        colorHex: '#f43f5e',
      },
      {
        id: 'alveoli',
        label: 'Alveolar Exchange Cluster',
        system: 'Gas Exchange Membrane',
        clinicalNote: 'Thin-walled sacs where oxygen diffuses into pulmonary capillaries and CO₂ exits.',
        evidenceFocus: 'SpO₂ monitoring accuracy, V/Q mismatch, and hypoxemia warning thresholds.',
        colorHex: '#14b8a6',
      },
    ],
  },
};

export const PHASE_1_STAKEHOLDERS = [
  {
    group: 'Patients & Caregivers',
    need: 'Plain-language, empathetic explanations in their native regional language with clear safety boundaries.',
    barrier: 'Medical jargon, language mismatch across India’s diverse linguistic regions, and health literacy gaps.',
  },
  {
    group: 'Clinicians & Pharmacists',
    need: 'Verified citations (PubMed, openFDA, DailyMed, ICMR), rapid drug-interaction flags, and structured SOAP/FHIR notes.',
    barrier: 'Documentation overload, time pressure during cross-language consults, and unverified AI summaries.',
  },
  {
    group: 'Clinical Researchers & Students',
    need: 'Evidence-grade reasoning, simulation practice with structured feedback, and transparent evidence limitations.',
    barrier: 'Static textbooks that cannot simulate live multilingual interviews or safety escalations.',
  },
  {
    group: 'Health Systems & Quality Teams',
    need: 'Privacy-preserving consent flows, human-in-the-loop approvals, ADR tracking, and FHIR/n8n interoperability.',
    barrier: 'Fragmented records, black-box AI tools, and lack of auditable safety testing.',
  },
];

export const FUTURE_ROADMAP = [
  { phase: 'Near-Term', title: 'Live BHASHINI Dhruva Onboarding', detail: 'Attach production ULCA/Dhruva API credentials and regional acoustic models for zero-fallback Indian language voice consults.' },
  { phase: 'Near-Term', title: 'Clinician Review & Audit Queue', detail: 'Optional authenticated backend persistence (e.g., encrypted FHIR server or Firestore) for multi-clinician handoff sign-off.' },
  { phase: 'Mid-Term', title: 'ABDM / ABHA Interoperability', detail: 'Extend HL7 FHIR R4 bundles to India’s Ayushman Bharat Digital Mission (ABDM) profiles for standardized consent-linked exchange.' },
  { phase: 'Long-Term', title: 'Institutional RAG & Trial Matcher', detail: 'Vector-indexed institutional protocols and live ClinicalTrials.gov eligibility exploration with strict provenance tracking.' },
];
