import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, Upload } from 'lucide-react';
import { apiClient, extractApiError } from '../api/client.js';
import { AppLayout } from '../components/AppLayout.jsx';
import { UploadDropzone } from '../components/UploadDropzone.jsx';
import { ErrorMessage } from '../components/ErrorMessage.jsx';

export function UploadDocumentPage() {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [uploadedDoc, setUploadedDoc] = useState(null);

  const handleFileSelect = (picked) => {
    setFile(picked);
    if (picked && !title.trim()) {
      setTitle(picked.name.replace(/\.[^/.]+$/, ''));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setUploadedDoc(null);

    if (!file) {
      setError('Please select a file to upload.');
      return;
    }
    if (!title.trim()) {
      setError('Please enter a document title.');
      return;
    }

    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('description', description.trim());
    formData.append('file', file);

    setUploading(true);
    setProgress(0);
    try {
      const res = await apiClient.post('/documents/upload', formData, {
        onUploadProgress: (evt) => {
          if (evt.total) {
            setProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setUploadedDoc(res.data?.document ?? null);
      setTitle('');
      setDescription('');
      setFile(null);
      setProgress(100);
    } catch (err) {
      const parsed = await extractApiError(err, 'Document upload failed.');
      setError(parsed.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <AppLayout
      title="Upload Document"
      subtitle="Files are encrypted in transit, checksummed with SHA-256, and stored privately"
    >
      <div className="mx-auto max-w-2xl space-y-6">
        {error && (
          <ErrorMessage
            title="Upload failed"
            message={error}
            onDismiss={() => setError('')}
          />
        )}

        {uploadedDoc && (
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div>
                <p className="text-sm font-bold">
                  "{uploadedDoc.title}" uploaded privately
                </p>
                <p className="mt-0.5 text-xs text-emerald-800">
                  SHA-256 verified and logged to the append-only audit chain.
                </p>
              </div>
            </div>
            <Link
              to={`/documents/${uploadedDoc.id}`}
              className="shrink-0 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700"
            >
              Open Document →
            </Link>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
        >
          <UploadDropzone
            file={file}
            onFileSelect={handleFileSelect}
            onValidationError={(msg) => setError(msg || '')}
            disabled={uploading}
          />

          <div>
            <label
              htmlFor="doc-title"
              className="block text-xs font-semibold text-slate-700"
            >
              Document title
            </label>
            <input
              id="doc-title"
              type="text"
              required
              maxLength={255}
              disabled={uploading}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Q4 Financial Audit Report"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
            />
          </div>

          <div>
            <label
              htmlFor="doc-description"
              className="block text-xs font-semibold text-slate-700"
            >
              Description (optional)
            </label>
            <textarea
              id="doc-description"
              rows={3}
              maxLength={2000}
              disabled={uploading}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add context or handling notes..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-50"
            />
          </div>

          {uploading && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-slate-600">
                <span>Uploading to private vault...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse items-center justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="h-3.5 w-3.5 text-slate-400" />
              Private by default until explicitly shared
            </p>
            <button
              type="submit"
              disabled={uploading || !file}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-indigo-700 disabled:opacity-50 sm:w-auto"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'Uploading...' : 'Upload Document'}
            </button>
          </div>
        </form>
      </div>
    </AppLayout>
  );
}
