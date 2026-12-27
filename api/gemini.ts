import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GoogleGenAI } from '@google/genai';

export const maxDuration = 60;

const PRIMARY_MODEL = 'gemini-helium';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

type TailorMode =
  | 'evidence_enriched'
  | 'writing_only'
  | 'plausible_stretch'
  | 'light_polish';

type PreservedFormat =
  | 'docx_inplace'
  | 'latex_inplace'
  | 'pdf_replica'
  | 'text_inplace';

interface AttachmentPayload {
  name: string;
  mimeType: string;
  kind: 'pdf' | 'docx' | 'latex' | 'text' | 'image';
  base64?: string;
  textContent?: string;
  docxParagraphs?: Array<{ index: number; text: string }>;
}

interface CitationSource {
  title: string;
  url: string;
  domain: string;
  isReddit: boolean;
}

type InputBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; data: string; mime_type: string }
  | { type: 'image'; data: string; mime_type: string };

function resolveServerApiKey(): string {
  const fromEnv = (process.env.GEMINI_API_KEY ?? '').trim();
  if (fromEnv) return fromEnv;

  try {
    const localFile = join(process.cwd(), 'api_key.txt');
    if (existsSync(localFile)) {
      const content = readFileSync(localFile, 'utf-8').trim();
      if (content) return content;
    }
  } catch {
    // Ignore file read errors in serverless runtime
  }
  return '';
}

function getApiKey(clientOverride?: string): string {
  const override = (clientOverride ?? '').trim();
  if (override) return override;
  const serverKey = resolveServerApiKey();
  if (serverKey) return serverKey;
  throw new Error(
    'No Gemini API key configured. Add GEMINI_API_KEY in Vercel Environment Variables.'
  );
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('quota') ||
    msg.includes('rate') ||
    msg.includes('resource_exhausted') ||
    msg.includes('limit')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createInteractionWithResilience(
  ai: GoogleGenAI,
  params: Record<string, unknown>
): Promise<{ interaction: unknown; modelUsed: string }> {
  const modelsToTry = [PRIMARY_MODEL, FALLBACK_MODEL];
  let lastErr: unknown;

  for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
    const model = modelsToTry[mIdx];
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          ...params,
          model,
        } as Parameters<typeof ai.interactions.create>[0]);
        return { interaction, modelUsed: model };
      } catch (err) {
        lastErr = err;
        console.error(`[Chameleon] Gemini call failed (model=${model}, attempt=${attempt + 1}):`, err);
        if (isQuotaOrRateError(err)) {
          if (attempt === 0) {
            await sleep(1800);
            continue;
          }
          // Try fallback model on persistent 429
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr;
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function extractCitationsFromInteraction(interaction: unknown): {
  sources: CitationSource[];
  searchQueries: string[];
} {
  const seenUrls = new Set<string>();
  const sources: CitationSource[] = [];
  const searchQueries: string[] = [];

  const addSource = (title: string | undefined, url: string | undefined) => {
    if (!url || !url.startsWith('http') || seenUrls.has(url)) return;
    seenUrls.add(url);
    const domain = extractDomain(url);
    const isReddit = domain.includes('reddit.com') || url.toLowerCase().includes('reddit.com');
    sources.push({
      title: (title && title.trim()) || domain,
      url,
      domain,
      isReddit,
    });
  };

  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps ?? [];
  for (const step of steps) {
    if (step.type === 'google_search_call') {
      const args = step.arguments as { queries?: string[] } | undefined;
      if (Array.isArray(args?.queries)) {
        for (const q of args.queries) {
          if (typeof q === 'string' && !searchQueries.includes(q)) {
            searchQueries.push(q);
          }
        }
      }
    }

    if (step.type === 'google_search_result') {
      const result = step.result as
        | Array<{ title?: string; url?: string }>
        | { results?: Array<{ title?: string; url?: string }> }
        | undefined;
      const items = Array.isArray(result) ? result : result?.results ?? [];
      for (const item of items) {
        addSource(item.title, item.url);
      }
    }

    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        const annotations = block.annotations as Array<Record<string, unknown>> | undefined;
        if (Array.isArray(annotations)) {
          for (const ann of annotations) {
            if (ann.type === 'url_citation' || typeof ann.url === 'string') {
              addSource(
                typeof ann.title === 'string' ? ann.title : undefined,
                typeof ann.url === 'string' ? ann.url : undefined
              );
            }
          }
        }
      }
    }
  }

  return { sources, searchQueries };
}

