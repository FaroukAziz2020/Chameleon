import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  FilePlus2,
  FileText,
  Globe,
  LayoutTemplate,
  Mail,
  Printer,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  CitationSource,
  CoverLetterConfig,
  CoverLetterResult,
  DocxReplacement,
  FitAuditResult,
  TailorMode,
  TailorResult,
  UploadedAttachment,
} from '../types';
import {
  coverLetterBodyText,
  coverLetterToPlainText,
  downloadCoverLetterDocx,
  downloadReplicaDocx,
  downloadTextFile,
  getCoverLetterBodyCharCount,
  sectionsToPlainText,
} from '../utils/cvExporter';
import { patchDocxInPlace, triggerBlobDownload } from '../utils/docxTemplatePatcher';
import { formatFileSize, parseUploadedFile } from '../utils/fileParsers';

interface CvStudioViewProps {
  audit: FitAuditResult;
  sources: CitationSource[];
  cvAttachment: UploadedAttachment | null;
  result: TailorResult | null;
  coverLetter: CoverLetterResult | null;
  coverLetterConfig: CoverLetterConfig;
  gapAnswers: Record<string, string>;
  setGapAnswers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  generalAchievementNote: string;
  setGeneralAchievementNote: (v: string) => void;
  evidenceFiles: UploadedAttachment[];
  setEvidenceFiles: React.Dispatch<React.SetStateAction<UploadedAttachment[]>>;
  onUpdateResult: (next: TailorResult) => void;
  onUpdateCoverLetter: (next: CoverLetterResult) => void;
  onRetailor: (mode: TailorMode) => void;
  onRevise: (changeRequest: string) => void;
  onReviseCoverLetter: (changeRequest: string) => void;
  onStartNew: () => void;
}

const TAG_STYLES: Record<string, string> = {
  achievement: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  keyword: 'bg-cyan-100 text-cyan-900 border-cyan-200',
  reframing: 'bg-violet-100 text-violet-900 border-violet-200',
  highlight: 'bg-fuchsia-100 text-fuchsia-900 border-fuchsia-200',
  reddit_consensus: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  plausible_addition: 'bg-amber-100 text-amber-950 border-amber-300',
};

const TAG_LABELS: Record<string, string> = {
  achievement: 'achievement',
  keyword: 'ats keyword',
  reframing: 'reframing',
  highlight: 'skill highlight',
  reddit_consensus: 'web research',
  plausible_addition: 'plausible addition',
};

function safeHex(val: string | undefined, fallback: string): string {
  const cleaned = (val ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned : fallback;
}

function isLightHex(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length !== 6) return true;
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function renderFormattedMetaLine(line: string, linkColor: string) {
  const parts = line
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  return parts.map((part, idx) => {
    const colonIdx = part.indexOf(':');
    const hasLabel =
      colonIdx > 0 &&
      colonIdx <= 28 &&
      !part.slice(0, colonIdx).toLowerCase().startsWith('http');

    const label = hasLabel ? part.slice(0, colonIdx + 1) : '';
    const value = hasLabel ? part.slice(colonIdx + 1).trim() : part;
    const isUrl = /^(https?:\/\/|www\.)/i.test(value);

    return (
      <span key={idx} className="inline">
        {idx > 0 && <span className="mx-1.5 text-slate-400">|</span>}
        {label && <strong className="font-semibold">{label} </strong>}
        {isUrl ? (
          <span className="underline decoration-1 underline-offset-2" style={{ color: linkColor }}>
            {value}
          </span>
        ) : (
          <span>{value}</span>
        )}
      </span>
    );
  });
}

function ChameleonScoreRing({ score, label }: { score: number; label: string }) {
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
      <svg className="h-28 w-28 -rotate-90" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="scoreRainbow" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10B981" />
            <stop offset="35%" stopColor="#06B6D4" />
            <stop offset="70%" stopColor="#8B5CF6" />
            <stop offset="100%" stopColor="#EC4899" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="8.5" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="url(#scoreRainbow)"
          strokeWidth="8.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="flex items-baseline gap-0.5">
          <span className="text-2xl font-bold font-code text-slate-950">{clamped}</span>
          <span className="text-[11px] font-code font-semibold text-slate-400">/100</span>
        </div>
        <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500">
          {label}
        </span>
      </div>
    </div>
  );
}

