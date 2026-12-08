import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import {
  fetchAuthorizedViewBlob,
  triggerAuthorizedDownload,
} from '../api/documentsApi.js';
import { AppLayout } from '../components/AppLayout.jsx';
import { DocumentCard } from '../components/DocumentCard.jsx';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

export function SharedWithMePage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [permissionFilter, setPermissionFilter] = useState('all');

  const [previewState, setPreviewState] = useState({
    open: false,
    title: '',
    mimeType: '',
    objectUrl: null,
    textContent: null,
  });

  const loadShared = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/documents', { params: { scope: 'shared' } });
      setDocuments(res.data?.sharedWithMe ?? []);
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to load shared documents.');
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadShared();
  }, [loadShared]);

  useEffect(() => {
    return () => {
      if (previewState.objectUrl) {
        URL.revokeObjectURL(previewState.objectUrl);
      }
    };
  }, [previewState.objectUrl]);

  const closePreview = () => {
    if (previewState.objectUrl) {
      URL.revokeObjectURL(previewState.objectUrl);
    }
    setPreviewState({
      open: false,
      title: '',
      mimeType: '',
      objectUrl: null,
      textContent: null,
    });
  };

  const handleView = async (doc) => {
    setError('');
    try {
      const data = await fetchAuthorizedViewBlob(doc.id, doc.mimeType);
      setPreviewState({
        open: true,
        title: doc.title,
        mimeType: data.mimeType,
        objectUrl: data.objectUrl,
        textContent: data.textContent,
      });
    } catch (err) {
      const parsed = await extractApiError(
        err,
        'Access denied or document has been revoked.'
      );
      setError(parsed.message);
      if (parsed.status === 403 || parsed.status === 404) {
        loadShared();
      }
    }
  };

  const handleDownload = async (doc) => {
    setError('');
    try {
      await triggerAuthorizedDownload(doc.id, doc.originalFilename);
    } catch (err) {
      const parsed = await extractApiError(
        err,
        'Download not permitted for your permission level.'
      );
      setError(parsed.message);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesQuery =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.originalFilename.toLowerCase().includes(q) ||
        (doc.ownerEmail || '').toLowerCase().includes(q) ||
        (doc.ownerName || '').toLowerCase().includes(q);
      const matchesPermission =
        permissionFilter === 'all' || doc.permission === permissionFilter;
      return matchesQuery && matchesPermission;
    });
  }, [documents, search, permissionFilter]);

  return (
    <AppLayout
      title="Shared With Me"
      subtitle="Documents shared by other owners—every access request is verified live against PostgreSQL"
    >
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, file, or owner..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
          />
        </div>
        <select
          value={permissionFilter}
          onChange={(e) => setPermissionFilter(e.target.value)}
          aria-label="Filter by permission"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-600"
        >
          <option value="all">All permissions</option>
          <option value="view">View Only</option>
          <option value="download">Download</option>
        </select>
      </div>

      {error && (
        <div className="mb-6">
          <ErrorMessage message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading shared documents..." />
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p className="text-sm font-semibold text-slate-800">
            No shared documents available
          </p>
          <p className="mt-1 text-xs text-slate-500">
            When another user grants you View or Download permission, it will appear here.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((doc) => (
            <DocumentCard
              key={doc.id}
              document={doc}
              mode="shared"
              onView={handleView}
              onDownload={handleDownload}
            />
          ))}
        </div>
      )}

      <DocumentPreviewModal {...previewState} onClose={closePreview} />
    </AppLayout>
  );
}
