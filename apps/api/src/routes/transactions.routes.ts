import crypto from 'crypto';
import { Router } from 'express';
import { PrismaClient, TransactionSource, TransactionType } from '@prisma/client';
import { z } from 'zod';
import { classifyTransaction } from '../services/categorizerService';
import { parseFinancialSms } from '../services/smsParserService';

const prisma = new PrismaClient();
export const transactionsRouter = Router();

const createTxnSchema = z.object({
  userId: z.string().min(1),
  accountId: z.string().optional().nullable(),
  amount: z.string().regex(/^\d+(\.\d{1,2})?$/),
  currency: z.string().default('INR'),
  type: z.nativeEnum(TransactionType),
  source: z.nativeEnum(TransactionSource).default(TransactionSource.MANUAL),
  merchant: z.string().max(120).optional().nullable(),
  description: z.string().max(300).optional().nullable(),
  referenceNo: z.string().max(80).optional().nullable(),
  categoryName: z.string().optional(),
  occurredAt: z.string().datetime().optional(),
});

const smsIngestSchema = z.object({
  userId: z.string().min(1),
  sender: z.string().min(1).max(60),
  body: z.string().min(5).max(1000),
  receivedAt: z.string().datetime().optional(),
});

transactionsRouter.get('/user/:userId', async (req, res) => {
  const txns = await prisma.transaction.findMany({
    where: { userId: req.params.userId },
    include: { category: true, account: true },
    orderBy: { occurredAt: 'desc' },
    take: 100,
  });
  res.json(txns);
});

transactionsRouter.post('/', async (req, res) => {
  const parsed = createTxnSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const occurredAt = parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : new Date();
  const isUserOverride = Boolean(parsed.data.categoryName);

  const classification = await classifyTransaction({
    merchant: parsed.data.merchant,
    description: parsed.data.description,
    amount: Number(parsed.data.amount),
    type: parsed.data.type,
    isUserOverride,
    existingCategoryName: parsed.data.categoryName ?? null,
  });

  const category = await prisma.transactionCategory.findUnique({
    where: { name: classification.categoryName },
  });

  const fingerprint = crypto
    .createHash('sha256')
    .update(
      `${parsed.data.userId}|${parsed.data.amount}|${parsed.data.type}|${parsed.data.referenceNo ?? ''}|${parsed.data.merchant ?? ''}|${occurredAt.toISOString().slice(0, 16)}`
    )
    .digest('hex');

  const existing = await prisma.transaction.findUnique({ where: { fingerprint } });
  if (existing) {
    return res.status(409).json({ error: 'Duplicate transaction detected', existing });
  }

  const txn = await prisma.transaction.create({
    data: {
      userId: parsed.data.userId,
      accountId: parsed.data.accountId ?? null,
      categoryId: category?.id ?? null,
      amount: parsed.data.amount,
      currency: parsed.data.currency,
      type: parsed.data.type,
      source: parsed.data.source,
      merchant: parsed.data.merchant ?? null,
      description: parsed.data.description ?? null,
      referenceNo: parsed.data.referenceNo ?? null,
      fingerprint,
      confidence: classification.confidence,
      isUserOverride,
      occurredAt,
    },
    include: { category: true },
  });

  res.status(201).json({ transaction: txn, classification });
});

transactionsRouter.post('/sms-ingest', async (req, res) => {
  const parsed = smsIngestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }

  const smsTx = parseFinancialSms(parsed.data.body, parsed.data.sender, parsed.data.receivedAt);
  if (!smsTx) {
    return res.status(422).json({
      ignored: true,
      reason: 'SMS is promotional, an OTP, or lacks valid debit/credit amount details',
    });
  }

  const scopedFingerprint = crypto
    .createHash('sha256')
    .update(`${parsed.data.userId}|${smsTx.fingerprint}`)
    .digest('hex');

  const duplicate = await prisma.transaction.findUnique({
    where: { fingerprint: scopedFingerprint },
  });
  if (duplicate) {
    return res.status(200).json({
      duplicate: true,
      transaction: duplicate,
    });
  }

  const matchedAccount = smsTx.accountMask
    ? await prisma.account.findFirst({
        where: { userId: parsed.data.userId, accountMask: smsTx.accountMask, isActive: true },
      })
    : null;

  const classification = await classifyTransaction({
    merchant: smsTx.merchant,
    description: parsed.data.body,
    amount: Number(smsTx.amount),
    type: smsTx.type,
    isUserOverride: false,
  });

  const category = await prisma.transactionCategory.findUnique({
    where: { name: classification.categoryName },
  });

  const created = await prisma.transaction.create({
    data: {
      userId: parsed.data.userId,
      accountId: matchedAccount?.id ?? null,
      categoryId: category?.id ?? null,
      amount: smsTx.amount,
      currency: smsTx.currency,
      type: smsTx.type,
      source: TransactionSource.SMS,
      merchant: smsTx.merchant,
      description: parsed.data.body,
      referenceNo: smsTx.referenceNo,
      fingerprint: scopedFingerprint,
      confidence: classification.confidence,
      isUserOverride: false,
      occurredAt: smsTx.occurredAt,
    },
    include: { category: true, account: true },
  });

  res.status(201).json({
    duplicate: false,
    transaction: created,
    classification,
  });
});