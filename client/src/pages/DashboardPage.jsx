import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  FolderLock,
  HardDrive,
  History,
  Share2,
  Upload,
} from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import { AppLayout } from '../components/AppLayout.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { AuditTable } from '../components/AuditTable.jsx';
import { DocumentTable } from '../components/DocumentTable.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatBytes } from '../utils/format.js';

export function DashboardPage() {
  const [owned, setOwned] = useState([]);
  const [sharedWithMe, setSharedWithMe] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      setLoading(true);
      setError('');
      try {
        const [docsRes, auditRes] = await Promise.all([
          apiClient.get('/documents', { params: { scope: 'all' } }),
          apiClient.get('/audit', { params: { limit: 6, offset: 0 } }),
        ]);

        if (!active) return;
        setOwned(docsRes.data?.owned ?? []);
        setSharedWithMe(docsRes.data?.sharedWithMe ?? []);
        setRecentLogs(auditRes.data?.logs ?? []);
      } catch (err) {
        if (!active) return;
        const parsed = await extractApiError(err, 'Failed to load dashboard.');
        setError(parsed.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const totalDocuments = owned.length + sharedWithMe.length;
  const ownedBytes = owned.reduce((acc, doc) => acc + (Number(doc.sizeBytes) || 0), 0);

  return (
    <AppLayout
      title="Security Overview"
      subtitle="Real-time summary of your private documents, shares, and recent audit activity"
    >
      {error && (
        <div className="mb-6">
          <ErrorMessage message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading workspace overview..." />
      ) : (
        <div className="space-y-8">
          {/* Quick Action Banner */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 text-white shadow-lg sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                Private Encrypted Vault Ready
              </h2>
              <p className="mt-1 text-xs text-blue-200">
                All uploads default to private access and stream exclusively through authenticated backend endpoints.
              </p>
            </div>
            <Link
              to="/upload"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-blue-50"
            >
              <Upload className="h-4 w-4 text-blue-600" />
              Upload Document
            </Link>
          </div>

          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              title="Total Accessible"
              value={totalDocuments}
              subtitle="Owned + shared documents"
              icon={FileText}
              accent="blue"
            />
            <StatCard
              title="My Documents"
              value={owned.length}
              subtitle="Private by default"
              icon={FolderLock}
              accent="navy"
            />
            <StatCard
              title="Shared With Me"
              value={sharedWithMe.length}
              subtitle="Active server grants"
              icon={Share2}
              accent="violet"
            />
            <StatCard
              title="My Storage Used"
              value={formatBytes(ownedBytes)}
              subtitle={`Across ${owned.length} owned files`}
              icon={HardDrive}
              accent="emerald"
            />
          </div>

          {/* Recent Owned Documents */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Recent My Documents
              </h2>
              <Link
                to="/documents"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                View all →
              </Link>
            </div>
            <DocumentTable
              documents={owned.slice(0, 5)}
              mode="owned"
              emptyTitle="No owned documents yet"
              emptyDescription="Upload your first confidential document to get started."
            />
          </section>

          {/* Recent Audit Activity */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-600" />
                <h2 className="text-base font-bold text-slate-900">
                  Recent Audit Activity
                </h2>
              </div>
              <Link
                to="/audit-logs"
                className="text-xs font-semibold text-blue-600 hover:text-blue-700"
              >
                Full audit trail →
              </Link>
            </div>
            <AuditTable logs={recentLogs} />
          </section>
        </div>
      )}
    </AppLayout>
  );
}
