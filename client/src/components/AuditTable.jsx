import { Link } from 'react-router-dom';
import { History } from 'lucide-react';
import { formatDateTime, truncateHash } from '../utils/format.js';

const ACTION_STYLES = {
  upload: 'bg-blue-50 text-blue-700 border-blue-200',
  view: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  download: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  share: 'bg-violet-50 text-violet-700 border-violet-200',
  revoke: 'bg-amber-50 text-amber-800 border-amber-200',
  delete: 'bg-rose-50 text-rose-700 border-rose-200',
  login: 'bg-slate-100 text-slate-700 border-slate-200',
  logout: 'bg-slate-100 text-slate-600 border-slate-200',
  register: 'bg-teal-50 text-teal-700 border-teal-200',
};

export function AuditTable({ logs, emptyMessage = 'No audit records match the current filters.' }) {
  if (!logs || logs.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
        <History className="mx-auto h-10 w-10 text-slate-300" />
        <p className="mt-3 text-sm font-semibold text-slate-800">No Audit Events</p>
        <p className="mt-1 text-xs text-slate-500">{emptyMessage}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold tracking-wider text-slate-500 uppercase">
            <tr>
              <th className="px-4 py-3.5">#</th>
              <th className="px-4 py-3.5">Actor</th>
              <th className="px-4 py-3.5">Action</th>
              <th className="px-4 py-3.5">Document</th>
              <th className="px-4 py-3.5">Timestamp</th>
              <th className="px-4 py-3.5">Hash Chain (SHA-256)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {logs.map((entry) => {
              const badgeStyle =
                ACTION_STYLES[entry.action] ||
                'bg-slate-100 text-slate-700 border-slate-200';
              return (
                <tr key={entry.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">
                    {entry.id}
                  </td>
                  <td className="px-4 py-3">
                    <p className="text-xs font-semibold text-slate-800">
                      {entry.actorEmail}
                    </p>
                    {entry.actorId && (
                      <p className="font-mono text-[11px] text-slate-400">
                        {entry.actorId.slice(0, 8)}…
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold uppercase ${badgeStyle}`}
                    >
                      {entry.action}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {entry.documentId ? (
                      <Link
                        to={`/documents/${entry.documentId}`}
                        className="font-mono text-xs font-medium text-blue-600 hover:underline"
                      >
                        {entry.documentId.slice(0, 8)}…
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">System / Auth</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs whitespace-nowrap text-slate-600">
                    {formatDateTime(entry.createdAt)}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    <span title={`Prev: ${entry.prevHash}`}>
                      {truncateHash(entry.currHash, 10)}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
