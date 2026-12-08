import { BadRequestError } from '../utils/errors.js';

/**
 * Validates req.body, req.params, and/or req.query using Zod schemas.
 * Stores parsed output in req.validated and fails closed on validation errors.
 */
export function validate(schemas) {
  return (req, res, next) => {
    const validated = {};
    const fieldErrors = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const parsed = schema.safeParse(req[part]);
      if (!parsed.success) {
        const issues = parsed.error.issues ?? [];
        for (const issue of issues) {
          fieldErrors.push({
            location: part,
            path: issue.path.join('.'),
            message: issue.message,
          });
        }
      } else {
        validated[part] = parsed.data;
      }
    }

    if (fieldErrors.length > 0) {
      return next(
        new BadRequestError('Input validation failed', 'VALIDATION_ERROR', fieldErrors)
      );
    }

    req.validated = validated;
    return next();
  };
}
