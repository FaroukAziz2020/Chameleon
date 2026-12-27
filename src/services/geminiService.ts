import type {
  FitAuditResult,
  GeminiModelId,
  TailorMode,
  TailorResult,
  UploadedAttachment,
  WebResearchOutput,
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
        ? 'Your uploaded file is too large for the serverless request limit (~4 MB). Try a smaller PDF or upload a .docx file.'
        : `Server error (${res.status}): ${text.slice(0, 200)}`
    );
  }

  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export async function checkServerKeyStatus(): Promise<boolean> {
  try {
    const res = await fetch('/api/gemini', { method: 'GET' });
    if (!res.ok) return false;
    const data = (await res.json()) as { serverKeyConfigured?: boolean };
    return Boolean(data.serverKeyConfigured);
  } catch {
    return false;
  }
}

export function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401')) {
    return 'Your Gemini API key was rejected. Double-check GEMINI_API_KEY in Vercel Environment Variables (or your key in Settings).';
  }
  if (lower.includes('403') || lower.includes('permission') || lower.includes('paid')) {
    return 'This model requires a paid-tier key (or Student Pro developer credits enabled in AI Studio). Try switching to Gemini Helium or Gemini 3.5 Flash-Lite.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return 'Rate limit or quota reached on your Gemini API key. Wait a few seconds or switch to Gemini 3.5 Flash-Lite.';
  }
  return msg;
}

export async function testGeminiConnection(
  clientApiKey: string,
  model: GeminiModelId
): Promise<string> {
  const data = await callGeminiApi<{ reply: string }>({
    action: 'test',
    model,
    clientApiKey: clientApiKey.trim() || undefined,
  });
  return data.reply ?? 'READY';
}

export async function researchRoleOnline(params: {
  apiKey: string;
  model: GeminiModelId;
  jobOffer: string;
  roleHint?: string;
  companyHint?: string;
}): Promise<WebResearchOutput> {
  return callGeminiApi<WebResearchOutput>({
    action: 'research',
    model: params.model,
    clientApiKey: params.apiKey.trim() || undefined,
    jobOffer: params.jobOffer,
    roleHint: params.roleHint ?? '',
    companyHint: params.companyHint ?? '',
  });
}

export async function auditCvFit(params: {
  apiKey: string;
  model: GeminiModelId;
  cvText: string;
  cvAttachment: UploadedAttachment | null;
  jobOffer: string;
  researchReport: string;
}): Promise<FitAuditResult> {
  return callGeminiApi<FitAuditResult>({
    action: 'audit',
    model: params.model,
    clientApiKey: params.apiKey.trim() || undefined,
    cvText: params.cvText,
    cvAttachment: serializeAttachment(params.cvAttachment),
    jobOffer: params.jobOffer,
    researchReport: params.researchReport,
  });
}

export async function tailorCv(params: {
  apiKey: string;
  model: GeminiModelId;
  cvText: string;
  cvAttachment: UploadedAttachment | null;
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
    model: params.model,
    clientApiKey: params.apiKey.trim() || undefined,
    cvText: params.cvText,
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
