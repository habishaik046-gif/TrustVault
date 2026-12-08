import { Link } from 'react-router-dom';
import {
  Download,
  ExternalLink,
  Eye,
  File,
  FileText,
  Image,
  Trash2,
} from 'lucide-react';
import {
  formatBytes,
  formatDateTime,
  getFileCategoryLabel,
} from '../utils/format.js';
import { PermissionBadge } from './PermissionBadge.jsx';

function FileIcon({ mimeType }) {
  if (mimeType?.startsWith('image/')) {
    return <Image className="h-5 w-5 text-indigo-600" />;
  }
  if (mimeType === 'application/pdf') {
    return <FileText className="h-5 w-5 text-rose-600" />;
  }
  return <File className="h-5 w-5 text-blue-600" />;
}

export function DocumentTable({
  documents,
  mode = 'owned',
  onView = null,
  onDownload = null,
  onDelete = null,
  emptyTitle = 'No documents found',
  emptyDescription = 'Documents will appear here once uploaded or shared with you.',
}) {
  if (!documents || documents.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <FileText className="mx-auto h-10 w-10 text-slate-300" />
        <p className="mt-3 text-sm font-semibold text-slate-800">{emptyTitle}</p>
        <p className="mt-1 text-xs text-slate-500">{emptyDescription}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50/90 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            <tr>
              <th className="px-5 py-3.5">Document</th>
              <th className="px-4 py-3.5">Type</th>
              <th className="px-4 py-3.5">Size</th>
              <th className="px-4 py-3.5">
                {mode === 'shared' ? 'Owner & Access' : 'Status / Shares'}
              </th>
              <th className="px-4 py-3.5">Date</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {documents.map((doc) => (
              <tr key={doc.id} className="transition hover:bg-slate-50/70">
                <td className="px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                      <FileIcon mimeType={doc.mimeType} />
                    </div>
                    <div className="min-w-0">
                      <Link
                        to={`/documents/${doc.id}`}
                        className="block truncate font-semibold text-slate-900 hover:text-blue-600"
                      >
                        {doc.title}
                      </Link>
                      <p className="truncate text-xs text-slate-500">
                        {doc.originalFilename}
                      </p>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3.5 whitespace-nowrap">
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {getFileCategoryLabel(doc.mimeType)}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-xs font-medium whitespace-nowrap text-slate-600">
                  {formatBytes(doc.sizeBytes)}
                </td>
                <td className="px-4 py-3.5">
                  {mode === 'shared' ? (
                    <div className="flex flex-col gap-1">
                      <span className="text-xs font-medium text-slate-700">
                        {doc.ownerName || doc.ownerEmail}
                      </span>
                      <div>
                        <PermissionBadge permission={doc.permission} />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <PermissionBadge isPrivate={doc.isPrivate} />
                      {typeof doc.shareCount === 'number' && (
                        <span className="text-xs text-slate-500">
                          {doc.shareCount} {doc.shareCount === 1 ? 'share' : 'shares'}
                        </span>
                      )}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3.5 text-xs whitespace-nowrap text-slate-500">
                  {formatDateTime(doc.sharedAt || doc.createdAt)}
                </td>
                <td className="px-5 py-3.5 text-right whitespace-nowrap">
                  <div className="inline-flex items-center gap-1.5">
                    {onView && (
                      <button
                        type="button"
                        onClick={() => onView(doc)}
                        title="View securely"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    )}
                    {onDownload &&
                      (mode === 'owned' || doc.permission === 'download') && (
                        <button
                          type="button"
                          onClick={() => onDownload(doc)}
                          title="Download securely"
                          className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      )}
                    <Link
                      to={`/documents/${doc.id}`}
                      title="Document details"
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <ExternalLink className="h-4 w-4" />
                    </Link>
                    {onDelete && mode === 'owned' && (
                      <button
                        type="button"
                        onClick={() => onDelete(doc)}
                        title="Delete document"
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
