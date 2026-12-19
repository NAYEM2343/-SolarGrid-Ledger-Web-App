import config from '../config/env.js';
import { sendError, ApiError } from '../shared/apiResponse.js';

/**
 * Centralized error handler. Must be the LAST middleware mounted in app.js
 * (after notFound), and must keep the (err, req, res, next) signature so
 * Express recognizes it as an error handler.
 *
 * Logging rule: log only request method/path, the error code, and the
 * message/stack. Never log request bodies, headers, or env values here —
 * those can carry credentials or tokens once auth/DB work lands.
 */
export default function errorHandler(err, req, res, _next) {
  let status = 500;
  let code = 'INTERNAL_ERROR';
  let message = 'Something went wrong. Please try again later.';
  let details = [];

  if (err instanceof ApiError) {
    status = err.status;
    code = err.code;
    message = err.message;
    details = err.details;
  } else if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    // Malformed JSON body from express.json()
    status = 400;
    code = 'INVALID_JSON';
    message = 'Request body must be valid JSON.';
  } else if (err?.type === 'entity.too.large') {
    // Body exceeded the configured size limit
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'Request body is too large.';
  } else if (err?.status || err?.statusCode) {
    status = err.status || err.statusCode;
    message = err.message || message;
  }

  console.error(
    `[error] ${req.method} ${req.originalUrl} -> ${status} ${code}: ${
      config.isProduction ? message : err.stack || message
    }`
  );

  return sendError(res, { status, code, message, details });
}
