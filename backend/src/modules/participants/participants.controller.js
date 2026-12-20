import { sendSuccess } from '../../shared/httpResponse.js';
import { ValidationError } from '../../shared/errors.js';
import { parseIdParam } from '../../shared/validation.js';
import { parseParticipantsQuery } from './participants.validation.js';

export function createParticipantsController(service) {
  return {
    async list(req, res) {
      sendSuccess(res, await service.list(parseParticipantsQuery(req.query)));
    },
    async listingCapacity(req, res) {
      const { value, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      sendSuccess(res, await service.getListingCapacity(value));
    },
  };
}
