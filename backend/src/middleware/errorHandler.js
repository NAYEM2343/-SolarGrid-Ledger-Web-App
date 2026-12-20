import { TradeError } from '../modules/trades/trade.errors.js';
import { AppError } from '../shared/errors.js';
import { errorBody } from '../shared/httpResponse.js';

export function notFoundHandler(req, res) {
  res
    .status(404)
    .json(errorBody('NOT_FOUND', `No route matches ${req.method} ${req.path}.`));
}

export function createErrorHandler({ logger = console } = {}) {
  // Express identifies error middleware by its four-argument signature.
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof AppError || err instanceof TradeError) {
      return res.status(err.status).json(errorBody(err.code, err.message, err.details));
    }
    if (err?.type === 'entity.parse.failed') {
      return res
        .status(400)
        .json(errorBody('MALFORMED_JSON', 'The request body is not valid JSON.'));
    }
    if (err?.type === 'entity.too.large') {
      return res
        .status(413)
        .json(errorBody('PAYLOAD_TOO_LARGE', 'The request body is too large.'));
    }

    logger.error(err);
    return res
      .status(500)
      .json(errorBody('INTERNAL_ERROR', 'Something went wrong on the server.'));
  };
}
