import { ArrowRight, Clock, Trash2, X } from 'lucide-react';
import type { SavedTailorSession } from '../types';

interface HistoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: SavedTailorSession[];
  onLoadSession: (session: SavedTailorSession) => void;
  onDeleteSession: (id: string) => void;
}

export function HistoryDrawer({
  isOpen,
  onClose,
  sessions,
  onLoadSession,
  onDeleteSession,
}: HistoryDrawerProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0B221B]/45 backdrop-blur-xs no-print">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-700" />
            <h2 className="text-base font-bold text-slate-900">Saved Applications</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close history"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {sessions.length === 0 ? (
            <div className="text-center py-12 space-y-2">
              <p className="text-sm font-semibold text-slate-700">No saved tailored CVs yet</p>
              <p className="text-xs text-slate-500">
                Completed CV audits and tailored resumes are automatically saved locally in your browser.
              </p>
            </div>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 p-4 hover:border-emerald-300 transition space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-slate-900">{s.roleTitle}</p>
                    <p className="text-xs text-slate-500">
                      {s.companyName} • {new Date(s.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteSession(s.id)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Delete saved session"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-code font-semibold text-slate-700">
                    {s.originalScore}/100
                    {s.tailorResult && (
                      <>
                        <ArrowRight className="h-3 w-3 text-emerald-600" />
                        <span className="text-emerald-700">{s.newScore}/100</span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onLoadSession(s);
                      onClose();
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                  >
                    Open →
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
