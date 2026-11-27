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

const updateLiabilitySchema = z.object({
  name: z.string().min(1).max(120).optional(),
  lender: z.string().min(1).max(120).optional(),
  outstandingBalance: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  interestRateAnnual: z.string().regex(/^\d+(\.\d{1,3})?$/).optional(),
  emiAmount: z.string().regex(/^\d+(\.\d{1,2})?$/).optional().nullable(),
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

liabilitiesRouter.patch('/:id', async (req, res) => {
  const parsed = updateLiabilitySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const existing = await prisma.liability.findUnique({ where: { id: req.params.id } });
  if (!existing || !existing.isActive) {
    return res.status(404).json({ error: 'Liability not found' });
  }

  const updated = await prisma.liability.update({
    where: { id: req.params.id },
    data: parsed.data,
  });
  await recordValuationSnapshot(existing.userId, 'LIABILITY_CHANGE');
  res.json(updated);
});

liabilitiesRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.liability.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    return res.status(404).json({ error: 'Liability not found' });
  }

  const updated = await prisma.liability.update({
    where: { id: req.params.id },
    data: { isActive: false },
  });
  await recordValuationSnapshot(existing.userId, 'LIABILITY_CHANGE');
  res.json(updated);
});