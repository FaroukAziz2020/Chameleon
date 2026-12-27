import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type {
  CitationSource,
  FitAuditResult,
  TailorMode,
  TailorResult,
  UploadedAttachment,
} from './types';
import {
  auditCvFit,
  formatGeminiError,
  researchRoleOnline,
  tailorCv,
} from './services/geminiService';
import { InputStudio } from './components/InputStudio';
import { CvStudioView } from './components/CvStudioView';

type Stage = 'input' | 'working' | 'result';

export default function App() {
  const [stage, setStage] = useState<Stage>('input');
  const [workPhase, setWorkPhase] = useState<'research' | 'tailor'>('research');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inputs (in-memory only — zero persistence / zero history)
  const [cvText, setCvText] = useState('');
  const [cvAttachment, setCvAttachment] = useState<UploadedAttachment | null>(null);
  const [jobOffer, setJobOffer] = useState('');
  const [roleHint, setRoleHint] = useState('');
  const [companyHint, setCompanyHint] = useState('');

  // Research + Audit + Result
  const [researchReport, setResearchReport] = useState('');
  const [sources, setSources] = useState<CitationSource[]>([]);
  const [audit, setAudit] = useState<FitAuditResult | null>(null);
  const [tailorResult, setTailorResult] = useState<TailorResult | null>(null);

  // Optional inline booster inputs
  const [gapAnswers, setGapAnswers] = useState<Record<string, string>>({});
  const [generalAchievementNote, setGeneralAchievementNote] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<UploadedAttachment[]>([]);

  const handleStartTailor = async () => {
    setErrorMsg(null);
    setStage('working');
    setWorkPhase('research');
    setGapAnswers({});
    setGeneralAchievementNote('');
    setEvidenceFiles([]);
    setTailorResult(null);

    try {
      setStatusMessage(
        'Researching your target role across online hiring guides and community insights...'
      );
      const research = await researchRoleOnline({
        jobOffer,
        roleHint,
        companyHint,
      });

      setResearchReport(research.rawReport);
      setSources(research.sources);

      setStatusMessage(
        'Rating your CV out of 100 and locking your original template layout...'
      );
      const fitAudit = await auditCvFit({
        cvText,
        cvAttachment,
        jobOffer,
        researchReport: research.rawReport,
      });

      setAudit(fitAudit);

      // If already a 90+/100 near-perfect fit, leave it untouched and show the rating immediately
      if (fitAudit.shouldLeaveAsIs) {
        setTailorResult(null);
        setStage('result');
        return;
      }

      // Otherwise immediately produce the tailored CV inside the user's original template
      setWorkPhase('tailor');
      setStatusMessage(
        'Tailoring your CV inside your original template and highlighting your best matching skills...'
      );
      const tailored = await tailorCv({
        cvText,
        cvAttachment,
        jobOffer,
        researchReport: research.rawReport,
        audit: fitAudit,
        mode: 'writing_only',
        gapAnswers: {},
        generalAchievementNote: '',
        evidenceFiles: [],
      });

      setTailorResult(tailored);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('input');
    }
  };

  const handleRetailor = async (mode: TailorMode) => {
    if (!audit) return;
    setErrorMsg(null);
    setStage('working');
    setWorkPhase('tailor');
    setStatusMessage(
      mode === 'evidence_enriched'
        ? 'Weaving your verified achievements inside your original CV template...'
        : mode === 'plausible_stretch'
          ? 'Adding subtle, plausible skill & workflow touches inside your original template...'
          : mode === 'light_polish'
            ? 'Applying light refinements inside your original CV template...'
            : 'Reframing wording & elevating your best matching skills inside your original template...'
    );

    try {
      const tailored = await tailorCv({
        cvText,
        cvAttachment,
        jobOffer,
        researchReport,
        audit,
        mode,
        gapAnswers,
        generalAchievementNote,
        evidenceFiles,
      });
      setTailorResult(tailored);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('result');
    }
  };

  const currentStepIndex =
    stage === 'input' ? 0 : stage === 'working' && workPhase === 'research' ? 1 : 2;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Vibrant Clean Header — Multicolored Chameleon Logo + "Chameleon" only */}
      <header className="no-print sticky top-0 z-30 border-b border-violet-950/10 bg-white/80 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setStage('input')}
            className="flex items-center gap-2.5 text-left group"
          >
            <img
              src="/favicon.svg"
              alt="Chameleon"
              className="h-10 w-10 rounded-xl shadow-sm transition-transform group-hover:scale-105"
            />
            <span className="text-xl font-bold tracking-tight chameleon-accent-text">
              Chameleon
            </span>
          </button>

          {/* Clean 3-Step Progress Stepper */}
          <nav
            aria-label="Workflow steps"
            className="hidden sm:flex items-center gap-2 text-xs font-semibold"
          >
            {['1. CV & Offer', '2. Research', '3. Rating & CV'].map((label, idx) => {
              const active = idx === currentStepIndex;
              const done = idx < currentStepIndex;
              return (
                <div key={label} className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 transition ${
                      active
                        ? 'chameleon-gradient text-white shadow-xs'
                        : done
                          ? 'bg-emerald-100 text-emerald-900'
                          : 'text-slate-400'
                    }`}
                  >
                    {done && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                    {label}
                  </span>
                  {idx < 2 && <span className="text-slate-300">/</span>}
                </div>
              );
            })}
          </nav>

          {/* Right spacer for visual balance on desktop */}
          <div className="hidden sm:block w-24" />
        </div>
      </header>

      {/* Main Content */}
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
            cvText={cvText}
            setCvText={setCvText}
            cvAttachment={cvAttachment}
            setCvAttachment={setCvAttachment}
            jobOffer={jobOffer}
            setJobOffer={setJobOffer}
            roleHint={roleHint}
            setRoleHint={setRoleHint}
            companyHint={companyHint}
            setCompanyHint={setCompanyHint}
            onStartTailor={() => void handleStartTailor()}
          />
        )}

        {stage === 'working' && (
          <div className="max-w-xl mx-auto py-20 text-center space-y-6">
            <div className="relative mx-auto h-24 w-24 flex items-center justify-center">
              <div className="absolute inset-0 rounded-3xl chameleon-gradient opacity-25 blur-md animate-pulse-soft" />
              <div className="relative flex h-18 w-18 items-center justify-center rounded-2xl chameleon-gradient text-white shadow-xl">
                {workPhase === 'research' ? (
                  <Globe className="h-9 w-9 text-white animate-pulse" />
                ) : (
                  <Sparkles className="h-9 w-9 text-yellow-100 animate-pulse" />
                )}
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="font-editorial text-4xl text-slate-950">
                {workPhase === 'research'
                  ? 'Researching Role & Rating Your CV...'
                  : 'Tailoring Your CV Inside Your Template...'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">{statusMessage}</p>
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
            gapAnswers={gapAnswers}
            setGapAnswers={setGapAnswers}
            generalAchievementNote={generalAchievementNote}
            setGeneralAchievementNote={setGeneralAchievementNote}
            evidenceFiles={evidenceFiles}
            setEvidenceFiles={setEvidenceFiles}
            onUpdateResult={setTailorResult}
            onRetailor={(mode) => void handleRetailor(mode)}
            onStartNew={() => {
              setAudit(null);
              setTailorResult(null);
              setStage('input');
            }}
          />
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="no-print border-t border-slate-200/70 py-5 text-center text-xs text-slate-500">
        Chameleon — Original CV template preserved • Stateless &amp; private (zero history saved)
      </footer>
    </div>
  );
}
