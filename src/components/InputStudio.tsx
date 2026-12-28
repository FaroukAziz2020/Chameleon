import { useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  FileCheck2,
  FileText,
  Globe,
  Mail,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type { CoverLetterConfig, UploadedAttachment } from '../types';
import { formatFileSize, parseUploadedFile } from '../utils/fileParsers';

interface InputStudioProps {
  cvAttachment: UploadedAttachment | null;
  setCvAttachment: (v: UploadedAttachment | null) => void;
  jobOffer: string;
  setJobOffer: (v: string) => void;
  roleHint: string;
  setRoleHint: (v: string) => void;
  companyHint: string;
  setCompanyHint: (v: string) => void;
  coverLetterConfig: CoverLetterConfig;
  setCoverLetterConfig: (v: CoverLetterConfig) => void;
  onStartTailor: () => void;
}

const CHAR_LIMIT_PRESETS = [800, 1200, 1500, 2000, 3000];

export function InputStudio({
  cvAttachment,
  setCvAttachment,
  jobOffer,
  setJobOffer,
  roleHint,
  setRoleHint,
  companyHint,
  setCompanyHint,
  coverLetterConfig,
  setCoverLetterConfig,
  onStartTailor,
}: InputStudioProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setUploadError(null);
    if (file.size > 4 * 1024 * 1024) {
      setUploadError('File is larger than 4 MB. Please upload a smaller PDF or .docx file.');
      return;
    }
    try {
      const parsed = await parseUploadedFile(file);
      setCvAttachment(parsed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to read file.');
    }
  };

  const trimmedOffer = jobOffer.trim();
  const isUrlOffer = /^https?:\/\/\S+/i.test(trimmedOffer);
  const hasValidCharLimit =
    coverLetterConfig.lengthMode === 'unlimited' ||
    (typeof coverLetterConfig.maxChars === 'number' &&
      coverLetterConfig.maxChars >= 150 &&
      coverLetterConfig.maxChars <= 20000);
  const canAnalyze =
    cvAttachment !== null && (isUrlOffer || trimmedOffer.length > 25) && hasValidCharLimit;

  return (
    <div className="space-y-7">
      {/* Hero */}
      <section className="text-center max-w-3xl mx-auto pt-2 space-y-4">
        <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-violet-200/80 bg-white/90 px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-sm">
          <Globe className="h-3.5 w-3.5 text-cyan-600" />
          <span>Live Web Research</span>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span>CV &amp; 1-Page Cover Letter</span>
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-500" />
          <span>100-Point Fit Rating</span>
        </div>

        <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl tracking-tight text-slate-950 leading-[1.06]">
          Keep your template.{' '}
          <span className="italic chameleon-accent-text">Tailor your CV &amp; cover letter to win.</span>
        </h1>

        <p className="text-sm sm:text-base text-slate-700 max-w-2xl mx-auto leading-relaxed">
          Chameleon researches your target role across the web, rates both your CV and cover letter out
          of 100, respects your exact original CV template, and writes a crisp 1-page cover letter
          matched to the offer — all in one go.
        </p>
      </section>

      {/* Two-Column Input Studio */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Upload Original CV ONLY */}
        <div className="rounded-3xl border border-emerald-200/80 bg-white/92 backdrop-blur-sm p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-sm">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">1. Upload Your CV</h2>
                <p className="text-xs text-slate-500">
                  We respect your template — only the info gets edited
                </p>
              </div>
            </div>
            {cvAttachment && (
              <button
                type="button"
                onClick={() => {
                  setCvAttachment(null);
                  setUploadError(null);
                }}
                className="text-xs font-semibold text-slate-400 hover:text-rose-600 transition"
              >
                Remove
              </button>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) void handleFile(file);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex-1 min-h-[260px] cursor-pointer rounded-2xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center transition ${
              isDragging
                ? 'border-cyan-500 bg-cyan-50/70'
                : 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/60 via-cyan-50/35 to-white hover:border-cyan-400 hover:from-emerald-50/90'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".docx,.pdf,.tex,.txt,.md,.png,.jpg,.jpeg,.webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFile(file);
                e.target.value = '';
              }}
            />
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-sm border border-emerald-100">
              <Upload className="h-6 w-6 text-emerald-600" />
            </div>
            <p className="text-base font-bold text-slate-800">
              Drop your CV here, or <span className="text-cyan-700 underline">browse files</span>
            </p>
            <p className="text-xs text-slate-500 mt-2 max-w-sm leading-relaxed">
              Supports <strong>.DOCX</strong> (100% in-place Word template patching),{' '}
              <strong>.PDF</strong> (layout matched), <strong>.TEX</strong> (LaTeX preserved), and{' '}
              <strong>.TXT / .MD</strong>
            </p>
          </div>

          {uploadError && (
            <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {uploadError}
            </p>
          )}

          {cvAttachment && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <FileCheck2 className="h-5 w-5 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-emerald-950 truncate">{cvAttachment.name}</p>
                  <p className="text-[11px] text-emerald-800/85">
                    {cvAttachment.kind.toUpperCase()} • {formatFileSize(cvAttachment.sizeBytes)} •{' '}
                    {cvAttachment.kind === 'docx'
                      ? `Original Word template locked (${cvAttachment.docxParagraphs?.length ?? 0} paragraphs)`
                      : cvAttachment.kind === 'latex'
                        ? 'LaTeX template & macros locked'
                        : cvAttachment.kind === 'pdf'
                          ? 'Original PDF layout locked'
                          : 'Original text structure locked'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCvAttachment(null)}
                className="rounded-lg p-1 text-emerald-800/70 hover:bg-emerald-200/50 hover:text-emerald-950"
                aria-label="Remove CV file"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Right: Target Job Offer */}
        <div className="rounded-3xl border border-violet-200/80 bg-white/92 backdrop-blur-sm p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-amber-500 text-white shadow-sm">
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">2. Target Job Offer</h2>
                <p className="text-xs text-slate-500">Paste the job description or a job offer link (URL)</p>
              </div>
            </div>
            {(jobOffer || roleHint || companyHint) && (
              <button
                type="button"
                onClick={() => {
                  setJobOffer('');
                  setRoleHint('');
                  setCompanyHint('');
                }}
                className="text-xs font-semibold text-slate-400 hover:text-rose-600 transition"
              >
                Clear
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="role-hint" className="block text-xs font-medium text-slate-600 mb-1">
                Role Title <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="role-hint"
                type="text"
                value={roleHint}
                onChange={(e) => setRoleHint(e.target.value)}
                placeholder="e.g. Data Scientist, Product Manager"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/15"
              />
            </div>
            <div>
              <label htmlFor="company-hint" className="block text-xs font-medium text-slate-600 mb-1">
                Company <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="company-hint"
                type="text"
                value={companyHint}
                onChange={(e) => setCompanyHint(e.target.value)}
                placeholder="e.g. Stripe, Mistral, Google"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/15"
              />
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-1.5">
            <label htmlFor="job-offer-textarea" className="text-xs font-medium text-slate-600">
              Job Description, Responsibilities &amp; Qualifications
            </label>
            <textarea
              id="job-offer-textarea"
              value={jobOffer}
              onChange={(e) => setJobOffer(e.target.value)}
              placeholder="Paste the job posting text OR paste the job link (https://...) directly..."
              rows={11}
              className="w-full flex-1 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/15 resize-y"
            />
          </div>
        </div>
      </section>

      {/* Cover Letter Length Option */}
      <section className="rounded-3xl border border-cyan-200/80 bg-white/92 backdrop-blur-sm p-5 chameleon-paper">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 via-indigo-500 to-fuchsia-500 text-white shadow-sm shrink-0">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                3. Cover Letter Length <span className="text-xs font-semibold text-cyan-700">(Always 1 Page)</span>
              </h2>
              <p className="text-xs text-slate-500">
                Choose a full 1-page letter or set an exact character limit for online application forms
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-100/80 p-1 self-start md:self-auto">
            <button
              type="button"
              onClick={() => setCoverLetterConfig({ lengthMode: 'unlimited' })}
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                coverLetterConfig.lengthMode === 'unlimited'
                  ? 'chameleon-gradient text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Unlimited (1 Page)
            </button>
            <button
              type="button"
              onClick={() =>
                setCoverLetterConfig({
                  lengthMode: 'char_limit',
                  maxChars: coverLetterConfig.maxChars ?? 1500,
                })
              }
              className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
                coverLetterConfig.lengthMode === 'char_limit'
                  ? 'chameleon-gradient text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Character Limit
            </button>
          </div>
        </div>

        {coverLetterConfig.lengthMode === 'char_limit' && (
          <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-3">
            <label htmlFor="cover-letter-max-chars" className="text-xs font-bold text-slate-700">
              Max characters:
            </label>
            <input
              id="cover-letter-max-chars"
              type="number"
              min={150}
              max={20000}
              step={50}
              value={coverLetterConfig.maxChars ?? 1500}
              onChange={(e) => {
                const parsed = parseInt(e.target.value, 10);
                setCoverLetterConfig({
                  lengthMode: 'char_limit',
                  maxChars: Number.isNaN(parsed) ? undefined : parsed,
                });
              }}
              className="w-28 rounded-xl border border-violet-300 bg-white px-3 py-1.5 text-sm font-code font-bold text-slate-900 focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-500/15"
            />
            <div className="flex flex-wrap items-center gap-1.5">
              {CHAR_LIMIT_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    setCoverLetterConfig({ lengthMode: 'char_limit', maxChars: preset })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-code font-semibold transition ${
                    coverLetterConfig.maxChars === preset
                      ? 'border-violet-400 bg-violet-50 text-violet-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300'
                  }`}
                >
                  {preset.toLocaleString()}
                </button>
              ))}
            </div>
            {!hasValidCharLimit && (
              <span className="text-xs font-medium text-rose-600">
                Enter between 150 and 20,000 characters
              </span>
            )}
          </div>
        )}
      </section>

      <div className="flex justify-center pb-4">
        <button
          type="button"
          onClick={onStartTailor}
          disabled={!canAnalyze}
          className="group inline-flex items-center gap-2.5 rounded-2xl chameleon-gradient px-9 py-4 text-base font-bold text-white shadow-xl shadow-violet-500/20 hover:shadow-2xl hover:scale-[1.01] disabled:opacity-45 disabled:hover:scale-100 disabled:cursor-not-allowed transition"
        >
          <Sparkles className="h-5 w-5 text-yellow-200" />
          Tailor My CV &amp; Cover Letter
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </button>
      </div>
    </div>
  );
}
