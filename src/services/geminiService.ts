import { GoogleGenAI } from '@google/genai';
import type {
  CitationSource,
  FitAuditResult,
  GeminiModelId,
  PreservedFormat,
  TailorMode,
  TailorResult,
  UploadedAttachment,
  WebResearchOutput,
} from '../types';

type InputBlock =
  | { type: 'text'; text: string }
  | { type: 'document'; data: string; mime_type: string }
  | { type: 'image'; data: string; mime_type: string };

function createClient(apiKey: string): GoogleGenAI {
  const cleaned = apiKey.trim();
  if (!cleaned) {
    throw new Error('Please connect your Gemini API key first.');
  }
  return new GoogleGenAI({ apiKey: cleaned });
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

  sources.sort((a, b) => Number(b.isReddit) - Number(a.isReddit));
  return { sources, searchQueries };
}

function buildCvInputBlocks(cvText: string, cvAttachment: UploadedAttachment | null): InputBlock[] {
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
    const indexed = cvAttachment.docxParagraphs
      .map((p) => `[P${p.index}] ${p.text}`)
      .join('\n');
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

function safeParseJson<T>(raw: string | null | undefined, fallbackLabel: string): T {
  if (!raw) {
    throw new Error(`Gemini returned an empty response during ${fallbackLabel}. Please retry.`);
  }
  const trimmed = raw.trim();
  const unwrapped = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    : trimmed;
  try {
    return JSON.parse(unwrapped) as T;
  } catch {
    throw new Error(`Could not parse structured output from Gemini during ${fallbackLabel}. Please retry.`);
  }
}

export function formatGeminiError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('api key not valid') || lower.includes('401')) {
    return 'Your Gemini API key was rejected. Double-check the key from Google AI Studio and try again.';
  }
  if (lower.includes('403') || lower.includes('permission') || lower.includes('paid')) {
    return 'This model or feature requires a paid-tier key (or Student Pro developer credits enabled in AI Studio). Try switching the model to Gemini Helium or Gemini 3.5 Flash-Lite.';
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate')) {
    return 'Rate limit or quota reached on your Gemini API key. Wait a few seconds or switch to Gemini 3.5 Flash-Lite.';
  }
  return msg;
}

export async function testGeminiConnection(apiKey: string, model: GeminiModelId): Promise<string> {
  const ai = createClient(apiKey);
  const interaction = await ai.interactions.create({
    model,
    input: 'Reply with exactly: READY',
    store: false,
  });
  return (interaction.output_text ?? 'READY').trim();
}

