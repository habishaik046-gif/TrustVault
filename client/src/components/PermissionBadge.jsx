import { Download, Eye, Lock, ShieldCheck } from 'lucide-react';

export function PermissionBadge({ permission, isPrivate = false }) {
  if (isPrivate) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
        <Lock className="h-3.5 w-3.5 text-slate-600" />
        Private
      </span>
    );
  }

  if (permission === 'owner') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
        <ShieldCheck className="h-3.5 w-3.5 text-indigo-600" />
        Owner
      </span>
    );
  }

  if (permission === 'download') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
        <Download className="h-3.5 w-3.5 text-blue-600" />
        Download
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
      <Eye className="h-3.5 w-3.5 text-emerald-600" />
      View Only
    </span>
  );
}
