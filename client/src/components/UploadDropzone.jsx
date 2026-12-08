import { useRef, useState } from 'react';
import { FileCheck2, UploadCloud, X } from 'lucide-react';
import { formatBytes } from '../utils/format.js';

export const ALLOWED_UPLOAD_TYPES = [
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB default matching server/.env.example

export function UploadDropzone({ file, onFileSelect, onValidationError, disabled = false }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const validateAndPick = (candidate) => {
    if (!candidate) return;
    if (!ALLOWED_UPLOAD_TYPES.includes(candidate.type)) {
      onValidationError?.(
        `Unsupported file type (${candidate.type || 'unknown'}). Allowed: PDF, PNG, JPG, WEBP, TXT, CSV, JSON, DOC, DOCX, XLSX.`
      );
      return;
    }
    if (candidate.size <= 0) {
      onValidationError?.('File cannot be empty.');
      return;
    }
    if (candidate.size > MAX_UPLOAD_BYTES) {
      onValidationError?.(
        `File exceeds maximum size of ${formatBytes(MAX_UPLOAD_BYTES)}.`
      );
      return;
    }
    onValidationError?.(null);
    onFileSelect(candidate);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer?.files?.[0];
    validateAndPick(dropped);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`relative rounded-2xl border-2 border-dashed p-8 text-center transition ${
          dragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/30'
        } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
        onClick={() => !disabled && inputRef.current?.click()}
      >
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          disabled={disabled}
          accept={ALLOWED_UPLOAD_TYPES.join(',')}
          onChange={(e) => validateAndPick(e.target.files?.[0])}
        />

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-md">
          <UploadCloud className="h-7 w-7" />
        </div>
        <p className="mt-4 text-sm font-semibold text-slate-900">
          Drag and drop your confidential document here
        </p>
        <p className="mt-1 text-xs text-slate-500">
          or click to browse • PDF, Office docs, Images, CSV, JSON, TXT (up to {formatBytes(MAX_UPLOAD_BYTES)})
        </p>
      </div>

      {file && (
        <div className="mt-3 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3">
          <div className="flex items-center gap-3 overflow-hidden">
            <FileCheck2 className="h-5 w-5 shrink-0 text-blue-600" />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">
                {file.name}
              </p>
              <p className="text-xs text-slate-600">
                {formatBytes(file.size)} • {file.type}
              </p>
            </div>
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onFileSelect(null);
              }}
              aria-label="Remove selected file"
              className="rounded-lg p-1 text-slate-500 hover:bg-blue-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