/**
 * Free fallback research fetcher when Google Search grounding is unavailable on a Free Tier key.
 * Queries public community resume discussions directly so live web context is still grounded.
 */
async function fetchPublicCommunityResearch(queryText: string): Promise<{
  snippetsText: string;
  sources: CitationSource[];
}> {
  const cleanQuery = queryText
    .replace(/[^\w\s+-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 6)
    .join(' ');

  if (!cleanQuery) return { snippetsText: '', sources: [] };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const url = `https://www.reddit.com/r/resumes+EngineeringResumes+jobs+cscareerquestions/search.json?q=${encodeURIComponent(
      `${cleanQuery} resume OR cv`
    )}&restrict_sr=1&sort=relevance&limit=6`;

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'ChameleonCVResearch/1.0',
        Accept: 'application/json',
      },
    });
    clearTimeout(timer);

    if (!res.ok) return { snippetsText: '', sources: [] };
    const json = (await res.json()) as {
      data?: {
        children?: Array<{
          data?: { title?: string; selftext?: string; permalink?: string; subreddit?: string };
        }>;
      };
    };

    const posts = json.data?.children ?? [];
    const sources: CitationSource[] = [];
    const lines: string[] = [];

    for (const post of posts) {
      const d = post.data;
      if (!d?.title || !d.permalink) continue;
      const fullUrl = `https://www.reddit.com${d.permalink}`;
      sources.push({
        title: d.title.slice(0, 90),
        url: fullUrl,
        domain: 'reddit.com',
        isReddit: true,
      });
      const excerpt = (d.selftext ?? '').replace(/\s+/g, ' ').slice(0, 260);
      lines.push(`- [${d.subreddit ?? 'community'}] ${d.title}${excerpt ? `: ${excerpt}` : ''}`);
    }

    return {
      snippetsText: lines.join('\n'),
      sources,
    };
  } catch {
    return { snippetsText: '', sources: [] };
  }
}

function buildCvInputBlocks(cvText: string, cvAttachment: AttachmentPayload | null): InputBlock[] {
  const blocks: InputBlock[] = [];
  if (cvAttachment?.kind === 'pdf' && cvAttachment.base64) {
    blocks.push({
      type: 'document',
      data: cvAttachment.base64,
      mime_type: 'application/pdf',
    });
  } else if (cvAttachment?.kind === 'image' && cvAttachment.base64) {
    blocks.push({
      type: 'image',
      data: cvAttachment.base64,
      mime_type: cvAttachment.mimeType,
    });
  }

  if (cvAttachment?.kind === 'docx' && cvAttachment.docxParagraphs?.length) {
    const indexed = cvAttachment.docxParagraphs.map((p) => `[P${p.index}] ${p.text}`).join('\n');
    blocks.push({
      type: 'text',
      text: `[ORIGINAL DOCX TEMPLATE PARAGRAPHS — FILE: ${cvAttachment.name}]\n${indexed}`,
    });
  } else if (cvAttachment?.textContent) {
    blocks.push({
      type: 'text',
      text: `[ORIGINAL CV FILE (${cvAttachment.kind.toUpperCase()}): ${cvAttachment.name}]\n${cvAttachment.textContent}`,
    });
  }

  if (cvText.trim() && (!cvAttachment?.textContent || cvText.trim() !== cvAttachment.textContent.trim())) {
    blocks.push({ type: 'text', text: `[CANDIDATE CV TEXT]\n${cvText.trim()}` });
  }
  return blocks;
}

function safeParseJson<T>(raw: string | null | undefined, label: string): T {
  if (!raw) throw new Error(`Gemini returned an empty response during ${label}.`);
  const trimmed = raw.trim();
  const unwrapped = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    : trimmed;
  return JSON.parse(unwrapped) as T;
}

const SUB_SCORES_SCHEMA = {
  type: 'object',
  properties: {
    skillsMatch: { type: 'integer' },
    experienceRelevance: { type: 'integer' },
    atsAndImpact: { type: 'integer' },
    roleBenchmarkFit: { type: 'integer' },
  },
  required: ['skillsMatch', 'experienceRelevance', 'atsAndImpact', 'roleBenchmarkFit'],
};

