import { useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Loader2,
  Server,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { GEMINI_MODELS, type GeminiModelId } from '../types';
import { formatGeminiError, testGeminiConnection } from '../services/geminiService';

interface ApiKeyModalProps {
  isOpen: boolean;
  onClose: () => void;
  apiKey: string;
  serverKeyConfigured: boolean;
  model: GeminiModelId;
  onSave: (apiKey: string, model: GeminiModelId) => void;
  onClear: () => void;
}

export function ApiKeyModal({
  isOpen,
  onClose,
  apiKey,
  serverKeyConfigured,
  model,
  onSave,
  onClear,
}: ApiKeyModalProps) {
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftModel, setDraftModel] = useState<GeminiModelId>(model);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!isOpen) return null;

  const canTest = serverKeyConfigured || draftKey.trim().length > 0;

  const handleTest = async () => {
    if (!canTest) {
      setTestStatus({ ok: false, msg: 'Add GEMINI_API_KEY in Vercel or paste a key below first.' });
      return;
    }
    setTesting(true);
    setTestStatus(null);
    try {
      await testGeminiConnection(draftKey.trim(), draftModel);
      setTestStatus({
        ok: true,
        msg: `Connected to ${draftModel} ${draftKey.trim() ? '(using custom override key)' : '(using hidden server key)'}.`,
      });
    } catch (err) {
      setTestStatus({ ok: false, msg: formatGeminiError(err) });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftKey.trim(), draftModel);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B221B]/55 p-4 backdrop-blur-sm no-print">
      <div className="relative w-full max-w-xl rounded-2xl border border-emerald-950/10 bg-white shadow-2xl overflow-hidden">
        <div className="chameleon-gradient px-6 py-5 text-white flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/20 border border-emerald-300/30">
              {serverKeyConfigured ? (
                <Server className="h-5 w-5 text-emerald-300" />
              ) : (
                <KeyRound className="h-5 w-5 text-emerald-300" />
              )}
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight">Gemini Model &amp; API Settings</h2>
              <p className="text-xs text-emerald-100/80">
                {serverKeyConfigured
                  ? 'Your hidden Vercel server key is active — zero pasting required.'
                  : 'Configure GEMINI_API_KEY on Vercel (or paste a key for this browser).'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-emerald-100/80 hover:bg-white/10 hover:text-white transition"
            aria-label="Close settings"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Server Key Status Box */}
          {serverKeyConfigured ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-xs text-emerald-950">
                <p className="font-bold text-sm">Hidden Server Key Connected</p>
                <p className="leading-relaxed text-emerald-900/90">
                  Chameleon is securely using your server-side <code className="font-code">GEMINI_API_KEY</code>{' '}
                  (from Vercel Environment Variables or local <code className="font-code">api_key.txt</code>).
                  Your key stays invisible to visitors and is never pushed to GitHub.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/75 p-4 text-sm text-emerald-950">
              <div className="flex items-start gap-2.5">
                <GraduationCap className="h-5 w-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-semibold text-emerald-950">Using Vercel + Student Pro?</p>
                  <p className="text-xs leading-relaxed text-emerald-900/90">
                    Grab your key from{' '}
                    <a
                      href="https://aistudio.google.com/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-semibold underline decoration-emerald-600/60 underline-offset-2 hover:text-emerald-700"
                    >
                      Google AI Studio
                      <ExternalLink className="h-3 w-3" />
                    </a>{' '}
                    and add it in <strong>Vercel → Settings → Environment Variables</strong> as{' '}
                    <code className="font-code font-semibold">GEMINI_API_KEY</code> (or put it in a
                    gitignored <code className="font-code">api_key.txt</code> locally). You can also
                    paste a temporary key below.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Model Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-semibold text-slate-900">Gemini Model</label>
              <button
                type="button"
                onClick={handleTest}
                disabled={testing || !canTest}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition"
              >
                {testing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                )}
                Test Connection
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GEMINI_MODELS.map((m) => {
                const selected = draftModel === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setDraftModel(m.id);
                      setTestStatus(null);
                    }}
                    className={`text-left rounded-xl border p-3 transition ${
                      selected
                        ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-semibold text-slate-900">{m.name}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          selected
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {m.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 leading-snug">{m.description}</p>
                    <p className="mt-1.5 text-[11px] font-medium text-emerald-800/80">{m.tierNote}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {testStatus && (
            <div
              className={`rounded-lg px-3 py-2 text-xs font-medium flex items-center gap-2 ${
                testStatus.ok
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {testStatus.ok && <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />}
              <span>{testStatus.msg}</span>
            </div>
          )}

          {/* Optional Browser Override Key */}
          <div className="space-y-2 border-t border-slate-100 pt-4">
            <label htmlFor="gemini-key-input" className="block text-xs font-semibold text-slate-700">
              {serverKeyConfigured
                ? 'Optional: Use a different personal API key in this browser'
                : 'Or paste a Gemini API key for this browser'}
            </label>
            <div className="relative">
              <input
                id="gemini-key-input"
                type={showKey ? 'text' : 'password'}
                value={draftKey}
                onChange={(e) => {
                  setDraftKey(e.target.value);
                  setTestStatus(null);
                }}
                placeholder={serverKeyConfigured ? 'Leave blank to use hidden Vercel server key' : 'AIzaSy...'}
                autoComplete="off"
                className="w-full rounded-xl border border-slate-300 bg-slate-50/60 px-4 py-2.5 pr-11 text-sm font-code text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                onClick={() => setShowKey((s) => !s)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Stored locally in your browser only — never pushed to GitHub.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
            {apiKey ? (
              <button
                type="button"
                onClick={() => {
                  setDraftKey('');
                  onClear();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear Browser Key
              </button>
            ) : (
              <div />
            )}
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0B221B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#13382D] transition"
              >
                Save Settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
