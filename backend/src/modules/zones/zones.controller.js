import { sendSuccess } from '../../shared/httpResponse.js';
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
  };
}
