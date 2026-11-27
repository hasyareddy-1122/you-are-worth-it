import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { calculateUserNetWorth, recordValuationSnapshot } from './services/netWorthEngine';
import { authRouter } from './routes/auth.routes';
import { assetsRouter } from './routes/assets.routes';
import { liabilitiesRouter } from './routes/liabilities.routes';
import { transactionsRouter } from './routes/transactions.routes';
import { investmentsRouter } from './routes/investments.routes';
import { insightsRouter } from './routes/insights.routes';
import { startBackgroundScheduler } from './workers/scheduler';

dotenv.config({ path: '.env' });

const app = express();
const prisma = new PrismaClient();
const port = Number(process.env.PORT || 4000);

app.use(cors());
app.use(express.json());

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(500).json({ status: 'error', database: 'disconnected', detail: String(err) });
  }
});

app.get('/api/net-worth/:userId', async (req, res) => {
  try {
    const summary = await calculateUserNetWorth(req.params.userId);
    const history = await prisma.valuationHistory.findMany({
      where: { userId: req.params.userId },
      orderBy: { capturedAt: 'asc' },
      take: 60,
    });
    res.json({ ...summary, history });
  } catch (err) {
    res.status(404).json({ error: String(err) });
  }
});

app.post('/api/net-worth/:userId/snapshot', async (req, res) => {
  try {
    const snapshot = await recordValuationSnapshot(req.params.userId, 'MANUAL_REFRESH');
    res.status(201).json(snapshot);
  } catch (err) {
    res.status(400).json({ error: String(err) });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/assets', assetsRouter);
app.use('/api/liabilities', liabilitiesRouter);
app.use('/api/transactions', transactionsRouter);
app.use('/api/investments', investmentsRouter);
app.use('/api/insights', insightsRouter);

app.listen(port, () => {
  console.log(`You Are Worth It API running on http://localhost:${port}`);
  startBackgroundScheduler();
});