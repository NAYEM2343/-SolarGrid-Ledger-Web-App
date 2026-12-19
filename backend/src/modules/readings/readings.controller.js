import { sendSuccess } from '../../shared/httpResponse.js';
import { parseCreateReadingBody, parseReadingsQuery } from './readings.validation.js';

export function createReadingsController({ service, clock }) {
  return {
    async list(req, res) {
      const filters = parseReadingsQuery(req.query);
      sendSuccess(res, await service.listReadings(filters));
    },

    async create(req, res) {
      const input = parseCreateReadingBody(req.body, clock());
      sendSuccess(res, await service.createReading(input), 201);
    },
  };
}
