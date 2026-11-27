import { PrismaClient, TransactionType, TransactionSource, AssetCategoryType, LiabilityType } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const categories = [
    { name: 'Salary', kind: TransactionType.INCOME },
    { name: 'Freelancing', kind: TransactionType.INCOME },
    { name: 'Dividends', kind: TransactionType.INCOME },
    { name: 'Other Income', kind: TransactionType.INCOME },
    { name: 'Food', kind: TransactionType.EXPENSE },
    { name: 'Groceries', kind: TransactionType.EXPENSE },
    { name: 'Transportation', kind: TransactionType.EXPENSE },
    { name: 'Fuel', kind: TransactionType.EXPENSE },
    { name: 'Subscriptions', kind: TransactionType.EXPENSE },
    { name: 'Bills', kind: TransactionType.EXPENSE },
    { name: 'Healthcare', kind: TransactionType.EXPENSE },
    { name: 'Rent', kind: TransactionType.EXPENSE },
    { name: 'Other', kind: TransactionType.EXPENSE },
    { name: 'Investments', kind: TransactionType.INVESTMENT },
    { name: 'Loan Repayment', kind: TransactionType.LOAN_REPAYMENT },
    { name: 'Refunds', kind: TransactionType.REFUND },
  ];

  for (const cat of categories) {
    await prisma.transactionCategory.upsert({
      where: { name: cat.name },
      update: { kind: cat.kind },
      create: cat,
    });
  }

  const user = await prisma.user.upsert({
    where: { email: 'demo@youareworthit.app' },
    update: {},
    create: {
      email: 'demo@youareworthit.app',
      passwordHash: 'scrypt$demo-placeholder-hash',
      fullName: 'Demo User',
      baseCurrency: 'INR',
    },
  });

  const savingsAcc = await prisma.account.upsert({
    where: { id: 'seed-acc-hdfc-savings' },
    update: {},
    create: {
      id: 'seed-acc-hdfc-savings',
      userId: user.id,
      name: 'Primary Savings',
      institution: 'HDFC Bank',
      accountType: 'SAVINGS',
      accountMask: '4821',
      currency: 'INR',
      currentBalance: '245000.00',
    },
  });

  await prisma.asset.upsert({
    where: { id: 'seed-asset-bank-hdfc' },
    update: {},
    create: {
      id: 'seed-asset-bank-hdfc',
      userId: user.id,
      name: 'HDFC Savings Balance',
      category: AssetCategoryType.BANK_ACCOUNT,
      purchaseValue: '245000.00',
      currentValue: '245000.00',
      valuationSource: 'CALCULATED',
    },
  });

  await prisma.asset.upsert({
    where: { id: 'seed-asset-gold-24k' },
    update: {},
    create: {
      id: 'seed-asset-gold-24k',
      userId: user.id,
      name: '24K Physical Gold (50g)',
      category: AssetCategoryType.GOLD,
      purchaseValue: '310000.00',
      currentValue: '382500.00',
      valuationSource: 'MANUAL',
    },
  });

  await prisma.investmentHolding.upsert({
    where: {
      userId_symbol_instrumentType: {
        userId: user.id,
        symbol: 'NIFTYBEES',
        instrumentType: 'ETF',
      },
    },
    update: {},
    create: {
      userId: user.id,
      symbol: 'NIFTYBEES',
      name: 'Nippon India ETF Nifty 50 BeES',
      instrumentType: 'ETF',
      quantity: '2500.000000',
      avgBuyPrice: '220.0000',
      currentPrice: '265.2000',
      currentValue: '663000.00',
      lastSyncedAt: new Date(),
    },
  });

  await prisma.liability.upsert({
    where: { id: 'seed-liability-edu-loan' },
    update: {},
    create: {
      id: 'seed-liability-edu-loan',
      userId: user.id,
      name: 'Education Term Loan',
      type: LiabilityType.EDUCATION_LOAN,
      lender: 'SBI',
      originalPrincipal: '120000.00',
      outstandingBalance: '44700.00',
      interestRateAnnual: '8.750',
      emiAmount: '6500.00',
    },
  });

  const foodCat = await prisma.transactionCategory.findUnique({ where: { name: 'Food' } });
  const salaryCat = await prisma.transactionCategory.findUnique({ where: { name: 'Salary' } });

  await prisma.transaction.upsert({
    where: { fingerprint: 'seed-fp-salary-nov-2026' },
    update: {},
    create: {
      userId: user.id,
      accountId: savingsAcc.id,
      categoryId: salaryCat?.id ?? null,
      amount: '95000.00',
      currency: 'INR',
      type: TransactionType.INCOME,
      source: TransactionSource.MANUAL,
      merchant: 'Employer Payroll',
      description: 'Monthly salary credit',
      fingerprint: 'seed-fp-salary-nov-2026',
      confidence: 1.0,
      occurredAt: new Date('2026-11-01T09:00:00.000Z'),
    },
  });

  await prisma.transaction.upsert({
    where: { fingerprint: 'seed-fp-swiggy-nov-2026' },
    update: {},
    create: {
      userId: user.id,
      accountId: savingsAcc.id,
      categoryId: foodCat?.id ?? null,
      amount: '640.00',
      currency: 'INR',
      type: TransactionType.EXPENSE,
      source: TransactionSource.SMS,
      merchant: 'Swiggy',
      description: 'Lunch order',
      referenceNo: 'UPI6110293847',
      fingerprint: 'seed-fp-swiggy-nov-2026',
      confidence: 0.92,
      occurredAt: new Date('2026-11-20T13:15:00.000Z'),
    },
  });

  await prisma.valuationHistory.createMany({
    data: [
      {
        userId: user.id,
        totalAssets: '1120000.00',
        totalLiabilities: '62000.00',
        netWorth: '1058000.00',
        currency: 'INR',
        snapshotReason: 'SEED_HISTORY',
        capturedAt: new Date('2026-09-30T18:00:00.000Z'),
      },
      {
        userId: user.id,
        totalAssets: '1205000.00',
        totalLiabilities: '53500.00',
        netWorth: '1151500.00',
        currency: 'INR',
        snapshotReason: 'SEED_HISTORY',
        capturedAt: new Date('2026-10-31T18:00:00.000Z'),
      },
      {
        userId: user.id,
        totalAssets: '1290500.00',
        totalLiabilities: '44700.00',
        netWorth: '1245800.50',
        currency: 'INR',
        snapshotReason: 'SEED_HISTORY',
        capturedAt: new Date('2026-11-27T15:00:00.000Z'),
      },
    ],
    skipDuplicates: true,
  });

  console.log('Seed completed for user:', user.email);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });