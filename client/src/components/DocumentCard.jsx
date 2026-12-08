import { Link } from 'react-router-dom';
import { Download, ExternalLink, Eye, FileText, Trash2 } from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  getFileCategoryLabel,
} from '../utils/format.js';
import { PermissionBadge } from './PermissionBadge.jsx';

export function DocumentCard({
  document,
  mode = 'owned',
  onView = null,
  onDownload = null,
  onDelete = null,
}) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-200 hover:shadow-md">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <FileText className="h-5 w-5" />
          </div>
          {mode === 'shared' ? (
            <PermissionBadge permission={document.permission} />
          ) : (
            <PermissionBadge isPrivate={document.isPrivate} />
          )}
        </div>

        <Link
          to={`/documents/${document.id}`}
          className="mt-4 block truncate text-sm font-bold text-slate-900 hover:text-blue-600"
        >
          {document.title}
        </Link>
        <p className="mt-0.5 truncate text-xs text-slate-500">
          {document.originalFilename}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
            {getFileCategoryLabel(document.mimeType)}
          </span>
          <span>{formatBytes(document.sizeBytes)}</span>
          <span>•</span>
          <span>{formatDateTime(document.sharedAt || document.createdAt)}</span>
        </div>

        {mode === 'shared' && (
          <p className="mt-2 truncate text-xs text-slate-600">
            Owner: <span className="font-medium">{document.ownerName || document.ownerEmail}</span>
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <div className="flex items-center gap-1.5">
          {onView && (
            <button
              type="button"
              onClick={() => onView(document)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
            >
              <Eye className="h-3.5 w-3.5" />
              View
            </button>
          )}
          {onDownload &&
            (mode === 'owned' || document.permission === 'download') && (
              <button
                type="button"
                onClick={() => onDownload(document)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-blue-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            )}
        </div>

        <div className="flex items-center gap-1">
          <Link
            to={`/documents/${document.id}`}
            aria-label={`Open ${document.title}`}
            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-blue-700"
          >
            <ExternalLink className="h-4 w-4" />
          </Link>
          {onDelete && mode === 'owned' && (
            <button
              type="button"
              onClick={() => onDelete(document)}
              aria-label={`Delete ${document.title}`}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-50 hover:text-rose-700"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
