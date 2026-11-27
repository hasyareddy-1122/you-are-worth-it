import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';
import { recordValuationSnapshot } from '../services/netWorthEngine';
import { MarketDataManager } from '../services/marketProvider';

const prisma = new PrismaClient();

export async function refreshHoldingsForUser(
  userId: string,
  marketManager?: MarketDataManager
): Promise<number> {
  const holdings = await prisma.investmentHolding.findMany({ where: { userId } });
  let updatedCount = 0;

  for (const holding of holdings) {
    try {
      if (marketManager) {
        const quote = await marketManager.fetchWithFallback(holding.symbol, 'EQUITY', {
          symbol: holding.symbol,
          price: holding.currentPrice.toString(),
          currency: 'INR',
          provider: 'STORED_HOLDING',
          fetchedAt: holding.lastSyncedAt?.toISOString() ?? new Date().toISOString(),
        });

        const qty = new Decimal(holding.quantity.toString());
        const nextPrice = new Decimal(quote.price);
        const nextValue = qty.times(nextPrice);

        await prisma.investmentHolding.update({
          where: { id: holding.id },
          data: {
            currentPrice: nextPrice.toFixed(4),
            currentValue: nextValue.toFixed(2),
            isStale: Boolean(quote.isStale),
            lastSyncedAt: quote.isStale ? holding.lastSyncedAt : new Date(),
          },
        });
        updatedCount += 1;
      } else {
        const qty = new Decimal(holding.quantity.toString());
        const price = new Decimal(holding.currentPrice.toString());
        await prisma.investmentHolding.update({
          where: { id: holding.id },
          data: {
            currentValue: qty.times(price).toFixed(2),
          },
        });
        updatedCount += 1;
      }
    } catch {
      await prisma.investmentHolding.update({
        where: { id: holding.id },
        data: { isStale: true },
      });
    }
  }

  return updatedCount;
}

export async function runScheduledSnapshotCycle(marketManager?: MarketDataManager) {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });

  for (const user of users) {
    try {
      await refreshHoldingsForUser(user.id, marketManager);
      await recordValuationSnapshot(user.id, 'SCHEDULED_WORKER');
    } catch (err) {
      console.error(`Snapshot worker failed for user ${user.email}:`, err);
    }
  }
}

export function startBackgroundScheduler(intervalMs = 6 * 60 * 60 * 1000) {
  console.log(`Background snapshot worker scheduled every ${intervalMs} ms`);
  const timer = setInterval(() => {
    void runScheduledSnapshotCycle();
  }, intervalMs);
  timer.unref();
  return timer;
}