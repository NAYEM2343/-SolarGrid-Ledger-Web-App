import { Router } from 'express';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const int = (v) => (v === undefined ? undefined : /^\d+$/.test(String(v)) ? Number(v) : NaN);

/**
 * Mount: app.use('/api/trades', createTradesRouter({ tradeService }));
 *        app.use('/api/ledger', createLedgerRouter({ tradeService }));
 * Requires the repo's demo identity middleware to have run first (sets req.actor).
 * Only listingId + quantityKwh are read from the body; the buyer is always req.actor.
 */
export function createTradesRouter({ tradeService }) {
  const r = Router();
  r.post('/quote', wrap(async (req, res) => res.json({ quote: await tradeService.quote(req.actor, req.body) })));
  const handleExecute = wrap(async (req, res) => {
    const { trade, replayed } = await tradeService.execute(req.actor, req.body, req.get('idempotency-key'));
    res.set('Idempotency-Replayed', String(replayed)).status(replayed ? 200 : 201).json({ trade, replayed });
  });
  r.post('/', handleExecute);
  r.post('/execute', handleExecute);
  r.get('/', wrap(async (req, res) =>
    res.json(await tradeService.listTrades(req.actor, { role: req.query.role, limit: int(req.query.limit), offset: int(req.query.offset) }))));
  r.get('/:tradeId', wrap(async (req, res) => res.json({ trade: await tradeService.getTrade(req.actor, req.params.tradeId) })));
  return r;
}

export function createLedgerRouter({ tradeService }) {
  const r = Router();
  r.get('/', wrap(async (req, res) =>
    res.json(await tradeService.listLedger(req.actor, { limit: int(req.query.limit), offset: int(req.query.offset) }))));
  return r;
}
