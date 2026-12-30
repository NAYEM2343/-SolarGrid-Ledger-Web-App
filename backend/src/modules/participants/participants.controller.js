import { sendSuccess } from '../../shared/httpResponse.js';
import { ValidationError } from '../../shared/errors.js';
import { parseIdParam } from '../../shared/validation.js';
import { parseCreateParticipantBody, parseParticipantsQuery } from './participants.validation.js';

export function createParticipantsController(service) {
  return {
    async list(req, res) {
      sendSuccess(res, await service.list(parseParticipantsQuery(req.query), req.actor ?? null));
    },
    async create(req, res) {
      const payload = parseCreateParticipantBody(req.body);
      sendSuccess(res, await service.createParticipant(payload), 201);
    },
    async listingCapacity(req, res) {
      const { value, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      sendSuccess(res, await service.getListingCapacity(value, req.actor ?? null));
    },
    async updateStatus(req, res) {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const raw = req.body.isActive;
      let isActive;
      if (typeof raw === 'boolean') isActive = raw;
      else if (raw === 0 || raw === 1) isActive = Boolean(raw);
      else {
        throw new ValidationError([{ field: 'isActive', message: 'Must be a boolean (true/false) or 0/1.' }]);
      }
      sendSuccess(res, await service.updateParticipantStatus(id, isActive, req.actor));
    },
  };
}
