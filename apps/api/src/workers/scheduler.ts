import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';
import { recordValuationSnapshot } from '../services/netWorthEngine';
import { MarketDataManager } from '../services/marketProvider';
import { createLiveMarketManager } from '../services/liveMarketProviders';

const prisma = new PrismaClient();
const DEFAULT_REAL_ESTATE_APR = Number(process.env.REAL_ESTATE_ANNUAL_RATE ?? '0.07');

function mapAssetClass(instrumentType: string): 'EQUITY' | 'MF_NAV' | 'GOLD' {
  if (instrumentType === 'MUTUAL_FUND') return 'MF_NAV';
  if (instrumentType === 'GOLD') return 'GOLD';
  return 'EQUITY';
}

export async function refreshHoldingsForUser(
  userId: string,
  marketManager: MarketDataManager = createLiveMarketManager()
): Promise<number> {
  const holdings = await prisma.investmentHolding.findMany({ where: { userId } });
  let updatedCount = 0;

  for (const holding of holdings) {
    try {
      const assetClass = mapAssetClass(holding.instrumentType);
      const quote = await marketManager.fetchWithFallback(holding.symbol, assetClass, {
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
    } catch {
      await prisma.investmentHolding.update({
        where: { id: holding.id },
        data: { isStale: true },
      });
    }
  }

  return updatedCount;
}

export async function refreshNonMarketAssetsForUser(
  userId: string,
  marketManager: MarketDataManager = createLiveMarketManager()
): Promise<number> {
  const assets = await prisma.asset.findMany({ where: { userId, isActive: true } });
  let updatedCount = 0;
  const now = new Date();

  for (const asset of assets) {
    if (asset.category === 'GOLD') {
      try {
        const quote = await marketManager.fetchWithFallback('XAU/INR', 'GOLD');
        const ratePerGram = new Decimal(quote.price);
        const prevRateRaw = new Decimal(asset.purchaseValue.toString());
        const currentVal = new Decimal(asset.currentValue.toString());

        // If purchaseValue represents stored grams (< 100000), multiply grams by live INR/gram rate;
        // otherwise scale proportionally from purchaseValue baseline.
        const nextValue =
          prevRateRaw.gt(0) && prevRateRaw.lte(100000) && asset.valuationSource.toUpperCase().includes('GRAM')
            ? prevRateRaw.times(ratePerGram)
            : currentVal;

        await prisma.asset.update({
          where: { id: asset.id },
          data: {
            currentValue: nextValue.toFixed(2),
            valuationSource: quote.isStale ? `${quote.provider}_STALE` : quote.provider,
            isStale: Boolean(quote.isStale),
            lastValuedAt: now,
          },
        });
        updatedCount += 1;
      } catch {
        await prisma.asset.update({
          where: { id: asset.id },
          data: { isStale: true },
        });
      }
    } else if (asset.category === 'REAL_ESTATE' && DEFAULT_REAL_ESTATE_APR > 0) {
      const elapsedMs = Math.max(0, now.getTime() - new Date(asset.lastValuedAt).getTime());
      const elapsedYears = elapsedMs / (365.25 * 24 * 60 * 60 * 1000);
      if (elapsedYears > 0) {
        const factor = Math.pow(1 + DEFAULT_REAL_ESTATE_APR, elapsedYears);
        const nextValue = new Decimal(asset.currentValue.toString()).times(factor);
        await prisma.asset.update({
          where: { id: asset.id },
          data: {
            currentValue: nextValue.toFixed(2),
            valuationSource: `APPRECIATION_${(DEFAULT_REAL_ESTATE_APR * 100).toFixed(1)}PCT`,
            isStale: false,
            lastValuedAt: now,
          },
        });
        updatedCount += 1;
      }
    }
  }

  return updatedCount;
}

export async function runScheduledSnapshotCycle(
  marketManager: MarketDataManager = createLiveMarketManager()
) {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });

  for (const user of users) {
    try {
      await refreshHoldingsForUser(user.id, marketManager);
      await refreshNonMarketAssetsForUser(user.id, marketManager);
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