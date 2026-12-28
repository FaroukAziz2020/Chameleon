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

export interface DocxParagraphItem {
  index: number;
  text: string;
}

export interface UploadedAttachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'pdf' | 'docx' | 'latex' | 'text' | 'image';
  base64?: string;
  textContent?: string;
  docxArrayBuffer?: ArrayBuffer;
  docxParagraphs?: DocxParagraphItem[];
  /** Extracted client-side from uploaded PDF so the candidate's real photo is preserved */
  profilePhotoDataUrl?: string;
  /** Extracted client-side if the PDF has a top-right badge/logo (e.g. Europass) */
  headerLogoDataUrl?: string;
  /** True when uploaded PDF is detected as an official Europass CV */
  isEuropassPdf?: boolean;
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

export interface FitSubScores {
  skillsMatch: number;
  experienceRelevance: number;
  atsAndImpact: number;
  roleBenchmarkFit: number;
}

export interface DetectedTemplateProfile {
  templateArchetype: 'europass' | 'classic_clean' | 'modern_sidebar' | 'colored_banner' | 'minimal';
  layout: 'single_column' | 'two_column_left' | 'two_column_right';
  headerStyle: 'europass_soft_band' | 'centered' | 'left_aligned' | 'colored_banner';
  headerBgHex: string;
  headerTextHex: string;
  fontFamily: 'sans' | 'serif' | 'mono';
  primaryColorHex: string;
  accentColorHex: string;
  dividerStyle: 'thin_line' | 'thick_accent' | 'uppercase_clean' | 'shaded_bar';
  sectionMarker: 'dot' | 'none' | 'left_bar';
  hasProfilePhoto: boolean;
  photoShape: 'circle' | 'rounded' | 'square';
  photoPosition: 'left' | 'right' | 'none';
  sectionOrder: string[];
  sidebarSections: string[];
  templateSummary: string;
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
  ratingLabel: string;
  subScores: FitSubScores;
  detectedTemplate: DetectedTemplateProfile;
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

export type TailorMode =
  | 'evidence_enriched'
  | 'writing_only'
  | 'plausible_stretch'
  | 'light_polish';

export type PreservedFormat =
  | 'docx_inplace'
  | 'latex_inplace'
  | 'pdf_replica'
  | 'text_inplace';

export interface TailoredSectionEntry {
  title: string;
  subtitle: string;
  meta: string;
  paragraphText: string;
  bullets: string[];
}

export interface TailoredSectionTable {
  headers: string[];
  rows: string[][];
  footnote?: string;
}

export interface TailoredSection {
  heading: string;
  placement: 'main' | 'sidebar';
  entries: TailoredSectionEntry[];
  table?: TailoredSectionTable;
}

export interface TailoredCvHeader {
  fullName: string;
  headline: string;
  contactLine: string;
}

export interface DocxReplacement {
  paragraphIndex: number;
  originalText: string;
  newText: string;
}

export interface CvChangeItem {
  section: string;
  beforeSnippet: string;
  afterSnippet: string;
  reason: string;
  tag:
    | 'achievement'
    | 'keyword'
    | 'reframing'
    | 'highlight'
    | 'reddit_consensus'
    | 'plausible_addition';
  isSubtleAddition: boolean;
}

export interface TailorResult {
  newMatchScore: number;
  newSubScores: FitSubScores;
  tailoringModeUsed: TailorMode;
  preservedFormat: PreservedFormat;
  templatePreservationNote: string;
  executiveNote: string;
  skillsHighlighted: string[];
  transparencyReport: string;
  interviewPrepTips: string[];
  changesMade: CvChangeItem[];
  docxReplacements: DocxReplacement[];
  preservedRawText: string;
  headerBlock: TailoredCvHeader;
  sections: TailoredSection[];
}

export type CoverLetterLengthMode = 'unlimited' | 'char_limit';

export interface CoverLetterConfig {
  lengthMode: CoverLetterLengthMode;
  maxChars?: number;
}

export interface CoverLetterSubScores {
  roleAlignment: number;
  hookAndStory: number;
  toneAndClarity: number;
  atsAndImpact: number;
}

export interface CoverLetterResult {
  score: number;
  subScores: CoverLetterSubScores;
  executiveNote: string;
  transparencyReport: string;
  keyAnglesHighlighted: string[];
  senderName: string;
  senderContact: string;
  dateLine: string;
  recipientBlock: string;
  subjectLine: string;
  salutation: string;
  paragraphs: string[];
  closing: string;
  signatureName: string;
}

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
