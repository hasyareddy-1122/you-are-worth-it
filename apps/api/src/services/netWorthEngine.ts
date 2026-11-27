import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';

const prisma = new PrismaClient();

export interface NetWorthSummary {
  userId: string;
  currency: string;
  totalAssets: string;
  totalLiabilities: string;
  netWorth: string;
  calculatedAt: string;
}

export async function calculateUserNetWorth(userId: string): Promise<NetWorthSummary> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new Error(`User not found: ${userId}`);
  }

  const [assets, holdings, liabilities] = await Promise.all([
    prisma.asset.findMany({ where: { userId, isActive: true } }),
    prisma.investmentHolding.findMany({ where: { userId } }),
    prisma.liability.findMany({ where: { userId, isActive: true } }),
  ]);

  let totalAssets = new Decimal(0);
  for (const asset of assets) {
    totalAssets = totalAssets.plus(new Decimal(asset.currentValue.toString()));
  }
  for (const holding of holdings) {
    totalAssets = totalAssets.plus(new Decimal(holding.currentValue.toString()));
  }

  let totalLiabilities = new Decimal(0);
  for (const liability of liabilities) {
    totalLiabilities = totalLiabilities.plus(new Decimal(liability.outstandingBalance.toString()));
  }

  const netWorth = totalAssets.minus(totalLiabilities);

  return {
    userId,
    currency: user.baseCurrency,
    totalAssets: totalAssets.toFixed(2),
    totalLiabilities: totalLiabilities.toFixed(2),
    netWorth: netWorth.toFixed(2),
    calculatedAt: new Date().toISOString(),
  };
}

export async function recordValuationSnapshot(userId: string, snapshotReason = 'MANUAL_REFRESH') {
  const summary = await calculateUserNetWorth(userId);
  return prisma.valuationHistory.create({
    data: {
      userId,
      totalAssets: summary.totalAssets,
      totalLiabilities: summary.totalLiabilities,
      netWorth: summary.netWorth,
      currency: summary.currency,
      snapshotReason,
    },
  });
}