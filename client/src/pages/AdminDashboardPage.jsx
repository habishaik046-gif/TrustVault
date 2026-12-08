import { useEffect, useState } from 'react';
import {
  Activity,
  FileText,
  HardDrive,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import { AppLayout } from '../components/AppLayout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { AuditTable } from '../components/AuditTable.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatBytes, formatDateTime } from '../utils/format.js';

export function AdminDashboardPage() {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [recentAudit, setRecentAudit] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadAdminData() {
      setLoading(true);
      setError('');
      try {
        const [statsRes, usersRes, auditRes] = await Promise.all([
          apiClient.get('/admin/stats'),
          apiClient.get('/admin/users', { params: { limit: 20, offset: 0 } }),
          apiClient.get('/admin/audit', { params: { limit: 15, offset: 0 } }),
        ]);

        if (!active) return;
        setStats(statsRes.data);
        setUsers(usersRes.data?.users ?? []);
        setRecentAudit(auditRes.data?.logs ?? []);
      } catch (err) {
        if (!active) return;
        const parsed = await extractApiError(
          err,
          'Administrator privileges required.'
        );
        setError(parsed.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAdminData();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppLayout
      title="Admin Security Console"
      subtitle="System-wide telemetry, user governance, and SHA-256 audit verification"
    >
      {error && (
        <div className="mb-6">
          <ErrorMessage title="Admin access failed" message={error} />
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading administrator metrics..." />
      ) : (
        stats && (
          <div className="space-y-8">
            {/* Integrity Banner */}
            <div
              className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5 ${
                stats.chainIntegrity?.valid
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
              }`}
            >
              <div className="flex items-center gap-3">
                {stats.chainIntegrity?.valid ? (
                  <ShieldCheck className="h-6 w-6 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-6 w-6 text-rose-600" />
                )}
                <div>
                  <p className="text-sm font-bold">
                    Audit Hash Chain Status:{' '}
                    {stats.chainIntegrity?.valid
                      ? 'Verified & Untampered'
                      : 'Tampering Detected'}
                  </p>
                  <p className="text-xs opacity-80">
                    {stats.chainIntegrity?.totalEntries ?? 0} total chained events
                    {stats.chainIntegrity?.reason
                      ? ` • ${stats.chainIntegrity.reason}`
                      : ''}
                  </p>
                </div>
              </div>
              <span className="rounded-full bg-white/80 px-3 py-1 text-xs font-semibold">
                Active Shares: {stats.shares?.total ?? 0} ({stats.shares?.view ?? 0} view /{' '}
                {stats.shares?.download ?? 0} download)
              </span>
            </div>

            {/* Admin KPIs */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                title="Total Users"
                value={stats.users?.total ?? 0}
                subtitle={`${stats.users?.active ?? 0} active • ${stats.users?.admins ?? 0} admin`}
                icon={Users}
                accent="navy"
              />
              <StatCard
                title="Total Documents"
                value={stats.documents?.total ?? 0}
                subtitle="Private bucket objects"
                icon={FileText}
                accent="blue"
              />
              <StatCard
                title="Total Storage"
                value={formatBytes(stats.documents?.totalBytes ?? 0)}
                subtitle="Verified SHA-256 objects"
                icon={HardDrive}
                accent="violet"
              />
              <StatCard
                title="Audit Events"
                value={stats.audit?.totalEvents ?? 0}
                subtitle="Append-only PostgreSQL log"
                icon={Activity}
                accent="emerald"
              />
            </div>

            {/* Registered Users */}
            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Registered Users
              </h2>
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                      <tr>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Role</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Created</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {users.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-semibold text-slate-900">
                            {u.fullName}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{u.email}</td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                                u.role === 'admin'
                                  ? 'bg-indigo-50 text-indigo-700'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {u.role}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            {u.isActive ? (
                              <span className="font-semibold text-emerald-700">
                                Active
                              </span>
                            ) : (
                              <span className="font-semibold text-rose-700">
                                Inactive
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs text-slate-500">
                            {formatDateTime(u.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>

            {/* System-wide Recent Security Activity */}
            <section className="space-y-3">
              <h2 className="text-base font-bold text-slate-900">
                Recent System Security Activity
              </h2>
              <AuditTable logs={recentAudit} />
            </section>
          </div>
        )
      )}
    </AppLayout>
  );
}