const FIT_AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    roleTitle: { type: 'string' },
    companyName: { type: 'string' },
    verdict: { type: 'string', enum: ['perfect_fit', 'minor_polish', 'needs_tailoring'] },
    matchScore: { type: 'integer' },
    ratingLabel: { type: 'string' },
    subScores: SUB_SCORES_SCHEMA,
    detectedTemplate: {
      type: 'object',
      properties: {
        layout: { type: 'string', enum: ['single_column', 'two_column_left', 'two_column_right'] },
        headerStyle: { type: 'string', enum: ['centered', 'left_aligned', 'colored_banner'] },
        fontFamily: { type: 'string', enum: ['sans', 'serif', 'mono'] },
        primaryColorHex: { type: 'string' },
        accentColorHex: { type: 'string' },
        dividerStyle: { type: 'string', enum: ['thin_line', 'thick_accent', 'uppercase_clean', 'shaded_bar'] },
        sectionOrder: { type: 'array', items: { type: 'string' } },
        sidebarSections: { type: 'array', items: { type: 'string' } },
        templateSummary: { type: 'string' },
      },
      required: [
        'layout',
        'headerStyle',
        'fontFamily',
        'primaryColorHex',
        'accentColorHex',
        'dividerStyle',
        'sectionOrder',
        'sidebarSections',
        'templateSummary',
      ],
    },
    shouldLeaveAsIs: { type: 'boolean' },
    verdictHeadline: { type: 'string' },
    verdictExplanation: { type: 'string' },
    redditAndWebTakeaways: { type: 'array', items: { type: 'string' } },
    formattingConsensus: { type: 'array', items: { type: 'string' } },
    redFlagsToAvoid: { type: 'array', items: { type: 'string' } },
    strengths: { type: 'array', items: { type: 'string' } },
    atsKeywordsMatched: { type: 'array', items: { type: 'string' } },
    atsKeywordsMissing: { type: 'array', items: { type: 'string' } },
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          skillOrRequirement: { type: 'string' },
          importance: { type: 'string', enum: ['critical', 'high', 'nice_to_have'] },
          currentCvStatus: { type: 'string' },
          questionForUser: { type: 'string' },
          suggestedEvidenceHint: { type: 'string' },
        },
        required: [
          'id',
          'skillOrRequirement',
          'importance',
          'currentCvStatus',
          'questionForUser',
          'suggestedEvidenceHint',
        ],
      },
    },
  },
  required: [
    'roleTitle',
    'companyName',
    'verdict',
    'matchScore',
    'ratingLabel',
    'subScores',
    'detectedTemplate',
    'shouldLeaveAsIs',
    'verdictHeadline',
    'verdictExplanation',
    'redditAndWebTakeaways',
    'formattingConsensus',
    'redFlagsToAvoid',
    'strengths',
    'atsKeywordsMatched',
    'atsKeywordsMissing',
    'gaps',
  ],
};

const TAILOR_RESULT_SCHEMA = {
  type: 'object',
  properties: {
    newMatchScore: { type: 'integer' },
    newSubScores: SUB_SCORES_SCHEMA,
    tailoringModeUsed: {
      type: 'string',
      enum: ['evidence_enriched', 'writing_only', 'plausible_stretch', 'light_polish'],
    },
    preservedFormat: {
      type: 'string',
      enum: ['docx_inplace', 'latex_inplace', 'pdf_replica', 'text_inplace'],
    },
    templatePreservationNote: { type: 'string' },
    executiveNote: { type: 'string' },
    skillsHighlighted: { type: 'array', items: { type: 'string' } },
    transparencyReport: { type: 'string' },
    interviewPrepTips: { type: 'array', items: { type: 'string' } },
    changesMade: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string' },
          beforeSnippet: { type: 'string' },
          afterSnippet: { type: 'string' },
          reason: { type: 'string' },
          tag: {
            type: 'string',
            enum: [
              'achievement',
              'keyword',
              'reframing',
              'highlight',
              'reddit_consensus',
              'plausible_addition',
            ],
          },
          isSubtleAddition: { type: 'boolean' },
        },
        required: ['section', 'beforeSnippet', 'afterSnippet', 'reason', 'tag', 'isSubtleAddition'],
      },
    },
    docxReplacements: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          paragraphIndex: { type: 'integer' },
          originalText: { type: 'string' },
          newText: { type: 'string' },
        },
        required: ['paragraphIndex', 'originalText', 'newText'],
      },
    },
    preservedRawText: { type: 'string' },
    headerBlock: {
      type: 'object',
      properties: {
        fullName: { type: 'string' },
        headline: { type: 'string' },
        contactLine: { type: 'string' },
      },
      required: ['fullName', 'headline', 'contactLine'],
    },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          placement: { type: 'string', enum: ['main', 'sidebar'] },
          entries: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                subtitle: { type: 'string' },
                meta: { type: 'string' },
                paragraphText: { type: 'string' },
                bullets: { type: 'array', items: { type: 'string' } },
              },
              required: ['title', 'subtitle', 'meta', 'paragraphText', 'bullets'],
            },
          },
        },
        required: ['heading', 'placement', 'entries'],
      },
    },
  },
  required: [
    'newMatchScore',
    'newSubScores',
    'tailoringModeUsed',
    'preservedFormat',
    'templatePreservationNote',
    'executiveNote',
    'skillsHighlighted',
    'transparencyReport',
    'interviewPrepTips',
    'changesMade',
    'docxReplacements',
    'preservedRawText',
    'headerBlock',
    'sections',
  ],
};

