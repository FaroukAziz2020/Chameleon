import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type {
  CitationSource,
  CoverLetterConfig,
  CoverLetterResult,
  FitAuditResult,
  TailorMode,
  TailorResult,
  UploadedAttachment,
} from './types';
import {
  analyzeAndTailorCv,
  formatGeminiError,
  reviseCoverLetter,
  reviseTailoredCv,
  tailorCv,
} from './services/geminiService';
import { InputStudio } from './components/InputStudio';
import { CvStudioView } from './components/CvStudioView';

type Stage = 'input' | 'working' | 'result';

export default function App() {
  const [stage, setStage] = useState<Stage>('input');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [cvAttachment, setCvAttachment] = useState<UploadedAttachment | null>(null);
  const [jobOffer, setJobOffer] = useState('');
  const [roleHint, setRoleHint] = useState('');
  const [companyHint, setCompanyHint] = useState('');
  const [coverLetterConfig, setCoverLetterConfig] = useState<CoverLetterConfig>({
    lengthMode: 'unlimited',
  });

  const [researchReport, setResearchReport] = useState('');
  const [sources, setSources] = useState<CitationSource[]>([]);
  const [audit, setAudit] = useState<FitAuditResult | null>(null);
  const [tailorResult, setTailorResult] = useState<TailorResult | null>(null);
  const [coverLetter, setCoverLetter] = useState<CoverLetterResult | null>(null);

  const [gapAnswers, setGapAnswers] = useState<Record<string, string>>({});
  const [generalAchievementNote, setGeneralAchievementNote] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<UploadedAttachment[]>([]);

  const handleStartTailor = async () => {
    if (!cvAttachment) return;
    setErrorMsg(null);
    setStage('working');
    setGapAnswers({});
    setGeneralAchievementNote('');
    setEvidenceFiles([]);
    setTailorResult(null);
    setCoverLetter(null);

    try {
      setStatusMessage(
        'Analyzing the job offer, rating out of 100, tailoring your CV inside your original template, and writing your 1-page cover letter...'
      );
      const {
        audit: fitAudit,
        tailorResult: tailored,
        coverLetter: generatedCoverLetter,
        sources: foundSources,
        researchReport: report,
      } = await analyzeAndTailorCv({
        cvAttachment,
        jobOffer,
        roleHint,
        companyHint,
        coverLetterConfig,
      });

      setResearchReport(report ?? '');
      setSources(foundSources ?? []);
      setAudit(fitAudit);
      setTailorResult(fitAudit.shouldLeaveAsIs ? null : tailored);
      setCoverLetter(generatedCoverLetter ?? null);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('input');
    }
  };

  const handleRetailor = async (mode: TailorMode) => {
    if (!audit || !cvAttachment) return;
    setErrorMsg(null);
    setStage('working');
    setStatusMessage(
      mode === 'evidence_enriched'
        ? 'Updating your CV & cover letter with your details...'
        : 'Applying refinements to your CV & cover letter...'
    );

    try {
      const { tailorResult: tailored, coverLetter: updatedCoverLetter } = await tailorCv({
        cvAttachment,
        jobOffer,
        researchReport,
        audit,
        mode,
        gapAnswers,
        generalAchievementNote,
        evidenceFiles,
        coverLetterConfig,
      });
      setTailorResult(tailored);
      setCoverLetter(updatedCoverLetter ?? coverLetter);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('result');
    }
  };

  const handleReviseCv = async (changeRequest: string) => {
    if (!audit || !cvAttachment || !tailorResult || !changeRequest.trim()) return;
    setErrorMsg(null);
    setStage('working');
    setStatusMessage('Applying your requested changes inside your original CV template...');

    try {
      const revised = await reviseTailoredCv({
        cvAttachment,
        jobOffer,
        audit,
        currentResult: tailorResult,
        changeRequest: changeRequest.trim(),
      });
      setTailorResult(revised);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('result');
    }
  };

  const handleReviseCoverLetter = async (changeRequest: string) => {
    if (!coverLetter || !changeRequest.trim()) return;
    setErrorMsg(null);
    setStage('working');
    setStatusMessage('Applying your requested changes to your 1-page cover letter...');

    try {
      const revised = await reviseCoverLetter({
        jobOffer,
        currentCoverLetter: coverLetter,
        changeRequest: changeRequest.trim(),
        coverLetterConfig,
      });
      setCoverLetter(revised);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('result');
    }
  };

  const currentStepIndex = stage === 'input' ? 0 : 1;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Static Header anchored at top of page (does not follow when scrolling) */}
      <header className="no-print relative z-30 bg-transparent">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setStage('input')}
            className="flex items-center gap-2.5 text-left group"
          >
            <img
              src="/chameleon-icon.svg?v=2"
              alt="Chameleon"
              className="h-10 w-10 rounded-xl shadow-sm transition-transform group-hover:scale-105"
            />
            <span className="text-xl font-bold tracking-tight chameleon-accent-text">
              Chameleon
            </span>
          </button>

          <nav
            aria-label="Workflow steps"
            className="hidden sm:flex items-center gap-2 text-xs font-semibold"
          >
            {['1. CV & Offer', '2. CV, Cover Letter & Rating'].map((label, idx) => {
              const active = idx === currentStepIndex;
              const done = idx < currentStepIndex;
              return (
                <div key={label} className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 transition ${
                      active
                        ? 'chameleon-gradient text-white shadow-xs'
                        : done
                          ? 'bg-emerald-100/90 text-emerald-950'
                          : 'text-slate-600'
                    }`}
                  >
                    {done && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                    {label}
                  </span>
                  {idx < 1 && <span className="text-slate-400">/</span>}
                </div>
              );
            })}
          </nav>

          <div className="hidden sm:block w-24" />
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-6 sm:py-8">
        {errorMsg && (
          <div className="no-print mb-6 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 flex items-start gap-3 text-sm text-rose-900">
            <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="flex-1">
              <p className="font-semibold">Something went wrong</p>
              <p className="text-xs text-rose-800 mt-0.5 leading-relaxed">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs font-semibold text-rose-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {stage === 'input' && (
          <InputStudio
            cvAttachment={cvAttachment}
            setCvAttachment={setCvAttachment}
            jobOffer={jobOffer}
            setJobOffer={setJobOffer}
            roleHint={roleHint}
            setRoleHint={setRoleHint}
            companyHint={companyHint}
            setCompanyHint={setCompanyHint}
            coverLetterConfig={coverLetterConfig}
            setCoverLetterConfig={setCoverLetterConfig}
            onStartTailor={() => void handleStartTailor()}
          />
        )}

        {stage === 'working' && (
          <div className="max-w-xl mx-auto py-20 text-center space-y-6">
            <div className="relative mx-auto h-24 w-24 flex items-center justify-center">
              <div className="absolute inset-0 rounded-3xl chameleon-gradient opacity-25 blur-md animate-pulse-soft" />
              <div className="relative flex h-18 w-18 items-center justify-center rounded-2xl chameleon-gradient text-white shadow-xl">
                <Sparkles className="h-9 w-9 text-yellow-100 animate-pulse" />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="font-editorial text-4xl text-slate-950">
                Tailoring Your CV &amp; Cover Letter...
              </h2>
              <p className="text-sm text-slate-700 leading-relaxed">{statusMessage}</p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-700 shadow-xs">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-fuchsia-600" />
              Working live — zero data stored
            </div>
          </div>
        )}

        {stage === 'result' && audit && (
          <CvStudioView
            audit={audit}
            sources={sources}
            cvAttachment={cvAttachment}
            result={tailorResult}
            coverLetter={coverLetter}
            coverLetterConfig={coverLetterConfig}
            gapAnswers={gapAnswers}
            setGapAnswers={setGapAnswers}
            generalAchievementNote={generalAchievementNote}
            setGeneralAchievementNote={setGeneralAchievementNote}
            evidenceFiles={evidenceFiles}
            setEvidenceFiles={setEvidenceFiles}
            onUpdateResult={setTailorResult}
            onUpdateCoverLetter={setCoverLetter}
            onRetailor={(mode) => void handleRetailor(mode)}
            onRevise={(req) => void handleReviseCv(req)}
            onReviseCoverLetter={(req) => void handleReviseCoverLetter(req)}
            onStartNew={() => {
              setAudit(null);
              setTailorResult(null);
              setCoverLetter(null);
              setStage('input');
            }}
          />
        )}
      </main>

      <footer className="no-print border-t border-slate-900/10 py-5 text-center text-xs font-medium text-slate-600">
        Chameleon — CV &amp; Cover Letter tailored to any offer • Original CV template preserved • Stateless &amp; private
      </footer>
    </div>
  );
}
