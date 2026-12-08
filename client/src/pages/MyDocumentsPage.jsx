import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Upload } from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import {
  fetchAuthorizedViewBlob,
  triggerAuthorizedDownload,
} from '../api/documentsApi.js';
import { AppLayout } from '../components/AppLayout.jsx';
import { DocumentTable } from '../components/DocumentTable.jsx';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal.jsx';
import { ConfirmationModal } from '../components/ConfirmationModal.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { getFileCategoryLabel } from '../utils/format.js';

export function MyDocumentsPage() {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');

  const [previewState, setPreviewState] = useState({
    open: false,
    title: '',
    mimeType: '',
    objectUrl: null,
    textContent: null,
  });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/documents', { params: { scope: 'owned' } });
      setDocuments(res.data?.owned ?? []);
    } catch (err) {
      const parsed = await extractApiError(err, 'Unable to load your documents.');
      setError(parsed.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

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
      const parsed = await extractApiError(err, 'Failed to view document.');
      setError(parsed.message);
    }
  };

  const handleDownload = async (doc) => {
    setError('');
    try {
      await triggerAuthorizedDownload(doc.id, doc.originalFilename);
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to download document.');
      setError(parsed.message);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setError('');
    try {
      await apiClient.delete(`/documents/${deleteTarget.id}`);
      setDocuments((prev) => prev.filter((d) => d.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to delete document.');
      setError(parsed.message);
    } finally {
      setDeleting(false);
    }
  };

  const categories = useMemo(() => {
    const set = new Set(documents.map((d) => getFileCategoryLabel(d.mimeType)));
    return ['all', ...Array.from(set)];
  }, [documents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((doc) => {
      const matchesQuery =
        !q ||
        doc.title.toLowerCase().includes(q) ||
        doc.originalFilename.toLowerCase().includes(q);
      const matchesType =
        typeFilter === 'all' ||
        getFileCategoryLabel(doc.mimeType) === typeFilter;
      return matchesQuery && matchesType;
    });
  }, [documents, search, typeFilter]);

  return (
    <AppLayout
      title="My Documents"
      subtitle="Manage private documents you own and control active shares"
    >
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or filename..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by file type"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-blue-600"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All file types' : cat}
              </option>
            ))}
          </select>
        </div>

        <Link
          to="/upload"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700"
        >
          <Upload className="h-4 w-4" />
          Upload New
        </Link>
      </div>

      {error && (
        <div className="mb-6">
          <ErrorMessage message={error} onDismiss={() => setError('')} />
        </div>
      )}

      {loading ? (
        <LoadingSpinner label="Loading your documents..." />
      ) : (
        <DocumentTable
          documents={filtered}
          mode="owned"
          onView={handleView}
          onDownload={handleDownload}
          onDelete={(doc) => setDeleteTarget(doc)}
          emptyTitle="No matching owned documents"
          emptyDescription="Upload a file or adjust your search filter."
        />
      )}

      <DocumentPreviewModal {...previewState} onClose={closePreview} />

      <ConfirmationModal
        open={Boolean(deleteTarget)}
        title="Delete document permanently?"
        message={`"${deleteTarget?.title}" will be permanently deleted from PostgreSQL and private storage, and all shared recipients will lose access immediately.`}
        confirmLabel="Delete Document"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setDeleteTarget(null)}
      />
    </AppLayout>
  );
}
