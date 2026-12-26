import { GRID_STATUSES } from '../../shared/constants.js';
import { ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { parseIdParam } from '../../shared/validation.js';
import { parseZoneSummaryQuery } from './zones.validation.js';

export function createZonesController(service) {
  return {
    async list(req, res) {
      sendSuccess(res, await service.listZones());
    },

    async summary(req, res) {
      const filters = parseZoneSummaryQuery(req.query);
      sendSuccess(res, await service.getSummary(filters));
    },

    async updateStatus(req, res) {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const gridStatus = req.body.gridStatus;
      if (typeof gridStatus !== 'string' || !GRID_STATUSES.includes(gridStatus)) {
        throw new ValidationError([
          { field: 'gridStatus', message: `Must be one of: ${GRID_STATUSES.join(', ')}.` },
        ]);
      }
      sendSuccess(res, await service.updateZoneStatus(id, gridStatus, req.actor ?? null));
    },
  };
}
