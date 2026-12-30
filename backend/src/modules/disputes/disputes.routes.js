import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { requireRole } from '../../middleware/requireRole.js';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { optionalEnum, optionalPositiveInt, parseIdParam } from '../../shared/validation.js';

export const DISPUTE_STATUSES = Object.freeze([
  'open',
  'under_review',
  'resolved_reversed',
  'dismissed',
]);

// Mounted at /api/disputes.
export function createDisputesRouter({
  operationsRepository,
  energyRepository,
  tradeStore = null,
  tradeService,
  identity,
  clock = () => new Date(),
}) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: operationsRepository.dataSource,
    isDemoData: operationsRepository.isDemoData,
  });

  async function enrichDisputes(rawList) {
    const [zones, participants] = await Promise.all([
      energyRepository.listZones(),
      energyRepository.listParticipants(),
    ]);
    const zoneById = new Map(zones.map((z) => [z.id, z]));
    const pById = new Map(participants.map((p) => [p.id, p]));
    const ledgerById = new Map();
    if (tradeStore) {
      tradeStore.read((tx) => {
        for (const e of tx.ledger.all()) {
          ledgerById.set(String(e.id), e);
        }
      });
    }

    return rawList.map((d) => {
      const ledger = ledgerById.get(String(d.ledgerId));
      const zoneId = ledger?.zoneId ?? pById.get(ledger?.sellerId)?.zoneId ?? null;
      return {
        ...d,
        raisedByName: pById.get(d.raisedBy)?.name ?? `#${d.raisedBy}`,
        resolvedByName: d.resolvedBy ? (pById.get(d.resolvedBy)?.name ?? `#${d.resolvedBy}`) : null,
        buyerId: ledger?.buyerId ?? null,
        buyerName: ledger?.buyerName ?? null,
        sellerId: ledger?.sellerId ?? null,
        sellerName: ledger?.sellerName ?? null,
        zoneId,
        zoneName: zoneId ? (zoneById.get(zoneId)?.name ?? `Zone #${zoneId}`) : null,
        quantityKwh: ledger?.quantityKwh ?? null,
        totalCredits: ledger?.totalCredits ?? null,
      };
    });
  }

  router.get(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const status = optionalEnum(req.query, 'status', DISPUTE_STATUSES, errors);
      const zoneId = optionalPositiveInt(req.query, 'zoneId', errors);
      if (errors.length > 0) throw new ValidationError(errors);

      const raw = await operationsRepository.listDisputes({ status });
      let items = await enrichDisputes(raw);

      if (zoneId !== undefined) {
        items = items.filter((d) => Number(d.zoneId) === Number(zoneId));
      }
      if (req.actor.role !== 'operator') {
        const aid = Number(req.actor.id);
        items = items.filter(
          (d) => Number(d.raisedBy) === aid || Number(d.buyerId) === aid || Number(d.sellerId) === aid,
        );
      }

      sendSuccess(res, { data: items, meta: { count: items.length, ...sourceMeta() } });
    }),
  );

  router.post(
    '/',
    identity.required,
    asyncHandler(async (req, res) => {
      if (req.actor.role === 'operator') {
        throw new ForbiddenError('Operators review disputes; only a trade buyer or seller can raise one.');
      }
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const ledgerId = req.body.ledgerId != null ? String(req.body.ledgerId).trim() : '';
      const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
      const errors = [];
      if (!ledgerId) errors.push({ field: 'ledgerId', message: 'Required.' });
      if (!reason || reason.length > 255) {
        errors.push({ field: 'reason', message: 'Required non-empty reason (up to 255 characters).' });
      }
      if (errors.length > 0) throw new ValidationError(errors);

      if (!tradeStore) {
        throw new AppError(501, 'NOT_IMPLEMENTED', 'Dispute creation requires trade ledger storage.');
      }
      const entryCheck = tradeStore.read((tx) => {
        const entry = tx.ledger.getEntryById(ledgerId) ?? tx.ledger.getById(ledgerId);
        if (!entry) return { entry: null, hasReversal: false };
        return { entry, hasReversal: tx.ledger.hasReversal(entry.id) };
      });
      if (!entryCheck.entry) {
        throw new NotFoundError(`Ledger entry ${ledgerId} was not found.`);
      }
      if (entryCheck.entry.entryType !== 'P2P_TRADE') {
        throw new AppError(409, 'ENTRY_NOT_DISPUTABLE', 'Only P2P_TRADE entries can be disputed.');
      }
      const aid = Number(req.actor.id);
      if (Number(entryCheck.entry.buyerId) !== aid && Number(entryCheck.entry.sellerId) !== aid) {
        throw new ForbiddenError('Only the buyer or seller of this trade can raise a dispute.');
      }
      if (entryCheck.hasReversal) {
        throw new AppError(409, 'TRADE_ALREADY_REVERSED', 'This trade has already been reversed.');
      }
      if (await operationsRepository.hasOpenDisputeForLedger(entryCheck.entry.id)) {
        throw new AppError(409, 'DISPUTE_ALREADY_OPEN', 'An open dispute already exists for this trade.');
      }

      const created = await operationsRepository.createDispute({
        ledgerId: entryCheck.entry.id,
        raisedBy: aid,
        reason,
        createdAt: clock().toISOString(),
      });
      const [enriched] = await enrichDisputes([created]);
      sendSuccess(res, { data: enriched, meta: sourceMeta() }, 201);
    }),
  );

  // Demonstrates real DELETE (user withdrawing an open dispute) vs immutable append-only ledger.
  router.delete(
    '/:id',
    identity.required,
    asyncHandler(async (req, res) => {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);

      const existing = await operationsRepository.getDisputeById(id);
      if (!existing) throw new NotFoundError(`Dispute ${id} was not found.`);
      if (Number(existing.raisedBy) !== Number(req.actor.id)) {
        throw new ForbiddenError('Only the resident who raised this dispute can withdraw it.');
      }
      if (existing.status !== 'open') {
        throw new AppError(409, 'DISPUTE_NOT_OPEN', 'Only open disputes can be withdrawn.');
      }

      const deleted = await operationsRepository.deleteOpenDispute(id);
      if (!deleted) {
        throw new AppError(409, 'DISPUTE_NOT_OPEN', 'Only open disputes can be withdrawn.');
      }
      sendSuccess(res, { data: { id, deleted: true }, meta: sourceMeta() });
    }),
  );

  router.patch(
    '/:id/resolve',
    identity.required,
    requireRole('operator'),
    asyncHandler(async (req, res) => {
      const { value: id, error } = parseIdParam(req.params.id);
      if (error) throw new ValidationError([error]);
      if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
        throw new ValidationError([{ field: 'body', message: 'Request body must be a JSON object.' }]);
      }
      const action = req.body.action;
      const resolutionNote = typeof req.body.resolutionNote === 'string' ? req.body.resolutionNote.trim() : '';
      const errors = [];
      if (action !== 'dismiss' && action !== 'reverse') {
        errors.push({ field: 'action', message: 'Must be "dismiss" or "reverse".' });
      }
      if (!resolutionNote || resolutionNote.length > 255) {
        errors.push({ field: 'resolutionNote', message: 'Required non-empty note (up to 255 characters).' });
      }
      if (errors.length > 0) throw new ValidationError(errors);

      const existing = await operationsRepository.getDisputeById(id);
      if (!existing) throw new NotFoundError(`Dispute ${id} was not found.`);
      if (existing.status !== 'open' && existing.status !== 'under_review') {
        throw new AppError(409, 'DISPUTE_ALREADY_RESOLVED', 'This dispute has already been resolved.');
      }

      let reversalLedgerId = null;
      let nextStatus = 'dismissed';

      if (action === 'reverse') {
        // The operator may already have reversed this trade from the Audit Ledger.
        // Link that entry instead of failing and leaving only "dismiss" available.
        const prior = tradeStore?.read((tx) =>
          tx.ledger
            .all()
            .find((e) => e.entryType === 'REVERSAL' && String(e.reversesLedgerId) === String(existing.ledgerId)),
        );
        if (prior) {
          reversalLedgerId = prior.id;
        } else {
          const reversal = await tradeService.reverse(req.actor, existing.ledgerId, {
            reason: resolutionNote,
          });
          reversalLedgerId = reversal.entryId;
        }
        nextStatus = 'resolved_reversed';
      }

      // Guard against concurrent double-resolution overwriting an earlier operator's note.
      const latest = await operationsRepository.getDisputeById(id);
      if (!latest || (latest.status !== 'open' && latest.status !== 'under_review')) {
        throw new AppError(409, 'DISPUTE_ALREADY_RESOLVED', 'This dispute has already been resolved.');
      }

      const updated = await operationsRepository.updateDispute(id, {
        status: nextStatus,
        resolvedBy: req.actor.id,
        resolutionNote,
        reversalLedgerId,
        resolvedAt: clock().toISOString(),
      });
      const [enriched] = await enrichDisputes([updated]);
      sendSuccess(res, { data: enriched, meta: sourceMeta() });
    }),
  );

  return router;
}
