import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLayout } from '../components/AppLayout.jsx';
import { AuditTable } from '../components/AuditTable.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

const PAGE_SIZE = 20;

export function AuditLogsPage() {
  const { user } = useAuth();
  const [logs, setLogs] = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [actionFilter, setActionFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [chainStatus, setChainStatus] = useState(null);

  const loadAudit = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = {
        limit: PAGE_SIZE,
        offset,
      };
      if (actionFilter) params.action = actionFilter;

      const requests = [apiClient.get('/audit', { params })];
      if (user?.role === 'admin') {
        requests.push(apiClient.get('/audit/verify'));
      }

      const [auditRes, verifyRes] = await Promise.all(requests);
      setLogs(auditRes.data?.logs ?? []);
      setTotal(auditRes.data?.total ?? 0);
      if (verifyRes) {
        setChainStatus(verifyRes.data);
      }
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to load audit logs.');
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  }, [actionFilter, offset, user?.role]);

  useEffect(() => {
    loadAudit();
  }, [loadAudit]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.actorEmail.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        (l.documentId || '').toLowerCase().includes(q) ||
        l.currHash.toLowerCase().includes(q)
    );
  }, [logs, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.floor(offset / PAGE_SIZE) + 1;

  return (
    <AppLayout
      title="Audit Trail"
      subtitle="Read-only, append-only security log anchored by SHA-256 hash chaining"
    >
      {/* Hash Chain Verification Banner */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        {user?.role === 'admin' && chainStatus ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {chainStatus.valid ? (
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
              ) : (
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
                  <ShieldAlert className="h-5 w-5" />
                </div>
              )}
              <div>
                <p className="text-sm font-bold text-slate-900">
                  SHA-256 Hash Chain:{' '}
                  <span
                    className={
                      chainStatus.valid ? 'text-emerald-700' : 'text-rose-700'
                    }
                  >
                    {chainStatus.valid ? 'Verified Intact' : 'Tampering Detected'}
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {chainStatus.totalEntries} immutable audit records verified
                  {chainStatus.reason ? ` — ${chainStatus.reason}` : ''}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
              <Lock className="h-3.5 w-3.5" />
              Append-Only (DB Trigger Enforced)
            </span>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <Lock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900">
                  Scoped Read-Only Audit View
                </p>
                <p className="text-xs text-slate-500">
                  Showing events for documents you own and your own authentication events. System-wide hash-chain verification (`/api/audit/verify`) is restricted to administrators.
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter visible page by actor, doc ID, hash..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <select
            value={actionFilter}
            onChange={(e) => {
              setOffset(0);
              setActionFilter(e.target.value);
            }}
            aria-label="Filter by audit action"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-600"
          >
            <option value="">All actions</option>
            <option value="login">Login</option>
            <option value="logout">Logout</option>
            <option value="register">Register</option>
            <option value="upload">Upload</option>
            <option value="view">View</option>
            <option value="download">Download</option>
            <option value="share">Share</option>
            <option value="revoke">Revoke</option>
            <option value="delete">Delete</option>
          </select>
        </div>

        <p className="text-xs font-medium text-slate-500">
          {total} total authorized records
        </p>
      </div>

      {error && (
        <div className="mb-6">
          <ErrorMessage message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading audit records..." />
      ) : (
        <>
          <AuditTable logs={filteredLogs} />

          {/* Pagination */}
          <div className="mt-5 flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Page {currentPage} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
                Previous
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset((o) => o + PAGE_SIZE)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </AppLayout>
  );
}
