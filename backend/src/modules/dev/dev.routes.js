import { Router } from 'express';
import { resetAllMockData } from '../../repositories/mock/index.js';
import { sendSuccess } from '../../shared/apiResponse.js';

/**
 * Development/test convenience only. This router is mounted in app.js ONLY
 * when config.isProduction is false (see app.js) — there is no separate
 * runtime check here because the mount decision is the single source of
 * truth; keeping one place that decides avoids the two ever disagreeing.
 */
const router = Router();

// POST /api/dev/reset-mock-data
router.post('/dev/reset-mock-data', (req, res) => {
  resetAllMockData();
  return sendSuccess(res, {
    data: { reset: true },
    meta: { note: 'All in-memory mock repositories restored to seed data. This has no effect once MySQL is connected.' },
  });
});

export default router;
