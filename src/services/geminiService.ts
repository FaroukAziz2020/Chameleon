import type {
  CitationSource,
  FitAuditResult,
  TailorMode,
  TailorResult,
  UploadedAttachment,
} from '../types';

function serializeAttachment(att: UploadedAttachment | null) {
  if (!att) return null;
  return {
    name: att.name,
    mimeType: att.mimeType,
    kind: att.kind,
    base64: att.base64,
    textContent: att.textContent,
    docxParagraphs: att.docxParagraphs,
  };
}

async function callGeminiApi<T>(payload: Record<string, unknown>): Promise<T> {
  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    throw new Error(
      res.status === 413
        ? 'Your uploaded file is too large (~4 MB limit). Try a smaller PDF or upload a .docx file.'
        : `Server error (${res.status}): ${text.slice(0, 200)}`
    );
  }

  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('429') || lower.includes('quota') || lower.includes('resource_exhausted')) {
    return `Gemini API quota limit reached on your Google AI Studio project. Check https://aistudio.google.com/rate-limit or enable your Student Pro credits. (${msg.slice(0, 140)})`;
  }
  return msg;
}

export async function analyzeAndTailorCv(params: {
  cvAttachment: UploadedAttachment;
  jobOffer: string;
  roleHint?: string;
  companyHint?: string;
}): Promise<{
  audit: FitAuditResult;
  tailorResult: TailorResult;
  sources: CitationSource[];
  researchReport: string;
}> {
  return callGeminiApi<{
    audit: FitAuditResult;
    tailorResult: TailorResult;
    sources: CitationSource[];
    researchReport: string;
  }>({
    action: 'analyze_and_tailor',
    cvText: '',
    cvAttachment: serializeAttachment(params.cvAttachment),
    jobOffer: params.jobOffer,
    roleHint: params.roleHint ?? '',
    companyHint: params.companyHint ?? '',
  });
}

export async function tailorCv(params: {
  cvAttachment: UploadedAttachment;
  jobOffer: string;
  researchReport: string;
  audit: FitAuditResult;
  mode: TailorMode;
  gapAnswers: Record<string, string>;
  generalAchievementNote: string;
  evidenceFiles: UploadedAttachment[];
}): Promise<TailorResult> {
  return callGeminiApi<TailorResult>({
    action: 'tailor',
    cvText: '',
    cvAttachment: serializeAttachment(params.cvAttachment),
    jobOffer: params.jobOffer,
    researchReport: params.researchReport,
    audit: params.audit,
    mode: params.mode,
    gapAnswers: params.gapAnswers,
    generalAchievementNote: params.generalAchievementNote,
    evidenceFiles: params.evidenceFiles.map((f) => serializeAttachment(f)).filter(Boolean),
  });
}

export async function reviseTailoredCv(params: {
  cvAttachment: UploadedAttachment;
  jobOffer: string;
  audit: FitAuditResult;
  currentResult: TailorResult;
  changeRequest: string;
}): Promise<TailorResult> {
  return callGeminiApi<TailorResult>({
    action: 'revise',
    cvAttachment: serializeAttachment(params.cvAttachment),
    jobOffer: params.jobOffer,
    audit: params.audit,
    currentResult: params.currentResult,
    changeRequest: params.changeRequest,
  });
}
