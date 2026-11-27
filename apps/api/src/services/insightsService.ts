import { PrismaClient } from '@prisma/client';
import Decimal from 'decimal.js';
import { calculateUserNetWorth } from './netWorthEngine';

const prisma = new PrismaClient();

export interface FinancialInsight {
  id: string;
  severity: 'INFO' | 'POSITIVE' | 'WARNING';
  title: string;
  detail: string;
  metricValue?: string;
}

export async function generateUserInsights(userId: string): Promise<{
  facts: FinancialInsight[];
  aiSummary: string | null;
}> {
  const summary = await calculateUserNetWorth(userId);
  const totalAssets = new Decimal(summary.totalAssets);
  const totalLiabilities = new Decimal(summary.totalLiabilities);
  const netWorth = new Decimal(summary.netWorth);

  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const [recentTxns, priorTxns, assets, holdings, snapshots] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: thirtyDaysAgo } },
      include: { category: true },
    }),
    prisma.transaction.findMany({
      where: { userId, occurredAt: { gte: sixtyDaysAgo, lt: thirtyDaysAgo } },
    }),
    prisma.asset.findMany({ where: { userId, isActive: true } }),
    prisma.investmentHolding.findMany({ where: { userId } }),
    prisma.valuationHistory.findMany({
      where: { userId },
      orderBy: { capturedAt: 'desc' },
      take: 2,
    }),
  ]);

  const facts: FinancialInsight[] = [];

  // 1. Debt-to-asset ratio check
  if (totalAssets.gt(0) && totalLiabilities.gt(0)) {
    const debtRatio = totalLiabilities.div(totalAssets).times(100);
    facts.push({
      id: 'debt-to-asset-ratio',
      severity: debtRatio.gt(50) ? 'WARNING' : 'INFO',
      title: 'Debt-to-Asset Ratio',
      detail: `Outstanding liabilities represent ${debtRatio.toFixed(1)}% of your total assets.`,
      metricValue: `${debtRatio.toFixed(1)}%`,
    });
  }

  // 2. Asset concentration check (>60% in a single asset or holding)
  if (totalAssets.gt(0)) {
    const positions: Array<{ name: string; value: Decimal }> = [
      ...assets.map((a) => ({ name: a.name, value: new Decimal(a.currentValue.toString()) })),
      ...holdings.map((h) => ({ name: h.name, value: new Decimal(h.currentValue.toString()) })),
    ];
    for (const pos of positions) {
      const share = pos.value.div(totalAssets).times(100);
      if (share.gt(60)) {
        facts.push({
          id: `concentration-${pos.name}`,
          severity: 'WARNING',
          title: 'High Single-Asset Concentration',
          detail: `${pos.name} accounts for ${share.toFixed(1)}% of your total assets.`,
          metricValue: `${share.toFixed(1)}%`,
        });
      }
    }
  }

  // 3. 30-day income, expenses, and savings rate
  let recentIncome = new Decimal(0);
  let recentExpense = new Decimal(0);
  const categoryTotals: Record<string, Decimal> = {};

  for (const tx of recentTxns) {
    const amt = new Decimal(tx.amount.toString());
    if (tx.type === 'INCOME') {
      recentIncome = recentIncome.plus(amt);
    } else if (tx.type === 'EXPENSE') {
      recentExpense = recentExpense.plus(amt);
      const catName = tx.category?.name ?? 'Uncategorized';
      categoryTotals[catName] = (categoryTotals[catName] ?? new Decimal(0)).plus(amt);
    }
  }

  if (recentIncome.gt(0)) {
    const savings = recentIncome.minus(recentExpense);
    const savingsRate = savings.div(recentIncome).times(100);
    facts.push({
      id: 'savings-rate-30d',
      severity: savingsRate.lt(10) ? 'WARNING' : 'POSITIVE',
      title: '30-Day Savings Rate',
      detail: `You saved ₹${savings.toFixed(2)} out of ₹${recentIncome.toFixed(2)} income (${savingsRate.toFixed(1)}%).`,
      metricValue: `${savingsRate.toFixed(1)}%`,
    });
  }

  // 4. Month-over-month expense trend
  let priorExpense = new Decimal(0);
  for (const tx of priorTxns) {
    if (tx.type === 'EXPENSE') {
      priorExpense = priorExpense.plus(new Decimal(tx.amount.toString()));
    }
  }
  if (priorExpense.gt(0) && recentExpense.gt(0)) {
    const deltaPct = recentExpense.minus(priorExpense).div(priorExpense).times(100);
    if (deltaPct.abs().gte(15)) {
      facts.push({
        id: 'expense-trend-30d',
        severity: deltaPct.gt(0) ? 'WARNING' : 'POSITIVE',
        title: deltaPct.gt(0) ? 'Monthly Spending Increased' : 'Monthly Spending Decreased',
        detail: `Expenses changed by ${deltaPct.toFixed(1)}% compared with the prior 30-day window.`,
        metricValue: `${deltaPct.toFixed(1)}%`,
      });
    }
  }

  // 5. Top spending category
  const sortedCats = Object.entries(categoryTotals).sort((a, b) => b[1].comparedTo(a[1]));
  if (sortedCats.length > 0) {
    const [topCat, topVal] = sortedCats[0];
    facts.push({
      id: 'top-expense-category',
      severity: 'INFO',
      title: 'Top Expense Category (30d)',
      detail: `${topCat} is your highest expense category at ₹${topVal.toFixed(2)}.`,
      metricValue: `₹${topVal.toFixed(2)}`,
    });
  }

  // 6. Snapshot trajectory comparison
  if (snapshots.length === 2) {
    const latest = new Decimal(snapshots[0].netWorth.toString());
    const prev = new Decimal(snapshots[1].netWorth.toString());
    const diff = latest.minus(prev);
    facts.push({
      id: 'snapshot-delta',
      severity: diff.gte(0) ? 'POSITIVE' : 'WARNING',
      title: 'Net Worth Change Since Last Snapshot',
      detail: `Net worth moved by ${diff.gte(0) ? '+' : ''}₹${diff.toFixed(2)} to ₹${netWorth.toFixed(2)}.`,
      metricValue: `${diff.gte(0) ? '+' : ''}₹${diff.toFixed(2)}`,
    });
  }

  // Optional Groq LLM narrative strictly grounded in computed facts
  let aiSummary: string | null = null;
  const groqKey = process.env.GROQ_API_KEY;
  if (groqKey && facts.length > 0) {
    try {
      const prompt = [
        'Summarize these verified financial facts in 2 concise sentences without inventing any numbers:',
        ...facts.map((f) => `- ${f.title}: ${f.detail}`),
      ].join('\n');

      const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${groqKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.2,
          max_tokens: 160,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        aiSummary = data.choices?.[0]?.message?.content?.trim() ?? null;
      }
    } catch {
      aiSummary = null;
    }
  }

  return { facts, aiSummary };
}