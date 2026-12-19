/**
 * Consistent response envelope used by every route in this API.
 *
 * Success:
 *   { "success": true, "data": <any>, "meta": <object> }
 *
 * Error:
 *   {
 *     "success": false,
 *     "error": { "code": "STRING_CODE", "message": "Human readable", "details": [] }
 *   }
 *
 * `meta` is always present (defaults to `{}`) so clients can rely on its
 * shape even when there is nothing to report (pagination, counts, etc.).
 * `details` is always an array (defaults to `[]`), typically used for
 * field-level validation errors: [{ field, message }, ...].
 */

export function sendSuccess(res, { data = null, meta = {}, status = 200 } = {}) {
  return res.status(status).json({
    success: true,
    data,
    meta,
  });
}

export class ApiError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_ERROR', details = [] } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function sendError(res, { status = 500, code = 'INTERNAL_ERROR', message, details = [] } = {}) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      details,
    },
  });
}
