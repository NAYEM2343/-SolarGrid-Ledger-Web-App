import { sendError } from '../shared/apiResponse.js';

/**
 * Catches any request that didn't match a route. Must be mounted after all
 * route modules and before the error handler.
 */
export default function notFound(req, res) {
  return sendError(res, {
    status: 404,
    code: 'NOT_FOUND',
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}
