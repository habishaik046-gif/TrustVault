import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading...', fullScreen = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 ${
        fullScreen ? 'min-h-screen bg-slate-50' : 'py-12'
      }`}
    >
      <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
      {label && <p className="text-sm font-medium text-slate-600">{label}</p>}
    </div>
  );
}
