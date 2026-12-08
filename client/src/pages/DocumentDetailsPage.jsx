import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  Eye,
  FileText,
  Lock,
  Share2,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import {
  fetchAuthorizedViewBlob,
  triggerAuthorizedDownload,
} from '../api/documentsApi.js';
import { useAuth } from '../context/AuthContext.jsx';
import { AppLayout } from '../components/AppLayout.jsx';
import { PermissionBadge } from '../components/PermissionBadge.jsx';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal.jsx';
import { ConfirmationModal } from '../components/ConfirmationModal.jsx';
import { AuditTable } from '../components/AuditTable.jsx';
import { LoadingSpinner } from '../components/LoadingSpinner.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';
import { formatBytes, formatDateTime, truncateHash } from '../utils/format.js';

export function DocumentDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [document, setDocument] = useState(null);
  const [access, setAccess] = useState(null);
  const [shares, setShares] = useState([]);
  const [docLogs, setDocLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // Share form state
  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState('view');
  const [sharing, setSharing] = useState(false);

  // Modals
  const [previewState, setPreviewState] = useState({
    open: false,
    title: '',
    mimeType: '',
    objectUrl: null,
    textContent: null,
  });
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/documents/${id}`);
      const doc = res.data?.document ?? null;
      const docAccess = res.data?.access ?? null;
      setDocument(doc);
      setAccess(docAccess);

      const canManage = docAccess?.isOwner || user?.role === 'admin';
      if (canManage) {
        const [sharesRes, auditRes] = await Promise.all([
          apiClient.get(`/documents/${id}/shares`),
          apiClient.get(`/audit/documents/${id}`, {
            params: { limit: 15, offset: 0 },
          }),
        ]);
        setShares(sharesRes.data?.shares ?? []);
        setDocLogs(auditRes.data?.logs ?? []);
      } else {
        setShares([]);
        setDocLogs([]);
      }
    } catch (err) {
      const parsed = await extractApiError(
        err,
        'You do not have access to this document or it does not exist.'
      );
      setError(parsed.message);
      setDocument(null);
    } finally {
      setLoading(false);
    }
  }, [id, user?.role]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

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

  const handleView = async () => {
    if (!document) return;
    setActionError('');
    try {
      const data = await fetchAuthorizedViewBlob(document.id, document.mimeType);
      setPreviewState({
        open: true,
        title: document.title,
        mimeType: data.mimeType,
        objectUrl: data.objectUrl,
        textContent: data.textContent,
      });
      if (access?.isOwner || user?.role === 'admin') {
        loadDetails();
      }
    } catch (err) {
      const parsed = await extractApiError(err, 'Unable to view document.');
      setActionError(parsed.message);
    }
  };

  const handleDownload = async () => {
    if (!document) return;
    setActionError('');
    try {
      await triggerAuthorizedDownload(document.id, document.originalFilename);
      if (access?.isOwner || user?.role === 'admin') {
        loadDetails();
      }
    } catch (err) {
      const parsed = await extractApiError(err, 'Unable to download document.');
      setActionError(parsed.message);
    }
  };

  const handleShare = async (e) => {
    e.preventDefault();
    setActionError('');
    setActionSuccess('');
    if (!recipientEmail.trim()) {
      setActionError('Enter the registered user email address.');
      return;
    }

    setSharing(true);
    try {
      const res = await apiClient.post(`/documents/${id}/share`, {
        recipientEmail: recipientEmail.trim(),
        permission,
      });
      setShares((prev) => [res.data.share, ...prev]);
      setRecipientEmail('');
      setActionSuccess(`Shared with ${res.data.share.userEmail} (${permission}).`);
      loadDetails();
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to share document.');
      setActionError(parsed.message);
    } finally {
      setSharing(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    setActionError('');
    setActionSuccess('');
    try {
      await apiClient.delete(`/documents/${id}/share/${revokeTarget.userId}`);
      setShares((prev) => prev.filter((s) => s.userId !== revokeTarget.userId));
      setActionSuccess(`Revoked access for ${revokeTarget.userEmail}.`);
      setRevokeTarget(null);
      loadDetails();
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to revoke access.');
      setActionError(parsed.message);
    } finally {
      setRevoking(false);
    }
  };

  const handleConfirmDelete = async () => {
    setDeleting(true);
    setActionError('');
    try {
      await apiClient.delete(`/documents/${id}`);
      navigate('/documents', { replace: true });
    } catch (err) {
      const parsed = await extractApiError(err, 'Failed to delete document.');
      setActionError(parsed.message);
      setDeleting(false);
      setConfirmDeleteOpen(false);
    }
  };

  const canManage = Boolean(access?.isOwner || user?.role === 'admin');
  const canDownload = Boolean(access?.isOwner || access?.permission === 'download');

  return (
    <AppLayout
      title={document?.title || 'Document Details'}
      subtitle="Authenticated metadata, live sharing controls, and per-document audit trail"
    >
      <div className="mb-5">
        <Link
          to="/documents"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to documents
        </Link>
      </div>

      {loading ? (
        <LoadingSpinner label="Verifying document authorization..." />
      ) : error ? (
        <ErrorMessage title="Document inaccessible" message={error} />
      ) : (
        document && (
          <div className="space-y-6">
            {actionError && (
              <ErrorMessage
                message={actionError}
                onDismiss={() => setActionError('')}
              />
            )}
            {actionSuccess && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
                {actionSuccess}
              </div>
            )}

            {/* Header & Metadata Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-5 md:flex-row md:items-start">
                <div className="flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
                    <FileText className="h-6 w-6" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-slate-900">
                        {document.title}
                      </h2>
                      <PermissionBadge
                        permission={access?.isOwner ? 'owner' : access?.permission}
                      />
                      <PermissionBadge isPrivate={document.isPrivate} />
                    </div>
                    <p className="mt-1 text-sm text-slate-600">
                      {document.description || 'No description provided.'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleView}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <Eye className="h-4 w-4" />
                    View Securely
                  </button>
                  {canDownload && (
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700"
                    >
                      <Download className="h-4 w-4" />
                      Download
                    </button>
                  )}
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <dl className="mt-5 grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-3.5">
                  <dt className="font-semibold text-slate-500 uppercase">
                    Original File
                  </dt>
                  <dd className="mt-1 truncate font-medium text-slate-900">
                    {document.originalFilename}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5">
                  <dt className="font-semibold text-slate-500 uppercase">
                    Owner
                  </dt>
                  <dd className="mt-1 truncate font-medium text-slate-900">
                    {document.ownerName || document.ownerEmail || 'Owner'}
                  </dd>
                  {document.ownerEmail && (
                    <dd className="truncate text-[11px] text-slate-500">
                      {document.ownerEmail}
                    </dd>
                  )}
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5">
                  <dt className="font-semibold text-slate-500 uppercase">
                    Size & MIME Type
                  </dt>
                  <dd className="mt-1 font-medium text-slate-900">
                    {formatBytes(document.sizeBytes)} • {document.mimeType}
                  </dd>
                </div>
                <div className="rounded-xl bg-slate-50 p-3.5">
                  <dt className="font-semibold text-slate-500 uppercase">
                    SHA-256 Checksum
                  </dt>
                  <dd
                    title={document.sha256Checksum}
                    className="mt-1 font-mono font-medium text-slate-900"
                  >
                    {truncateHash(document.sha256Checksum, 12)}
                  </dd>
                  <dd className="mt-0.5 text-[11px] text-slate-500">
                    Uploaded {formatDateTime(document.createdAt)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Sharing & Revocation Controls (Authorized Owners / Admins Only) */}
            {canManage ? (
              <div className="grid gap-6 lg:grid-cols-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2">
                  <div className="flex items-center gap-2">
                    <Share2 className="h-4 w-4 text-blue-600" />
                    <h3 className="text-base font-bold text-slate-900">
                      Grant Access
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    Share with a registered TrustVault user. Access can be revoked instantaneously.
                  </p>

                  <form onSubmit={handleShare} className="mt-4 space-y-4">
                    <div>
                      <label
                        htmlFor="share-email"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Recipient email
                      </label>
                      <input
                        id="share-email"
                        type="email"
                        required
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="colleague@company.com"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="share-permission"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Permission level
                      </label>
                      <select
                        id="share-permission"
                        value={permission}
                        onChange={(e) => setPermission(e.target.value)}
                        className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm outline-none focus:border-blue-600"
                      >
                        <option value="view">View Only (no download)</option>
                        <option value="download">View & Download</option>
                      </select>
                    </div>

                    <button
                      type="submit"
                      disabled={sharing}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-60"
                    >
                      <UserPlus className="h-4 w-4" />
                      {sharing ? 'Granting...' : 'Share Document'}
                    </button>
                  </form>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-indigo-600" />
                      <h3 className="text-base font-bold text-slate-900">
                        Active Recipients ({shares.length})
                      </h3>
                    </div>
                  </div>

                  {shares.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                      <Lock className="mx-auto mb-2 h-6 w-6 text-slate-400" />
                      Only you can access this document right now.
                    </div>
                  ) : (
                    <ul className="mt-4 divide-y divide-slate-100">
                      {shares.map((share) => (
                        <li
                          key={share.id}
                          className="flex flex-wrap items-center justify-between gap-3 py-3"
                        >
                          <div>
                            <p className="text-sm font-semibold text-slate-900">
                              {share.userName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {share.userEmail} • Shared{' '}
                              {formatDateTime(share.createdAt)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <PermissionBadge permission={share.permission} />
                            <button
                              type="button"
                              onClick={() => setRevokeTarget(share)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                            >
                              <UserMinus className="h-3.5 w-3.5" />
                              Revoke
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs text-slate-600">
                <span className="font-semibold text-slate-800">
                  Access Notice:
                </span>{' '}
                Your permission level is{' '}
                <span className="font-semibold uppercase">
                  {access?.permission}
                </span>
                . Only the document owner or an administrator can manage sharing or view document audit logs.
              </div>
            )}

            {/* Document Audit History (Owner/Admin only) */}
            {canManage && (
              <section className="space-y-3">
                <h3 className="text-base font-bold text-slate-900">
                  Document Audit Trail
                </h3>
                <AuditTable
                  logs={docLogs}
                  emptyMessage="No recorded events for this document yet."
                />
              </section>
            )}
          </div>
        )
      )}

      <DocumentPreviewModal {...previewState} onClose={closePreview} />

      <ConfirmationModal
        open={Boolean(revokeTarget)}
        title="Revoke user access immediately?"
        message={`${revokeTarget?.userEmail} will immediately lose all view and download access to "${document?.title}".`}
        confirmLabel="Revoke Access"
        loading={revoking}
        onConfirm={handleConfirmRevoke}
        onCancel={() => !revoking && setRevokeTarget(null)}
      />

      <ConfirmationModal
        open={confirmDeleteOpen}
        title="Delete document permanently?"
        message={`"${document?.title}" will be deleted from PostgreSQL and private storage. Existing audit logs remain immutable.`}
        confirmLabel="Delete Document"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deleting && setConfirmDeleteOpen(false)}
      />
    </AppLayout>
  );
}
