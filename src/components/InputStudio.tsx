import { useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  FileCheck2,
  FileText,
  Globe,
  KeyRound,
  Sparkles,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { UploadedAttachment } from '../types';
import { formatFileSize, parseUploadedFile } from '../utils/fileParsers';
import { SAMPLE_CV, SAMPLE_JOB_OFFER } from '../utils/sampleData';

interface InputStudioProps {
  cvText: string;
  setCvText: (v: string) => void;
  cvAttachment: UploadedAttachment | null;
  setCvAttachment: (v: UploadedAttachment | null) => void;
  jobOffer: string;
  setJobOffer: (v: string) => void;
  roleHint: string;
  setRoleHint: (v: string) => void;
  companyHint: string;
  setCompanyHint: (v: string) => void;
  hasApiKey: boolean;
  onOpenApiModal: () => void;
  onStartAnalysis: () => void;
}

export function InputStudio({
  cvText,
  setCvText,
  cvAttachment,
  setCvAttachment,
  jobOffer,
  setJobOffer,
  roleHint,
  setRoleHint,
  companyHint,
  setCompanyHint,
  hasApiKey,
  onOpenApiModal,
  onStartAnalysis,
}: InputStudioProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleFile = async (file: File) => {
    setUploadError(null);
    try {
      const parsed = await parseUploadedFile(file);
      setCvAttachment(parsed);
      if (parsed.textContent && parsed.kind !== 'docx' && !cvText.trim()) {
        setCvText(parsed.textContent);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to read file.');
    }
  };

  const handleLoadSample = () => {
    setCvAttachment(null);
    setCvText(SAMPLE_CV);
    setJobOffer(SAMPLE_JOB_OFFER);
    setRoleHint('Junior Full-Stack AI Engineer');
    setCompanyHint('Lumina Systems');
    setUploadError(null);
  };

  const canAnalyze = (cvText.trim().length > 30 || cvAttachment !== null) && jobOffer.trim().length > 30;

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="text-center max-w-3xl mx-auto pt-3 space-y-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white px-3.5 py-1.5 text-xs font-medium text-emerald-900 shadow-xs">
          <Globe className="h-3.5 w-3.5 text-emerald-600" />
          Live Reddit &amp; Web Research • 100-Point Fit Rating • Original Template Preserved
        </div>
        <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl tracking-tight text-[#0B221B] leading-[1.06]">
          Keep your template. <span className="italic chameleon-accent-text">Adapt every word to win.</span>
        </h1>
        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Chameleon searches Reddit &amp; online hiring guides for your target role, rates your CV out of 100,
          respects your exact original CV template, leaves it untouched if it&apos;s already a great fit, or
          tailors only the content — with your real achievements, pure writing polish, or light plausible additions.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:text-emerald-900 shadow-xs transition"
          >
            <Wand2 className="h-3.5 w-3.5 text-emerald-600" />
            Try Sample CV &amp; Job Offer
          </button>
          {!hasApiKey && (
            <button
              type="button"
              onClick={onOpenApiModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-700" />
              Connect Gemini API Key First
            </button>
          )}
        </div>
      </section>

      {/* Two-Column Input Studio */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: CV Upload / Paste */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                <FileText className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">1. Your Original CV</h2>
                <p className="text-xs text-slate-500">
                  We respect your template — only the info gets edited
                </p>
              </div>
            </div>
            {(cvText || cvAttachment) && (
              <button
                type="button"
                onClick={() => {
                  setCvText('');
                  setCvAttachment(null);
                  setUploadError(null);
                }}
                className="text-xs font-medium text-slate-400 hover:text-slate-700 transition"
              >
                Clear
              </button>
            )}
          </div>

          {/* Dropzone */}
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
            className={`cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition ${
              isDragging
                ? 'border-emerald-500 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50/60 hover:border-emerald-400 hover:bg-emerald-50/30'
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
            <Upload className="h-6 w-6 text-emerald-600 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">
              Drop your CV here, or <span className="text-emerald-700 underline">browse files</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              <strong>.DOCX</strong> (100% in-place template patching) • <strong>.TEX</strong> (LaTeX preserved) •{' '}
              <strong>.PDF</strong> (layout matched) • <strong>.TXT / .MD</strong>
            </p>
          </div>

          {uploadError && (
            <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {uploadError}
            </p>
          )}

          {cvAttachment && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-950 truncate">{cvAttachment.name}</p>
                  <p className="text-[11px] text-emerald-800/85">
                    {cvAttachment.kind.toUpperCase()} • {formatFileSize(cvAttachment.sizeBytes)} •{' '}
                    {cvAttachment.kind === 'docx'
                      ? `In-place Word template locked (${cvAttachment.docxParagraphs?.length ?? 0} paragraphs)`
                      : cvAttachment.kind === 'latex'
                        ? 'LaTeX template & macros locked'
                        : cvAttachment.kind === 'pdf'
                          ? 'Original PDF layout will be preserved'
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

          <div className="flex-1 flex flex-col gap-1.5">
            <label htmlFor="cv-textarea" className="text-xs font-medium text-slate-600">
              {cvAttachment
                ? 'Optional extra notes (your uploaded CV template is locked above)'
                : 'Or paste your CV text here (original sections & format preserved)'}
            </label>
            <textarea
              id="cv-textarea"
              value={cvText}
              onChange={(e) => setCvText(e.target.value)}
              placeholder="Paste your experience, education, skills, and projects..."
              rows={11}
              className="w-full flex-1 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/15 resize-y"
            />
          </div>
        </div>

        {/* Right: Job Offer */}
        <div className="rounded-2xl border border-slate-200/80 bg-white p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 border border-teal-200/70">
                <Briefcase className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">2. Target Job Offer</h2>
                <p className="text-xs text-slate-500">Paste the full job description &amp; requirements</p>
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
                className="text-xs font-medium text-slate-400 hover:text-slate-700 transition"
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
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
                className="w-full rounded-xl border border-slate-200 bg-slate-50/40 px-3.5 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/15"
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
              placeholder="Paste the complete job posting here — including qualifications, tech stack, and nice-to-haves..."
              rows={15}
              className="w-full flex-1 rounded-xl border border-slate-200 bg-slate-50/40 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/15 resize-y"
            />
          </div>
        </div>
      </section>

      {/* Primary Action */}
      <div className="flex flex-col items-center gap-3 pb-4">
        <button
          type="button"
          onClick={hasApiKey ? onStartAnalysis : onOpenApiModal}
          disabled={hasApiKey && !canAnalyze}
          className="group inline-flex items-center gap-2.5 rounded-2xl chameleon-gradient px-8 py-4 text-base font-semibold text-white shadow-lg shadow-emerald-950/20 hover:shadow-xl hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed transition"
        >
          <Sparkles className="h-5 w-5 text-emerald-300" />
          {hasApiKey ? 'Research Reddit & Rate My CV (/100)' : 'Connect Gemini API to Start'}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </button>
        <p className="text-xs text-slate-500 text-center">
          Step 1: Live Google &amp; Reddit search • Step 2: Fit Rating out of 100 + Original Template Lock
        </p>
      </div>
    </div>
  );
}
