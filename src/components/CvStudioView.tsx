import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileDown,
  Lightbulb,
  Printer,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  CitationSource,
  CvTemplateId,
  FitAuditResult,
  TailoredCvData,
  TailorResult,
} from '../types';
import {
  cvToMarkdown,
  cvToPlainText,
  downloadDocx,
  downloadTextFile,
} from '../utils/cvExporter';

interface CvStudioViewProps {
  audit: FitAuditResult;
  sources: CitationSource[];
  result: TailorResult;
  onUpdateCv: (nextCv: TailoredCvData) => void;
  onBackToAudit: () => void;
  onStartNew: () => void;
}

const TEMPLATES: Array<{ id: CvTemplateId; label: string }> = [
  { id: 'classic_ats', label: 'Classic ATS' },
  { id: 'modern_editorial', label: 'Modern Editorial' },
  { id: 'compact_tech', label: 'Compact Tech' },
];

const TAG_STYLES: Record<string, string> = {
  achievement: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  keyword: 'bg-teal-100 text-teal-900 border-teal-200',
  reframing: 'bg-sky-100 text-sky-900 border-sky-200',
  highlight: 'bg-lime-100 text-lime-900 border-lime-200',
  reddit_consensus: 'bg-orange-100 text-orange-900 border-orange-200',
};

