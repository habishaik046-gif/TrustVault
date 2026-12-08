import { useEffect, useRef } from 'react';
import { FileText, Shield, X } from 'lucide-react';

export function DocumentPreviewModal({
  open,
  title,
  mimeType,
  objectUrl,
  textContent,
  onClose,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isPdf = mimeType === 'application/pdf';
  const isImage = mimeType?.startsWith('image/');
  const isText =
    mimeType === 'text/plain' ||
    mimeType === 'text/csv' ||
    mimeType === 'application/json';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="preview-modal-title"
      onCancel={onClose}
      onClose={onClose}
      className="m-auto h-[85vh] w-[min(94vw,64rem)] rounded-2xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-5 py-3.5 text-white">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <Shield className="h-4 w-4 shrink-0 text-blue-400" />
            <h1 id="preview-modal-title" className="truncate text-sm font-semibold">
              {title || 'Secure Document Viewer'}
            </h1>
          </div>
          <button
            type="button"
            autoFocus
            onClick={onClose}
            aria-label="Close document preview"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4">
          {isPdf && objectUrl && (
            <iframe
              title={title}
              src={objectUrl}
              className="h-full w-full rounded-xl border border-slate-200 bg-white"
            />
          )}

          {isImage && objectUrl && (
            <div className="flex h-full items-center justify-center">
              <img
                src={objectUrl}
                alt={title}
                className="max-h-full max-w-full rounded-xl border border-slate-200 object-contain shadow-sm"
              />
            </div>
          )}

          {isText && (
            <pre className="h-full overflow-auto rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs leading-relaxed text-slate-800">
              {textContent ?? ''}
            </pre>
          )}

          {!isPdf && !isImage && !isText && (
            <div className="flex h-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <FileText className="h-10 w-10 text-slate-400" />
              <p className="text-sm font-semibold text-slate-800">
                Inline browser preview is unavailable for {mimeType || 'this file type'}.
              </p>
              <p className="max-w-md text-xs text-slate-500">
                The backend authorized and logged your view access. If you have download permission, use Download to open it locally.
              </p>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
