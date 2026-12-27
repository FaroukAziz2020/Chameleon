import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Globe,
  KeyRound,
  Loader2,
  Server,
  Sparkles,
} from 'lucide-react';
import type {
  CitationSource,
  FitAuditResult,
  GeminiModelId,
  SavedTailorSession,
  TailorMode,
  TailorResult,
  UploadedAttachment,
} from './types';
import {
  auditCvFit,
  checkServerKeyStatus,
  formatGeminiError,
  researchRoleOnline,
  tailorCv,
} from './services/geminiService';
import { ApiKeyModal } from './components/ApiKeyModal';
import { InputStudio } from './components/InputStudio';
import { ResearchAndAuditView } from './components/ResearchAndAuditView';
import { CvStudioView } from './components/CvStudioView';
import { HistoryDrawer } from './components/HistoryDrawer';

type Stage = 'input' | 'researching' | 'audit' | 'tailoring' | 'result';

const STORAGE_KEY_API = 'chameleon_gemini_api_key';
const STORAGE_KEY_MODEL = 'chameleon_gemini_model';
const STORAGE_KEY_SESSIONS = 'chameleon_saved_sessions_v2';

function loadSessions(): SavedTailorSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SESSIONS);
    if (!raw) return [];
    return JSON.parse(raw) as SavedTailorSession[];
  } catch {
    return [];
  }
}

