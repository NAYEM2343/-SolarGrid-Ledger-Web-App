import { Router } from 'express';
import { DEFAULT_INTERCONNECTIONS } from '../../config/bdAssumptions.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import { summarizeZoneMicrogrid } from '../../microgrid/microgridEngine.js';
import { NotFoundError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { parseIdParam } from '../../shared/validation.js';

// Mounted at /api/zones.
//   GET   /                    list microgrid zones
//   GET   /interconnections    explicit microgrid interconnection descriptors (all disabled by default)
//   GET   /summary             zone-level energy summary and totals
//   GET   /:id/energy-balance  simulated local interval energy balance for one microgrid
//   PATCH /:id/status          operator-only update of microgrid_zones.grid_status
export function createZonesRouter(
  controller,
  identity = null,
  { energyRepository = null, operationsRepository = null, interconnections = DEFAULT_INTERCONNECTIONS } = {},
) {
  const router = Router();
  router.get('/', asyncHandler(controller.list));
  router.get('/interconnections', (_req, res) => {
    sendSuccess(res, {
      data: interconnections,
      meta: {
        count: interconnections.length,
        activeCount: interconnections.filter((ic) => ic.enabled).length,
        note: 'All demonstration microgrids are electrically isolated unless an interconnection is explicitly enabled.',
      },
    });
  });
  router.get('/summary', asyncHandler(controller.summary));

  if (energyRepository) {
    router.get(
      '/:id/energy-balance',
      asyncHandler(async (req, res) => {
        const { value: id, error } = parseIdParam(req.params.id);
        if (error) throw new ValidationError([error]);
        const zone = await energyRepository.getZoneById(id);
        if (!zone) throw new NotFoundError(`Zone ${id} was not found.`);

        const [meters, readingsRes] = await Promise.all([
          operationsRepository ? operationsRepository.listMeters({ zoneId: id }) : Promise.resolve([]),
          energyRepository.findReadings({ zoneId: id, status: 'verified', page: 1, limit: 1000 }),
        ]);

        const rawHours = Number(req.query.intervalHours ?? 24);
        const intervalHours = Number.isFinite(rawHours) && rawHours > 0 ? Math.min(720, rawHours) : 24;

        const summary = summarizeZoneMicrogrid({
          zone,
          meters,
          readings: readingsRes.items ?? [],
          intervalHours,
        });

        sendSuccess(res, {
          data: summary,
          meta: {
            unit: 'kWh',
            powerUnit: 'kW',
            dataSource: energyRepository.dataSource,
            isDemoData: energyRepository.isDemoData,
          },
        });
      }),
    );
  }

  if (identity?.required) {
    router.patch('/:id/status', identity.required, requireRole('operator'), asyncHandler(controller.updateStatus));
  } else {
    router.patch('/:id/status', asyncHandler(controller.updateStatus));
  }
  return router;
}
