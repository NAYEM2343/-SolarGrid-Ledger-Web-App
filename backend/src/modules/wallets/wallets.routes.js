import { Router } from 'express';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { ForbiddenError, ValidationError } from '../../shared/errors.js';
import { sendSuccess } from '../../shared/httpResponse.js';
import { optionalEnum, optionalPositiveInt } from '../../shared/validation.js';

export const WALLET_TX_TYPES = Object.freeze([
  'OPENING_CREDIT',
  'TRADE_DEBIT',
  'TRADE_CREDIT',
  'REVERSAL_REFUND',
  'REVERSAL_CLAWBACK',
]);

function parseOptionalOffset(raw) {
  if (raw === undefined || raw === '') return 0;
  const text = String(raw).trim();
  if (!/^(0|[1-9]\d*)$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw new ValidationError([{ field: 'offset', message: 'Must be a non-negative integer.' }]);
  }
  return Number(text);
}

// Mounted at /api/wallets.
export function createWalletsRouter({ operationsRepository, tradeService, identity }) {
  const router = Router();
  const sourceMeta = () => ({
    dataSource: operationsRepository.dataSource,
    isDemoData: operationsRepository.isDemoData,
  });

  router.get(
    '/transactions',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const txType = optionalEnum(req.query, 'txType', WALLET_TX_TYPES, errors);
      const requestedPid = optionalPositiveInt(req.query, 'participantId', errors);
      const limit = optionalPositiveInt(req.query, 'limit', errors, { max: 200 }) ?? 50;
      if (errors.length > 0) throw new ValidationError(errors);
      const offset = parseOptionalOffset(req.query.offset);

      const actor = req.actor;
      let participantId = requestedPid;
      if (actor.role !== 'operator') {
        if (requestedPid !== undefined && Number(requestedPid) !== Number(actor.id)) {
          throw new ForbiddenError('Residents can only view their own wallet transactions.');
        }
        participantId = Number(actor.id);
      }

      const { items, total } = await operationsRepository.listWalletTransactions({
        participantId,
        txType,
        limit,
        offset,
      });

      sendSuccess(res, {
        data: items,
        meta: { total, limit, offset, currency: 'BDT', ...sourceMeta() },
      });
    }),
  );

  // Unified chronological feed combining energy_ledger + wallet_transactions (models live SQL UNION).
  router.get(
    '/activity',
    identity.required,
    asyncHandler(async (req, res) => {
      const errors = [];
      const limit = optionalPositiveInt(req.query, 'limit', errors, { max: 200 }) ?? 50;
      if (errors.length > 0) throw new ValidationError(errors);
      const offset = parseOptionalOffset(req.query.offset);
      const actor = req.actor;

      const [walletRes, ledgerRes] = await Promise.all([
        operationsRepository.listWalletTransactions({
          participantId: actor.role === 'operator' ? undefined : Number(actor.id),
          limit: 1000,
          offset: 0,
        }),
        tradeService.listLedger(actor, { limit: 200, offset: 0 }),
      ]);

      const walletFeed = walletRes.items.map((w) => ({
        activityId: `wallet-${w.id}`,
        source: 'wallet_transactions',
        eventType: w.txType,
        createdAt: w.createdAt,
        participantId: w.participantId,
        participantName: w.participantName,
        amountSc: w.direction === 'debit' ? -Number(w.amountSc) : Number(w.amountSc),
        balanceAfterSc: w.balanceAfterSc,
        quantityKwh: null,
        referenceId: w.ledgerId ? `Ledger #${w.ledgerId}` : `Wallet #${w.id}`,
        summary: w.description,
      }));

      const ledgerFeed = (ledgerRes.entries ?? []).map((e) => ({
        activityId: `ledger-${e.entryId}`,
        source: 'energy_ledger',
        eventType: e.entryType,
        createdAt: e.createdAt,
        participantId: actor.role === 'operator' ? e.buyerId : Number(actor.id),
        participantName: `${e.sellerName} → ${e.buyerName}`,
        amountSc: Number(e.totalCredits),
        balanceAfterSc: null,
        quantityKwh: Number(e.quantityKwh),
        referenceId: `Ledger #${e.entryId}`,
        summary:
          e.entryType === 'REVERSAL'
            ? `Reversal of #${e.reversesLedgerId}: ${e.reason ?? ''}`.trim()
            : `${Number(e.quantityKwh).toFixed(3)} kWh trade (${e.sellerName} → ${e.buyerName})`,
      }));

      const combined = [...walletFeed, ...ledgerFeed].sort((a, b) => {
        if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
        return b.activityId.localeCompare(a.activityId);
      });

      sendSuccess(res, {
        data: combined.slice(offset, offset + limit),
        meta: {
          total: combined.length,
          limit,
          offset,
          currency: 'BDT',
          unionSources: ['energy_ledger', 'wallet_transactions'],
          ...sourceMeta(),
        },
      });
    }),
  );

  return router;
}
