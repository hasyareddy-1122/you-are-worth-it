import { Router } from 'express';
import { PrismaClient, LiabilityType } from '@prisma/client';
import { z } from 'zod';
import { recordValuationSnapshot } from '../services/netWorthEngine';

const prisma = new PrismaClient();
export const liabilitiesRouter = Router();

const createLiabilitySchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1).max(120),
  type: z.nativeEnum(LiabilityType),
  lender: z.string().min(1).max(120),
  originalPrincipal: z.string().regex(/^\d+(\.\d{1,2})?$/),
  outstandingBalance: z.string().regex(/^\d+(\.\d{1,2})?$/),
  interestRateAnnual: z.string().regex(/^\d+(\.\d{1,3})?$/),
  emiAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
});

liabilitiesRouter.get('/user/:userId', async (req, res) => {
  const liabilities = await prisma.liability.findMany({
    where: { userId: req.params.userId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });
  res.json(liabilities);
});

liabilitiesRouter.post('/', async (req, res) => {
  const parsed = createLiabilitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const liability = await prisma.liability.create({
    data: parsed.data,
  });
  await recordValuationSnapshot(parsed.data.userId, 'LIABILITY_CHANGE');
  res.status(201).json(liability);
});