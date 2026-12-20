import { Router } from 'express';
import { ReportingError } from './reporting.errors.js';
import { parseReportQuery } from './reporting.query.js';

/** Maps req.user or the project's demo identity (req.actor), with non-production header fallback. */
export function defaultViewerResolver(req) {
  if (req.user) {
    const role = ['operator', 'admin'].includes(req.user.role) ? 'operator' : 'participant';
    return { role, participantId: req.user.participantId ?? req.user.id ?? null };
  }
  if (req.actor) {
    const role = ['operator', 'admin'].includes(req.actor.role) ? 'operator' : 'participant';
    return { role, participantId: req.actor.id ?? null };
  }
  if (process.env.NODE_ENV === 'production') return { role: 'participant', participantId: null };
  return {
    role: req.get('x-demo-viewer-role') === 'participant' ? 'participant' : 'operator',
    participantId: req.get('x-demo-participant-id') ?? null,
  };
}

function reportingErrorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof ReportingError) {
    return res
      .status(err.status)
      .json({ success: false, error: { code: err.code, message: err.message, details: err.details } });
  }
  console.error('[analytics] unexpected error:', err?.message);
  return res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: 'Analytics could not be generated.', details: [] },
  });
}

export function createReportingRouter({ service, viewerResolver = defaultViewerResolver, now = () => new Date() }) {
  const router = Router();

  const handle = (run) => async (req, res, next) => {
    try {
      const q = parseReportQuery(req.query, { now: now() });
      const result = await run(q, req);
      res.set('Cache-Control', 'private, no-store');
      res.json({ success: true, data: result.data, meta: result.meta });
    } catch (err) {
      next(err);
    }
  };

  router.get('/energy', handle((q) => service.getEnergy(q)));
  router.get('/trades', handle((q) => service.getTrades(q)));
  router.get('/activity', handle((q) => service.getActivity(q)));
  router.get('/zones', handle((q) => service.getZoneComparison(q)));
  router.get('/participants', handle((q, req) => service.getParticipantSummary(q, viewerResolver(req))));

  router.use(reportingErrorHandler);
  return router;
}
