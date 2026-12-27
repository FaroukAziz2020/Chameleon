import { useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  FileCheck2,
  FileText,
  Globe,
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
  onStartTailor: () => void;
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
  onStartTailor,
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
      {/* Lively Multicolored Hero */}
      <section className="text-center max-w-3xl mx-auto pt-2 space-y-4">
        <div className="inline-flex items-center gap-2 rounded-full border border-violet-200/80 bg-white/90 px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-xs backdrop-blur-sm">
          <Globe className="h-3.5 w-3.5 text-cyan-600" />
          <span>Live Web Research</span>
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          <span>100-Point Fit Rating</span>
          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-500" />
          <span>Original Template Preserved</span>
        </div>

        <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl tracking-tight text-slate-950 leading-[1.06]">
          Keep your template.{' '}
          <span className="italic chameleon-accent-text">Adapt every word to win.</span>
        </h1>

        <p className="text-sm sm:text-base text-slate-600 max-w-2xl mx-auto leading-relaxed">
          Chameleon researches your target role across the web, rates your CV out of 100, respects your
          exact original CV template, leaves it untouched if it&apos;s already a great fit, or tailors
          only the content — with your real achievements, pure writing polish, or light plausible
          additions.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 rounded-full border border-fuchsia-200/90 bg-white/90 px-4 py-2 text-xs font-semibold text-slate-700 hover:border-violet-400 hover:text-violet-900 shadow-xs transition"
          >
            <Wand2 className="h-3.5 w-3.5 text-fuchsia-600" />
            Try Sample CV &amp; Job Offer
          </button>
        </div>
      </section>

      {/* Two-Column Input Studio with Multicolored Chameleon Accents */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Original CV (Emerald -> Cyan accent) */}
        <div className="rounded-3xl border border-emerald-200/70 bg-white/90 backdrop-blur-sm p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white shadow-sm">
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">1. Your Original CV</h2>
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
                className="text-xs font-semibold text-slate-400 hover:text-rose-600 transition"
              >
                Clear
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
            className={`cursor-pointer rounded-2xl border-2 border-dashed p-5 text-center transition ${
              isDragging
                ? 'border-cyan-500 bg-cyan-50/70'
                : 'border-emerald-200/90 bg-gradient-to-br from-emerald-50/50 via-cyan-50/30 to-white hover:border-cyan-400 hover:from-emerald-50/80'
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
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-white shadow-xs border border-emerald-100">
              <Upload className="h-5 w-5 text-emerald-600" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              Drop your CV here, or <span className="text-cyan-700 underline">browse files</span>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              <strong>.DOCX</strong> (in-place Word patching) • <strong>.TEX</strong> (LaTeX preserved) •{' '}
              <strong>.PDF</strong> (layout matched) • <strong>.TXT / .MD</strong>
            </p>
          </div>

          {uploadError && (
            <p className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {uploadError}
            </p>
          )}

          {cvAttachment && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCheck2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-950 truncate">{cvAttachment.name}</p>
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
              className="w-full flex-1 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-cyan-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-cyan-500/15 resize-y"
            />
          </div>
        </div>

        {/* Right: Target Job Offer (Violet -> Fuchsia -> Amber accent) */}
        <div className="rounded-3xl border border-violet-200/70 bg-white/90 backdrop-blur-sm p-6 chameleon-paper flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-amber-500 text-white shadow-sm">
                <Briefcase className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">2. Target Job Offer</h2>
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
              placeholder="Paste the complete job posting here — including qualifications, tech stack, and nice-to-haves..."
              rows={15}
              className="w-full flex-1 rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm text-slate-800 placeholder:text-slate-400 focus:border-violet-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-violet-500/15 resize-y"
            />
          </div>
        </div>
      </section>

      {/* Primary Action — Clean & Direct */}
      <div className="flex justify-center pb-4">
        <button
          type="button"
          onClick={onStartTailor}
          disabled={!canAnalyze}
          className="group inline-flex items-center gap-2.5 rounded-2xl chameleon-gradient px-9 py-4 text-base font-bold text-white shadow-xl shadow-violet-500/20 hover:shadow-2xl hover:scale-[1.01] disabled:opacity-45 disabled:hover:scale-100 disabled:cursor-not-allowed transition"
        >
          <Sparkles className="h-5 w-5 text-yellow-200" />
          Tailor My CV &amp; Get Rating (/100)
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
        </button>
      </div>
    </div>
  );
}