export function CvStudioView({
  audit,
  sources,
  result,
  onUpdateCv,
  onBackToAudit,
  onStartNew,
}: CvStudioViewProps) {
  const [template, setTemplate] = useState<CvTemplateId>('classic_ats');
  const [editMode, setEditMode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const { cv } = result;

  const scoreDelta = result.newMatchScore - audit.matchScore;

  const handleCopyPlain = async () => {
    await navigator.clipboard.writeText(cvToPlainText(cv));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadMd = () => {
    const slug = `${cv.fullName}_${audit.roleTitle}`.replace(/[^a-z0-9]+/gi, '_');
    downloadTextFile(cvToMarkdown(cv), `${slug}.md`, 'text/markdown;charset=utf-8');
  };

  const handleDownloadDocx = async () => {
    setDownloadingDocx(true);
    try {
      await downloadDocx(cv, `${cv.fullName}_${audit.roleTitle}`);
    } finally {
      setDownloadingDocx(false);
    }
  };

  const updateExperienceBullet = (expIdx: number, bulletIdx: number, val: string) => {
    const nextExp = cv.experience.map((exp, i) =>
      i === expIdx
        ? { ...exp, bullets: exp.bullets.map((b, bi) => (bi === bulletIdx ? val : b)) }
        : exp
    );
    onUpdateCv({ ...cv, experience: nextExp });
  };

  const updateProjectBullet = (projIdx: number, bulletIdx: number, val: string) => {
    const nextProj = cv.projects.map((p, i) =>
      i === projIdx
        ? { ...p, bullets: p.bullets.map((b, bi) => (bi === bulletIdx ? val : b)) }
        : p
    );
    onUpdateCv({ ...cv, projects: nextProj });
  };

  const templateClasses = {
    classic_ats: {
      wrapper: 'font-sans text-slate-900',
      headerAlign: 'text-center border-b border-slate-300 pb-3.5',
      name: 'text-2xl font-bold tracking-tight text-slate-950 uppercase',
      headline: 'text-xs font-semibold tracking-wide text-slate-700 mt-0.5',
      sectionTitle:
        'text-[11px] font-bold uppercase tracking-[0.12em] text-slate-900 border-b border-slate-800 pb-0.5 mb-2',
      bodyText: 'text-[12.5px] leading-[1.45] text-slate-800',
    },
    modern_editorial: {
      wrapper: 'font-sans text-slate-900',
      headerAlign: 'text-left border-b-2 border-emerald-800 pb-4',
      name: 'font-editorial text-4xl font-normal tracking-tight text-[#0B221B]',
      headline: 'text-sm font-semibold text-emerald-800 mt-1',
      sectionTitle:
        'text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-900 border-b border-emerald-200 pb-1 mb-2.5',
      bodyText: 'text-[12.5px] leading-[1.5] text-slate-700',
    },
    compact_tech: {
      wrapper: 'font-sans text-slate-900',
      headerAlign: 'text-left border-b border-slate-300 pb-2.5',
      name: 'text-xl font-bold tracking-tight text-slate-950',
      headline: 'text-xs font-code font-medium text-teal-800 mt-0.5',
      sectionTitle:
        'text-[10.5px] font-code font-bold uppercase tracking-widest text-teal-900 bg-slate-100 px-2 py-0.5 mb-2',
      bodyText: 'text-[12px] leading-[1.38] text-slate-800',
    },
  }[template];

  return (
    <div className="space-y-6 pb-10">
      {/* Top Bar (no-print) */}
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

        {/* Export Controls */}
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
            onClick={() => void handleCopyPlain()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied!' : 'Copy Text'}
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <Download className="h-3.5 w-3.5" />
            .MD
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadDocx()}
            disabled={downloadingDocx}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 transition"
          >
            <FileDown className="h-3.5 w-3.5" />
            {downloadingDocx ? 'Building...' : 'Download .DOCX'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl chameleon-gradient px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110 transition"
          >
            <Printer className="h-3.5 w-3.5 text-emerald-300" />
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Score & Strategy Banner (no-print) */}
      <section className="no-print rounded-2xl border border-emerald-200 bg-white p-5 chameleon-paper flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-900">
              <Sparkles className="h-3.5 w-3.5 text-emerald-700" />
              {result.tailoringModeUsed === 'evidence_enriched'
                ? 'Tailored With Your Achievements'
                : result.tailoringModeUsed === 'light_polish'
                  ? 'Light Surgical Polish'
                  : 'Writing & Skill-Highlighting Mode'}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-code font-semibold text-slate-700">
              {audit.matchScore}% <ArrowRight className="h-3 w-3 text-emerald-600" />{' '}
              <span className="text-emerald-700">{result.newMatchScore}%</span>
              {scoreDelta > 0 && <span className="text-emerald-600">(+{scoreDelta})</span>}
            </span>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{result.executiveNote}</p>
        </div>

        {/* Template Switcher */}
        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 shrink-0 self-start lg:self-center">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTemplate(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                template === t.id
                  ? 'bg-white text-slate-950 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* Main Split: Printable CV Sheet (left 7 cols) + Diff & Strategy Sidebar (right 5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Printable ATS CV Sheet */}
        <div className="xl:col-span-7">
          <article
            id="printable-cv"
            className={`rounded-2xl border border-slate-200 bg-white p-7 sm:p-10 chameleon-paper space-y-5 ${templateClasses.wrapper}`}
          >
            {/* Header */}
            <header className={templateClasses.headerAlign}>
              {editMode ? (
                <div className="space-y-2 text-left">
                  <input
                    value={cv.fullName}
                    onChange={(e) => onUpdateCv({ ...cv, fullName: e.target.value })}
                    className="w-full rounded-lg border border-emerald-300 px-2.5 py-1 text-xl font-bold"
                  />
                  <input
                    value={cv.headline}
                    onChange={(e) => onUpdateCv({ ...cv, headline: e.target.value })}
                    className="w-full rounded-lg border border-emerald-300 px-2.5 py-1 text-xs font-semibold"
                  />
                  <input
                    value={cv.contactLine}
                    onChange={(e) => onUpdateCv({ ...cv, contactLine: e.target.value })}
                    className="w-full rounded-lg border border-emerald-300 px-2.5 py-1 text-xs text-slate-600"
                  />
                </div>
              ) : (
                <>
                  <h1 className={templateClasses.name}>{cv.fullName}</h1>
                  {cv.headline && <p className={templateClasses.headline}>{cv.headline}</p>}
                  {cv.contactLine && (
                    <p className="text-[11.5px] text-slate-600 mt-1">{cv.contactLine}</p>
                  )}
                </>
              )}
            </header>

            {/* Summary */}
            {cv.summary && (
              <section className="cv-entry">
                <h2 className={templateClasses.sectionTitle}>Professional Summary</h2>
                {editMode ? (
                  <textarea
                    rows={3}
                    value={cv.summary}
                    onChange={(e) => onUpdateCv({ ...cv, summary: e.target.value })}
                    className="w-full rounded-lg border border-emerald-300 p-2 text-xs leading-relaxed"
                  />
                ) : (
                  <p className={templateClasses.bodyText}>{cv.summary}</p>
                )}
              </section>
            )}

            {/* Skills */}
            {cv.skillGroups.length > 0 && (
              <section className="cv-entry">
                <h2 className={templateClasses.sectionTitle}>Core Skills</h2>
                <div className="space-y-1">
                  {cv.skillGroups.map((group, idx) => (
                    <p key={idx} className={templateClasses.bodyText}>
                      <span className="font-semibold text-slate-950">{group.category}:</span>{' '}
                      {group.skills.join(', ')}
                    </p>
                  ))}
                </div>
              </section>
            )}

            {/* Experience */}
            {cv.experience.length > 0 && (
              <section>
                <h2 className={templateClasses.sectionTitle}>Experience</h2>
                <div className="space-y-3.5">
                  {cv.experience.map((exp, idx) => (
                    <div key={idx} className="cv-entry space-y-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-950">
                          {exp.role}{' '}
                          <span className="font-medium text-slate-700">— {exp.company}</span>
                        </p>
                        <p className="text-[11.5px] italic text-slate-500">
                          {[exp.location, exp.dates].filter(Boolean).join(' | ')}
                        </p>
                      </div>
                      <ul className="list-disc pl-4 space-y-1">
                        {exp.bullets.map((bullet, bi) => (
                          <li key={bi} className={templateClasses.bodyText}>
                            {editMode ? (
                              <textarea
                                rows={2}
                                value={bullet}
                                onChange={(e) => updateExperienceBullet(idx, bi, e.target.value)}
                                className="w-full rounded border border-emerald-300 p-1.5 text-xs"
                              />
                            ) : (
                              bullet
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Projects */}
            {cv.projects.length > 0 && (
              <section>
                <h2 className={templateClasses.sectionTitle}>Selected Projects</h2>
                <div className="space-y-3">
                  {cv.projects.map((proj, idx) => (
                    <div key={idx} className="cv-entry space-y-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-950">
                          {proj.name}
                          {proj.subtitle && (
                            <span className="font-medium text-slate-700"> — {proj.subtitle}</span>
                          )}
                        </p>
                        {proj.dates && (
                          <p className="text-[11.5px] italic text-slate-500">{proj.dates}</p>
                        )}
                      </div>
                      <ul className="list-disc pl-4 space-y-1">
                        {proj.bullets.map((bullet, bi) => (
                          <li key={bi} className={templateClasses.bodyText}>
                            {editMode ? (
                              <textarea
                                rows={2}
                                value={bullet}
                                onChange={(e) => updateProjectBullet(idx, bi, e.target.value)}
                                className="w-full rounded border border-emerald-300 p-1.5 text-xs"
                              />
                            ) : (
                              bullet
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Education */}
            {cv.education.length > 0 && (
              <section className="cv-entry">
                <h2 className={templateClasses.sectionTitle}>Education</h2>
                <div className="space-y-2">
                  {cv.education.map((edu, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-[13px] font-bold text-slate-950">
                          {edu.degree}{' '}
                          <span className="font-medium text-slate-700">— {edu.institution}</span>
                        </p>
                        <p className="text-[11.5px] italic text-slate-500">
                          {[edu.location, edu.dates].filter(Boolean).join(' | ')}
                        </p>
                      </div>
                      {edu.details.length > 0 && (
                        <ul className="list-disc pl-4 space-y-0.5">
                          {edu.details.map((d, di) => (
                            <li key={di} className={templateClasses.bodyText}>
                              {d}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Certifications */}
            {cv.certifications.length > 0 && (
              <section className="cv-entry">
                <h2 className={templateClasses.sectionTitle}>Certifications &amp; Awards</h2>
                <ul className="list-disc pl-4 space-y-0.5">
                  {cv.certifications.map((cert, idx) => (
                    <li key={idx} className={templateClasses.bodyText}>
                      {cert}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </article>
        </div>

        {/* Right Column: Changes, Highlighted Skills, Honesty Report, Interview Tips (no-print) */}
        <aside className="no-print xl:col-span-5 space-y-5">
          {/* Skills Made to Shine */}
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

          {/* Honesty Verification */}
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-2">
            <h3 className="text-sm font-bold text-emerald-950 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-700" />
              Truthfulness &amp; Honesty Check
            </h3>
            <p className="text-xs text-emerald-950/85 leading-relaxed">{result.honestyReport}</p>
          </div>

          {/* Itemized Diff Changelog */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3.5">
            <h3 className="text-sm font-bold text-slate-900">
              What Changed &amp; Why ({result.changesMade.length})
            </h3>
            <div className="space-y-3 max-h-[540px] overflow-y-auto pr-1">
              {result.changesMade.map((chg, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-2"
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

          {/* Interview Prep Tips */}
          {result.interviewPrepTips.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-2.5">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-amber-500" />
                Interview Prep Tips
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

          {/* Sources quick links */}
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