export default function App() {
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem(STORAGE_KEY_API) ?? '');
  const [serverKeyConfigured, setServerKeyConfigured] = useState<boolean>(false);
  const [model, setModel] = useState<GeminiModelId>(
    () => (localStorage.getItem(STORAGE_KEY_MODEL) as GeminiModelId) || 'gemini-helium'
  );
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [stage, setStage] = useState<Stage>('input');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Inputs
  const [cvText, setCvText] = useState('');
  const [cvAttachment, setCvAttachment] = useState<UploadedAttachment | null>(null);
  const [jobOffer, setJobOffer] = useState('');
  const [roleHint, setRoleHint] = useState('');
  const [companyHint, setCompanyHint] = useState('');

  // Research + Audit
  const [researchReport, setResearchReport] = useState('');
  const [sources, setSources] = useState<CitationSource[]>([]);
  const [searchQueries, setSearchQueries] = useState<string[]>([]);
  const [audit, setAudit] = useState<FitAuditResult | null>(null);

  // Branching Achievements
  const [gapAnswers, setGapAnswers] = useState<Record<string, string>>({});
  const [generalAchievementNote, setGeneralAchievementNote] = useState('');
  const [evidenceFiles, setEvidenceFiles] = useState<UploadedAttachment[]>([]);

  // Final Result
  const [tailorResult, setTailorResult] = useState<TailorResult | null>(null);
  const [sessions, setSessions] = useState<SavedTailorSession[]>(() => loadSessions());

  useEffect(() => {
    void checkServerKeyStatus().then(setServerKeyConfigured);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_SESSIONS, JSON.stringify(sessions.slice(0, 15)));
    } catch {
      // Ignore storage quota errors
    }
  }, [sessions]);

  const isApiReady = serverKeyConfigured || apiKey.trim().length > 0;

  const handleSaveApiConfig = (nextKey: string, nextModel: GeminiModelId) => {
    setApiKey(nextKey);
    setModel(nextModel);
    if (nextKey) {
      localStorage.setItem(STORAGE_KEY_API, nextKey);
    } else {
      localStorage.removeItem(STORAGE_KEY_API);
    }
    localStorage.setItem(STORAGE_KEY_MODEL, nextModel);
  };

  const handleClearApiKey = () => {
    setApiKey('');
    localStorage.removeItem(STORAGE_KEY_API);
  };

  const saveSessionRecord = (
    nextAudit: FitAuditResult,
    nextSources: CitationSource[],
    nextTailor?: TailorResult
  ) => {
    const record: SavedTailorSession = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
      roleTitle: nextAudit.roleTitle,
      companyName: nextAudit.companyName,
      originalScore: nextAudit.matchScore,
      newScore: nextTailor?.newMatchScore ?? nextAudit.matchScore,
      verdict: nextAudit.verdict,
      tailoringModeUsed: nextTailor?.tailoringModeUsed,
      audit: nextAudit,
      sources: nextSources,
      tailorResult: nextTailor,
    };
    setSessions((prev) => [record, ...prev.slice(0, 14)]);
  };

  const handleStartAnalysis = async () => {
    if (!isApiReady) {
      setApiModalOpen(true);
      return;
    }
    setErrorMsg(null);
    setStage('researching');
    setGapAnswers({});
    setGeneralAchievementNote('');
    setEvidenceFiles([]);
    setTailorResult(null);

    try {
      setStatusMessage(
        'Searching Reddit (r/resumes, role subreddits) & online hiring guides for winning CV patterns...'
      );
      const research = await researchRoleOnline({
        apiKey,
        model,
        jobOffer,
        roleHint,
        companyHint,
      });

      setResearchReport(research.rawReport);
      setSources(research.sources);
      setSearchQueries(research.searchQueries);

      setStatusMessage(
        'Rating your CV out of 100 and locking your original template layout...'
      );
      const fitAudit = await auditCvFit({
        apiKey,
        model,
        cvText,
        cvAttachment,
        jobOffer,
        researchReport: research.rawReport,
      });

      setAudit(fitAudit);
      if (fitAudit.shouldLeaveAsIs) {
        saveSessionRecord(fitAudit, research.sources);
      }
      setStage('audit');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('input');
    }
  };

  const handleRunTailor = async (mode: TailorMode) => {
    if (!audit) return;
    setErrorMsg(null);
    setStage('tailoring');
    setStatusMessage(
      mode === 'evidence_enriched'
        ? 'Weaving your verified achievements inside your original CV template...'
        : mode === 'plausible_stretch'
          ? 'Adding subtle, plausible skill & workflow touches while keeping your original template intact...'
          : mode === 'light_polish'
            ? 'Applying light surgical refinements inside your original CV template...'
            : 'Reframing wording & elevating your matching skills inside your original template...'
    );

    try {
      const result = await tailorCv({
        apiKey,
        model,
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
      setTailorResult(result);
      saveSessionRecord(audit, sources, result);
      setStage('result');
    } catch (err) {
      setErrorMsg(formatGeminiError(err));
      setStage('audit');
    }
  };

  const handleLoadSession = (s: SavedTailorSession) => {
    setAudit(s.audit);
    setSources(s.sources);
    setSearchQueries([]);
    setTailorResult(s.tailorResult ?? null);
    setErrorMsg(null);
    setStage(s.tailorResult ? 'result' : 'audit');
  };

  const currentStepIndex =
    stage === 'input'
      ? 0
      : stage === 'researching'
        ? 1
        : stage === 'audit'
          ? 2
          : 3;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navbar */}
      <header className="no-print sticky top-0 z-30 border-b border-emerald-950/10 bg-[#F6F8F5]/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setStage('input')}
            className="flex items-center gap-2.5 text-left group"
          >
            <img src="/favicon.svg" alt="Chameleon logo" className="h-9 w-9 rounded-xl shadow-xs" />
            <div>
              <span className="block text-base font-bold tracking-tight text-[#0B221B] leading-none">
                Chameleon
              </span>
              <span className="block text-[11px] font-medium text-emerald-800/75 mt-0.5">
                Adaptive CV Tailor
              </span>
            </div>
          </button>

          {/* Compact Progress Stepper */}
          <nav
            aria-label="Workflow steps"
            className="hidden md:flex items-center gap-2 text-xs font-medium"
          >
            {['1. CV & Offer', '2. Reddit Research', '3. Rating (/100)', '4. Tailored CV'].map(
              (label, idx) => {
                const active = idx === currentStepIndex;
                const done = idx < currentStepIndex;
                return (
                  <div key={label} className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition ${
                        active
                          ? 'bg-[#0B221B] text-white font-semibold'
                          : done
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'text-slate-400'
                      }`}
                    >
                      {done && <CheckCircle2 className="h-3 w-3 text-emerald-600" />}
                      {label}
                    </span>
                    {idx < 3 && <span className="text-slate-300">/</span>}
                  </div>
                );
              }
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <Clock className="h-3.5 w-3.5 text-slate-500" />
              <span className="hidden sm:inline">History</span>
              {sessions.length > 0 && (
                <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800">
                  {sessions.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setApiModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                isApiReady
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900 hover:bg-emerald-100'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {serverKeyConfigured && !apiKey ? (
                <Server className="h-3.5 w-3.5 text-emerald-700" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              <span>{isApiReady ? model : 'Connect Gemini API'}</span>
            </button>
          </div>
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
            hasApiKey={isApiReady}
            onOpenApiModal={() => setApiModalOpen(true)}
            onStartAnalysis={() => void handleStartAnalysis()}
          />
        )}

        {(stage === 'researching' || stage === 'tailoring') && (
          <div className="max-w-xl mx-auto py-20 text-center space-y-6">
            <div className="relative mx-auto h-20 w-20 flex items-center justify-center">
              <div className="absolute inset-0 rounded-3xl chameleon-gradient opacity-15 animate-pulse-soft" />
              <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl chameleon-gradient text-white shadow-lg">
                {stage === 'researching' ? (
                  <Globe className="h-8 w-8 text-emerald-300 animate-pulse" />
                ) : (
                  <Sparkles className="h-8 w-8 text-emerald-300 animate-pulse" />
                )}
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="font-editorial text-3xl text-[#0B221B]">
                {stage === 'researching'
                  ? 'Researching Reddit & Rating Your CV...'
                  : 'Editing Info Inside Your Original Template...'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">{statusMessage}</p>
            </div>
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 shadow-xs">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
              Powered by <span className="font-code font-semibold text-slate-900">{model}</span>
            </div>
          </div>
        )}

        {stage === 'audit' && audit && (
          <ResearchAndAuditView
            audit={audit}
            sources={sources}
            searchQueries={searchQueries}
            gapAnswers={gapAnswers}
            setGapAnswers={setGapAnswers}
            generalAchievementNote={generalAchievementNote}
            setGeneralAchievementNote={setGeneralAchievementNote}
            evidenceFiles={evidenceFiles}
            setEvidenceFiles={setEvidenceFiles}
            onBackToInput={() => setStage('input')}
            onRunTailor={(mode) => void handleRunTailor(mode)}
          />
        )}

        {stage === 'result' && audit && tailorResult && (
          <CvStudioView
            audit={audit}
            sources={sources}
            cvAttachment={cvAttachment}
            result={tailorResult}
            onUpdateResult={setTailorResult}
            onBackToAudit={() => setStage('audit')}
            onStartNew={() => {
              setAudit(null);
              setTailorResult(null);
              setStage('input');
            }}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="no-print border-t border-slate-200/80 py-5 text-center text-xs text-slate-500">
        Chameleon — Adaptive CV tailoring powered by Gemini API. Original CV template preserved; API
        key stays securely hidden on Vercel.
      </footer>

      <ApiKeyModal
        isOpen={apiModalOpen}
        onClose={() => setApiModalOpen(false)}
        apiKey={apiKey}
        serverKeyConfigured={serverKeyConfigured}
        model={model}
        onSave={handleSaveApiConfig}
        onClear={handleClearApiKey}
      />

      <HistoryDrawer
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        sessions={sessions}
        onLoadSession={handleLoadSession}
        onDeleteSession={(id) => setSessions((prev) => prev.filter((s) => s.id !== id))}
      />
    </div>
  );
}
