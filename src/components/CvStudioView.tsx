import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  LayoutTemplate,
  Lightbulb,
  Printer,
  ShieldCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  CitationSource,
  DocxReplacement,
  FitAuditResult,
  TailorResult,
  UploadedAttachment,
} from '../types';
import {
  downloadReplicaDocx,
  downloadTextFile,
  sectionsToPlainText,
} from '../utils/cvExporter';
import { patchDocxInPlace, triggerBlobDownload } from '../utils/docxTemplatePatcher';

interface CvStudioViewProps {
  audit: FitAuditResult;
  sources: CitationSource[];
  cvAttachment: UploadedAttachment | null;
  result: TailorResult;
  onUpdateResult: (next: TailorResult) => void;
  onBackToAudit: () => void;
  onStartNew: () => void;
}

const TAG_STYLES: Record<string, string> = {
  achievement: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  keyword: 'bg-teal-100 text-teal-900 border-teal-200',
  reframing: 'bg-sky-100 text-sky-900 border-sky-200',
  highlight: 'bg-lime-100 text-lime-900 border-lime-200',
  reddit_consensus: 'bg-orange-100 text-orange-900 border-orange-200',
  plausible_addition: 'bg-amber-100 text-amber-950 border-amber-300',
};

function safeHex(val: string | undefined, fallback: string): string {
  const cleaned = (val ?? '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(cleaned) ? cleaned : fallback;
}

export function CvStudioView({
  audit,
  sources,
  cvAttachment,
  result,
  onUpdateResult,
  onBackToAudit,
  onStartNew,
}: CvStudioViewProps) {
  const [editMode, setEditMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [patchedDocxBlob, setPatchedDocxBlob] = useState<Blob | null>(null);
  const [patchedDocxHtml, setPatchedDocxHtml] = useState<string>('');
  const [patchedCount, setPatchedCount] = useState<number>(0);

  const tpl = audit.detectedTemplate;
  const primaryColor = safeHex(tpl.primaryColorHex, '#111827');
  const accentColor = safeHex(tpl.accentColorHex, '#0F766E');
  const scoreDelta = result.newMatchScore - audit.matchScore;

  const isDocxInPlace =
    result.preservedFormat === 'docx_inplace' && Boolean(cvAttachment?.docxArrayBuffer);
  const isLatexInPlace = result.preservedFormat === 'latex_inplace';
  const isTextInPlace = result.preservedFormat === 'text_inplace';

  // Patch the user's actual original .docx file whenever docxReplacements change
  useEffect(() => {
    let cancelled = false;
    if (!isDocxInPlace || !cvAttachment?.docxArrayBuffer) {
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
  }, [isDocxInPlace, cvAttachment?.docxArrayBuffer, result.docxReplacements]);

  const handleCopyText = async () => {
    await navigator.clipboard.writeText(sectionsToPlainText(result));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPrimaryDocx = async () => {
    const slug = `${result.headerBlock.fullName || 'CV'}_${audit.roleTitle}`
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    if (isDocxInPlace && patchedDocxBlob) {
      triggerBlobDownload(patchedDocxBlob, `${slug}_Tailored.docx`);
      return;
    }
    setDownloadingDocx(true);
    try {
      await downloadReplicaDocx(result, tpl, `${slug}_Tailored`);
    } finally {
      setDownloadingDocx(false);
    }
  };

  const handleDownloadRaw = () => {
    const ext = isLatexInPlace ? 'tex' : 'txt';
    const mime = isLatexInPlace ? 'text/x-tex;charset=utf-8' : 'text/plain;charset=utf-8';
    const slug = `${result.headerBlock.fullName || 'CV'}_${audit.roleTitle}`
      .replace(/[^a-z0-9]+/gi, '_')
      .replace(/^_+|_+$/g, '');
    downloadTextFile(sectionsToPlainText(result), `${slug}_Tailored.${ext}`, mime);
  };

  const updateDocxReplacement = (idx: number, nextNewText: string) => {
    const nextReps: DocxReplacement[] = result.docxReplacements.map((r, i) =>
      i === idx ? { ...r, newText: nextNewText } : r
    );
    onUpdateResult({ ...result, docxReplacements: nextReps });
  };

  const updateSectionBullet = (secIdx: number, entryIdx: number, bulletIdx: number, val: string) => {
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

  const mainSections = result.sections.filter((s) => s.placement !== 'sidebar');
  const sidebarSections = result.sections.filter((s) => s.placement === 'sidebar');
  const isTwoCol = tpl.layout !== 'single_column' && sidebarSections.length > 0;

  const renderSectionBlock = (sec: TailorResult['sections'][number], secIdx: number) => (
    <section key={`${sec.heading}-${secIdx}`} className="space-y-2">
      <h2
        className="text-[11.5px] font-bold uppercase tracking-[0.1em] pb-1"
        style={{
          color: primaryColor,
          borderBottom:
            tpl.dividerStyle === 'uppercase_clean'
              ? 'none'
              : tpl.dividerStyle === 'thick_accent'
                ? `2px solid ${accentColor}`
                : `1px solid ${primaryColor}`,
          backgroundColor: tpl.dividerStyle === 'shaded_bar' ? '#F1F5F9' : 'transparent',
          paddingLeft: tpl.dividerStyle === 'shaded_bar' ? '6px' : undefined,
        }}
      >
        {sec.heading}
      </h2>
      <div className="space-y-3">
        {sec.entries.map((entry, entryIdx) => (
          <div key={entryIdx} className="cv-entry space-y-1">
            {(entry.title || entry.subtitle || entry.meta) && (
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
            )}
            {entry.paragraphText &&
              (editMode ? (
                <textarea
                  rows={2}
                  value={entry.paragraphText}
                  onChange={(e) => updateSectionParagraph(secIdx, entryIdx, e.target.value)}
                  className="w-full rounded border border-emerald-300 p-1.5 text-xs"
                />
              ) : (
                <p className="text-[12.5px] leading-[1.45] text-slate-800">{entry.paragraphText}</p>
              ))}
            {entry.bullets.length > 0 && (
              <ul className="list-disc pl-4 space-y-1">
                {entry.bullets.map((bullet, bi) => (
                  <li key={bi} className="text-[12.5px] leading-[1.45] text-slate-800">
                    {editMode ? (
                      <textarea
                        rows={2}
                        value={bullet}
                        onChange={(e) => updateSectionBullet(secIdx, entryIdx, bi, e.target.value)}
                        className="w-full rounded border border-emerald-300 p-1.5 text-xs"
                      />
                    ) : (
                      bullet
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );

  const subtleAdditionCount = result.changesMade.filter(
    (c) => c.isSubtleAddition || c.tag === 'plausible_addition'
  ).length;

  return (
    <div className="space-y-6 pb-10">
      {/* Top Action Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onBackToAudit}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Audit
          </button>
          <button
            type="button"
            onClick={onStartNew}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            + Tailor for Another Offer
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setEditMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              editMode
                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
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
                ? 'chameleon-gradient text-white shadow-sm hover:brightness-110'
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
              onClick={() => window.print()}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition ${
                isDocxInPlace
                  ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'chameleon-gradient text-white shadow-sm hover:brightness-110'
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          )}
        </div>
      </div>

      {/* Rating Out of 100 Jump + Original Template Preserved Banner */}
      <section className="no-print rounded-2xl border border-emerald-200 bg-white p-5 chameleon-paper space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
              {result.tailoringModeUsed === 'plausible_stretch' ? (
                <Wand2 className="h-3.5 w-3.5 text-amber-700" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
              )}
              {result.tailoringModeUsed === 'evidence_enriched'
                ? 'Tailored With Your Achievements'
                : result.tailoringModeUsed === 'plausible_stretch'
                  ? 'Smart Plausible Additions Applied'
                  : result.tailoringModeUsed === 'light_polish'
                    ? 'Light Surgical Polish'
                    : 'Writing & Skill-Highlighting Mode'}
            </span>

            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0B221B] px-3.5 py-1 text-xs font-code font-bold text-white">
              Rating: {audit.matchScore}/100 <ArrowRight className="h-3 w-3 text-emerald-300" />{' '}
              <span className="text-emerald-300">{result.newMatchScore}/100</span>
              {scoreDelta > 0 && <span className="text-lime-300">(+{scoreDelta})</span>}
            </span>
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-3 py-1 text-xs font-semibold text-emerald-900">
            <LayoutTemplate className="h-3.5 w-3.5 text-emerald-700" />
            {isDocxInPlace
              ? `Original .DOCX Patched In-Place (${patchedCount} edits)`
              : isLatexInPlace
                ? 'Original .TEX Template Preserved'
                : isTextInPlace
                  ? 'Original Structure Preserved'
                  : 'Original PDF Layout Preserved'}
          </span>
        </div>

        <p className="text-sm text-slate-700 leading-relaxed">{result.executiveNote}</p>
        <p className="text-xs text-slate-500">{result.templatePreservationNote}</p>
      </section>

      {/* Main Split: Preserved CV Output (7 cols) + Diff & Transparency Sidebar (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7">
          {isDocxInPlace ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-7 sm:p-9 chameleon-paper space-y-5">
              <div className="no-print flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    Your Original Word File ({cvAttachment?.name}) — Updated In-Place
                  </p>
                  <p className="text-xs text-slate-500">
                    Fonts, tables, columns, margins, and colors are preserved 100% inside the downloaded .DOCX.
                  </p>
                </div>
              </div>

              {editMode ? (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-emerald-800">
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
                        className="w-full rounded-lg border border-emerald-300 bg-white p-2 text-xs text-slate-900"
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
            <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 chameleon-paper space-y-3">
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
                  className="w-full rounded-xl border border-emerald-300 bg-slate-50/40 p-4 font-code text-xs leading-relaxed text-slate-900 focus:outline-none"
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
            /* PDF Faithful Visual Replica matching detected template */
            <article
              id="printable-cv"
              className={`rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 chameleon-paper space-y-5 ${fontClass}`}
            >
              <header
                className={`pb-3.5 ${
                  tpl.headerStyle === 'centered'
                    ? 'text-center border-b border-slate-300'
                    : tpl.headerStyle === 'colored_banner'
                      ? 'rounded-xl p-5 text-white'
                      : 'text-left border-b border-slate-300'
                }`}
                style={
                  tpl.headerStyle === 'colored_banner'
                    ? { backgroundColor: primaryColor }
                    : { borderBottomColor: accentColor }
                }
              >
                {editMode ? (
                  <div className="space-y-2 text-left text-slate-900">
                    <input
                      value={result.headerBlock.fullName}
                      onChange={(e) =>
                        onUpdateResult({
                          ...result,
                          headerBlock: { ...result.headerBlock, fullName: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xl font-bold"
                    />
                    <input
                      value={result.headerBlock.headline}
                      onChange={(e) =>
                        onUpdateResult({
                          ...result,
                          headerBlock: { ...result.headerBlock, headline: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold"
                    />
                    <input
                      value={result.headerBlock.contactLine}
                      onChange={(e) =>
                        onUpdateResult({
                          ...result,
                          headerBlock: { ...result.headerBlock, contactLine: e.target.value },
                        })
                      }
                      className="w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs"
                    />
                  </div>
                ) : (
                  <>
                    <h1
                      className="text-2xl font-bold tracking-tight"
                      style={{
                        color: tpl.headerStyle === 'colored_banner' ? '#FFFFFF' : primaryColor,
                      }}
                    >
                      {result.headerBlock.fullName}
                    </h1>
                    {result.headerBlock.headline && (
                      <p
                        className="text-xs font-semibold mt-0.5"
                        style={{
                          color: tpl.headerStyle === 'colored_banner' ? '#E2E8F0' : accentColor,
                        }}
                      >
                        {result.headerBlock.headline}
                      </p>
                    )}
                    {result.headerBlock.contactLine && (
                      <p
                        className="text-[11.5px] mt-1"
                        style={{
                          color: tpl.headerStyle === 'colored_banner' ? '#CBD5E1' : '#475569',
                        }}
                      >
                        {result.headerBlock.contactLine}
                      </p>
                    )}
                  </>
                )}
              </header>

              {isTwoCol ? (
                <div
                  className={`grid grid-cols-1 md:grid-cols-12 gap-6 ${
                    tpl.layout === 'two_column_right' ? '' : ''
                  }`}
                >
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
                <div className="space-y-5">
                  {result.sections.map((sec, idx) => renderSectionBlock(sec, idx))}
                </div>
              )}
            </article>
          )}
        </div>

        {/* Right Column: Changes, Highlighted Skills, Transparency Report, Interview Tips */}
        <aside className="no-print xl:col-span-5 space-y-5">
          {/* Updated Sub-scores Breakdown */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Updated Fit Breakdown ({result.newMatchScore}/100)
            </h3>
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              {[
                { label: 'Skills Match', prev: audit.subScores.skillsMatch, next: result.newSubScores.skillsMatch },
                { label: 'Experience', prev: audit.subScores.experienceRelevance, next: result.newSubScores.experienceRelevance },
                { label: 'ATS & Impact', prev: audit.subScores.atsAndImpact, next: result.newSubScores.atsAndImpact },
                { label: 'Role Benchmark', prev: audit.subScores.roleBenchmarkFit, next: result.newSubScores.roleBenchmarkFit },
              ].map((m) => (
                <div key={m.label} className="rounded-xl bg-slate-50 border border-slate-200/70 p-2.5">
                  <p className="text-[11px] text-slate-500">{m.label}</p>
                  <p className="font-code font-bold text-slate-900 mt-0.5">
                    {m.prev} → <span className="text-emerald-700">{m.next}/100</span>
                  </p>
                </div>
              ))}
            </div>
          </div>

          {result.skillsHighlighted.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Skills Elevated to Shine</h3>
              <div className="flex flex-wrap gap-1.5">
                {result.skillsHighlighted.map((sk, idx) => (
                  <span
                    key={idx}
                    className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-900"
                  >
                    {sk}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Transparency & Guardrails Report */}
          <div
            className={`rounded-2xl border p-5 space-y-2 ${
              subtleAdditionCount > 0
                ? 'border-amber-200 bg-amber-50/50'
                : 'border-emerald-200 bg-emerald-50/50'
            }`}
          >
            <h3
              className={`text-sm font-bold flex items-center gap-2 ${
                subtleAdditionCount > 0 ? 'text-amber-950' : 'text-emerald-950'
              }`}
            >
              <ShieldCheck
                className={`h-4 w-4 ${
                  subtleAdditionCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              />
              {subtleAdditionCount > 0
                ? `Review Note (${subtleAdditionCount} Light Addition${subtleAdditionCount === 1 ? '' : 's'})`
                : 'Truthfulness Check'}
            </h3>
            <p className="text-xs text-slate-800/90 leading-relaxed">{result.transparencyReport}</p>
          </div>

          {/* Itemized Diff Changelog */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3.5">
            <h3 className="text-sm font-bold text-slate-900">
              Exact Info Edits ({result.changesMade.length})
            </h3>
            <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
              {result.changesMade.map((chg, idx) => (
                <div
                  key={idx}
                  className={`rounded-xl border p-3.5 space-y-2 ${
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
                      {chg.tag.replace('_', ' ')}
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

          {result.interviewPrepTips.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                Interview Talking Points
              </h3>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                {result.interviewPrepTips.map((tip, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-amber-500 shrink-0" />
                    <span>{tip}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sources.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Grounded Reddit &amp; Web Sources
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {sources.slice(0, 8).map((s, idx) => (
                  <a
                    key={idx}
                    href={s.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-emerald-300 hover:text-emerald-900 max-w-full truncate"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        s.isReddit ? 'bg-orange-500' : 'bg-teal-500'
                      }`}
                    />
                    <span className="truncate">{s.title}</span>
                    <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