const COMBINED_ANALYZE_AND_TAILOR_SCHEMA = {
  type: 'object',
  properties: {
    audit: FIT_AUDIT_SCHEMA,
    tailorResult: TAILOR_RESULT_SCHEMA,
  },
  required: ['audit', 'tailorResult'],
};

function determinePreservedFormat(cvAttachment: AttachmentPayload | null): PreservedFormat {
  if (cvAttachment?.kind === 'docx' && cvAttachment.docxParagraphs?.length) return 'docx_inplace';
  if (cvAttachment?.kind === 'latex') return 'latex_inplace';
  if (cvAttachment?.kind === 'pdf' || cvAttachment?.kind === 'image') return 'pdf_replica';
  return 'text_inplace';
}

function getTemplateInstructions(
  preservedFormat: PreservedFormat,
  sectionOrder?: string[],
  sidebarSections?: string[]
): string {
  switch (preservedFormat) {
    case 'docx_inplace':
      return `ORIGINAL TEMPLATE PRESERVATION — IN-PLACE DOCX PATCHING (CRITICAL):
- Set \`preservedFormat = "docx_inplace"\`.
- Populate \`docxReplacements\` with ONLY the paragraphs whose content should be updated (\`paragraphIndex\`, \`originalText\`, \`newText\`).
- Keep each \`newText\` close in length (~90%–115%) to \`originalText\` so page count, columns, tables, and spacing NEVER break!
- Also populate \`headerBlock\` and \`sections\` faithfully mirroring the updated CV, and leave \`preservedRawText\` as "".`;
    case 'latex_inplace':
      return `ORIGINAL TEMPLATE PRESERVATION — IN-PLACE LATEX (.tex) EDITING (CRITICAL):
- Set \`preservedFormat = "latex_inplace"\`.
- Preserve 100% of the user's original LaTeX preamble, packages, custom commands, spacing, and macros!
- Output the COMPLETE edited LaTeX source in \`preservedRawText\`, changing ONLY the resume text inside the macros/items.
- Leave \`docxReplacements\` as []. Also populate \`headerBlock\` and \`sections\` accurately.`;
    case 'pdf_replica':
      return `ORIGINAL TEMPLATE PRESERVATION — FAITHFUL PDF TEMPLATE REPLICA (CRITICAL):
- Set \`preservedFormat = "pdf_replica"\`.
- Respect the EXACT section headings and EXACT original top-to-bottom order${
        sectionOrder?.length ? `: ${JSON.stringify(sectionOrder)} (sidebar: ${JSON.stringify(sidebarSections ?? [])})` : ' from the uploaded PDF'
      }.
- Leave \`docxReplacements\` as [] and \`preservedRawText\` as "".`;
    default:
      return `ORIGINAL TEMPLATE PRESERVATION — EXACT ORIGINAL TEXT/MARKDOWN STRUCTURE (CRITICAL):
- Set \`preservedFormat = "text_inplace"\`.
- Preserve the user's EXACT original section titles, section order, line structure, separators, and bullet markers in \`preservedRawText\`, editing ONLY the resume information inside.
- Also populate \`headerBlock\` and \`sections\` mirroring those exact original section headings in their exact original order. Leave \`docxReplacements\` as [].`;
  }
}

