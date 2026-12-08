import path from 'node:path';
import multer from 'multer';
import { getEnv } from '../config/env.js';
import { BadRequestError } from '../utils/errors.js';

export const ALLOWED_MIME_TYPES = new Set([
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
]);

const MIME_TO_EXTENSIONS = {
  'application/pdf': new Set(['.pdf']),
  'text/plain': new Set(['.txt', '.log', '.md']),
  'text/csv': new Set(['.csv']),
  'application/json': new Set(['.json']),
  'image/png': new Set(['.png']),
  'image/jpeg': new Set(['.jpg', '.jpeg']),
  'image/webp': new Set(['.webp']),
  'application/msword': new Set(['.doc']),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': new Set(['.docx']),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': new Set(['.xlsx']),
};

/**
 * Strips path segments, null bytes, and unsafe characters from an uploaded filename.
 */
export function sanitizeFilename(rawName) {
  if (typeof rawName !== 'string') {
    return '';
  }
  const base = path.basename(rawName).replace(/\0/g, '').trim();
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/\.{2,}/g, '.');
  return cleaned.slice(0, 180);
}

/**
 * Verifies file extension and magic bytes / content structure match the declared MIME type
 * to mitigate MIME-type spoofing and malicious executable uploads.
 */
export function verifyFileSignature(buffer, mimetype, sanitizedFilename) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { valid: false, reason: 'Uploaded file cannot be empty' };
  }

  const ext = path.extname(sanitizedFilename).toLowerCase();
  const allowedExts = MIME_TO_EXTENSIONS[mimetype];
  if (!allowedExts || !allowedExts.has(ext)) {
    return {
      valid: false,
      reason: `File extension "${ext || 'none'}" does not match declared MIME type ${mimetype}`,
    };
  }

  if (mimetype === 'application/pdf') {
    if (!buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      return { valid: false, reason: 'File contents do not match PDF signature' };
    }
    return { valid: true };
  }

  if (mimetype === 'image/png') {
    const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!buffer.subarray(0, 8).equals(sig)) {
      return { valid: false, reason: 'File contents do not match PNG signature' };
    }
    return { valid: true };
  }

  if (mimetype === 'image/jpeg') {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { valid: false, reason: 'File contents do not match JPEG signature' };
    }
    return { valid: true };
  }

  if (mimetype === 'image/webp') {
    if (
      buffer.length < 12 ||
      !buffer.subarray(0, 4).equals(Buffer.from('RIFF')) ||
      !buffer.subarray(8, 12).equals(Buffer.from('WEBP'))
    ) {
      return { valid: false, reason: 'File contents do not match WEBP signature' };
    }
    return { valid: true };
  }

  if (
    mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ) {
    if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b || buffer[2] !== 0x03 || buffer[3] !== 0x04) {
      return { valid: false, reason: 'File contents do not match Office OpenXML archive signature' };
    }
    return { valid: true };
  }

  if (mimetype === 'application/msword') {
    const oleSig = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    if (!buffer.subarray(0, 8).equals(oleSig)) {
      return { valid: false, reason: 'File contents do not match MS Word signature' };
    }
    return { valid: true };
  }

  if (mimetype === 'application/json' || mimetype === 'text/plain' || mimetype === 'text/csv') {
    if (buffer.includes(0x00)) {
      return { valid: false, reason: 'Binary null bytes are not allowed in text/JSON uploads' };
    }
    // Reject PE/ELF/Mach-O executable payloads disguised as text
    if (
      buffer.subarray(0, 2).equals(Buffer.from('MZ')) ||
      buffer.subarray(0, 4).equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]))
    ) {
      return { valid: false, reason: 'Executable binary headers are prohibited' };
    }
    if (mimetype === 'application/json') {
      try {
        JSON.parse(buffer.toString('utf8'));
      } catch {
        return { valid: false, reason: 'Invalid JSON payload' };
      }
    }
    return { valid: true };
  }

  return { valid: false, reason: 'Unsupported MIME type' };
}

export function createUploadMiddleware() {
  const env = getEnv();

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: env.MAX_FILE_SIZE_BYTES,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        return cb(
          new BadRequestError(
            `Unsupported file type: ${file.mimetype}`,
            'UNSUPPORTED_MIME_TYPE'
          )
        );
      }

      const safeName = sanitizeFilename(file.originalname);
      if (!safeName || safeName === '.' || safeName === '..') {
        return cb(
          new BadRequestError('Invalid filename', 'INVALID_FILENAME')
        );
      }

      return cb(null, true);
    },
  });

  return (req, res, next) => {
    upload.single('file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(
              new BadRequestError(
                `File exceeds maximum allowed size of ${env.MAX_FILE_SIZE_BYTES} bytes`,
                'FILE_TOO_LARGE'
              )
            );
          }
          return next(new BadRequestError(err.message, 'UPLOAD_ERROR'));
        }
        return next(err);
      }

      if (!req.file) {
        return next(new BadRequestError('A file is required', 'FILE_REQUIRED'));
      }

      if (!req.file.buffer || req.file.size <= 0) {
        return next(new BadRequestError('Uploaded file cannot be empty', 'EMPTY_FILE'));
      }

      const sanitized = sanitizeFilename(req.file.originalname);
      const signatureCheck = verifyFileSignature(
        req.file.buffer,
        req.file.mimetype,
        sanitized
      );
      if (!signatureCheck.valid) {
        return next(
          new BadRequestError(signatureCheck.reason, 'MIME_SPOOFING_DETECTED')
        );
      }

      req.file.sanitizedFilename = sanitized;
      return next();
    });
  };
}
