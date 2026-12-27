export type GeminiModelId =
  | 'gemini-helium'
  | 'gemini-3.5-flash-lite'
  | 'gemini-4-neon'
  | 'gemini-4-carbon';

export interface GeminiModelOption {
  id: GeminiModelId;
  name: string;
  badge: string;
  description: string;
  tierNote: string;
}

export const GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: 'gemini-helium',
    name: 'Gemini Helium',
    badge: 'Recommended',
    description: 'Fast, sharp reasoning with native PDF vision & Google Search grounding.',
    tierNote: 'Free & Paid tiers',
  },
  {
    id: 'gemini-3.5-flash-lite',
    name: 'Gemini 3.5 Flash-Lite',
    badge: 'Ultra-Fast',
    description: 'Lowest-latency option for rapid iterations and high-frequency tailoring.',
    tierNote: 'Free & Paid tiers',
  },
  {
    id: 'gemini-4-neon',
    name: 'Gemini 4 Neon',
    badge: 'Frontier',
    description: 'Frontier-grade career strategy & nuanced executive rewriting.',
    tierNote: 'Paid / Student Pro credits',
  },
  {
    id: 'gemini-4-carbon',
    name: 'Gemini 4 Carbon',
    badge: 'Deepest',
    description: 'Maximum reasoning depth for senior, research, or highly technical roles.',
    tierNote: 'Paid / Student Pro credits',
  },
];

export interface UploadedAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'pdf' | 'docx' | 'text' | 'image';
  base64?: string;
  textContent?: string;
}

export interface CitationSource {
  title: string;
  url: string;
  domain: string;
  isReddit: boolean;
}

export interface WebResearchOutput {
  rawReport: string;
  sources: CitationSource[];
  searchQueries: string[];
}

export interface GapItem {
  id: string;
  skillOrRequirement: string;
  importance: 'critical' | 'high' | 'nice_to_have';
  currentCvStatus: string;
  questionForUser: string;
  suggestedEvidenceHint: string;
}

export interface FitAuditResult {
  roleTitle: string;
  companyName: string;
  verdict: 'perfect_fit' | 'minor_polish' | 'needs_tailoring';
  matchScore: number;
  shouldLeaveAsIs: boolean;
  verdictHeadline: string;
  verdictExplanation: string;
  redditAndWebTakeaways: string[];
  formattingConsensus: string[];
  redFlagsToAvoid: string[];
  strengths: string[];
  atsKeywordsMatched: string[];
  atsKeywordsMissing: string[];
  gaps: GapItem[];
}

export type TailorMode = 'evidence_enriched' | 'writing_only' | 'light_polish';

export interface CvSkillGroup {
  category: string;
  skills: string[];
}

export interface CvExperienceItem {
  role: string;
  company: string;
  location: string;
  dates: string;
  bullets: string[];
}

export interface CvProjectItem {
  name: string;
  subtitle: string;
  dates: string;
  bullets: string[];
}

export interface CvEducationItem {
  degree: string;
  institution: string;
  location: string;
  dates: string;
  details: string[];
}

export interface TailoredCvData {
  fullName: string;
  headline: string;
  contactLine: string;
  summary: string;
  skillGroups: CvSkillGroup[];
  experience: CvExperienceItem[];
  projects: CvProjectItem[];
  education: CvEducationItem[];
  certifications: string[];
}

export interface CvChangeItem {
  section: string;
  beforeSnippet: string;
  afterSnippet: string;
  reason: string;
  tag: 'achievement' | 'keyword' | 'reframing' | 'highlight' | 'reddit_consensus';
}

export interface TailorResult {
  newMatchScore: number;
  tailoringModeUsed: TailorMode;
  executiveNote: string;
  skillsHighlighted: string[];
  honestyReport: string;
  interviewPrepTips: string[];
  changesMade: CvChangeItem[];
  cv: TailoredCvData;
}

export type CvTemplateId = 'classic_ats' | 'modern_editorial' | 'compact_tech';

export interface SavedTailorSession {
  id: string;
  createdAt: string;
  roleTitle: string;
  companyName: string;
  originalScore: number;
  newScore: number;
  verdict: FitAuditResult['verdict'];
  tailoringModeUsed?: TailorMode;
  audit: FitAuditResult;
  sources: CitationSource[];
  tailorResult?: TailorResult;
}
