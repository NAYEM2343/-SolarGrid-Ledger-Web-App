import { ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { parseCreateReadingBody, parseReadingsQuery } from './readings.validation.js';

export function createReadingsController({ service, clock }) {
  return {
    async list(req, res) {
      const filters = parseReadingsQuery(req.query);
      sendSuccess(res, await service.listReadings(filters));
    },

    async create(req, res) {
      const input = parseCreateReadingBody(req.body, clock(), req.actor ?? null);
      sendSuccess(res, await service.createReading(input, req.actor ?? null), 201);
    },

    async verify(req, res) {
      const rawId = String(req.params.id ?? '').trim();
      if (!/^[1-9]\d*$/.test(rawId)) {
        throw new ValidationError([{ field: 'id', message: 'Reading id must be a positive integer.' }]);
      }
      sendSuccess(res, await service.verifyReading(Number(rawId), req.actor, clock()));
    },

    async remove(req, res) {
      const rawId = String(req.params.id ?? '').trim();
      if (!/^[1-9]\d*$/.test(rawId)) {
        throw new ValidationError([{ field: 'id', message: 'Reading id must be a positive integer.' }]);
      }
      sendSuccess(res, await service.deleteReading(Number(rawId), req.actor));
    },
  };
}
