import { AlertTriangle, X } from 'lucide-react';

export function ErrorMessage({ title = 'Action failed', message, onDismiss = null }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-xs"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
      <div className="flex-1">
        {title && <p className="font-semibold text-rose-950">{title}</p>}
        <p className="mt-0.5 text-rose-800">{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss error"
          className="rounded-lg p-1 text-rose-600 transition hover:bg-rose-100"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
