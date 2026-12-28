import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GoogleGenAI } from '@google/genai';

export const maxDuration = 300;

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

interface CoverLetterConfig {
  lengthMode: 'unlimited' | 'char_limit';
  maxChars?: number;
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

function isTimeoutOrTransientError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('abort') ||
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('unavailable') ||
    msg.includes('network')
  );
}

function withHardTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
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
    const perAttemptMs = mIdx === 0 ? 135_000 : 65_000;
    const maxAttempts = mIdx === 0 ? 2 : 1;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const interaction = await withHardTimeout(
          ai.interactions.create({
            generation_config: { thinking_level: 'low' },
            ...params,
            model,
          } as Parameters<typeof ai.interactions.create>[0]),
          perAttemptMs,
          `Gemini (${model})`
        );
        return { interaction, modelUsed: model };
      } catch (err) {
        lastErr = err;
        console.error(`[Chameleon] Gemini call failed (model=${model}, attempt=${attempt + 1}):`, err);
        if (isTimeoutOrTransientError(err)) {
          // Immediately fail over to the faster fallback model instead of stalling
          break;
        }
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

/**
 * Fetches live web & community resume advice (DuckDuckGo web results + Reddit resume threads)
 * without consuming Gemini API quota or triggering Free-Tier grounding errors.
 */
async function fetchLiveWebAndCommunityResearch(queryText: string): Promise<{
  snippetsText: string;
  sources: CitationSource[];
}> {
  const cleanQuery = queryText
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[^\p{L}\p{N}\s+-]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 6)
    .join(' ');

  if (!cleanQuery) return { snippetsText: '', sources: [] };

  const sources: CitationSource[] = [];
  const lines: string[] = [];
  const seenUrls = new Set<string>();

  const addSource = (title: string, url: string, snippet: string, tag: string) => {
    if (!url || !url.startsWith('http') || seenUrls.has(url)) return;
    seenUrls.add(url);
    let domain = url;
    try {
      domain = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      // keep raw
    }
    sources.push({
      title: title.slice(0, 90),
      url,
      domain,
      isReddit: domain.includes('reddit.com'),
    });
    lines.push(`- [${tag}] ${title}${snippet ? `: ${snippet.slice(0, 240)}` : ''}`);
  };

  // Run Reddit community search + DuckDuckGo web search in parallel
  await Promise.allSettled([
    (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const url = `https://www.reddit.com/r/resumes+EngineeringResumes+jobs+cscareerquestions/search.json?q=${encodeURIComponent(
          `${cleanQuery} resume OR cv`
        )}&restrict_sr=1&sort=relevance&limit=5`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ChameleonCV/1.0',
            Accept: 'application/json',
          },
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          data?: {
            children?: Array<{
              data?: { title?: string; selftext?: string; permalink?: string; subreddit?: string };
            }>;
          };
        };
        for (const post of json.data?.children ?? []) {
          const d = post.data;
          if (!d?.title || !d.permalink) continue;
          addSource(
            d.title,
            `https://www.reddit.com${d.permalink}`,
            (d.selftext ?? '').replace(/\s+/g, ' ').trim(),
            d.subreddit ?? 'community'
          );
        }
      } finally {
        clearTimeout(timer);
      }
    })(),
    (async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(
          `${cleanQuery} CV resume tips what employers look for`
        )}`;
        const res = await fetch(ddgUrl, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Accept: 'text/html',
          },
        });
        if (!res.ok) return;
        const html = await res.text();
        const resultRegex =
          /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]+class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/gi;
        let match: RegExpExecArray | null;
        let count = 0;
        while ((match = resultRegex.exec(html)) !== null && count < 5) {
          let href = match[1];
          const uddg = href.match(/uddg=([^&]+)/);
          if (uddg) href = decodeURIComponent(uddg[1]);
          const title = match[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          const snippet = (match[3] ?? '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          if (title && href.startsWith('http')) {
            addSource(title, href, snippet, 'web');
            count++;
          }
        }
      } finally {
        clearTimeout(timer);
      }
    })(),
  ]);

  return {
    snippetsText: lines.join('\n'),
    sources: sources.slice(0, 8),
  };
}

async function resolveJobOfferText(rawJobOffer: string): Promise<string> {
  const trimmed = rawJobOffer.trim();
  const urlMatch = trimmed.match(/https?:\/\/[^\s"'<>]+/i);
  if (!urlMatch) return trimmed;

  const isBareUrlOnly = trimmed.replace(urlMatch[0], '').trim().length < 40;

  // If the user pasted a job URL (alone or with short notes), fetch the posting text server-side
  if (trimmed.length < 400) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(urlMatch[0], {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,text/plain',
          'Accept-Language': 'en-US,en;q=0.9,de;q=0.8',
        },
      });
      if (res.ok) {
        const html = (await withHardTimeout(res.text(), 5000, 'Job URL body read')).slice(0, 250_000);
        const cleaned = html
          .replace(/<script[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style[\s\S]*?<\/style>/gi, ' ')
          .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
          .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&quot;/gi, '"')
          .replace(/&#39;/gi, "'")
          .replace(/\s+/g, ' ')
          .trim();
        const lower = cleaned.toLowerCase();
        const looksBlocked =
          cleaned.length < 220 ||
          lower.includes('enable javascript') ||
          lower.includes('captcha') ||
          lower.includes('sign in to view') ||
          lower.includes('join linkedin');

        if (!looksBlocked) {
          return `[FETCHED FROM JOB OFFER URL: ${urlMatch[0]}]\n${cleaned.slice(0, 11000)}\n\n[USER NOTES]\n${trimmed}`;
        }
      }
    } catch {
      // Handled below
    } finally {
      clearTimeout(timer);
    }

    if (isBareUrlOnly) {
      throw new Error(
        'Could not read that job link directly (the site may require login, JavaScript rendering, or block automated access). Please copy & paste the job description text instead so your CV & cover letter stay accurate.'
      );
    }
  }

  return trimmed;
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
        templateArchetype: {
          type: 'string',
          enum: ['europass', 'classic_clean', 'modern_sidebar', 'colored_banner', 'minimal'],
        },
        layout: { type: 'string', enum: ['single_column', 'two_column_left', 'two_column_right'] },
        headerStyle: {
          type: 'string',
          enum: ['europass_soft_band', 'centered', 'left_aligned', 'colored_banner'],
        },
        headerBgHex: { type: 'string' },
        headerTextHex: { type: 'string' },
        fontFamily: { type: 'string', enum: ['sans', 'serif', 'mono'] },
        primaryColorHex: { type: 'string' },
        accentColorHex: { type: 'string' },
        dividerStyle: { type: 'string', enum: ['thin_line', 'thick_accent', 'uppercase_clean', 'shaded_bar'] },
        sectionMarker: { type: 'string', enum: ['dot', 'none', 'left_bar'] },
        hasProfilePhoto: { type: 'boolean' },
        photoShape: { type: 'string', enum: ['circle', 'rounded', 'square'] },
        photoPosition: { type: 'string', enum: ['left', 'right', 'none'] },
        sectionOrder: { type: 'array', items: { type: 'string' } },
        sidebarSections: { type: 'array', items: { type: 'string' } },
        templateSummary: { type: 'string' },
      },
      required: [
        'templateArchetype',
        'layout',
        'headerStyle',
        'headerBgHex',
        'headerTextHex',
        'fontFamily',
        'primaryColorHex',
        'accentColorHex',
        'dividerStyle',
        'sectionMarker',
        'hasProfilePhoto',
        'photoShape',
        'photoPosition',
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
          table: {
            type: 'object',
            properties: {
              headers: { type: 'array', items: { type: 'string' } },
              rows: {
                type: 'array',
                items: { type: 'array', items: { type: 'string' } },
              },
              footnote: { type: 'string' },
            },
            required: ['headers', 'rows', 'footnote'],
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

const COVER_LETTER_SCHEMA = {
  type: 'object',
  properties: {
    score: { type: 'integer' },
    subScores: {
      type: 'object',
      properties: {
        roleAlignment: { type: 'integer' },
        hookAndStory: { type: 'integer' },
        toneAndClarity: { type: 'integer' },
        atsAndImpact: { type: 'integer' },
      },
      required: ['roleAlignment', 'hookAndStory', 'toneAndClarity', 'atsAndImpact'],
    },
    executiveNote: { type: 'string' },
    transparencyReport: { type: 'string' },
    keyAnglesHighlighted: { type: 'array', items: { type: 'string' } },
    senderName: { type: 'string' },
    senderContact: { type: 'string' },
    dateLine: { type: 'string' },
    recipientBlock: { type: 'string' },
    subjectLine: { type: 'string' },
    salutation: { type: 'string' },
    paragraphs: { type: 'array', items: { type: 'string' } },
    closing: { type: 'string' },
    signatureName: { type: 'string' },
  },
  required: [
    'score',
    'subScores',
    'executiveNote',
    'transparencyReport',
    'keyAnglesHighlighted',
    'senderName',
    'senderContact',
    'dateLine',
    'recipientBlock',
    'subjectLine',
    'salutation',
    'paragraphs',
    'closing',
    'signatureName',
  ],
};

const COMBINED_ANALYZE_AND_TAILOR_SCHEMA = {
  type: 'object',
  properties: {
    audit: FIT_AUDIT_SCHEMA,
    tailorResult: TAILOR_RESULT_SCHEMA,
    coverLetter: COVER_LETTER_SCHEMA,
  },
  required: ['audit', 'tailorResult', 'coverLetter'],
};

const COMBINED_RETAILOR_SCHEMA = {
  type: 'object',
  properties: {
    tailorResult: TAILOR_RESULT_SCHEMA,
    coverLetter: COVER_LETTER_SCHEMA,
  },
  required: ['tailorResult', 'coverLetter'],
};

function getTodayFormattedDate(): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Europe/Vienna',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function stripEmDashes(text: string): string {
  return text
    .replace(/(\d)\s*–\s*(\d)/g, '$1-$2')
    .replace(/\s*—\s*/g, ', ')
    .replace(/\s+–\s+/g, ', ')
    .replace(/\s*--\s*/g, ', ')
    .replace(/,\s*,/g, ',')
    .replace(/\(\s*,\s*/g, '(')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function sanitizeCoverLetter(
  cl: Record<string, unknown>,
  todayDate: string,
  forceTodayDate = true
): Record<string, unknown> {
  const cleanStr = (v: unknown) => (typeof v === 'string' ? stripEmDashes(v) : v);
  const paragraphs = Array.isArray(cl.paragraphs)
    ? cl.paragraphs.map((p) => (typeof p === 'string' ? stripEmDashes(p) : p))
    : cl.paragraphs;
  const subjectLine =
    typeof cl.subjectLine === 'string'
      ? cl.subjectLine.replace(/\s*[—–]\s*/g, ' - ').replace(/\s*--\s*/g, ' - ').trim()
      : cl.subjectLine;

  return {
    ...cl,
    dateLine: forceTodayDate ? todayDate : cleanStr(cl.dateLine),
    subjectLine,
    salutation: cleanStr(cl.salutation),
    paragraphs,
    closing: cleanStr(cl.closing),
    executiveNote: cleanStr(cl.executiveNote),
    transparencyReport: cleanStr(cl.transparencyReport),
  };
}

function getCoverLetterInstructions(config?: CoverLetterConfig, todayDate = getTodayFormattedDate()): string {
  const isCharLimited =
    config?.lengthMode === 'char_limit' &&
    typeof config.maxChars === 'number' &&
    config.maxChars >= 150;
  const maxChars = isCharLimited ? Math.min(20000, Math.max(150, Math.round(config!.maxChars!))) : 0;

  return `PART C — WORLD-CLASS 1-PAGE TAILORED COVER LETTER (\`coverLetter\`):
- Write an authentic, sharp, hiring-manager-ready cover letter tailored to THIS exact job offer and 100% consistent with the tailored CV (same framing, same shift/schedule availability, zero contradictions).
- **EXACT DATE (CRITICAL):** Set \`dateLine\` to **${todayDate}** (today's real date). NEVER invent or guess another date!
- **STRICT PUNCTUATION RULE — ZERO EM DASHES:** NEVER use em dashes (\`—\`), en dashes (\`–\`) as sentence pauses, or double hyphens (\`--\`) anywhere in the cover letter! Use standard commas, periods, colons, or clean sentence breaks so the writing reads 100% naturally human.
- **ALWAYS FIT CLEANLY ON 1 SINGLE PAGE!**
- ${
    isCharLimited
      ? `**STRICT CHARACTER LIMIT — HARD CAP: ${maxChars} CHARACTERS!**
  * The combined letter body (\`salutation\` + all \`paragraphs\` + \`closing\` + \`signatureName\`, including spaces and blank lines between paragraphs) MUST BE **STRICTLY <= ${maxChars} CHARACTERS**!
  * Aim for ${Math.round(maxChars * 0.85)}–${Math.round(maxChars * 0.96)} characters so it packs maximum punch while NEVER exceeding ${maxChars} characters!
  * Adjust paragraph count naturally to fit ${maxChars} characters (e.g., 1–2 concise paragraphs if <= 800 chars; 3 tight paragraphs if 1000–2000 chars).`
      : `**LENGTH (UNLIMITED — 1 CRISP PAGE):**
  * Write a punchy, high-impact **1-page** cover letter of **260–360 words** (3–4 clean, well-paced paragraphs) that fits comfortably on a single A4 page with generous margins and never spills onto Page 2.`
  }
- **CANDIDATE MOTIVATION & CONDITIONAL TALKING POINTS (CHECK THE UPLOADED CV):**
  * If the uploaded CV belongs to **Farouk Aziz** (the student from Tunisia who studied in Hungary and moved to Austria):
    - **ALWAYS INCLUDE (woven naturally & professionally, NEVER overly personal, emotional, or sympathy-seeking):**
      1. Note concisely and confidently that as a **fee-paying international student supported by his single mother**, he is deeply driven to succeed, build his own independence, and make her proud through dependable, high-standard work. Keep the framing strictly professional and forward-looking so hiring managers read strong motivation, accountability, and work ethic rather than a personal story.
      2. Highlight his proven independence and goal orientation by **specifically naming all three countries** (NEVER generalize to just "Europe"): **moving independently from Tunisia to study in Hungary, succeeding academically there, and earning his next step moving to Austria** for his Master's.
    - **INCLUDE WHEN RELEVANT TO THE JOB OFFER:**
      1. If the job offer mentions **teamwork, collaboration, or working with others**, highlight his **university group projects** and **hackathon** experience.
      2. If the job offer mentions **extra initiatives, achievements, academic excellence, or going above and beyond**, highlight participating in **conferences** and **winning/placing at the TDK conference** alongside his active participation.
      3. If the job offer mentions **creativity, problem-solving, organization, or task management**, highlight his **internship** experience managing tasks effectively and bringing creative, practical solutions (keep it natural without inventing a fake company name or fake dates).
  * If the uploaded CV belongs to a different candidate, draw naturally on that candidate's own CV background and motivation instead.
- **TONE & WRITING QUALITY (NO AI CLICHÉS!):**
  * NEVER open with robotic filler like "I am writing to express my keen interest in..." or "I am thrilled to apply for...". Open directly with a specific, natural hook connecting the candidate's real strengths to what this company needs!
  * Mirror the same natural, hard-to-disprove subtle boost rules as the CV: NEVER invent fake employers, fake degrees, fake languages, or "which company did you work at?" traps!
  * For cross-field / non-technical jobs (like hotel cleaning, retail, hospitality), keep the letter warm, practical, reliable, and focused on work ethic, tidiness, punctuality, discretion, and shift availability (NOT AI/ML jargon), while still naturally highlighting his independence (Tunisia to Hungary to Austria) and strong motivation as a self-funded student.
  * For technical / student / product / AI roles, spotlight relevant real projects, tools, ownership, and measurable impact clearly.
  * Populate \`senderName\` and \`senderContact\` cleanly from the CV, \`dateLine\` as **${todayDate}**, \`recipientBlock\` with the company name/hiring team, \`subjectLine\` with the exact role title (using a normal hyphen \`-\` if needed, never an em dash), \`salutation\` (e.g. "Dear Hiring Team,"), \`paragraphs\`, \`closing\` (e.g. "Best regards,"), and \`signatureName\`.
  * Rate the cover letter honestly out of 100 (\`score\`) plus 4 sub-scores out of 100 (\`roleAlignment\`, \`hookAndStory\`, \`toneAndClarity\`, \`atsAndImpact\`), and explain your strategy clearly in \`executiveNote\` and \`transparencyReport\`.`;
}