export async function researchRoleOnline(params: {
  apiKey: string;
  model: GeminiModelId;
  jobOffer: string;
  roleHint?: string;
  companyHint?: string;
}): Promise<WebResearchOutput> {
  const ai = createClient(params.apiKey);

  const prompt = `You are a world-class technical & executive recruiter and resume strategist.
Use Google Search to actively research Reddit (especially r/resumes, r/jobs, r/cscareerquestions, r/EngineeringResumes, and role-specific subreddits) AND authoritative online hiring/recruiter guides for the BEST possible CV/resume strategy for this exact job offer.

${params.roleHint ? `Target Role Hint: ${params.roleHint}` : ''}
${params.companyHint ? `Target Company Hint: ${params.companyHint}` : ''}

JOB OFFER:
"""
${params.jobOffer.slice(0, 12000)}
"""

Perform targeted searches including Reddit discussions (e.g., site:reddit.com/r/resumes or relevant role subreddits) and recruiter advice for this exact role/industry. Then synthesize a dense, practical research brief covering:
1. **Reddit & Hiring Manager Consensus**: What candidates who landed interviews for this exact role/level say worked best on their resumes (bullet style, metrics, projects, section emphasis).
2. **Must-Have ATS Keywords & Signals**: The exact skills, tools, frameworks, and domain vocabulary recruiters screen for in this role.
3. **Content Priorities**: What should stand out in the top third of the CV.
4. **Common Rejection Red Flags**: What Reddit reviewers and hiring managers instantly reject for this job type.
5. **Company / Domain Nuances**: Any relevant expectations for this company or sector.`;

  const interaction = await ai.interactions.create({
    model: params.model,
    input: prompt,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const { sources, searchQueries } = extractCitationsFromInteraction(interaction);
  const rawReport = (interaction.output_text ?? '').trim();

  if (!rawReport) {
    throw new Error('Web & Reddit research returned no summary. Please retry.');
  }

  return {
    rawReport,
    sources,
    searchQueries,
  };
}

const SUB_SCORES_SCHEMA = {
  type: 'object',
  properties: {
    skillsMatch: { type: 'integer', description: '0-100 score for technical/hard & soft skill coverage.' },
    experienceRelevance: { type: 'integer', description: '0-100 score for how closely experience & projects match the role.' },
    atsAndImpact: { type: 'integer', description: '0-100 score for ATS keyword match, action verbs, and quantified impact.' },
    roleBenchmarkFit: { type: 'integer', description: '0-100 score against the researched Reddit & recruiter consensus for this role.' },
  },
  required: ['skillsMatch', 'experienceRelevance', 'atsAndImpact', 'roleBenchmarkFit'],
};

const FIT_AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    roleTitle: { type: 'string', description: 'Detected clean job title from the job offer.' },
    companyName: { type: 'string', description: 'Detected company name, or "Target Company" if unspecified.' },
    verdict: {
      type: 'string',
      enum: ['perfect_fit', 'minor_polish', 'needs_tailoring'],
      description:
        'Use "perfect_fit" ONLY if the CV already hits nearly all core requirements with strong quantified bullets and ATS phrasing (score >= 90) so leaving it as-is is genuinely best. Use "minor_polish" for 76-89. Use "needs_tailoring" for < 76 or any critical/high missing skills.',
    },
    matchScore: {
      type: 'integer',
      description: 'Overall fit rating strictly out of 100 (0-100) for how fit this CV is for the application.',
    },
    ratingLabel: {
      type: 'string',
      description: 'Short label for the rating, e.g. "Needs Strong Tailoring", "Competitive Fit", "Interview-Ready Match".',
    },
    subScores: SUB_SCORES_SCHEMA,
    detectedTemplate: {
      type: 'object',
      description: 'Exact visual & structural template detected from the user original CV so we preserve it without changing their template.',
      properties: {
        layout: { type: 'string', enum: ['single_column', 'two_column_left', 'two_column_right'] },
        headerStyle: { type: 'string', enum: ['centered', 'left_aligned', 'colored_banner'] },
        fontFamily: { type: 'string', enum: ['sans', 'serif', 'mono'] },
        primaryColorHex: { type: 'string', description: 'Main heading/ink hex color from the original CV, e.g. "#111827" or "#1E3A5F".' },
        accentColorHex: { type: 'string', description: 'Accent color from the original CV, e.g. "#0F766E" or "#1D4ED8".' },
        dividerStyle: { type: 'string', enum: ['thin_line', 'thick_accent', 'uppercase_clean', 'shaded_bar'] },
        sectionOrder: {
          type: 'array',
          items: { type: 'string' },
          description: 'EXACT section heading names from the original CV in their EXACT original top-to-bottom order.',
        },
        sidebarSections: {
          type: 'array',
          items: { type: 'string' },
          description: 'If two-column, exact section headings placed in the sidebar; empty array if single_column.',
        },
        templateSummary: {
          type: 'string',
          description: 'Short 1-sentence description of the user original CV layout & style that will be preserved.',
        },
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
    shouldLeaveAsIs: {
      type: 'boolean',
      description: 'True only when verdict is "perfect_fit" and editing would add unnecessary risk.',
    },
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

export async function auditCvFit(params: {
  apiKey: string;
  model: GeminiModelId;
  cvText: string;
  cvAttachment: UploadedAttachment | null;
  jobOffer: string;
  researchReport: string;
}): Promise<FitAuditResult> {
  const ai = createClient(params.apiKey);

  const instructionBlock: InputBlock = {
    type: 'text',
    text: `You are Chameleon, an elite CV evaluator and strategist.
Evaluate the candidate's CV (attached below) against BOTH the Target Job Offer AND the Live Reddit & Web Hiring Research.

1. **RATE THE CV OUT OF 100**:
   - Give an honest, calibrated rating out of 100 (\`matchScore\`) plus the 4 sub-scores out of 100 (\`skillsMatch\`, \`experienceRelevance\`, \`atsAndImpact\`, \`roleBenchmarkFit\`).
   - If the CV is ALREADY a 90+/100 near-perfect match with zero critical/high gaps, set \`verdict = "perfect_fit"\` and \`shouldLeaveAsIs = true\`.
   - Otherwise set \`verdict = "minor_polish"\` or \`"needs_tailoring"\` and list specific gaps with helpful questions asking if the user has achievements/proof to fill them.

2. **INSPECT & CAPTURE THE ORIGINAL CV TEMPLATE**:
   - Carefully analyze the original CV's visual template (layout columns, header alignment, font family, primary/accent hex colors, divider style, and the EXACT section headings in their EXACT original order).
   - We will NEVER replace the user's CV template — we will only edit the information inside it.

TARGET JOB OFFER:
"""
${params.jobOffer.slice(0, 12000)}
"""

LIVE REDDIT & WEB HIRING RESEARCH:
"""
${params.researchReport.slice(0, 10000)}
"""

Now evaluate the candidate's CV below and output strictly conforming JSON.`,
  };

  const cvBlocks = buildCvInputBlocks(params.cvText, params.cvAttachment);
  if (cvBlocks.length === 0) {
    throw new Error('Please upload or paste your CV before analyzing.');
  }

  const interaction = await ai.interactions.create({
    model: params.model,
    input: [instructionBlock, ...cvBlocks],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: FIT_AUDIT_SCHEMA,
    },
    store: false,
  });

  return safeParseJson<FitAuditResult>(interaction.output_text, 'CV Fit Audit');
}

const TAILOR_RESULT_SCHEMA = {
  type: 'object',
  properties: {
    newMatchScore: {
      type: 'integer',
      description: 'Updated realistic fit rating out of 100 after tailoring.',
    },
    newSubScores: SUB_SCORES_SCHEMA,
    tailoringModeUsed: {
      type: 'string',
      enum: ['evidence_enriched', 'writing_only', 'plausible_stretch', 'light_polish'],
    },
    preservedFormat: {
      type: 'string',
      enum: ['docx_inplace', 'latex_inplace', 'pdf_replica', 'text_inplace'],
    },
    templatePreservationNote: {
      type: 'string',
      description: '1 sentence confirming how the original CV template, section order, and formatting were preserved.',
    },
    executiveNote: { type: 'string' },
    skillsHighlighted: { type: 'array', items: { type: 'string' } },
    transparencyReport: {
      type: 'string',
      description:
        'Clear summary of what was strictly kept factual vs. any light/plausible unverifiable additions made (if stretch mode was selected), confirming zero fake employers, job dates, degrees, or credential IDs.',
    },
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
          isSubtleAddition: {
            type: 'boolean',
            description: 'True if this edit introduced a light/plausible stretch detail not originally stated in the CV.',
          },
        },
        required: ['section', 'beforeSnippet', 'afterSnippet', 'reason', 'tag', 'isSubtleAddition'],
      },
    },
    docxReplacements: {
      type: 'array',
      description:
        'REQUIRED when original CV is a DOCX with [P<index>] paragraphs: exact paragraph-level edits to patch the original .docx file in-place. Empty array for non-DOCX inputs.',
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
    preservedRawText: {
      type: 'string',
      description:
        'REQUIRED when original CV is LaTeX (.tex) or pasted/plain/markdown text: the COMPLETE original document with ONLY the info edited, preserving exact LaTeX macros/preamble OR exact original section titles, indentation, and formatting. Empty string for DOCX or PDF.',
    },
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
      description:
        'Complete CV content organized in the EXACT original section headings and EXACT original top-to-bottom order from the user CV. Never add/drop/rename their template sections.',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string', description: 'Exact section heading from the original CV.' },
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

function determinePreservedFormat(cvAttachment: UploadedAttachment | null): PreservedFormat {
  if (cvAttachment?.kind === 'docx' && cvAttachment.docxParagraphs?.length) return 'docx_inplace';
  if (cvAttachment?.kind === 'latex') return 'latex_inplace';
  if (cvAttachment?.kind === 'pdf' || cvAttachment?.kind === 'image') return 'pdf_replica';
  return 'text_inplace';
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
  const ai = createClient(params.apiKey);
  const preservedFormat = determinePreservedFormat(params.cvAttachment);

  const formattedAnswers = params.audit.gaps
    .map((gap) => {
      const answer = (params.gapAnswers[gap.id] ?? '').trim();
      return `- Requirement: ${gap.skillOrRequirement} (${gap.importance})\n  User response: ${answer || '(No achievement supplied)'}`;
    })
    .join('\n');

  const modeInstructions: Record<TailorMode, string> = {
    evidence_enriched: `MODE: EVIDENCE-ENRICHED TAILORING
- Integrate the candidate's real achievements, metrics, and uploaded proof files into the existing sections of their original CV template.
- Apply Reddit & web hiring insights (strong action verbs, ATS keywords, quantified impact).
- Do not invent fake facts for unanswered gaps; reframe existing strengths honestly.`,
    writing_only: `MODE: WRITING & SKILL-HIGHLIGHTING ONLY (STRICT FACTUAL MODE)
- NEVER invent jobs, employers, certifications, tools, metrics, or projects not in the original CV.
- Elevate and sharpen the candidate's existing skills and bullet points using strong action verbs, clear impact phrasing, and exact ATS keywords where truthfully supported.`,
    plausible_stretch: `MODE: SMART PLAUSIBLE ADDITIONS (CONTROLLED, HARD-TO-DISPROVE TAILORING)
- The user has explicitly opted to allow light, plausible, hard-to-disprove additions to bridge missing job requirements — WITHOUT going overboard or fabricating verifiable facts.
- STRICT GUARDRAILS (NEVER VIOLATE):
  1. NEVER fabricate verifiable hard facts that background checks or quick lookups catch: DO NOT invent fake employers/companies, fake job titles, fake employment dates, fake university degrees/GPAs, fake published papers, or fake licensed certification IDs.
  2. DO NOT go overboard with grandiose or unbelievable claims (no "built distributed system serving 50M users" for a student or junior!).
- ALLOWED SUBTLE, PLAUSIBLE ADDITIONS (keep realistic & defensible in interviews):
  1. Plausible, hard-to-disprove day-to-day practices inside existing roles/projects (e.g., Agile sprint workflows, code reviews, documentation, automated testing habits, profiling/optimization, cross-functional collaboration, GitHub Actions CI workflows).
  2. Light familiarity with closely adjacent tools/skills requested by the job offer integrated naturally into Skills or existing project bullets (kept proportional to their real level).
  3. Reasonable, modest estimated impact phrasing where exact internal metrics aren't externally auditable (e.g. "streamlining reporting workflows", "cutting manual QA overhead").
- TRANSPARENCY REQUIREMENT:
  - Mark every edit containing a stretched/added detail with \`tag: "plausible_addition"\` and \`isSubtleAddition: true\` in \`changesMade\`, AND include practical \`interviewPrepTips\` so the user can review/edit each one and speak confidently about it!`,
    light_polish: `MODE: LIGHT SURGICAL POLISH
- The CV is already an excellent fit. Keep wording almost identical; make only light surgical ATS & clarity refinements.`,
  };

  const templateInstructions: Record<PreservedFormat, string> = {
    docx_inplace: `ORIGINAL TEMPLATE PRESERVATION — IN-PLACE DOCX PATCHING (CRITICAL):
- Set \`preservedFormat = "docx_inplace"\`.
- The user uploaded a Word (.docx) CV with indexed paragraphs [P0], [P1], [P2], ...
- DO NOT change their template, section order, headings, or layout!
- Populate \`docxReplacements\` with ONLY the paragraphs whose content should be updated (each with exact \`paragraphIndex\`, \`originalText\`, and \`newText\`).
- Keep each \`newText\` close in length (~90%–115%) to \`originalText\` so page count, columns, tables, and visual spacing of the original Word template NEVER overflow or break!
- Do NOT overwrite contact info, company names, employment dates, or university names unless fixing a typo.
- Also populate \`headerBlock\` and \`sections\` faithfully mirroring the updated CV for summary display, and leave \`preservedRawText\` as "".`,
    latex_inplace: `ORIGINAL TEMPLATE PRESERVATION — IN-PLACE LATEX (.tex) EDITING (CRITICAL):
- Set \`preservedFormat = "latex_inplace"\`.
- Preserve 100% of the user's original LaTeX preamble, \`\\documentclass\`, packages, custom commands, spacing, and macros!
- Output the COMPLETE edited LaTeX source in \`preservedRawText\`, changing ONLY the resume text inside the macros/items.
- Leave \`docxReplacements\` as []. Also populate \`headerBlock\` and \`sections\` accurately.`,
    pdf_replica: `ORIGINAL TEMPLATE PRESERVATION — FAITHFUL PDF TEMPLATE REPLICA (CRITICAL):
- Set \`preservedFormat = "pdf_replica"\`.
- DO NOT invent a new template or rename/reorder the user's sections!
- Respect the EXACT section headings and EXACT original top-to-bottom order detected in the audit: ${JSON.stringify(params.audit.detectedTemplate.sectionOrder)} (sidebar sections: ${JSON.stringify(params.audit.detectedTemplate.sidebarSections)}).
- Keep the same concise density/length as the original PDF so it fits the same page footprint.
- Leave \`docxReplacements\` as [] and \`preservedRawText\` as "".`,
    text_inplace: `ORIGINAL TEMPLATE PRESERVATION — EXACT ORIGINAL TEXT/MARKDOWN STRUCTURE (CRITICAL):
- Set \`preservedFormat = "text_inplace"\`.
- Preserve the user's EXACT original section titles, section order, line structure, separators, and bullet markers in \`preservedRawText\`, editing ONLY the resume information inside.
- Also populate \`headerBlock\` and \`sections\` mirroring those exact original section headings in their exact original order. Leave \`docxReplacements\` as [].`,
  };

  const blocks: InputBlock[] = [
    {
      type: 'text',
      text: `You are Chameleon, an elite CV editor.
Your job is to edit ONLY the information inside the user's original CV to maximize fit for the Target Job Offer — while STRICTLY respecting the user's original CV template.

${modeInstructions[params.mode]}

${templateInstructions[preservedFormat]}

TARGET JOB OFFER:
"""
${params.jobOffer.slice(0, 12000)}
"""

LIVE REDDIT & WEB HIRING RESEARCH:
"""
${params.researchReport.slice(0, 8000)}
"""

INITIAL FIT AUDIT:
- Initial Rating: ${params.audit.matchScore}/100 (Skills: ${params.audit.subScores.skillsMatch}, Experience: ${params.audit.subScores.experienceRelevance}, ATS & Impact: ${params.audit.subScores.atsAndImpact}, Role Benchmark: ${params.audit.subScores.roleBenchmarkFit})
- Detected Original Template: ${params.audit.detectedTemplate.templateSummary}
- Original Section Order: ${params.audit.detectedTemplate.sectionOrder.join(' → ')}
- Missing ATS Keywords: ${params.audit.atsKeywordsMissing.join(', ')}

CANDIDATE GAP RESPONSES:
${formattedAnswers || '(None)'}

${params.generalAchievementNote.trim() ? `ADDITIONAL ACHIEVEMENTS / NOTES:\n${params.generalAchievementNote.trim()}` : ''}

Return strictly valid JSON matching the schema.`,
    },
    ...buildCvInputBlocks(params.cvText, params.cvAttachment),
  ];

  if (params.mode === 'evidence_enriched' && params.evidenceFiles.length > 0) {
    blocks.push({
      type: 'text',
      text: `SUPPORTING ACHIEVEMENT EVIDENCE UPLOADED BY CANDIDATE (${params.evidenceFiles.length} file(s)):`,
    });
    for (const ev of params.evidenceFiles) {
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

  const interaction = await ai.interactions.create({
    model: params.model,
    input: blocks,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: TAILOR_RESULT_SCHEMA,
    },
    store: false,
  });

  const parsed = safeParseJson<TailorResult>(interaction.output_text, 'CV Tailoring');
  // Ensure preservedFormat always matches the actual uploaded input format
  return {
    ...parsed,
    preservedFormat,
  };
}