export async function GET(): Promise<Response> {
  return Response.json({
    serverKeyConfigured: Boolean(resolveServerApiKey()),
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const action = String(body.action ?? '');
    const apiKey = getApiKey(typeof body.clientApiKey === 'string' ? body.clientApiKey : undefined);
    const ai = new GoogleGenAI({ apiKey });

    if (action === 'test') {
      const { interaction } = await createInteractionWithResilience(ai, {
        input: 'Reply with exactly: READY',
        store: false,
      });
      const text = (interaction as { output_text?: string }).output_text ?? 'READY';
      return Response.json({ ok: true, reply: text.trim() });
    }

    // Streamlined 1-shot research helper (tries Google Search grounding first; falls back seamlessly on Free Tier)
    if (action === 'research') {
      const jobOffer = String(body.jobOffer ?? '');
      const roleHint = String(body.roleHint ?? '');
      const companyHint = String(body.companyHint ?? '');

      const searchPrompt = `You are a world-class technical & executive recruiter and resume strategist.
Use Google Search to research online hiring guides and community resume discussions for the BEST possible CV strategy for this exact job offer.

${roleHint ? `Target Role Hint: ${roleHint}` : ''}
${companyHint ? `Target Company Hint: ${companyHint}` : ''}

JOB OFFER:
"""
${jobOffer.slice(0, 10000)}
"""

Synthesize a concise, practical brief covering:
1. What candidates who landed interviews for this role did best on their CVs.
2. Must-have ATS keywords and recruiter signals.
3. Top-third content priorities and common rejection red flags.`;

      try {
        // Attempt paid/grounded Google Search tool first
        const interaction = await ai.interactions.create({
          model: PRIMARY_MODEL,
          input: searchPrompt,
          tools: [{ type: 'google_search' }],
          store: false,
        });
        const { sources, searchQueries } = extractCitationsFromInteraction(interaction);
        const rawReport = (interaction.output_text ?? '').trim();
        if (rawReport) {
          return Response.json({ rawReport, sources, searchQueries });
        }
      } catch (searchErr) {
        console.warn('[Chameleon] Google Search grounding unavailable on this tier, using live community fallback:', searchErr);
      }

      // Free-tier safe fallback: live public community fetch (0 Gemini quota!) + grounded context
      const fallbackQuery = roleHint || jobOffer.split('\n')[0]?.slice(0, 80) || 'software engineer';
      const community = await fetchPublicCommunityResearch(fallbackQuery);
      return Response.json({
        rawReport: community.snippetsText
          ? `Live community hiring discussions gathered for "${fallbackQuery}":\n${community.snippetsText}`
          : `Role benchmark context derived from job description for "${fallbackQuery}".`,
        sources: community.sources,
        searchQueries: [fallbackQuery],
      });
    }

    // Combined Audit + Initial Tailoring in ONE single Gemini call (cuts quota/latency in half!)
    if (action === 'analyze_and_tailor') {
      const cvText = String(body.cvText ?? '');
      const cvAttachment = (body.cvAttachment ?? null) as AttachmentPayload | null;
      const jobOffer = String(body.jobOffer ?? '');
      const researchReport = String(body.researchReport ?? '');
      const preservedFormat = determinePreservedFormat(cvAttachment);

      const cvBlocks = buildCvInputBlocks(cvText, cvAttachment);
      if (cvBlocks.length === 0) {
        return Response.json({ error: 'Please upload your CV before continuing.' }, { status: 400 });
      }

      const instructionBlock: InputBlock = {
        type: 'text',
        text: `You are Chameleon, an elite CV evaluator, ATS strategist, and editor.
Perform BOTH tasks in ONE structured JSON response:

PART A — HONEST 100-POINT FIT AUDIT (\`audit\`):
1. Rate the candidate's original CV strictly out of 100 (\`matchScore\`) plus 4 sub-scores out of 100 (\`skillsMatch\`, \`experienceRelevance\`, \`atsAndImpact\`, \`roleBenchmarkFit\`).
2. If the original CV is ALREADY a 90+/100 near-perfect match with zero critical/high gaps, set \`verdict = "perfect_fit"\` and \`shouldLeaveAsIs = true\`. Otherwise set \`verdict = "minor_polish"\` or \`"needs_tailoring"\` and list concrete \`gaps\` with helpful questions asking if the user has achievements/proof to support them.
3. Inspect and capture the EXACT original CV template in \`detectedTemplate\` (layout columns, header style, font family, primary/accent hex colors, divider style, and exact section headings in exact original order).

PART B — TAILORED CV INSIDE ORIGINAL TEMPLATE (\`tailorResult\`):
- Edit ONLY the information inside the user's original CV template (never change their template or invent fake facts/employers/degrees).
- Mode: \`writing_only\` (or \`light_polish\` if \`shouldLeaveAsIs\` is true) — elevate matching skills, mirror exact ATS keywords truthfully supported by their CV, sharpen action verbs and impact framing.
- ${getTemplateInstructions(preservedFormat)}

TARGET JOB OFFER:
"""
${jobOffer.slice(0, 12000)}
"""

LIVE WEB HIRING RESEARCH:
"""
${researchReport.slice(0, 8000)}
"""

Evaluate the candidate's CV below and output strictly conforming JSON.`,
      };

      const { interaction } = await createInteractionWithResilience(ai, {
        input: [instructionBlock, ...cvBlocks],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COMBINED_ANALYZE_AND_TAILOR_SCHEMA,
        },
        store: false,
      });

      const parsed = safeParseJson<{
        audit: Record<string, unknown>;
        tailorResult: Record<string, unknown>;
      }>((interaction as { output_text?: string }).output_text, 'Analyze & Tailor');

      return Response.json({
        audit: parsed.audit,
        tailorResult: { ...parsed.tailorResult, preservedFormat },
      });
    }

    // Re-tailor with user achievements, light plausible additions, or strict writing-only
    if (action === 'tailor') {
      const cvText = String(body.cvText ?? '');
      const cvAttachment = (body.cvAttachment ?? null) as AttachmentPayload | null;
      const jobOffer = String(body.jobOffer ?? '');
      const researchReport = String(body.researchReport ?? '');
      const mode = String(body.mode ?? 'writing_only') as TailorMode;
      const audit = body.audit as {
        matchScore: number;
        subScores: { skillsMatch: number; experienceRelevance: number; atsAndImpact: number; roleBenchmarkFit: number };
        detectedTemplate: { templateSummary: string; sectionOrder: string[]; sidebarSections: string[] };
        atsKeywordsMissing: string[];
        gaps: Array<{ id: string; skillOrRequirement: string; importance: string }>;
      };
      const gapAnswers = (body.gapAnswers ?? {}) as Record<string, string>;
      const generalAchievementNote = String(body.generalAchievementNote ?? '');
      const evidenceFiles = (body.evidenceFiles ?? []) as AttachmentPayload[];

      const preservedFormat = determinePreservedFormat(cvAttachment);
      const formattedAnswers = (audit.gaps ?? [])
        .map((gap) => {
          const answer = (gapAnswers[gap.id] ?? '').trim();
          return `- Requirement: ${gap.skillOrRequirement} (${gap.importance})\n  User response: ${answer || '(No achievement supplied)'}`;
        })
        .join('\n');

      const modeInstructions: Record<TailorMode, string> = {
        evidence_enriched: `MODE: EVIDENCE-ENRICHED TAILORING
- Integrate the candidate's real achievements, metrics, and uploaded proof files into the existing sections of their original CV template.
- Apply web hiring research insights (strong action verbs, ATS keywords, quantified impact).
- Do not invent fake facts for unanswered gaps; reframe existing strengths honestly.`,
        writing_only: `MODE: WRITING & SKILL-HIGHLIGHTING ONLY (STRICT FACTUAL MODE)
- NEVER invent jobs, employers, certifications, tools, metrics, or projects not in the original CV.
- Elevate and sharpen the candidate's existing skills and bullet points using strong action verbs, clear impact phrasing, and exact ATS keywords where truthfully supported.`,
        plausible_stretch: `MODE: SMART PLAUSIBLE ADDITIONS (CONTROLLED, HARD-TO-DISPROVE TAILORING)
- The user has explicitly opted to allow light, plausible, hard-to-disprove additions to bridge missing job requirements — WITHOUT going overboard or fabricating verifiable facts.
- STRICT GUARDRAILS (NEVER VIOLATE):
  1. NEVER fabricate verifiable hard facts that background checks or quick lookups catch: DO NOT invent fake employers/companies, fake job titles, fake employment dates, fake university degrees/GPAs, fake published papers, or fake licensed certification IDs.
  2. DO NOT go overboard with grandiose or unbelievable claims.
- ALLOWED SUBTLE, PLAUSIBLE ADDITIONS:
  1. Plausible, hard-to-disprove day-to-day practices inside existing roles/projects (Agile workflows, code reviews, documentation, automated testing habits, profiling/optimization, cross-functional collaboration, CI workflows).
  2. Light familiarity with closely adjacent tools/skills requested by the job offer integrated naturally into Skills or existing project bullets (kept proportional to their real level).
  3. Reasonable, modest estimated impact phrasing where exact internal metrics aren't externally auditable.
- Mark every edit containing a stretched/added detail with \`tag: "plausible_addition"\` and \`isSubtleAddition: true\` in \`changesMade\`, AND include practical \`interviewPrepTips\`.`,
        light_polish: `MODE: LIGHT SURGICAL POLISH
- The CV is already an excellent fit. Keep wording almost identical; make only light surgical ATS & clarity refinements.`,
      };

      const blocks: InputBlock[] = [
        {
          type: 'text',
          text: `You are Chameleon, an elite CV editor.
Your job is to edit ONLY the information inside the user's original CV to maximize fit for the Target Job Offer — while STRICTLY respecting the user's original CV template.

${modeInstructions[mode]}

${getTemplateInstructions(preservedFormat, audit.detectedTemplate.sectionOrder, audit.detectedTemplate.sidebarSections)}

TARGET JOB OFFER:
"""
${jobOffer.slice(0, 12000)}
"""

LIVE WEB HIRING RESEARCH:
"""
${researchReport.slice(0, 8000)}
"""

INITIAL FIT AUDIT:
- Initial Rating: ${audit.matchScore}/100
- Detected Original Template: ${audit.detectedTemplate.templateSummary}
- Original Section Order: ${audit.detectedTemplate.sectionOrder.join(' → ')}
- Missing ATS Keywords: ${audit.atsKeywordsMissing.join(', ')}

CANDIDATE GAP RESPONSES:
${formattedAnswers || '(None)'}

${generalAchievementNote.trim() ? `ADDITIONAL ACHIEVEMENTS / NOTES:\n${generalAchievementNote.trim()}` : ''}

Return strictly valid JSON matching the schema.`,
        },
        ...buildCvInputBlocks(cvText, cvAttachment),
      ];

      if (mode === 'evidence_enriched' && evidenceFiles.length > 0) {
        blocks.push({
          type: 'text',
          text: `SUPPORTING ACHIEVEMENT EVIDENCE UPLOADED BY CANDIDATE (${evidenceFiles.length} file(s)):`,
        });
        for (const ev of evidenceFiles) {
          if (ev.kind === 'pdf' && ev.base64) {
            blocks.push({ type: 'text', text: `[Evidence PDF: ${ev.name}]` });
            blocks.push({ type: 'document', data: ev.base64, mime_type: 'application/pdf' });
          } else if (ev.kind === 'image' && ev.base64) {
            blocks.push({ type: 'text', text: `[Evidence Image: ${ev.name}]` });
            blocks.push({ type: 'image', data: ev.base64, mime_type: ev.mimeType });
          } else if (ev.textContent) {
            blocks.push({ type: 'text', text: `[Evidence File: ${ev.name}]\n${ev.textContent}` });
          }
        }
      }

      const { interaction } = await createInteractionWithResilience(ai, {
        input: blocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: TAILOR_RESULT_SCHEMA,
        },
        store: false,
      });

      const parsed = safeParseJson<Record<string, unknown>>(
        (interaction as { output_text?: string }).output_text,
        'CV Tailoring'
      );
      return Response.json({ ...parsed, preservedFormat });
    }

    return Response.json({ error: `Unknown action: ${action}` }, { status: 400 });
  } catch (err) {
    console.error('[Chameleon] /api/gemini error:', err);
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json({ error: msg }, { status: 500 });
  }
}