function determinePreservedFormat(cvAttachment: AttachmentPayload | null): PreservedFormat {
  if (cvAttachment?.kind === 'docx' && cvAttachment.docxParagraphs?.length) return 'docx_inplace';
  if (cvAttachment?.kind === 'latex') return 'latex_inplace';
  if (cvAttachment?.kind === 'pdf' || cvAttachment?.kind === 'image') return 'pdf_replica';
  return 'text_inplace';
}

function getTemplateInstructions(
  preservedFormat: PreservedFormat,
  sectionOrder?: string[],
  _sidebarSections?: string[]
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
- Accurately inspect the uploaded PDF's visual design:
  * If it is a Europass CV (light lavender/tinted header band, circular photo on left, purple dot bullets before section headings, CEFR language table): set \`templateArchetype = "europass"\`, \`headerStyle = "europass_soft_band"\`, \`headerBgHex = "#F5F2F7"\`, \`headerTextHex = "#1F2937"\`, \`primaryColorHex = "#4E2A64"\`, \`accentColorHex = "#6E3C8B"\`, \`sectionMarker = "dot"\`, \`hasProfilePhoto = true\`, \`photoShape = "circle"\`, \`photoPosition = "left"\`. NEVER turn a light Europass header into a dark solid banner!
  * For any other PDF: detect the TRUE \`headerBgHex\` (use "#FFFFFF" if white background!), \`headerTextHex\`, \`primaryColorHex\`, \`accentColorHex\`, \`hasProfilePhoto\`, \`photoShape\`, \`photoPosition\`, and \`sectionMarker\`.
- If the original CV has a structured table (such as Europass LANGUAGE SKILLS), put that exact table inside \`section.table\` (\`headers\`, \`rows\`, \`footnote\`) instead of flattening it into bullet points!
  * **EUROPASS LANGUAGE TABLE RULE (CRITICAL):** \`table.headers\` MUST ALWAYS be all 6 columns starting with \`"Language"\`: \`["Language", "Listening", "Reading", "Spoken production", "Spoken interaction", "Writing"]\`, and every row in \`table.rows\` MUST start with the uppercase language name (e.g. \`["ENGLISH", "C1", "C1", "B2", "B2", "B2"]\`, \`["FRENCH", "C1", "C1", "B1", "B1", "B1"]\`). NEVER omit the \`Language\` column! Put \`Mother tongue(s): ...\` and \`Other language(s):\` in \`entries[0].paragraphText\` (on two separate lines), and keep only the CEFR legend (\`Levels: A1 and A2: Basic user...\`) in \`table.footnote\`!
- **HEADER RULE (CRITICAL):** NEVER add or invent a subtitle/tagline (\`headerBlock.headline\`) under the candidate's name if the original CV does not have one — set \`headerBlock.headline\` to \`""\`! NEVER put the target job title under their name on Europass or any CV that only shows the candidate's name!
- **CONTACT & LINKS PRESERVATION (CRITICAL):** Keep ALL of the candidate's real header contact details (Date of birth, Place of birth, Nationality, Phone, Email, Website, LinkedIn, GitHub, Address) intact in \`headerBlock.contactLine\` using \`Label: value | Label: value\` pairs — NEVER drop LinkedIn, GitHub, Website, or Address!
- Keep the visual styling and structure faithful to the original template${
        sectionOrder?.length ? ` (${JSON.stringify(sectionOrder)})` : ''
      }. When a section is completely irrelevant to a non-related target job (e.g., heavy ML conferences for a hotel cleaning job), you MAY trim or omit irrelevant technical clutter so the CV stays clean, concise, and laser-focused on getting hired!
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
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 132_000 } });

    if (action === 'test') {
      const { interaction } = await createInteractionWithResilience(ai, {
        input: 'Reply with exactly: READY',
        store: false,
      });
      const text = (interaction as { output_text?: string }).output_text ?? 'READY';
      return Response.json({ ok: true, reply: text.trim() });
    }

    // Live web & community research + job URL resolution
    if (action === 'research') {
      const rawJobOffer = String(body.jobOffer ?? '');
      const roleHint = String(body.roleHint ?? '');
      const jobOffer = await resolveJobOfferText(rawJobOffer);

      const fallbackQuery =
        roleHint ||
        jobOffer
          .replace(/\[FETCHED FROM JOB OFFER URL:[^\]]+\]/i, '')
          .replace(/https?:\/\/\S+/gi, ' ')
          .split('\n')[0]
          ?.slice(0, 80) ||
        'CV tips';
      const research = await fetchLiveWebAndCommunityResearch(fallbackQuery);
      return Response.json({
        rawReport: research.snippetsText
          ? `Live web & community hiring research gathered for "${fallbackQuery}":\n${research.snippetsText}`
          : `Hiring benchmark context derived directly from job offer for "${fallbackQuery}".`,
        sources: research.sources,
        searchQueries: [fallbackQuery],
      });
    }

    // Combined Research + Audit + Initial CV Tailoring + Cover Letter in ONE single fast call
    if (action === 'analyze_and_tailor') {
      const cvText = String(body.cvText ?? '');
      const cvAttachment = (body.cvAttachment ?? null) as AttachmentPayload | null;
      const roleHint = String(body.roleHint ?? '');
      const coverLetterConfig = (body.coverLetterConfig ?? { lengthMode: 'unlimited' }) as CoverLetterConfig;
      const jobOffer = await resolveJobOfferText(String(body.jobOffer ?? ''));
      const preservedFormat = determinePreservedFormat(cvAttachment);

      const cvBlocks = buildCvInputBlocks(cvText, cvAttachment);
      if (cvBlocks.length === 0) {
        return Response.json({ error: 'Please upload your CV before continuing.' }, { status: 400 });
      }

      // Silently gather live web & community context in parallel before Gemini runs
      const fallbackQuery =
        roleHint ||
        jobOffer
          .replace(/\[FETCHED FROM JOB OFFER URL:[^\]]+\]/i, '')
          .replace(/https?:\/\/\S+/gi, ' ')
          .split('\n')[0]
          ?.slice(0, 80) ||
        'CV tips';
      const research = await fetchLiveWebAndCommunityResearch(fallbackQuery);
      const researchReport =
        String(body.researchReport ?? '').trim() ||
        (research.snippetsText
          ? `Live web & community hiring research gathered for "${fallbackQuery}":\n${research.snippetsText}`
          : `Hiring benchmark context derived directly from job offer for "${fallbackQuery}".`);

      const instructionBlock: InputBlock = {
        type: 'text',
        text: `You are Chameleon, an elite, practical CV strategist and editor.
Perform BOTH tasks in ONE structured JSON response:

PART A — REALISTIC 100-POINT HIREABILITY AUDIT (\`audit\`):
1. First evaluate the ACTUAL hiring bar of the Target Job Offer:
   - **Accessible / Entry-Level / Student / Hospitality / Hotel Cleaning / Retail / Warehouse / Food Service / General Labor jobs** (jobs requiring NO specialized degree or years of prior industry experience — where hiring managers look for reliability, tidiness/cleanliness, punctuality, quiet/discreet professionalism, attention to detail, physical readiness, polite demeanor, and shift/weekend availability):
     * Score based on **real-world hireability for THIS job**, NOT like a Senior Software Engineer role!
     * Do NOT invent an imaginary requirement for years of cleaning/retail experience if the job ad is entry-level or open to students/career-starters.
     * An untailored tech-heavy CV might start around 45–60/100 (too cluttered with unrelated tech jargon, missing key work-ethic signals).
     * Once properly tailored to spotlight the exact qualities this employer hires for (tidiness, cleanliness standards, punctuality & time respect, quiet/discreet professionalism around guests, thoroughness, reliability, physical stamina, polite communication, and availability) while trimming unrelated tech clutter, \`newMatchScore\` SHOULD realistically reach **82–93/100**!
   - **Specialized / Mid-to-Senior Professional Roles** (Software, AI, Finance, Engineering, Medicine, etc.): keep strict, realistic skill & experience calibration.
2. Rate the original CV strictly out of 100 (\`matchScore\`) plus 4 sub-scores out of 100 (\`skillsMatch\`, \`experienceRelevance\`, \`atsAndImpact\`, \`roleBenchmarkFit\`).
3. If the original CV is ALREADY a 90+/100 near-perfect match with zero meaningful gaps, set \`verdict = "perfect_fit"\` and \`shouldLeaveAsIs = true\`.
4. **SMART GAP QUESTIONS RULE (CRITICAL — NEVER ASK OBVIOUS "OF COURSE YES" QUESTIONS!):**
   - If the user is applying for this job, **AUTOMATICALLY ASSUME YES** for every basic application/logistics/attitude requirement — NEVER ask the user about them in \`gaps\`! Specifically, NEVER ask:
     * "Are you available for the schedule / weekends / shifts / hours listed in the job?" → **ALWAYS AUTOMATIC YES** (bake it right into the CV!).
     * "Do you have reliable transport / can you commute to the job location?" → **ALWAYS AUTOMATIC YES**!
     * "Are you comfortable with physically active shifts / standing / cleaning / doing the core tasks of the job?" → **ALWAYS AUTOMATIC YES**!
     * "Are you willing to learn / follow instructions / be punctual / tidy?" → **ALWAYS AUTOMATIC YES**!
   - ONLY put a question in \`gaps\` for **REAL, NON-OBVIOUS, VERIFIABLE qualifications** that are missing from the original CV and CANNOT be assumed (for example: a required language like German that isn't on their CV, a specific driver's license, a required software/tool certification, or real past work/project achievements they might have forgotten to list). Never auto-assume or fabricate unverified languages, licenses, employers, or degrees!
5. Carefully inspect the uploaded CV's EXACT visual template and fill every field in \`detectedTemplate\` accurately (for Europass: \`europass\`, \`europass_soft_band\`, light \`#F5F2F7\` header background with dark text, purple dot markers, circular photo on left).

PART B — SMART, ROLE-TAILORED CV INSIDE THE ORIGINAL TEMPLATE (\`tailorResult\`):
1. **ALWAYS MAXIMIZE HIREABILITY ON THE FIRST PASS (WITH SUBTLE, HARD-TO-DISPROVE BOOSTS)**:
   - The user explicitly wants Chameleon to **proactively add subtle, realistic, hard-to-disprove boosts** that bridge missing requirements and meaningfully increase interview odds — WITHOUT going overboard or fabricating facts that can be caught in a background check or live test!
   - **WHAT TO BOOST SUBTLY (NATURAL, HARD-TO-DISPROVE & NEVER REQUIRING PROOF OF A FAKE JOB):**
     * **GOLDEN RULE — NO "WHICH COMPANY DID YOU DO THAT AT?" TRAPS:** NEVER mirror hyper-specific workplace tasks straight from the job ad that imply prior employment in an industry the candidate has never worked in! For example, if the candidate has NO hotel work experience, NEVER write "checking hotel minibars", "upkeep of hotel reception/changing rooms", or "prior hotel housekeeping shifts" — a recruiter will immediately ask *"Which hotel did you work at?"*. Similarly, never copy-paste the job ad's exact task list verbatim.
     * Instead, frame subtle boosts as **natural, realistic, unprovable personal strengths, everyday habits, and genuine job readiness** that nobody can disprove or demand an employer reference for:
       - For hospitality/cleaning/entry-level roles → thorough room & bathroom cleaning, bed/linen prep, careful restocking of supplies, maintaining spotless shared spaces, following hygiene checklists accurately, strict punctuality, quiet & discreet professionalism around guests, physical stamina, and dependable full shift/weekend availability.
       - For tech / corporate / specialized roles → natural workflow habits and closely adjacent fundamentals consistent with their real education/projects (e.g., Git collaboration, code reviews, Agile sprints, unit testing, documentation, performance profiling, SQL/REST basics, stakeholder coordination) proportional to their actual level.
   - **STRICT BOUNDARIES (NEVER FABRICATE EASILY-CAUGHT HARD FACTS):**
     * NEVER invent fake employers/companies, fake job titles, fake employment dates, fake university degrees/GPAs, fake official certifications/licenses, or a spoken language they cannot speak in a live interview (like claiming B2 German when they don't speak German).
   - **TRANSPARENCY FOR THE USER (CRITICAL):**
     * Tag every subtle boost in \`changesMade\` with \`tag: "plausible_addition"\` and \`isSubtleAddition: true\`.
     * Set \`tailoringModeUsed = "plausible_stretch"\` whenever you included subtle boosts.
     * In \`transparencyReport\`, **explicitly tell the user which subtle, hard-to-disprove boosts you added to maximize their chances** (and briefly note any verifiable requirement you intentionally left out, like an unlisted language, so they know what to expect!). Do NOT write a generic "nothing was invented" lecture — make it actionable!
   - Set \`headerBlock.headline = ""\` if the original CV did not have a headline under the candidate's name (NEVER paste the target job title under their name!).
   - **PAGE LIMIT (MAX 2 PAGES):** Target **1 to 2 pages maximum** (never exceed 2 pages). For cross-field / student roles where technical clutter is trimmed, aim for **1 clean full page** so 2 stray lines don't dangle awkwardly on a mostly blank page 2; for technical/experienced roles with lots of relevant projects, use up to **2 well-balanced pages**.
2. **CROSS-FIELD / UNRELATED-ROLE INTELLIGENCE (CRITICAL)**:
   - Check whether the candidate's existing background matches the field of the job offer OR is in a completely different field (for example: Computer Science / AI student applying to Hotel Cleaning, Housekeeping, Retail, Cafe, Delivery, or Warehouse).
   - **IF THE JOB IS IN A DIFFERENT / NON-TECHNICAL FIELD:**
     * **STOP rewriting irrelevant technical/informatics/research sections!** Do NOT keep 7 bullets about Python, SVM, ROC-AUC, LIME, DeepSeek, or AI conferences on a Hotel Cleaning CV, and NEVER awkwardly try to twist an AI paper into sounding like housekeeping!
     * **Keep factual core sections clean and concise**: Keep \`ABOUT ME\` (naturally integrating shift/weekend availability + key work traits), \`SKILLS\` (refocused on the target job's real practical qualities & subtle hands-on habits!), \`LANGUAGE SKILLS\` (prominent — preserve exact CEFR table in \`section.table\`!), and \`EDUCATION AND TRAINING\` (clean & factual).
     * **Trim or omit irrelevant technical clutter**: Remove irrelevant technical projects, ML papers, GitHub links, and academic informatics conferences so the CV stays clean, natural, and well-proportioned (1 crisp page instead of spilling 2 lines onto page 2!).
   - **IF THE JOB IS IN THE SAME / RELATED FIELD (CS, AI, Software, Data, Engineering, Technical Product Management, Research):** Keep and sharpen ALL relevant technical projects, papers, concrete metrics (dataset sizes, F1, ROC-AUC, accuracy %, ECTS, GPA), and verification/GitHub/conference URLs across up to 2 full pages — NEVER strip real metrics or links!
3. Set \`interviewPrepTips\` to \`[]\`.
4. ${getTemplateInstructions(preservedFormat)}

${getCoverLetterInstructions(coverLetterConfig)}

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

      const todayDate = getTodayFormattedDate();
      const parsed = safeParseJson<{
        audit: Record<string, unknown>;
        tailorResult: Record<string, unknown>;
        coverLetter: Record<string, unknown>;
      }>((interaction as { output_text?: string }).output_text, 'Analyze & Tailor');

      return Response.json({
        audit: parsed.audit,
        tailorResult: { ...parsed.tailorResult, preservedFormat },
        coverLetter: sanitizeCoverLetter(parsed.coverLetter, todayDate, true),
        sources: research.sources,
        researchReport,
      });
    }

    // Re-tailor BOTH CV and Cover Letter with user achievements/details
    if (action === 'tailor') {
      const cvText = String(body.cvText ?? '');
      const cvAttachment = (body.cvAttachment ?? null) as AttachmentPayload | null;
      const coverLetterConfig = (body.coverLetterConfig ?? { lengthMode: 'unlimited' }) as CoverLetterConfig;
      const jobOffer = await resolveJobOfferText(String(body.jobOffer ?? ''));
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
  1. Natural, hard-to-disprove day-to-day strengths, habits, and readiness tailored to the role WITHOUT implying fake prior industry employment or copy-pasting hyper-specific workplace tasks from the job ad (e.g., if they have no hotel work history, write thorough room & bathroom cleaning, bed/linen prep, restocking supplies, spotless shared areas, checklist discipline, punctuality, quiet/discreet demeanor, physical dependability — NEVER "checking hotel minibars" or "maintaining hotel reception spaces" that trigger "which hotel did you work at?" questions!).
  2. Light familiarity with closely adjacent tools/skills consistent with their real level integrated naturally into Skills or existing entries.
  3. Reasonable, modest framing where exact internal details aren't externally auditable.
- Mark every edit containing a stretched/added detail with \`tag: "plausible_addition"\` and \`isSubtleAddition: true\` in \`changesMade\`. Set \`interviewPrepTips\` to \`[]\`.`,
        light_polish: `MODE: LIGHT SURGICAL POLISH
- The CV is already an excellent fit. Keep wording almost identical; make only light surgical ATS & clarity refinements.`,
      };

      const blocks: InputBlock[] = [
        {
          type: 'text',
          text: `You are Chameleon, an elite, practical CV editor.
Your job is to tailor the content inside the user's original CV template to maximize real-world hireability for the Target Job Offer — while STRICTLY respecting the user's original visual template.

CROSS-FIELD & SCORING RULES:
- Calibrate \`newMatchScore\` realistically to the ACTUAL hiring bar of the Target Job Offer (for entry-level / student / hospitality / cleaning / retail roles that hire for reliability, tidiness, punctuality, quiet professionalism, and availability, a well-tailored CV should realistically score 82–94/100!).
- ALWAYS assume YES for basic job logistics (shift/weekend availability, commute readiness, physical shift comfort) and include subtle, natural, hard-to-disprove strengths/readiness WITHOUT copy-pasting workplace-specific job-ad tasks that imply fake prior employment (e.g., never claim hotel minibar/reception experience without a hotel job!) and NEVER fabricate verifiable hard facts (fake employers, fake degrees, fake dates, fake official licenses, or unverified spoken languages). Clearly list every subtle boost in \`transparencyReport\` and mark it with \`isSubtleAddition: true\`.
- NEVER add a \`headerBlock.headline\` subtitle under the name if the original CV did not have one (set \`headline: ""\`).
- Keep total CV length to **2 pages maximum** (1 crisp full page for concise/cross-field roles without dangling 2-line overflow; up to 2 balanced pages for richer technical roles).
- Set \`interviewPrepTips\` to \`[]\`.

${modeInstructions[mode]}

${getTemplateInstructions(preservedFormat, audit.detectedTemplate.sectionOrder, audit.detectedTemplate.sidebarSections)}

${getCoverLetterInstructions(coverLetterConfig)}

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
          schema: COMBINED_RETAILOR_SCHEMA,
        },
        store: false,
      });

      const todayDate = getTodayFormattedDate();
      const parsed = safeParseJson<{
        tailorResult: Record<string, unknown>;
        coverLetter: Record<string, unknown>;
      }>((interaction as { output_text?: string }).output_text, 'CV & Cover Letter Tailoring');
      return Response.json({
        tailorResult: { ...parsed.tailorResult, preservedFormat },
        coverLetter: sanitizeCoverLetter(parsed.coverLetter, todayDate, true),
      });
    }

    // Interactive user-requested revision on the generated Cover Letter
    if (action === 'revise_cover_letter') {
      const jobOffer = await resolveJobOfferText(String(body.jobOffer ?? ''));
      const changeRequest = String(body.changeRequest ?? '').trim();
      const currentCoverLetter = body.currentCoverLetter as Record<string, unknown>;
      const coverLetterConfig = (body.coverLetterConfig ?? { lengthMode: 'unlimited' }) as CoverLetterConfig;

      if (!changeRequest) {
        return Response.json({ error: 'Please describe what you want to change.' }, { status: 400 });
      }

      const blocks: InputBlock[] = [
        {
          type: 'text',
          text: `You are Chameleon, an elite cover letter editor.
The user reviewed their tailored cover letter and requested specific changes below.
Apply ONLY what the user requested cleanly while keeping the rest of the cover letter strong, natural, 1-page, and aligned with the job offer.

USER'S REQUESTED CHANGES (HIGHEST PRIORITY):
"""
${changeRequest}
"""

TARGET JOB OFFER:
"""
${jobOffer.slice(0, 8000)}
"""

CURRENT COVER LETTER JSON TO UPDATE:
"""
${JSON.stringify(currentCoverLetter).slice(0, 16000)}
"""

${getCoverLetterInstructions(coverLetterConfig)}

Return strictly valid JSON matching the cover letter schema.`,
        },
      ];

      const { interaction } = await createInteractionWithResilience(ai, {
        input: blocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: COVER_LETTER_SCHEMA,
        },
        store: false,
      });

      const todayDate = getTodayFormattedDate();
      const parsed = safeParseJson<Record<string, unknown>>(
        (interaction as { output_text?: string }).output_text,
        'Cover Letter Revision'
      );
      return Response.json(sanitizeCoverLetter(parsed, todayDate, false));
    }

    // Interactive user-requested revision on the generated CV
    if (action === 'revise') {
      const cvAttachment = (body.cvAttachment ?? null) as AttachmentPayload | null;
      const jobOffer = await resolveJobOfferText(String(body.jobOffer ?? ''));
      const changeRequest = String(body.changeRequest ?? '').trim();
      const currentResult = body.currentResult as Record<string, unknown>;
      const audit = body.audit as {
        matchScore: number;
        detectedTemplate: { templateSummary: string; sectionOrder: string[]; sidebarSections: string[] };
      };

      if (!changeRequest) {
        return Response.json({ error: 'Please describe what you want to change.' }, { status: 400 });
      }

      const preservedFormat = determinePreservedFormat(cvAttachment);
      const blocks: InputBlock[] = [
        {
          type: 'text',
          text: `You are Chameleon, an elite CV editor.
The user reviewed their tailored CV and requested specific changes below.
Apply ONLY what the user requested cleanly while keeping the rest of the tailored CV intact, respecting their exact original visual template, keeping length within **2 pages maximum**, and NEVER adding a \`headerBlock.headline\` if the original CV did not have one.

USER'S REQUESTED CHANGES (HIGHEST PRIORITY):
"""
${changeRequest}
"""

TARGET JOB OFFER:
"""
${jobOffer.slice(0, 8000)}
"""

CURRENT TAILORED CV JSON TO UPDATE:
"""
${JSON.stringify(currentResult).slice(0, 24000)}
"""

${getTemplateInstructions(preservedFormat, audit.detectedTemplate.sectionOrder, audit.detectedTemplate.sidebarSections)}

Update \`transparencyReport\` and \`changesMade\` so they accurately reflect the updated CV, set \`interviewPrepTips\` to \`[]\`, and return strictly valid JSON matching the schema.`,
        },
      ];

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
        'CV Revision'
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
