import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Globe,
  LayoutTemplate,
  MessageSquareText,
  PenLine,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CitationSource,
  FitAuditResult,
  TailorMode,
  UploadedAttachment,
} from '../types';
import { formatFileSize, parseUploadedFile } from '../utils/fileParsers';

interface ResearchAndAuditViewProps {
  audit: FitAuditResult;
  sources: CitationSource[];
  searchQueries: string[];
  gapAnswers: Record<string, string>;
  setGapAnswers: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  generalAchievementNote: string;
  setGeneralAchievementNote: (v: string) => void;
  evidenceFiles: UploadedAttachment[];
  setEvidenceFiles: React.Dispatch<React.SetStateAction<UploadedAttachment[]>>;
  onBackToInput: () => void;
  onRunTailor: (mode: TailorMode) => void;
}

function ScoreRing({ score }: { score: number }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const offset = circumference - (clamped / 100) * circumference;
  const color =
    clamped >= 90 ? '#059669' : clamped >= 75 ? '#0D9488' : clamped >= 55 ? '#D97706' : '#E11D48';

  return (
    <div className="relative h-32 w-32 shrink-0 flex items-center justify-center">
      <svg className="h-32 w-32 -rotate-90" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={radius} fill="none" stroke="#E2E8F0" strokeWidth="8" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <div className="flex items-baseline gap-0.5">
          <span className="text-3xl font-bold font-code text-slate-900">{clamped}</span>
          <span className="text-xs font-code font-semibold text-slate-400">/100</span>
        </div>
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
          Fit Rating
        </span>
      </div>
    </div>
  );
}

function SubScoreBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor =
    clamped >= 85 ? 'bg-emerald-500' : clamped >= 68 ? 'bg-teal-500' : clamped >= 50 ? 'bg-amber-500' : 'bg-rose-500';
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600">{label}</span>
        <span className="font-code font-semibold text-slate-900">{clamped}/100</span>
      </div>
      <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function ResearchAndAuditView({
  audit,
  sources,
  searchQueries,
  gapAnswers,
  setGapAnswers,
  generalAchievementNote,
  setGeneralAchievementNote,
  evidenceFiles,
  setEvidenceFiles,
  onBackToInput,
  onRunTailor,
}: ResearchAndAuditViewProps) {
  const [branchChoice, setBranchChoice] = useState<
    'none' | 'yes_achievements' | 'no_writing_only' | 'no_plausible_stretch'
  >('none');
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const evidenceInputRef = useRef<HTMLInputElement>(null);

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

  const redditSources = sources.filter((s) => s.isReddit);
  const webSources = sources.filter((s) => !s.isReddit);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToInput}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-950 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Edit CV or Job Offer
        </button>
        <div className="text-xs font-medium text-slate-500">
          Target: <span className="font-semibold text-slate-800">{audit.roleTitle}</span>
          {audit.companyName ? ` @ ${audit.companyName}` : ''}
        </div>
      </div>

      {/* Prominent Rating Out of 100 Card */}
      <section
        className={`rounded-2xl border p-6 chameleon-paper space-y-5 ${
          audit.shouldLeaveAsIs
            ? 'border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-teal-50/50'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
          <ScoreRing score={audit.matchScore} />
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  audit.verdict === 'perfect_fit'
                    ? 'bg-emerald-600 text-white'
                    : audit.verdict === 'minor_polish'
                      ? 'bg-teal-100 text-teal-900'
                      : 'bg-amber-100 text-amber-900'
                }`}
              >
                {audit.verdict === 'perfect_fit' ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {audit.matchScore}/100 — {audit.ratingLabel || 'Perfect Fit — Leave It As-Is'}
                  </>
                ) : audit.verdict === 'minor_polish' ? (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    {audit.matchScore}/100 — {audit.ratingLabel || 'Strong Fit — Light Tailoring'}
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {audit.matchScore}/100 — {audit.ratingLabel || 'Needs Tailoring'}
                  </>
                )}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                <LayoutTemplate className="h-3.5 w-3.5 text-emerald-700" />
                Original Template Locked
              </span>
            </div>
            <h2 className="font-editorial text-3xl text-[#0B221B]">{audit.verdictHeadline}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{audit.verdictExplanation}</p>
          </div>
        </div>

        {/* 4-Pillar Score Breakdown out of 100 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 border-t border-slate-100 pt-4">
          <SubScoreBar label="Skills Match" value={audit.subScores.skillsMatch} />
          <SubScoreBar label="Experience Relevance" value={audit.subScores.experienceRelevance} />
          <SubScoreBar label="ATS & Impact" value={audit.subScores.atsAndImpact} />
          <SubScoreBar label="Reddit / Role Benchmark" value={audit.subScores.roleBenchmarkFit} />
        </div>

        {/* Detected Template Preservation Banner */}
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span>
            <strong className="text-slate-800">Preserved Template:</strong>{' '}
            {audit.detectedTemplate.templateSummary}
          </span>
          {audit.detectedTemplate.sectionOrder.length > 0 && (
            <span className="font-code text-[11px] text-slate-500">
              Sections: {audit.detectedTemplate.sectionOrder.join(' → ')}
            </span>
          )}
        </div>
      </section>

      {/* Live Reddit & Web Research Insights */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 chameleon-paper space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-50 text-orange-600 border border-orange-200/80">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Reddit &amp; Online Best-CV Research for {audit.roleTitle}
              </h3>
              <p className="text-xs text-slate-500">
                Live insights gathered via Gemini Google Search grounding
                {sources.length > 0
                  ? ` (${redditSources.length} Reddit, ${webSources.length} web sources)`
                  : ''}
              </p>
            </div>
          </div>
          {searchQueries.length > 0 && (
            <span className="text-[11px] font-code text-slate-400">
              {searchQueries.length} live search{searchQueries.length === 1 ? '' : 'es'} executed
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              What Wins Interviews
            </h4>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {audit.redditAndWebTakeaways.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-slate-50/80 border border-slate-200/70 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Content Priorities
            </h4>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {audit.formattingConsensus.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-teal-500 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-rose-50/40 border border-rose-200/60 p-4 space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-rose-800">
              Red Flags Recruiters Reject
            </h4>
            <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
              {audit.redFlagsToAvoid.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-rose-500 shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {sources.length > 0 && (
          <div className="pt-1 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Live Grounded Sources</p>
            <div className="flex flex-wrap gap-2">
              {sources.slice(0, 12).map((src, idx) => (
                <a
                  key={idx}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition max-w-xs truncate ${
                    src.isReddit
                      ? 'border-orange-200 bg-orange-50 text-orange-900 hover:bg-orange-100'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:text-emerald-900'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full shrink-0 ${
                      src.isReddit ? 'bg-orange-500' : 'bg-teal-500'
                    }`}
                  />
                  <span className="truncate">{src.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Strengths & ATS Keywords */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ThumbsUp className="h-4 w-4 text-emerald-600" />
            What Already Shines in Your CV
          </h3>
          <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
            {audit.strengths.map((s, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 chameleon-paper space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">ATS Keyword Radar</h3>
          <div className="space-y-2.5">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700 mb-1.5">
                Matched ({audit.atsKeywordsMatched.length})
              </p>
              <div className="flex flex-wrap gap-1.5">
                {audit.atsKeywordsMatched.map((kw, i) => (
                  <span
                    key={i}
                    className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-medium text-emerald-900"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            </div>
            {audit.atsKeywordsMissing.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 mb-1.5">
                  Missing or Under-Emphasized ({audit.atsKeywordsMissing.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {audit.atsKeywordsMissing.map((kw, i) => (
                    <span
                      key={i}
                      className="rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs font-medium text-amber-900"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SMART BRANCHING DECISION SECTION */}
      {audit.shouldLeaveAsIs ? (
        <section className="rounded-2xl border-2 border-emerald-500 bg-emerald-50/70 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white shrink-0">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-emerald-950">
                Rated {audit.matchScore}/100 — Leave Your CV As-Is and Apply Confidently!
              </h3>
              <p className="text-sm text-emerald-900/90 leading-relaxed">
                Your CV already hits the core requirements, ATS keywords, and Reddit hiring benchmarks for{' '}
                <strong>{audit.roleTitle}</strong>. Over-editing isn&apos;t necessary.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onBackToInput}
              className="rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition"
            >
              Keep My CV &amp; Try Another Offer
            </button>
            <button
              type="button"
              onClick={() => onRunTailor('light_polish')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 transition"
            >
              <Sparkles className="h-4 w-4 text-emerald-600" />
              Apply Light Polish (Keep Original Template)
            </button>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border-2 border-[#0B221B]/15 bg-white p-6 chameleon-paper space-y-6">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
              <MessageSquareText className="h-3.5 w-3.5" />
              Chameleon Decision Point
            </span>
            <h3 className="font-editorial text-3xl text-[#0B221B]">
              Do you have achievements or proof to support these missing requirements?
            </h3>
            <p className="text-sm text-slate-600">
              Your original CV template stays locked — choose how you want Chameleon to update the information inside it:
            </p>
          </div>

          {/* Gap Preview Cards */}
          {audit.gaps.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {audit.gaps.map((gap) => (
                <div
                  key={gap.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900">{gap.skillOrRequirement}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        gap.importance === 'critical'
                          ? 'bg-rose-100 text-rose-800'
                          : gap.importance === 'high'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {gap.importance.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{gap.currentCvStatus}</p>
                </div>
              ))}
            </div>
          )}

          {/* 3-Path Choice Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => setBranchChoice('yes_achievements')}
              className={`text-left rounded-2xl border-2 p-5 transition ${
                branchChoice === 'yes_achievements'
                  ? 'border-emerald-600 bg-emerald-50/70 ring-4 ring-emerald-500/15'
                  : 'border-slate-200 bg-white hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shrink-0">
                  <Award className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  Yes — Upload / add my achievements
                </p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Add real projects, metrics, or upload certificates/PDFs so Chameleon integrates your proof directly into your template.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setBranchChoice('no_writing_only')}
              className={`text-left rounded-2xl border-2 p-5 transition ${
                branchChoice === 'no_writing_only'
                  ? 'border-teal-600 bg-teal-50/70 ring-4 ring-teal-500/15'
                  : 'border-slate-200 bg-white hover:border-teal-300'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-100 text-teal-700 shrink-0">
                  <PenLine className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  No — Writing &amp; highlighting only
                </p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Zero added claims. Rewrites wording with stronger verbs, ATS phrasing, and brings your best matching existing skills forward.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setBranchChoice('no_plausible_stretch')}
              className={`text-left rounded-2xl border-2 p-5 transition ${
                branchChoice === 'no_plausible_stretch'
                  ? 'border-amber-500 bg-amber-50/70 ring-4 ring-amber-500/15'
                  : 'border-slate-200 bg-white hover:border-amber-300'
              }`}
            >
              <div className="flex items-center gap-2.5 mb-2">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700 shrink-0">
                  <Wand2 className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-slate-900">
                  No — Allow light, plausible additions
                </p>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Subtle, hard-to-disprove skill &amp; workflow additions to bridge gaps — never fakes employers, dates, degrees, or verifiable IDs.
              </p>
            </button>
          </div>

          {/* Expanded YES Panel */}
          {branchChoice === 'yes_achievements' && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 space-y-5">
              <div className="space-y-4">
                <h4 className="text-sm font-bold text-emerald-950">
                  Tell Chameleon about your achievements (fill any that apply):
                </h4>
                {audit.gaps.map((gap) => (
                  <div key={gap.id} className="space-y-1.5 rounded-xl bg-white p-4 border border-emerald-200/70">
                    <label
                      htmlFor={`gap-${gap.id}`}
                      className="block text-sm font-semibold text-slate-900"
                    >
                      {gap.questionForUser}
                    </label>
                    <p className="text-xs text-slate-500">Hint: {gap.suggestedEvidenceHint}</p>
                    <textarea
                      id={`gap-${gap.id}`}
                      rows={2}
                      value={gapAnswers[gap.id] ?? ''}
                      onChange={(e) =>
                        setGapAnswers((prev) => ({ ...prev, [gap.id]: e.target.value }))
                      }
                      placeholder="Describe a project, metric, internship, certification, or coursework... (leave blank if none)"
                      className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none"
                    />
                  </div>
                ))}

                <div className="space-y-1.5">
                  <label
                    htmlFor="general-achievements"
                    className="block text-xs font-semibold text-emerald-950"
                  >
                    Any other achievements, metrics, or links to include? (optional)
                  </label>
                  <textarea
                    id="general-achievements"
                    rows={2}
                    value={generalAchievementNote}
                    onChange={(e) => setGeneralAchievementNote(e.target.value)}
                    placeholder="e.g. Won 2nd place at HackParis 2026, reduced API p95 latency by 38%, AWS Cloud Practitioner..."
                    className="w-full rounded-xl border border-emerald-200 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-emerald-950 flex items-center gap-1.5">
                    <FilePlus2 className="h-4 w-4 text-emerald-700" />
                    Upload Supporting Proof (Certificates, Project PDFs, READMEs, Screenshots)
                  </p>
                  <button
                    type="button"
                    onClick={() => evidenceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Add Files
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
                        className="inline-flex items-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 py-1.5 text-xs text-slate-800"
                      >
                        <span className="font-medium truncate max-w-[200px]">{f.name}</span>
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

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => onRunTailor('evidence_enriched')}
                  className="inline-flex items-center gap-2 rounded-xl chameleon-gradient px-6 py-3 text-sm font-semibold text-white shadow-md hover:brightness-110 transition"
                >
                  <Sparkles className="h-4 w-4 text-emerald-300" />
                  Tailor Inside My Original Template
                </button>
              </div>
            </div>
          )}

          {/* Expanded NO — Writing Only Panel */}
          {branchChoice === 'no_writing_only' && (
            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-teal-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-teal-950">Strict Writing &amp; Highlighting Mode</p>
                  <p className="text-xs text-teal-900/90 leading-relaxed">
                    Zero added claims — keeps every fact strictly from your CV while sharpening wording,
                    aligning ATS keywords, and keeping your original template intact.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRunTailor('writing_only')}
                className="shrink-0 inline-flex items-center gap-2 rounded-xl chameleon-gradient px-6 py-3 text-sm font-semibold text-white shadow-md hover:brightness-110 transition"
              >
                <PenLine className="h-4 w-4 text-emerald-300" />
                Make My Skills Shine
              </button>
            </div>
          )}

          {/* Expanded NO — Light Plausible Stretch Panel */}
          {branchChoice === 'no_plausible_stretch' && (
            <div className="rounded-2xl border border-amber-300 bg-amber-50/60 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Wand2 className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-sm font-bold text-amber-950">
                    Smart Plausible Additions (Low-Risk Guardrails On)
                  </p>
                  <p className="text-xs text-amber-950/85 leading-relaxed">
                    Bridges missing requirements with subtle, realistic, hard-to-disprove details (adjacent
                    tools, workflow habits, soft skills, modest framing) while <strong>never</strong>{' '}
                    fabricating verifiable facts like employers, job titles, dates, degrees, or credential
                    IDs. Every added phrase is clearly tagged so you can review, edit, or remove it.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onRunTailor('plausible_stretch')}
                className="shrink-0 inline-flex items-center gap-2 rounded-xl bg-amber-700 px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-amber-800 transition"
              >
                <Wand2 className="h-4 w-4 text-amber-200" />
                Tailor With Light Additions
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
