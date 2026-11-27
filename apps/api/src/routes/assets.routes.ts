import { Router } from 'express';
import { PrismaClient, AssetCategoryType } from '@prisma/client';
import { z } from 'zod';
import { recordValuationSnapshot } from '../services/netWorthEngine';

const prisma = new PrismaClient();
export const assetsRouter = Router();

const createAssetSchema = z.object({
  userId: z.string().min(1),
  name: z.string().min(1).max(120),
  category: z.nativeEnum(AssetCategoryType),
  purchaseValue: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currentValue: z.string().regex(/^\d+(\.\d{1,2})?$/),
  valuationSource: z.string().min(1).default('MANUAL'),
});

const updateAssetSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  category: z.nativeEnum(AssetCategoryType).optional(),
  currentValue: z.string().regex(/^\d+(\.\d{1,2})?$/).optional(),
  valuationSource: z.string().min(1).optional(),
});

assetsRouter.get('/user/:userId', async (req, res) => {
  const assets = await prisma.asset.findMany({
    where: { userId: req.params.userId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });
  res.json(assets);
});

assetsRouter.post('/', async (req, res) => {
  const parsed = createAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const asset = await prisma.asset.create({
    data: {
      ...parsed.data,
      lastValuedAt: new Date(),
    },
  });
  await recordValuationSnapshot(parsed.data.userId, 'ASSET_CHANGE');
  res.status(201).json(asset);
});

assetsRouter.patch('/:id', async (req, res) => {
  const parsed = updateAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const existing = await prisma.asset.findUnique({ where: { id: req.params.id } });
  if (!existing || !existing.isActive) {
    return res.status(404).json({ error: 'Asset not found' });
  }

  const updated = await prisma.asset.update({
    where: { id: req.params.id },
    data: {
      ...parsed.data,
      lastValuedAt: parsed.data.currentValue ? new Date() : existing.lastValuedAt,
    },
  });
  await recordValuationSnapshot(existing.userId, 'ASSET_CHANGE');
  res.json(updated);
});

assetsRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.asset.findUnique({ where: { id: req.params.id } });
  if (!existing) {
    return res.status(404).json({ error: 'Asset not found' });
  }

  const updated = await prisma.asset.update({
    where: { id: req.params.id },
    data: { isActive: false },
  });
  await recordValuationSnapshot(existing.userId, 'ASSET_CHANGE');
  res.json(updated);
});