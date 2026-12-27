import { GoogleGenAI } from '@google/genai';
import type {
  CitationSource,
  FitAuditResult,
  GeminiModelId,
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

  // Sort Reddit sources first so community resume consensus stands out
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

  const combinedText = [
    cvAttachment?.textContent ? `[Uploaded CV File: ${cvAttachment.name}]\n${cvAttachment.textContent}` : '',
    cvText.trim() ? `[Candidate CV Text]\n${cvText.trim()}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  if (combinedText) {
    blocks.push({ type: 'text', text: combinedText });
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
1. **Reddit & Hiring Manager Consensus**: What candidates who landed interviews for this exact role/level say worked best on their resumes (bullet style, metrics, projects, section order).
2. **Must-Have ATS Keywords & Signals**: The exact skills, tools, frameworks, and domain vocabulary recruiters screen for in this role.
3. **Ideal Structure & Formatting**: 1-page vs 2-page consensus, top-third layout priorities, and how to present skills/projects.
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

const FIT_AUDIT_SCHEMA = {
  type: 'object',
  properties: {
    roleTitle: { type: 'string', description: 'Detected clean job title from the job offer.' },
    companyName: { type: 'string', description: 'Detected company name, or "Target Company" if unspecified.' },
    verdict: {
      type: 'string',
      enum: ['perfect_fit', 'minor_polish', 'needs_tailoring'],
      description:
        'Use "perfect_fit" ONLY if the CV already hits nearly all core requirements with strong quantified bullets and ATS phrasing (score >= 90) so leaving it as-is is genuinely best. Use "minor_polish" for 76-89 with small framing/keyword gaps. Use "needs_tailoring" for < 76 or any critical/high missing skills.',
    },
    matchScore: {
      type: 'integer',
      description: 'Honest 0-100 match score of the current CV against the job offer and researched best practices.',
    },
    shouldLeaveAsIs: {
      type: 'boolean',
      description: 'True only when verdict is "perfect_fit" and editing would add unnecessary risk.',
    },
    verdictHeadline: {
      type: 'string',
      description: 'Short, punchy 5-10 word verdict headline.',
    },
    verdictExplanation: {
      type: 'string',
      description: '2-3 candid sentences explaining why the CV is already ready OR exactly why it needs tailoring.',
    },
    redditAndWebTakeaways: {
      type: 'array',
      items: { type: 'string' },
      description: '4 to 6 crisp, actionable takeaways synthesized from the Reddit and online hiring research.',
    },
    formattingConsensus: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 resume structure/layout rules recommended for this role.',
    },
    redFlagsToAvoid: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 4 common pitfalls recruiters/Reddit reviewers flag for this role.',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 specific strengths already present in the candidate CV for this offer.',
    },
    atsKeywordsMatched: {
      type: 'array',
      items: { type: 'string' },
      description: 'Important job offer keywords already clearly present in the CV.',
    },
    atsKeywordsMissing: {
      type: 'array',
      items: { type: 'string' },
      description: 'Important job offer keywords missing or under-emphasized in the CV.',
    },
    gaps: {
      type: 'array',
      description:
        'Specific requirement/skill gaps where the CV needs support. Empty array ONLY if verdict is perfect_fit.',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          skillOrRequirement: { type: 'string' },
          importance: { type: 'string', enum: ['critical', 'high', 'nice_to_have'] },
          currentCvStatus: {
            type: 'string',
            description: 'What the CV currently shows (or omits) for this requirement.',
          },
          questionForUser: {
            type: 'string',
            description:
              'A direct, helpful question asking the user if they have a real achievement, project, course, or metric that supports this requirement.',
          },
          suggestedEvidenceHint: {
            type: 'string',
            description:
              'Example of what the user could mention or upload (e.g., "GitHub repo link, cert, metric like 40% latency drop, coursework").',
          },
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
    text: `You are Chameleon, an honest, elite CV strategist.
Compare the candidate's CV (attached below) against BOTH the Target Job Offer AND the Live Reddit & Web Hiring Research.

CRITICAL DECISION RULE:
- Be brutally honest and protective of the user's time.
- If the CV is ALREADY an outstanding, near-perfect match for the job offer (score >= 90, strong metrics, exact ATS keywords present, zero critical/high gaps), set verdict = "perfect_fit" and shouldLeaveAsIs = true so we advise them to LEAVE IT AS-IS instead of over-editing.
- If the CV has missing requirements, weak/vague bullet phrasing, buried relevant skills, or missing ATS keywords, set verdict = "needs_tailoring" (or "minor_polish" if mostly strong) and create specific, concrete gap items with targeted questions asking whether the user has real achievements or documents to support each gap.
- Never hallucinate skills the candidate didn't put in their CV.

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
      description: 'Realistic updated 0-100 match score after tailoring.',
    },
    tailoringModeUsed: {
      type: 'string',
      enum: ['evidence_enriched', 'writing_only', 'light_polish'],
    },
    executiveNote: {
      type: 'string',
      description: 'Concise 2-3 sentence summary of the tailoring strategy applied.',
    },
    skillsHighlighted: {
      type: 'array',
      items: { type: 'string' },
      description: 'Top 5-10 job-relevant skills that are now prominently elevated in the tailored CV.',
    },
    honestyReport: {
      type: 'string',
      description:
        'Explicit truthfulness verification confirming zero fabricated jobs, degrees, or unverified tools, and noting how gaps were handled honestly.',
    },
    interviewPrepTips: {
      type: 'array',
      items: { type: 'string' },
      description: '2-4 short interview tips for any remaining gaps or newly highlighted points.',
    },
    changesMade: {
      type: 'array',
      description: '4 to 10 concrete before/after edits explaining why each change improves fit.',
      items: {
        type: 'object',
        properties: {
          section: { type: 'string' },
          beforeSnippet: { type: 'string' },
          afterSnippet: { type: 'string' },
          reason: { type: 'string' },
          tag: {
            type: 'string',
            enum: ['achievement', 'keyword', 'reframing', 'highlight', 'reddit_consensus'],
          },
        },
        required: ['section', 'beforeSnippet', 'afterSnippet', 'reason', 'tag'],
      },
    },
    cv: {
      type: 'object',
      properties: {
        fullName: { type: 'string' },
        headline: {
          type: 'string',
          description: 'Crisp role-aligned headline directly under the candidate name.',
        },
        contactLine: {
          type: 'string',
          description: 'Single clean contact line (Location | Email | Phone | LinkedIn | GitHub/Portfolio) preserved accurately from original CV.',
        },
        summary: {
          type: 'string',
          description: 'Sharp 2-3 sentence tailored professional summary highlighting the most relevant qualifications first.',
        },
        skillGroups: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              category: { type: 'string' },
              skills: { type: 'array', items: { type: 'string' } },
            },
            required: ['category', 'skills'],
          },
        },
        experience: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              role: { type: 'string' },
              company: { type: 'string' },
              location: { type: 'string' },
              dates: { type: 'string' },
              bullets: { type: 'array', items: { type: 'string' } },
            },
            required: ['role', 'company', 'location', 'dates', 'bullets'],
          },
        },
        projects: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              subtitle: { type: 'string' },
              dates: { type: 'string' },
              bullets: { type: 'array', items: { type: 'string' } },
            },
            required: ['name', 'subtitle', 'dates', 'bullets'],
          },
        },
        education: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              degree: { type: 'string' },
              institution: { type: 'string' },
              location: { type: 'string' },
              dates: { type: 'string' },
              details: { type: 'array', items: { type: 'string' } },
            },
            required: ['degree', 'institution', 'location', 'dates', 'details'],
          },
        },
        certifications: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: [
        'fullName',
        'headline',
        'contactLine',
        'summary',
        'skillGroups',
        'experience',
        'projects',
        'education',
        'certifications',
      ],
    },
  },
  required: [
    'newMatchScore',
    'tailoringModeUsed',
    'executiveNote',
    'skillsHighlighted',
    'honestyReport',
    'interviewPrepTips',
    'changesMade',
    'cv',
  ],
};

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

  const formattedAnswers = params.audit.gaps
    .map((gap) => {
      const answer = (params.gapAnswers[gap.id] ?? '').trim();
      return `- Requirement: ${gap.skillOrRequirement} (${gap.importance})\n  User response: ${answer || '(No additional achievement provided — reframe honestly from existing CV only if truthful, do not fabricate)'}`;
    })
    .join('\n');

  const modeInstructions: Record<TailorMode, string> = {
    evidence_enriched: `MODE: EVIDENCE-ENRICHED TAILORING
- The candidate HAS provided real supporting achievements, notes, and/or uploaded proof documents below.
- Seamlessly integrate these verified achievements, metrics, projects, certifications, and tools into the strongest positions of the CV (summary, skills, experience bullets, projects, certifications).
- Apply the Reddit & web hiring consensus (strong XYZ/STAR action-verb bullets, scannable top third, ATS-aligned keywords, zero fluff).
- For any gap where the user did NOT provide evidence, do NOT fabricate it — either highlight truthful transferable strengths or leave it honest.`,
    writing_only: `MODE: WRITING & SKILL-HIGHLIGHTING ONLY (STRICT HONESTY LOCK)
- The candidate does NOT have extra achievements to upload for the missing requirements.
- ABSOLUTE RULE: NEVER invent jobs, employers, certifications, tools, metrics, or projects not present in the original CV.
- Instead, maximize the candidate's real qualifications through world-class writing & positioning:
  1. Elevate and front-load the skills, projects, and bullets that BEST match the job offer so recruiters see them in the first 6 seconds.
  2. Rewrite passive/vague bullets into crisp, high-impact action-verb bullets using the exact domain vocabulary & ATS phrasing from the job offer wherever truthfully supported by their work.
  3. Regroup and reorder the Skills section so the job offer's core stack appears first and shines clearly.
  4. Craft a razor-sharp headline and summary bridging their real background directly to the target role's mission.`,
    light_polish: `MODE: LIGHT SURGICAL POLISH
- The candidate's CV is already an excellent fit. Keep their structure, voice, and content intact.
- Apply only light, surgical phrasing and ATS keyword-alignment refinements guided by the Reddit & web research. Do NOT rewrite what already works.`,
  };

  const blocks: InputBlock[] = [
    {
      type: 'text',
      text: `You are Chameleon, an elite CV writer and ATS optimization specialist.
Transform the candidate's CV so it is tailored as strongly and honestly as possible for the Target Job Offer, grounded in the Live Reddit & Web Hiring Research.

${modeInstructions[params.mode]}

TARGET JOB OFFER:
"""
${params.jobOffer.slice(0, 12000)}
"""

LIVE REDDIT & WEB HIRING RESEARCH:
"""
${params.researchReport.slice(0, 8000)}
"""

PREVIOUS FIT AUDIT SUMMARY:
- Original Match Score: ${params.audit.matchScore}/100
- Strengths: ${params.audit.strengths.join('; ')}
- Missing ATS Keywords: ${params.audit.atsKeywordsMissing.join(', ')}

CANDIDATE GAP RESPONSES:
${formattedAnswers || '(None)'}

${params.generalAchievementNote.trim() ? `ADDITIONAL ACHIEVEMENTS / CONTEXT FROM CANDIDATE:\n${params.generalAchievementNote.trim()}` : ''}

Output a complete, clean, ATS-ready structured CV JSON with zero markdown syntax inside bullet strings, plus a transparent changelog and honesty report.`,
    },
    ...buildCvInputBlocks(params.cvText, params.cvAttachment),
  ];

  if (params.mode === 'evidence_enriched' && params.evidenceFiles.length > 0) {
    blocks.push({
      type: 'text',
      text: `SUPPORTING ACHIEVEMENT EVIDENCE DOCUMENTS UPLOADED BY THE CANDIDATE (${params.evidenceFiles.length} file(s)):`,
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

  return safeParseJson<TailorResult>(interaction.output_text, 'CV Tailoring');
}
