import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';
import { z } from 'zod';
import { recordValuationSnapshot } from '../services/netWorthEngine';
import { refreshHoldingsForUser, refreshNonMarketAssetsForUser } from '../workers/scheduler';

const prisma = new PrismaClient();
export const investmentsRouter = Router();

const upsertHoldingSchema = z.object({
  userId: z.string().min(1),
  symbol: z.string().min(1).max(30).transform((s) => s.trim().toUpperCase()),
  name: z.string().min(1).max(120),
  instrumentType: z.enum(['STOCK', 'MUTUAL_FUND', 'ETF', 'GOLD', 'OTHER']).default('STOCK'),
  quantity: z.string().regex(/^\d+(\.\d{1,6})?$/),
  avgBuyPrice: z.string().regex(/^\d+(\.\d{1,4})?$/),
  currentPrice: z.string().regex(/^\d+(\.\d{1,4})?$/),
});

investmentsRouter.get('/user/:userId', async (req, res) => {
  const holdings = await prisma.investmentHolding.findMany({
    where: { userId: req.params.userId },
    orderBy: { currentValue: 'desc' },
  });
  res.json(holdings);
});

investmentsRouter.post('/', async (req, res) => {
  const parsed = upsertHoldingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const qty = new Decimal(parsed.data.quantity);
  const currentPrice = new Decimal(parsed.data.currentPrice);
  const currentValue = qty.times(currentPrice).toFixed(2);

  const holding = await prisma.investmentHolding.upsert({
    where: {
      userId_symbol_instrumentType: {
        userId: parsed.data.userId,
        symbol: parsed.data.symbol,
        instrumentType: parsed.data.instrumentType,
      },
    },
    update: {
      name: parsed.data.name,
      quantity: parsed.data.quantity,
      avgBuyPrice: parsed.data.avgBuyPrice,
      currentPrice: parsed.data.currentPrice,
      currentValue,
      isStale: false,
      lastSyncedAt: new Date(),
    },
    create: {
      userId: parsed.data.userId,
      symbol: parsed.data.symbol,
      name: parsed.data.name,
      instrumentType: parsed.data.instrumentType,
      quantity: parsed.data.quantity,
      avgBuyPrice: parsed.data.avgBuyPrice,
      currentPrice: parsed.data.currentPrice,
      currentValue,
      isStale: false,
      lastSyncedAt: new Date(),
    },
  });

  await recordValuationSnapshot(parsed.data.userId, 'INVESTMENT_UPDATE');
  res.status(201).json(holding);
});

investmentsRouter.post('/user/:userId/refresh', async (req, res) => {
  const updatedCount = await refreshHoldingsForUser(req.params.userId);
  const updatedAssetsCount = await refreshNonMarketAssetsForUser(req.params.userId);
  const snapshot = await recordValuationSnapshot(req.params.userId, 'HOLDINGS_REFRESH');
  res.json({ updatedCount, updatedAssetsCount, snapshot });
});