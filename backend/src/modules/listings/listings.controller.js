import { ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { parseIdParam } from '../../shared/validation.js';
import {
  parseCreateListingBody,
  parseListingsQuery,
  parseUpdateListingBody,
} from './listings.validation.js';

function idFrom(req) {
  const { value, error } = parseIdParam(req.params.id);
  if (error) throw new ValidationError([error]);
  return value;
}

export function createListingsController({ service, clock }) {
  return {
    async list(req, res) {
      sendSuccess(res, await service.list(parseListingsQuery(req.query), req.actor));
    },
    async get(req, res) {
      sendSuccess(res, await service.get(idFrom(req), req.actor));
    },
    async create(req, res) {
      const input = parseCreateListingBody(req.body, clock());
      sendSuccess(res, await service.create(req.actor, input), 201);
    },
    async update(req, res) {
      const id = idFrom(req);
      const patch = parseUpdateListingBody(req.body, clock());
      sendSuccess(res, await service.update(id, req.actor, patch));
    },
    async cancel(req, res) {
      sendSuccess(res, await service.cancel(idFrom(req), req.actor));
    },
  };
}
