import { Router } from 'express';
import { ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const parseOptionalNonNegativeInt = (raw, field, { allowZero = false, max = 1_000_000 } = {}) => {
  if (raw === undefined || raw === '') return undefined;
  const text = String(raw).trim();
  const pattern = allowZero ? /^(0|[1-9]\d*)$/ : /^[1-9]\d*$/;
  if (!pattern.test(text) || !Number.isSafeInteger(Number(text)) || Number(text) > max) {
    throw new ValidationError([
      {
        field,
        message: `Must be a whole number between ${allowZero ? 0 : 1} and ${max}.`,
      },
    ]);
  }
  return Number(text);
};

/**
 * Mount: app.use('/api/trades', createTradesRouter({ tradeService, meta }));
 *        app.use('/api/ledger', createLedgerRouter({ tradeService, meta }));
 * All endpoints return the unified { success: true, data, meta } envelope.
 */
export function createTradesRouter({ tradeService, sourceMeta = () => ({}) }) {
  const r = Router();

  r.post(
    '/quote',
    wrap(async (req, res) => {
      const quote = await tradeService.quote(req.actor, req.body);
      sendSuccess(res, { data: quote, meta: { ...sourceMeta() } });
    }),
  );

  const handleExecute = wrap(async (req, res) => {
    const { trade, replayed } = await tradeService.execute(
      req.actor,
      req.body,
      req.get('idempotency-key'),
    );
    res.set('Idempotency-Replayed', String(replayed));
    sendSuccess(
      res,
      {
        data: { trade, replayed },
        meta: { replayed, ...sourceMeta() },
      },
      replayed ? 200 : 201,
    );
  });

  r.post('/', handleExecute);
  r.post('/execute', handleExecute);

  r.get(
    '/',
    wrap(async (req, res) => {
      const result = await tradeService.listTrades(req.actor, {
        role: req.query.role,
        limit: parseOptionalNonNegativeInt(req.query.limit, 'limit', { max: 200 }),
        offset: parseOptionalNonNegativeInt(req.query.offset, 'offset', { allowZero: true }),
      });
      sendSuccess(res, {
        data: result.trades,
        meta: { limit: result.limit, offset: result.offset, ...sourceMeta() },
      });
    }),
  );

  r.get(
    '/:tradeId',
    wrap(async (req, res) => {
      const trade = await tradeService.getTrade(req.actor, req.params.tradeId);
      sendSuccess(res, { data: trade, meta: { ...sourceMeta() } });
    }),
  );

  r.post(
    '/:tradeId/reverse',
    wrap(async (req, res) => {
      const reversal = await tradeService.reverse(req.actor, req.params.tradeId, req.body);
      sendSuccess(res, { data: reversal, meta: { ...sourceMeta() } }, 201);
    }),
  );

  return r;
}

export function createLedgerRouter({ tradeService, sourceMeta = () => ({}) }) {
  const r = Router();

  r.get(
    '/',
    wrap(async (req, res) => {
      const result = await tradeService.listLedger(req.actor, {
        limit: parseOptionalNonNegativeInt(req.query.limit, 'limit', { max: 200 }),
        offset: parseOptionalNonNegativeInt(req.query.offset, 'offset', { allowZero: true }),
      });
      sendSuccess(res, {
        data: { entries: result.entries, summary: result.summary },
        meta: { total: result.total, limit: result.limit, offset: result.offset, ...sourceMeta() },
      });
    }),
  );

  r.post(
    '/:entryId/reverse',
    wrap(async (req, res) => {
      const reversal = await tradeService.reverse(req.actor, req.params.entryId, req.body);
      sendSuccess(res, { data: reversal, meta: { ...sourceMeta() } }, 201);
    }),
  );

  return r;
}