export function CvStudioView({
  audit,
  sources,
  cvAttachment,
  result,
  coverLetter,
  coverLetterConfig,
  gapAnswers,
  setGapAnswers,
  generalAchievementNote,
  setGeneralAchievementNote,
  evidenceFiles,
  setEvidenceFiles,
  onUpdateResult,
  onUpdateCoverLetter,
  onRetailor,
  onRevise,
  onReviseCoverLetter,
  onStartNew,
}: CvStudioViewProps) {
  const [activeDocTab, setActiveDocTab] = useState<'cv' | 'cover_letter'>('cv');
  const [editMode, setEditMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedCoverLetter, setCopiedCoverLetter] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [downloadingClDocx, setDownloadingClDocx] = useState(false);
  const [patchedDocxBlob, setPatchedDocxBlob] = useState<Blob | null>(null);
  const [patchedDocxHtml, setPatchedDocxHtml] = useState<string>('');
  const [patchedCount, setPatchedCount] = useState<number>(0);

  const [boostOpen, setBoostOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [changeRequestText, setChangeRequestText] = useState('');
  const [clChangeOpen, setClChangeOpen] = useState(false);
  const [clChangeRequestText, setClChangeRequestText] = useState('');
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const evidenceInputRef = useRef<HTMLInputElement>(null);

  const tpl = audit.detectedTemplate;
  const isEuropass =
    Boolean(cvAttachment?.isEuropassPdf) ||
    tpl.templateArchetype === 'europass' ||
    tpl.headerStyle === 'europass_soft_band';

  const primaryColor = safeHex(tpl.primaryColorHex, isEuropass ? '#4E2A64' : '#111827');
  const accentColor = safeHex(tpl.accentColorHex, isEuropass ? '#6E3C8B' : '#0F766E');
  const headerBgColor = safeHex(
    tpl.headerBgHex,
    isEuropass ? '#F5F2F7' : tpl.headerStyle === 'colored_banner' ? primaryColor : '#FFFFFF'
  );
  const headerIsLight = isLightHex(headerBgColor);
  const headerTextColor = safeHex(
    tpl.headerTextHex,
    headerIsLight ? '#1F2937' : '#FFFFFF'
  );
  const showDotMarker = isEuropass || tpl.sectionMarker === 'dot';
  const showLeftBarMarker = !showDotMarker && tpl.sectionMarker === 'left_bar';
  const profilePhotoUrl = cvAttachment?.profilePhotoDataUrl;
  const headerLogoUrl = isEuropass ? cvAttachment?.headerLogoDataUrl : undefined;
  const photoShapeClass =
    tpl.photoShape === 'square'
      ? 'rounded-sm'
      : tpl.photoShape === 'rounded'
        ? 'rounded-xl'
        : 'rounded-full';

  const currentScore = result?.newMatchScore ?? audit.matchScore;
  const currentSubScores = result?.newSubScores ?? audit.subScores;
  const scoreDelta = result ? result.newMatchScore - audit.matchScore : 0;

  const isDocxInPlace =
    result?.preservedFormat === 'docx_inplace' && Boolean(cvAttachment?.docxArrayBuffer);
  const isLatexInPlace = result?.preservedFormat === 'latex_inplace';
  const isTextInPlace = result?.preservedFormat === 'text_inplace';

  useEffect(() => {
    let cancelled = false;
    if (!result || !isDocxInPlace || !cvAttachment?.docxArrayBuffer) {
      setPatchedDocxBlob(null);
      setPatchedDocxHtml('');
      return;
    }
    const run = async () => {
      try {
        const patched = await patchDocxInPlace(
          cvAttachment.docxArrayBuffer!,
          result.docxReplacements.map((r) => ({
            paragraphIndex: r.paragraphIndex,
            newText: r.newText,
          }))
        );
        if (!cancelled) {
          setPatchedDocxBlob(patched.blob);
          setPatchedDocxHtml(patched.previewHtml);
          setPatchedCount(patched.appliedCount);
        }
      } catch {
        if (!cancelled) {
          setPatchedDocxBlob(null);
          setPatchedDocxHtml('');
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [result, isDocxInPlace, cvAttachment?.docxArrayBuffer]);

  const handleEvidenceUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setEvidenceError(null);
    const parsedList: UploadedAttachment[] = [];
    for (const file of Array.from(files)) {
      try {
        const parsed = await parseUploadedFile(file);
        parsedList.push(parsed);
      } catch (err) {
        setEvidenceError(err instanceof Error ? err.message : 'Could not read uploaded file.');
      }
    }
    if (parsedList.length > 0) {
      setEvidenceFiles((prev) => [...prev, ...parsedList]);
    }
  };

  const handleCopyText = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(sectionsToPlainText(result));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPrimaryDocx = async () => {
    if (!result) return;
    if (isDocxInPlace && patchedDocxBlob) {
      triggerBlobDownload(patchedDocxBlob, 'CV.docx');
      return;
    }
    setDownloadingDocx(true);
    try {
      await downloadReplicaDocx(result, tpl, 'CV');
    } finally {
      setDownloadingDocx(false);
    }
  };

  const handleDownloadRaw = () => {
    if (!result) return;
    const ext = isLatexInPlace ? 'tex' : 'txt';
    const mime = isLatexInPlace ? 'text/x-tex;charset=utf-8' : 'text/plain;charset=utf-8';
    downloadTextFile(sectionsToPlainText(result), `CV.${ext}`, mime);
  };

  const handlePrintPdf = (target: 'cv' | 'cover_letter' = 'cv') => {
    const prevTitle = document.title;
    document.title = target === 'cover_letter' ? 'Cover_Letter' : 'CV';
    document.body.dataset.printTarget = target;
    const restore = () => {
      document.title = prevTitle;
      delete document.body.dataset.printTarget;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 2000);
  };

  const handleCopyCoverLetterText = async () => {
    if (!coverLetter) return;
    const text =
      coverLetterConfig.lengthMode === 'char_limit'
        ? coverLetterBodyText(coverLetter)
        : coverLetterToPlainText(coverLetter, true);
    await navigator.clipboard.writeText(text);
    setCopiedCoverLetter(true);
    setTimeout(() => setCopiedCoverLetter(false), 2000);
  };

  const handleDownloadCoverLetterTxt = () => {
    if (!coverLetter) return;
    downloadTextFile(
      coverLetterToPlainText(coverLetter, true),
      'Cover_Letter.txt',
      'text/plain;charset=utf-8'
    );
  };

  const handleDownloadCoverLetterDocx = async () => {
    if (!coverLetter) return;
    setDownloadingClDocx(true);
    try {
      await downloadCoverLetterDocx(coverLetter, tpl, 'Cover_Letter');
    } finally {
      setDownloadingClDocx(false);
    }
  };

  const clBodyCharCount = coverLetter ? getCoverLetterBodyCharCount(coverLetter) : 0;
  const clMaxChars =
    coverLetterConfig.lengthMode === 'char_limit' ? coverLetterConfig.maxChars : undefined;
  const clWithinLimit = !clMaxChars || clBodyCharCount <= clMaxChars;

  const updateDocxReplacement = (idx: number, nextNewText: string) => {
    if (!result) return;
    const nextReps: DocxReplacement[] = result.docxReplacements.map((r, i) =>
      i === idx ? { ...r, newText: nextNewText } : r
    );
    onUpdateResult({ ...result, docxReplacements: nextReps });
  };

  const updateSectionBullet = (secIdx: number, entryIdx: number, bulletIdx: number, val: string) => {
    if (!result) return;
    const nextSections = result.sections.map((sec, si) =>
      si === secIdx
        ? {
            ...sec,
            entries: sec.entries.map((entry, ei) =>
              ei === entryIdx
                ? {
                    ...entry,
                    bullets: entry.bullets.map((b, bi) => (bi === bulletIdx ? val : b)),
                  }
                : entry
            ),
          }
        : sec
    );
    onUpdateResult({ ...result, sections: nextSections });
  };

  const updateSectionParagraph = (secIdx: number, entryIdx: number, val: string) => {
    if (!result) return;
    const nextSections = result.sections.map((sec, si) =>
      si === secIdx
        ? {
            ...sec,
            entries: sec.entries.map((entry, ei) =>
              ei === entryIdx ? { ...entry, paragraphText: val } : entry
            ),
          }
        : sec
    );
    onUpdateResult({ ...result, sections: nextSections });
  };

  const fontClass =
    tpl.fontFamily === 'serif'
      ? 'font-serif'
      : tpl.fontFamily === 'mono'
        ? 'font-code'
        : 'font-sans';

  const mainSections = result ? result.sections.filter((s) => s.placement !== 'sidebar') : [];
  const sidebarSections = result ? result.sections.filter((s) => s.placement === 'sidebar') : [];
  const isTwoCol = tpl.layout !== 'single_column' && sidebarSections.length > 0;

  const renderEntryCard = (
    entry: TailorResult['sections'][number]['entries'][number],
    secIdx: number,
    entryIdx: number
  ) => (
    <div key={entryIdx} className="cv-entry space-y-1">
      {isEuropass ? (
        <>
          {entry.meta && (
            <p className="text-[11px] font-medium text-slate-500">{entry.meta}</p>
          )}
          {(entry.title || entry.subtitle) && (
            <p className="text-[12.5px] font-bold text-slate-950 leading-snug">
              {entry.title}
              {entry.subtitle && (
                <span className="font-normal text-slate-700">
                  {entry.title ? ' ' : ''}
                  {entry.subtitle}
                </span>
              )}
            </p>
          )}
        </>
      ) : (
        (entry.title || entry.subtitle || entry.meta) && (
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13px] font-bold text-slate-950">
              {entry.title}
              {entry.subtitle && (
                <span className="font-medium text-slate-700">
                  {entry.title ? ' — ' : ''}
                  {entry.subtitle}
                </span>
              )}
            </p>
            {entry.meta && <p className="text-[11.5px] italic text-slate-500">{entry.meta}</p>}
          </div>
        )
      )}
      {entry.paragraphText &&
        (editMode ? (
          <textarea
            rows={2}
            value={entry.paragraphText}
            onChange={(e) => updateSectionParagraph(secIdx, entryIdx, e.target.value)}
            className="w-full rounded border border-cyan-300 p-1.5 text-xs"
          />
        ) : isEuropass && /Other language\(s\):/i.test(entry.paragraphText) ? (
          <div className="space-y-1">
            {entry.paragraphText
              .replace(/\s*\|\s*(Other language\(s\):)/i, '\n$1')
              .replace(/(?<!\n)\s+(Other language\(s\):)/i, '\n$1')
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line, li) => (
                <p key={li} className="text-[12px] leading-[1.48] text-slate-800">
                  {renderFormattedMetaLine(line, accentColor)}
                </p>
              ))}
          </div>
        ) : (
          <p className="text-[12px] leading-[1.48] text-slate-800 whitespace-pre-line">
            {isEuropass && entry.paragraphText.includes('|') && entry.paragraphText.includes(':')
              ? renderFormattedMetaLine(entry.paragraphText, accentColor)
              : entry.paragraphText}
          </p>
        ))}
      {entry.bullets.length > 0 && (
        <ul className="list-disc pl-4 space-y-1">
          {entry.bullets.map((bullet, bi) => (
            <li key={bi} className="text-[12px] leading-[1.46] text-slate-800">
              {editMode ? (
                <textarea
                  rows={2}
                  value={bullet}
                  onChange={(e) => updateSectionBullet(secIdx, entryIdx, bi, e.target.value)}
                  className="w-full rounded border border-cyan-300 p-1.5 text-xs"
                />
              ) : (
                bullet
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  const renderSectionBlock = (sec: TailorResult['sections'][number], secIdx: number) => (
    <section key={`${sec.heading}-${secIdx}`} className="space-y-2.5">
      {/* Keep section heading paired with its first entry so headings never orphan or split mid-entry across pages */}
      <div className="cv-section-start space-y-2">
        <div className="cv-section-heading flex items-center gap-2">
          {showDotMarker && (
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: accentColor }}
            />
          )}
          <h2
            className="flex-1 text-[11.5px] font-bold uppercase tracking-[0.08em] pb-1"
            style={{
              color: isEuropass ? '#1F2937' : primaryColor,
              borderLeft: showLeftBarMarker ? `3px solid ${accentColor}` : undefined,
              paddingLeft: showLeftBarMarker
                ? '8px'
                : tpl.dividerStyle === 'shaded_bar'
                  ? '6px'
                  : undefined,
              borderBottom:
                tpl.dividerStyle === 'uppercase_clean'
                  ? 'none'
                  : tpl.dividerStyle === 'thick_accent'
                    ? `2px solid ${accentColor}`
                    : isEuropass
                      ? '1px solid #94A3B8'
                      : `1px solid ${primaryColor}`,
              backgroundColor: tpl.dividerStyle === 'shaded_bar' ? '#F1F5F9' : 'transparent',
            }}
          >
            {sec.heading}
          </h2>
        </div>

        {sec.entries.length > 0 && (
          <div className={showDotMarker ? 'pl-4' : ''}>
            {renderEntryCard(sec.entries[0], secIdx, 0)}
          </div>
        )}
      </div>

      {(sec.entries.length > 1 || (sec.table && sec.table.rows.length > 0)) && (
        <div className={`space-y-3 ${showDotMarker ? 'pl-4' : ''}`}>
          {sec.entries.slice(1).map((entry, idx) => renderEntryCard(entry, secIdx, idx + 1))}

          {/* Structured Table (e.g., Europass CEFR Language Skills grid) */}
          {sec.table && sec.table.rows.length > 0 && (
            <div className="cv-entry pt-1 space-y-1.5">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px] text-slate-800">
                  {sec.table.headers.length > 0 && (
                    <thead>
                      <tr className="border-b border-t border-slate-400 bg-slate-50/70">
                        {sec.table.headers.map((h, hi) => (
                          <th
                            key={hi}
                            className={`py-1.5 px-2 font-semibold text-slate-700 ${
                              hi === 0 ? 'text-left' : 'text-center'
                            }`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {sec.table.rows.map((row, ri) => (
                      <tr key={ri} className="border-b border-slate-200">
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            className={`py-1.5 px-2 ${
                              ci === 0 ? 'font-bold text-slate-900 text-left uppercase' : 'text-center'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sec.table.footnote && (
                <p className="text-[10.5px] italic text-slate-500">{sec.table.footnote}</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );

  const subtleAdditionCount = (result?.changesMade ?? []).filter(
    (c) => c.isSubtleAddition || c.tag === 'plausible_addition'
  ).length;

  const subScoreMeta = [
    { label: 'Skills Match', prev: audit.subScores.skillsMatch, next: currentSubScores.skillsMatch, bar: 'from-emerald-400 to-teal-500' },
    { label: 'Experience', prev: audit.subScores.experienceRelevance, next: currentSubScores.experienceRelevance, bar: 'from-cyan-400 to-sky-500' },
    { label: 'ATS & Impact', prev: audit.subScores.atsAndImpact, next: currentSubScores.atsAndImpact, bar: 'from-violet-400 to-indigo-500' },
    { label: 'Role Benchmark', prev: audit.subScores.roleBenchmarkFit, next: currentSubScores.roleBenchmarkFit, bar: 'from-fuchsia-400 to-amber-500' },
  ];

  const clSubScoreMeta = coverLetter
    ? [
        { label: 'Role Alignment', val: coverLetter.subScores.roleAlignment, bar: 'from-emerald-400 to-teal-500' },
        { label: 'Hook & Story', val: coverLetter.subScores.hookAndStory, bar: 'from-cyan-400 to-sky-500' },
        { label: 'Tone & Clarity', val: coverLetter.subScores.toneAndClarity, bar: 'from-violet-400 to-indigo-500' },
        { label: 'ATS & Impact', val: coverLetter.subScores.atsAndImpact, bar: 'from-fuchsia-400 to-amber-500' },
      ]
    : [];

  return (
    <div className="space-y-6 pb-10 print-block-flow">
      {/* Top Action Bar + Document Switcher */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStartNew}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-950 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            New CV &amp; Offer
          </button>

          {coverLetter && (
            <div className="inline-flex rounded-2xl border border-violet-200/80 bg-white/90 p-1 shadow-xs backdrop-blur-sm">
              <button
                type="button"
                onClick={() => {
                  setActiveDocTab('cv');
                  setEditMode(false);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  activeDocTab === 'cv'
                    ? 'chameleon-gradient text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                Tailored CV
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-code ${
                    activeDocTab === 'cv'
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {currentScore}/100
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveDocTab('cover_letter');
                  setEditMode(false);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
                  activeDocTab === 'cover_letter'
                    ? 'chameleon-gradient text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                <Mail className="h-3.5 w-3.5" />
                Cover Letter
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-code ${
                    activeDocTab === 'cover_letter'
                      ? 'bg-white/25 text-white'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {coverLetter.score}/100
                </span>
              </button>
            </div>
          )}
        </div>

        {activeDocTab === 'cv' && result && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                editMode
                  ? 'border-violet-500 bg-violet-50 text-violet-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              {editMode ? 'Editing On' : 'Quick Edit'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyText()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : isLatexInPlace ? 'Copy .TEX' : 'Copy Text'}
            </button>
            {(isLatexInPlace || isTextInPlace) && (
              <button
                type="button"
                onClick={handleDownloadRaw}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                <Download className="h-3.5 w-3.5" />
                {isLatexInPlace ? 'Download .TEX' : 'Download .TXT'}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDownloadPrimaryDocx()}
              disabled={downloadingDocx}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                isDocxInPlace
                  ? 'chameleon-gradient text-white shadow-md hover:brightness-105'
                  : 'border border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
              }`}
            >
              <FileDown className="h-3.5 w-3.5" />
              {isDocxInPlace
                ? 'Download Edited Original .DOCX'
                : downloadingDocx
                  ? 'Building...'
                  : 'Download .DOCX'}
            </button>
            {!isLatexInPlace && (
              <button
                type="button"
                onClick={() => handlePrintPdf('cv')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                  isDocxInPlace
                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    : 'chameleon-gradient text-white shadow-md hover:brightness-105'
                }`}
              >
                <Printer className="h-3.5 w-3.5" />
                Save CV (PDF)
              </button>
            )}
          </div>
        )}

        {activeDocTab === 'cover_letter' && coverLetter && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                editMode
                  ? 'border-violet-500 bg-violet-50 text-violet-900'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              {editMode ? 'Editing On' : 'Quick Edit'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCoverLetterText()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              {copiedCoverLetter ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedCoverLetter ? 'Copied!' : 'Copy Text'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCoverLetterTxt}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Download className="h-3.5 w-3.5" />
              Download .TXT
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadCoverLetterDocx()}
              disabled={downloadingClDocx}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition"
            >
              <FileDown className="h-3.5 w-3.5" />
              {downloadingClDocx ? 'Building...' : 'Download .DOCX'}
            </button>
            <button
              type="button"
              onClick={() => handlePrintPdf('cover_letter')}
              className="inline-flex items-center gap-1.5 rounded-xl chameleon-gradient px-4 py-2 text-xs font-semibold text-white shadow-md hover:brightness-105 transition"
            >
              <Printer className="h-3.5 w-3.5" />
              Save Cover Letter (PDF)
            </button>
          </div>
        )}
      </div>

      {activeDocTab === 'cover_letter' && coverLetter ? (
        <>
          {/* 100-Point Cover Letter Rating Card */}
          <section className="no-print rounded-3xl border border-cyan-200/80 bg-white/95 backdrop-blur-sm p-6 chameleon-paper space-y-5">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
              <ChameleonScoreRing score={coverLetter.score} label="Letter Rating" />
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-900">
                    <Mail className="h-3.5 w-3.5 text-fuchsia-600" />
                    1-Page Cover Letter
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-code font-bold ${
                      clWithinLimit
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-amber-300 bg-amber-50 text-amber-950'
                    }`}
                  >
                    {clMaxChars
                      ? `${clBodyCharCount.toLocaleString()} / ${clMaxChars.toLocaleString()} chars`
                      : `${clBodyCharCount.toLocaleString()} chars • Unlimited (1 Page)`}
                  </span>
                </div>
                <h2 className="font-editorial text-3xl text-slate-950">
                  {audit.roleTitle}
                  {audit.companyName ? ` — ${audit.companyName}` : ''}
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {coverLetter.executiveNote}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-100 pt-4">
              {clSubScoreMeta.map((m) => (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-700">{m.label}</span>
                    <span className="font-code font-bold text-slate-900">{m.val}/100</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${m.bar} transition-all duration-700`}
                      style={{ width: `${Math.max(0, Math.min(100, m.val))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Cover Letter Preview + Sidebar */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print-block-flow">
            <div className="xl:col-span-7 print-block-flow">
              <article
                id="printable-cover-letter"
                className={`rounded-3xl border border-slate-200 bg-white overflow-hidden chameleon-paper ${fontClass}`}
              >
                <div className="cover-letter-print-body px-8 sm:px-11 py-8 sm:py-10 space-y-5">
                  {/* Sender Header matching CV colors */}
                  <header
                    className="pb-3.5"
                    style={{ borderBottom: `2px solid ${accentColor}` }}
                  >
                    {editMode ? (
                      <div className="space-y-2">
                        <input
                          value={coverLetter.senderName}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, senderName: e.target.value })
                          }
                          className="w-full rounded-lg border border-violet-300 px-2.5 py-1 text-xl font-bold text-slate-900"
                        />
                        <input
                          value={coverLetter.senderContact}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, senderContact: e.target.value })
                          }
                          className="w-full rounded-lg border border-violet-300 px-2.5 py-1 text-xs text-slate-700"
                        />
                      </div>
                    ) : (
                      <>
                        <h1
                          className="text-2xl font-bold tracking-tight"
                          style={{ color: primaryColor }}
                        >
                          {coverLetter.senderName}
                        </h1>
                        {coverLetter.senderContact && (
                          <p className="text-[11.5px] text-slate-600 mt-1 leading-relaxed">
                            {coverLetter.senderContact}
                          </p>
                        )}
                      </>
                    )}
                  </header>

                  {/* Date & Recipient */}
                  <div className="space-y-1 text-[12px] text-slate-600">
                    {editMode ? (
                      <div className="space-y-2">
                        <input
                          value={coverLetter.dateLine}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, dateLine: e.target.value })
                          }
                          className="w-full rounded border border-cyan-300 px-2 py-1 text-xs"
                        />
                        <textarea
                          rows={2}
                          value={coverLetter.recipientBlock}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, recipientBlock: e.target.value })
                          }
                          className="w-full rounded border border-cyan-300 px-2 py-1 text-xs"
                        />
                      </div>
                    ) : (
                      <>
                        {coverLetter.dateLine && <p>{coverLetter.dateLine}</p>}
                        {coverLetter.recipientBlock && (
                          <p className="whitespace-pre-line font-medium text-slate-800 pt-1">
                            {coverLetter.recipientBlock}
                          </p>
                        )}
                      </>
                    )}
                  </div>

                  {/* Subject Line */}
                  {coverLetter.subjectLine && (
                    <div>
                      {editMode ? (
                        <input
                          value={coverLetter.subjectLine}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, subjectLine: e.target.value })
                          }
                          className="w-full rounded border border-cyan-300 px-2 py-1 text-sm font-bold text-slate-900"
                        />
                      ) : (
                        <p className="text-[13px] font-bold" style={{ color: primaryColor }}>
                          {coverLetter.subjectLine}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Body: Salutation + Paragraphs + Closing */}
                  <div className="space-y-3.5 text-[12.5px] leading-[1.6] text-slate-800">
                    {editMode ? (
                      <>
                        <input
                          value={coverLetter.salutation}
                          onChange={(e) =>
                            onUpdateCoverLetter({ ...coverLetter, salutation: e.target.value })
                          }
                          className="w-full rounded border border-cyan-300 px-2 py-1 text-xs font-medium"
                        />
                        {coverLetter.paragraphs.map((para, pIdx) => (
                          <textarea
                            key={pIdx}
                            rows={4}
                            value={para}
                            onChange={(e) =>
                              onUpdateCoverLetter({
                                ...coverLetter,
                                paragraphs: coverLetter.paragraphs.map((p, i) =>
                                  i === pIdx ? e.target.value : p
                                ),
                              })
                            }
                            className="w-full rounded border border-cyan-300 p-2 text-xs leading-relaxed"
                          />
                        ))}
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            value={coverLetter.closing}
                            onChange={(e) =>
                              onUpdateCoverLetter({ ...coverLetter, closing: e.target.value })
                            }
                            className="w-full rounded border border-cyan-300 px-2 py-1 text-xs"
                          />
                          <input
                            value={coverLetter.signatureName}
                            onChange={(e) =>
                              onUpdateCoverLetter({ ...coverLetter, signatureName: e.target.value })
                            }
                            className="w-full rounded border border-cyan-300 px-2 py-1 text-xs font-bold"
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        {coverLetter.salutation && <p>{coverLetter.salutation}</p>}
                        {coverLetter.paragraphs.map((para, pIdx) => (
                          <p key={pIdx}>{para}</p>
                        ))}
                        <div className="pt-2 space-y-1">
                          {coverLetter.closing && <p>{coverLetter.closing}</p>}
                          {coverLetter.signatureName && (
                            <p className="font-bold text-[13px]" style={{ color: primaryColor }}>
                              {coverLetter.signatureName}
                            </p>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </article>
            </div>

            <aside className="no-print xl:col-span-5 space-y-5">
              {coverLetter.keyAnglesHighlighted.length > 0 && (
                <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 chameleon-paper space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">Key Angles Highlighted</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {coverLetter.keyAnglesHighlighted.map((ang, idx) => {
                      const chipColors = [
                        'bg-emerald-50 border-emerald-200 text-emerald-900',
                        'bg-cyan-50 border-cyan-200 text-cyan-900',
                        'bg-violet-50 border-violet-200 text-violet-900',
                        'bg-fuchsia-50 border-fuchsia-200 text-fuchsia-900',
                        'bg-amber-50 border-amber-200 text-amber-900',
                      ];
                      return (
                        <span
                          key={idx}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            chipColors[idx % chipColors.length]
                          }`}
                        >
                          {ang}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-amber-300/90 bg-amber-50/80 p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-amber-950 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-amber-700" />
                    Cover Letter Notes &amp; Review
                  </h3>
                  <button
                    type="button"
                    onClick={() => setClChangeOpen((o) => !o)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-amber-400/70 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100/70 transition"
                  >
                    <Edit3 className="h-3 w-3" />
                    {clChangeOpen ? 'Close' : 'Change'}
                  </button>
                </div>
                <p className="text-xs text-slate-800/90 leading-relaxed">
                  {coverLetter.transparencyReport}
                </p>

                {clChangeOpen && (
                  <div className="pt-2 border-t border-amber-300/50 space-y-2.5">
                    <label
                      htmlFor="cl-change-request"
                      className="block text-xs font-bold text-slate-900"
                    >
                      What do you want to change?
                    </label>
                    <textarea
                      id="cl-change-request"
                      rows={3}
                      value={clChangeRequestText}
                      onChange={(e) => setClChangeRequestText(e.target.value)}
                      placeholder="e.g. Make it more concise, write it in German, emphasize my Python experience, or mention my car commute to Graz..."
                      className="w-full rounded-xl border border-amber-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/15"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={!clChangeRequestText.trim()}
                        onClick={() => {
                          const req = clChangeRequestText.trim();
                          if (!req) return;
                          setClChangeOpen(false);
                          setClChangeRequestText('');
                          onReviseCoverLetter(req);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl chameleon-gradient px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed transition"
                      >
                        <Sparkles className="h-3.5 w-3.5 text-yellow-100" />
                        Apply Changes
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Web Research Summary & Sources */}
              <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 chameleon-paper space-y-3">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="h-4 w-4 text-cyan-600" />
                  Live Research Takeaways
                </h3>
                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                  {audit.redditAndWebTakeaways.slice(0, 4).map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-500 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
                {sources.length > 0 && (
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                    {sources.slice(0, 8).map((s, idx) => (
                      <a
                        key={idx}
                        href={s.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:text-violet-900 max-w-full truncate"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-violet-500 shrink-0" />
                        <span className="truncate">{s.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          </div>
        </>
      ) : (
        <>
          {/* Vibrant 100-Point CV Fit Rating Card */}
      <section className="no-print rounded-3xl border border-violet-200/70 bg-white/95 backdrop-blur-sm p-6 chameleon-paper space-y-5">
        <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
          <ChameleonScoreRing
            score={currentScore}
            label={result ? 'New Rating' : 'Fit Rating'}
          />
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {audit.shouldLeaveAsIs && !result ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 px-3.5 py-1 text-xs font-bold text-white shadow-xs">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Perfect Fit ({audit.matchScore}/100) — Leave Your CV As-Is!
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5 rounded-full chameleon-dark-gradient px-3.5 py-1 text-xs font-code font-bold text-white">
                    {audit.matchScore}/100 <ArrowRight className="h-3 w-3 text-cyan-300" />{' '}
                    <span className="text-emerald-300">{currentScore}/100</span>
                    {scoreDelta > 0 && <span className="text-amber-300">(+{scoreDelta})</span>}
                  </span>
                  {result && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1 text-xs font-bold text-violet-900">
                      <Sparkles className="h-3.5 w-3.5 text-fuchsia-600" />
                      {result.tailoringModeUsed === 'evidence_enriched'
                        ? 'Updated With Your Details'
                        : result.tailoringModeUsed === 'light_polish'
                          ? 'Light Polish'
                          : 'Tailored to Offer'}
                    </span>
                  )}
                </>
              )}

              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50/80 px-3 py-1 text-xs font-semibold text-cyan-900">
                <LayoutTemplate className="h-3.5 w-3.5 text-cyan-700" />
                {isDocxInPlace
                  ? `Original .DOCX Patched (${patchedCount} edits)`
                  : isLatexInPlace
                    ? 'Original .TEX Preserved'
                    : isTextInPlace
                      ? 'Original Format Preserved'
                      : 'Original Template Preserved'}
              </span>
            </div>

            <h2 className="font-editorial text-3xl text-slate-950">
              {audit.roleTitle}
              {audit.companyName ? ` — ${audit.companyName}` : ''}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {result ? result.executiveNote : audit.verdictExplanation}
            </p>
          </div>
        </div>

        {/* Colorful 4-Pillar Sub-Scores out of 100 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-100 pt-4">
          {subScoreMeta.map((m) => (
            <div key={m.label} className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">{m.label}</span>
                <span className="font-code font-bold text-slate-900">
                  {result && m.next !== m.prev ? (
                    <>
                      <span className="text-slate-400 font-normal">{m.prev}→</span>
                      {m.next}/100
                    </>
                  ) : (
                    `${m.next}/100`
                  )}
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${m.bar} transition-all duration-700`}
                  style={{ width: `${Math.max(0, Math.min(100, m.next))}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Perfect Fit Action Buttons OR Inline Booster Toggle */}
        {audit.shouldLeaveAsIs && !result ? (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onStartNew}
              className="rounded-xl chameleon-gradient px-5 py-2.5 text-sm font-bold text-white shadow-md hover:brightness-105 transition"
            >
              Keep My CV &amp; Try Another Offer
            </button>
            <button
              type="button"
              onClick={() => onRetailor('light_polish')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-semibold text-violet-900 hover:bg-violet-100 transition"
            >
              <Sparkles className="h-4 w-4 text-violet-600" />
              Apply Light Polish Anyway
            </button>
          </div>
        ) : (
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setBoostOpen((o) => !o)}
              className="w-full flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-fuchsia-200/80 bg-gradient-to-r from-emerald-50/70 via-violet-50/70 to-amber-50/70 px-4 py-3 text-left hover:border-violet-300 transition"
            >
              <div className="flex items-center gap-2.5">
                <Award className="h-4 w-4 text-fuchsia-600 shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  Have missing skills, languages, or achievements to add? Answer below or upload proof
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-violet-700">
                {boostOpen ? 'Hide' : 'Add Details'}
                {boostOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </span>
            </button>

            {boostOpen && (
              <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/60 p-5 space-y-4">
                {audit.gaps.map((gap) => (
                  <div key={gap.id} className="rounded-xl bg-white p-3.5 border border-slate-200 space-y-1.5">
                    <label htmlFor={`gap-${gap.id}`} className="block text-xs font-bold text-slate-900">
                      {gap.questionForUser}
                    </label>
                    <p className="text-[11px] text-slate-500">Hint: {gap.suggestedEvidenceHint}</p>
                    <textarea
                      id={`gap-${gap.id}`}
                      rows={2}
                      value={gapAnswers[gap.id] ?? ''}
                      onChange={(e) =>
                        setGapAnswers((prev) => ({ ...prev, [gap.id]: e.target.value }))
                      }
                      placeholder="Add your answer, level, experience, or achievement..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-2 text-xs text-slate-800 focus:border-emerald-500 focus:bg-white focus:outline-none"
                    />
                  </div>
                ))}

                <textarea
                  rows={2}
                  value={generalAchievementNote}
                  onChange={(e) => setGeneralAchievementNote(e.target.value)}
                  placeholder="Any other achievements, languages, certificates, or details to include..."
                  className="w-full rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-800 focus:border-emerald-500 focus:outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => evidenceInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      Upload Proof Files (PDF, DOCX, Images)
                    </button>
                    <input
                      ref={evidenceInputRef}
                      type="file"
                      multiple
                      accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp"
                      className="hidden"
                      onChange={(e) => {
                        void handleEvidenceUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBoostOpen(false);
                      onRetailor('evidence_enriched');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl chameleon-gradient px-5 py-2.5 text-xs font-bold text-white shadow-sm hover:brightness-105 transition"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Update CV With My Details
                  </button>
                </div>

                {evidenceError && (
                  <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                    {evidenceError}
                  </p>
                )}

                {evidenceFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {evidenceFiles.map((f) => (
                      <div
                        key={f.id}
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-xs text-slate-800"
                      >
                        <span className="font-medium truncate max-w-[180px]">{f.name}</span>
                        <span className="text-slate-400">{formatFileSize(f.sizeBytes)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setEvidenceFiles((prev) => prev.filter((item) => item.id !== f.id))
                          }
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${f.name}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Main Split: Preserved CV Output + Sidebar */}
      {result ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start print-block-flow">
          <div className="xl:col-span-7 print-block-flow">
            {isDocxInPlace ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-7 sm:p-9 chameleon-paper space-y-5">
                <div className="no-print border-b border-slate-100 pb-3">
                  <p className="text-sm font-bold text-slate-900">
                    Your Original Word File ({cvAttachment?.name}) — Updated In-Place
                  </p>
                  <p className="text-xs text-slate-500">
                    Fonts, tables, columns, margins, and colors are preserved 100% inside the downloaded .DOCX.
                  </p>
                </div>

                {editMode ? (
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-violet-800">
                      Edit any patched paragraph below — your downloaded .DOCX updates automatically:
                    </p>
                    {result.docxReplacements.map((rep, idx) => (
                      <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-1.5">
                        <p className="text-[11px] font-code text-slate-400">
                          Paragraph #{rep.paragraphIndex} • Original: {rep.originalText}
                        </p>
                        <textarea
                          rows={2}
                          value={rep.newText}
                          onChange={(e) => updateDocxReplacement(idx, e.target.value)}
                          className="w-full rounded-lg border border-violet-300 bg-white p-2 text-xs text-slate-900"
                        />
                      </div>
                    ))}
                  </div>
                ) : patchedDocxHtml ? (
                  <div
                    id="printable-cv"
                    className="prose prose-sm max-w-none text-slate-800 [&_h1]:text-xl [&_h2]:text-base [&_p]:my-1.5 [&_ul]:my-1.5 [&_li]:my-0.5"
                    dangerouslySetInnerHTML={{ __html: patchedDocxHtml }}
                  />
                ) : (
                  <p className="text-xs text-slate-500">Preparing patched .DOCX preview...</p>
                )}
              </div>
            ) : isLatexInPlace || (isTextInPlace && result.preservedRawText.trim()) ? (
              <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 chameleon-paper space-y-3">
                <div className="no-print flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <p className="text-sm font-bold text-slate-900">
                    {isLatexInPlace
                      ? `Original LaTeX Template (${cvAttachment?.name ?? 'resume.tex'}) — Content Updated`
                      : 'Your Original CV Structure — Content Updated'}
                  </p>
                  <span className="text-[11px] text-slate-500">
                    {editMode ? 'Editing directly' : 'Exact original format preserved'}
                  </span>
                </div>
                {editMode ? (
                  <textarea
                    rows={28}
                    value={result.preservedRawText}
                    onChange={(e) => onUpdateResult({ ...result, preservedRawText: e.target.value })}
                    className="w-full rounded-xl border border-violet-300 bg-slate-50/40 p-4 font-code text-xs leading-relaxed text-slate-900 focus:outline-none"
                  />
                ) : (
                  <pre
                    id="printable-cv"
                    className={`whitespace-pre-wrap break-words text-[12.5px] leading-[1.55] text-slate-800 ${
                      isLatexInPlace ? 'font-code text-xs bg-slate-50 rounded-xl p-4' : 'font-sans'
                    }`}
                  >
                    {result.preservedRawText}
                  </pre>
                )}
              </div>
            ) : (
              <article
                id="printable-cv"
                className={`rounded-3xl border border-slate-200 bg-white overflow-hidden chameleon-paper ${fontClass}`}
              >
                <div className={`print-page-body ${isEuropass ? 'europass-body' : ''}`}>
                        {isEuropass ? (
                          /* Faithful Europass Soft-Tint Header with Original Photo & Top-Right Badge */
                          <header
                            className="px-7 sm:px-9 pt-4 pb-5 space-y-3"
                            style={{ backgroundColor: headerBgColor, color: headerTextColor }}
                          >
                            {headerLogoUrl && (
                              <div className="flex justify-end">
                                <img
                                  src={headerLogoUrl}
                                  alt="Europass"
                                  className="h-8 w-auto object-contain"
                                />
                              </div>
                            )}
                            <div className="flex items-start gap-5">
                              {profilePhotoUrl && (
                                <img
                                  src={profilePhotoUrl}
                                  alt={result.headerBlock.fullName}
                                  className="h-24 w-24 sm:h-28 sm:w-28 shrink-0 rounded-full object-cover bg-white"
                                  style={{
                                    border: `2.5px solid ${accentColor}`,
                                  }}
                                />
                              )}
                              <div className="flex-1 min-w-0 space-y-2">
                                {editMode ? (
                                  <div className="space-y-2 text-left text-slate-900">
                                    <input
                                      value={result.headerBlock.fullName}
                                      onChange={(e) =>
                                        onUpdateResult({
                                          ...result,
                                          headerBlock: {
                                            ...result.headerBlock,
                                            fullName: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xl font-bold"
                                    />
                                    <input
                                      value={result.headerBlock.headline}
                                      onChange={(e) =>
                                        onUpdateResult({
                                          ...result,
                                          headerBlock: {
                                            ...result.headerBlock,
                                            headline: e.target.value,
                                          },
                                        })
                                      }
                                      placeholder="Optional short headline"
                                      className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xs font-semibold"
                                    />
                                    <textarea
                                      rows={3}
                                      value={result.headerBlock.contactLine}
                                      onChange={(e) =>
                                        onUpdateResult({
                                          ...result,
                                          headerBlock: {
                                            ...result.headerBlock,
                                            contactLine: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xs"
                                    />
                                  </div>
                                ) : (
                                  <>
                                    <div
                                      className="pb-1.5"
                                      style={{ borderBottom: `1.5px solid ${accentColor}` }}
                                    >
                                      <h1
                                        className="text-2xl font-bold tracking-tight"
                                        style={{ color: primaryColor }}
                                      >
                                        {result.headerBlock.fullName}
                                      </h1>
                                    </div>
                                    {result.headerBlock.contactLine && (
                                      <div className="text-[11px] leading-[1.6] text-slate-800">
                                        {renderFormattedMetaLine(
                                          result.headerBlock.contactLine,
                                          accentColor
                                        )}
                                      </div>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>
                          </header>
                        ) : (
                          /* Non-Europass Original PDF Layout (Classic, Sidebar, or Banner) */
                          <div className="px-7 sm:px-10 pt-7 sm:pt-9">
                            <header
                              className={`pb-4 ${
                                tpl.headerStyle === 'centered'
                                  ? 'text-center border-b border-slate-300'
                                  : tpl.headerStyle === 'colored_banner'
                                    ? 'rounded-xl p-5'
                                    : 'text-left border-b border-slate-300'
                              }`}
                              style={
                                tpl.headerStyle === 'colored_banner'
                                  ? { backgroundColor: headerBgColor, color: headerTextColor }
                                  : { borderBottomColor: accentColor }
                              }
                            >
                              <div
                                className={`flex items-center gap-5 ${
                                  tpl.photoPosition === 'right'
                                    ? 'flex-row-reverse'
                                    : tpl.headerStyle === 'centered' && !profilePhotoUrl
                                      ? 'justify-center'
                                      : 'flex-row'
                                }`}
                              >
                                {profilePhotoUrl && tpl.photoPosition !== 'none' && (
                                  <img
                                    src={profilePhotoUrl}
                                    alt={result.headerBlock.fullName}
                                    className={`h-22 w-22 shrink-0 object-cover bg-white ${photoShapeClass}`}
                                    style={{ border: `2px solid ${accentColor}` }}
                                  />
                                )}
                                <div className="flex-1 min-w-0">
                                  {editMode ? (
                                    <div className="space-y-2 text-left text-slate-900">
                                      <input
                                        value={result.headerBlock.fullName}
                                        onChange={(e) =>
                                          onUpdateResult({
                                            ...result,
                                            headerBlock: {
                                              ...result.headerBlock,
                                              fullName: e.target.value,
                                            },
                                          })
                                        }
                                        className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xl font-bold"
                                      />
                                      <input
                                        value={result.headerBlock.headline}
                                        onChange={(e) =>
                                          onUpdateResult({
                                            ...result,
                                            headerBlock: {
                                              ...result.headerBlock,
                                              headline: e.target.value,
                                            },
                                          })
                                        }
                                        className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xs font-semibold"
                                      />
                                      <input
                                        value={result.headerBlock.contactLine}
                                        onChange={(e) =>
                                          onUpdateResult({
                                            ...result,
                                            headerBlock: {
                                              ...result.headerBlock,
                                              contactLine: e.target.value,
                                            },
                                          })
                                        }
                                        className="w-full rounded-lg border border-violet-300 bg-white px-2.5 py-1 text-xs"
                                      />
                                    </div>
                                  ) : (
                                    <>
                                      <h1
                                        className="text-2xl font-bold tracking-tight"
                                        style={{
                                          color:
                                            tpl.headerStyle === 'colored_banner'
                                              ? headerTextColor
                                              : primaryColor,
                                        }}
                                      >
                                        {result.headerBlock.fullName}
                                      </h1>
                                      {result.headerBlock.headline && (
                                        <p
                                          className="text-xs font-semibold mt-0.5"
                                          style={{
                                            color:
                                              tpl.headerStyle === 'colored_banner'
                                                ? headerIsLight
                                                  ? accentColor
                                                  : '#E2E8F0'
                                                : accentColor,
                                          }}
                                        >
                                          {result.headerBlock.headline}
                                        </p>
                                      )}
                                      {result.headerBlock.contactLine && (
                                        <p
                                          className="text-[11.5px] mt-1"
                                          style={{
                                            color:
                                              tpl.headerStyle === 'colored_banner'
                                                ? headerIsLight
                                                  ? '#334155'
                                                  : '#CBD5E1'
                                                : '#475569',
                                          }}
                                        >
                                          {result.headerBlock.contactLine}
                                        </p>
                                      )}
                                    </>
                                  )}
                                </div>
                              </div>
                            </header>
                          </div>
                        )}

                        <div
                          className={`cv-sections-list ${isTwoCol ? 'py-6 space-y-5' : 'pt-4 pb-6 print:pt-1 print:pb-4 space-y-4 print:space-y-0'} ${
                            isEuropass ? 'px-7 sm:px-9 europass-print-pad' : 'px-7 sm:px-10'
                          }`}
                        >
                          {isTwoCol ? (
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                              {tpl.layout === 'two_column_left' && (
                                <div className="md:col-span-4 space-y-5 md:border-r md:border-slate-200 md:pr-4">
                                  {sidebarSections.map((sec) =>
                                    renderSectionBlock(sec, result.sections.indexOf(sec))
                                  )}
                                </div>
                              )}
                              <div className="md:col-span-8 space-y-5">
                                {mainSections.map((sec) =>
                                  renderSectionBlock(sec, result.sections.indexOf(sec))
                                )}
                              </div>
                              {tpl.layout === 'two_column_right' && (
                                <div className="md:col-span-4 space-y-5 md:border-l md:border-slate-200 md:pl-4">
                                  {sidebarSections.map((sec) =>
                                    renderSectionBlock(sec, result.sections.indexOf(sec))
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            result.sections.map((sec, idx) => renderSectionBlock(sec, idx))
                          )}
                        </div>
                </div>
              </article>
            )}
          </div>

          <aside className="no-print xl:col-span-5 space-y-5">
            {result.skillsHighlighted.length > 0 && (
              <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 chameleon-paper space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Skills Elevated to Shine</h3>
                <div className="flex flex-wrap gap-1.5">
                  {result.skillsHighlighted.map((sk, idx) => {
                    const chipColors = [
                      'bg-emerald-50 border-emerald-200 text-emerald-900',
                      'bg-cyan-50 border-cyan-200 text-cyan-900',
                      'bg-violet-50 border-violet-200 text-violet-900',
                      'bg-fuchsia-50 border-fuchsia-200 text-fuchsia-900',
                      'bg-amber-50 border-amber-200 text-amber-900',
                    ];
                    return (
                      <span
                        key={idx}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          chipColors[idx % chipColors.length]
                        }`}
                      >
                        {sk}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div
              className={`rounded-3xl border p-5 space-y-3 ${
                subtleAdditionCount > 0
                  ? 'border-amber-300/90 bg-amber-50/80'
                  : 'border-violet-200 bg-violet-50/70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3
                  className={`text-sm font-bold flex items-center gap-2 ${
                    subtleAdditionCount > 0 ? 'text-amber-950' : 'text-violet-950'
                  }`}
                >
                  <ShieldCheck
                    className={`h-4 w-4 shrink-0 ${
                      subtleAdditionCount > 0 ? 'text-amber-700' : 'text-violet-700'
                    }`}
                  />
                  {subtleAdditionCount > 0
                    ? `Subtle Boosts Added (${subtleAdditionCount}) — Review Before Sending`
                    : 'Subtle Boosts & Review Notes'}
                </h3>
                <button
                  type="button"
                  onClick={() => setChangeOpen((o) => !o)}
                  className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-amber-400/70 bg-white px-2.5 py-1 text-[11px] font-bold text-amber-950 hover:bg-amber-100/70 transition"
                >
                  <Edit3 className="h-3 w-3" />
                  {changeOpen ? 'Close' : 'Change'}
                </button>
              </div>
              <p className="text-xs text-slate-800/90 leading-relaxed">{result.transparencyReport}</p>

              {changeOpen && (
                <div className="pt-2 border-t border-amber-300/50 space-y-2.5">
                  <label
                    htmlFor="cv-change-request"
                    className="block text-xs font-bold text-slate-900"
                  >
                    What do you want to change?
                  </label>
                  <textarea
                    id="cv-change-request"
                    rows={3}
                    value={changeRequestText}
                    onChange={(e) => setChangeRequestText(e.target.value)}
                    placeholder="e.g. Remove minibar checks, add basic German (A1), tone down the cleaning claims, or keep my hackathon project..."
                    className="w-full rounded-xl border border-amber-300 bg-white p-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/15"
                  />
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!changeRequestText.trim()}
                      onClick={() => {
                        const req = changeRequestText.trim();
                        if (!req) return;
                        setChangeOpen(false);
                        setChangeRequestText('');
                        onRevise(req);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl chameleon-gradient px-4 py-2 text-xs font-bold text-white shadow-sm hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed transition"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-yellow-100" />
                      Apply Changes
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 chameleon-paper space-y-3.5">
              <h3 className="text-sm font-bold text-slate-900">
                Exact Info Edits ({result.changesMade.length})
              </h3>
              <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1">
                {result.changesMade.map((chg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      chg.isSubtleAddition || chg.tag === 'plausible_addition'
                        ? 'border-amber-300/80 bg-amber-50/40'
                        : 'border-slate-200/80 bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">{chg.section}</span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          TAG_STYLES[chg.tag] ?? 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {TAG_LABELS[chg.tag] ?? chg.tag.replace('_', ' ')}
                      </span>
                    </div>
                    {chg.beforeSnippet && (
                      <div className="rounded-lg bg-rose-50/70 border border-rose-200/60 px-2.5 py-1.5 text-[11.5px] text-rose-900 line-through decoration-rose-400/70">
                        {chg.beforeSnippet}
                      </div>
                    )}
                    <div className="rounded-lg bg-emerald-50/80 border border-emerald-200/70 px-2.5 py-1.5 text-[11.5px] text-emerald-950 font-medium">
                      {chg.afterSnippet}
                    </div>
                    <p className="text-[11.5px] text-slate-600 leading-snug">{chg.reason}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Web Research Summary & Sources */}
            <div className="rounded-3xl border border-slate-200/80 bg-white/95 p-5 chameleon-paper space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="h-4 w-4 text-cyan-600" />
                Live Research Takeaways
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                {audit.redditAndWebTakeaways.slice(0, 4).map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-cyan-500 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              {sources.length > 0 && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                  {sources.slice(0, 8).map((s, idx) => (
                    <a
                      key={idx}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-violet-300 hover:text-violet-900 max-w-full truncate"
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-violet-500 shrink-0" />
                      <span className="truncate">{s.title}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      ) : (
        /* Perfect Fit — Show Strengths + Web Research Insights cleanly */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-3xl border border-emerald-200 bg-white/95 p-6 chameleon-paper space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Why Your CV Already Shines</h3>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {audit.strengths.map((s, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>{s}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-cyan-200 bg-white/95 p-6 chameleon-paper space-y-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Globe className="h-4 w-4 text-cyan-600" />
              Live Web Research Benchmark
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {audit.redditAndWebTakeaways.map((t, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-violet-500 shrink-0" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
}
