export interface ClassificationInput {
  merchant?: string | null;
  description?: string | null;
  amount: number;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'INVESTMENT' | 'LOAN_REPAYMENT' | 'REFUND' | 'OTHER';
  isUserOverride?: boolean;
  existingCategoryName?: string | null;
}

export interface ClassificationResult {
  categoryName: string;
  confidence: number;
  engine: 'USER_OVERRIDE' | 'RULE_ENGINE' | 'AI_FALLBACK';
  reason: string;
}

const MERCHANT_RULES: Array<{ pattern: RegExp; category: string }> = [
  { pattern: /\b(swiggy|zomato|mcdonald|starbucks|dominos)\b/i, category: 'Food' },
  { pattern: /\b(bigbasket|blinkit|zepto|dmart|reliance fresh)\b/i, category: 'Groceries' },
  { pattern: /\b(uber|ola|rapido|metro|irctc|indigo|air india)\b/i, category: 'Transportation' },
  { pattern: /\b(hpcl|bpcl|indian oil|shell petrol)\b/i, category: 'Fuel' },
  { pattern: /\b(netflix|spotify|prime video|hotstar|youtube premium)\b/i, category: 'Subscriptions' },
  { pattern: /\b(bescom|tata power|airtel|jio|vi postpaid)\b/i, category: 'Bills' },
  { pattern: /\b(apollo|pharmeasy|1mg|practo)\b/i, category: 'Healthcare' },
];

export async function classifyTransaction(
  input: ClassificationInput,
  aiClassifier?: (text: string) => Promise<{ categoryName: string; confidence: number } | null>
): Promise<ClassificationResult> {
  if (input.isUserOverride && input.existingCategoryName) {
    return {
      categoryName: input.existingCategoryName,
      confidence: 1.0,
      engine: 'USER_OVERRIDE',
      reason: 'Preserved user-selected category override.',
    };
  }

  if (input.type === 'LOAN_REPAYMENT') {
    return { categoryName: 'Loan Repayment', confidence: 0.98, engine: 'RULE_ENGINE', reason: 'Loan repayment type' };
  }
  if (input.type === 'INVESTMENT') {
    return { categoryName: 'Investments', confidence: 0.98, engine: 'RULE_ENGINE', reason: 'Investment type' };
  }
  if (input.type === 'REFUND') {
    return { categoryName: 'Refunds', confidence: 0.96, engine: 'RULE_ENGINE', reason: 'Refund type' };
  }

  const haystack = `${input.merchant ?? ''} ${input.description ?? ''}`.trim();
  for (const rule of MERCHANT_RULES) {
    if (rule.pattern.test(haystack)) {
      return {
        categoryName: rule.category,
        confidence: 0.92,
        engine: 'RULE_ENGINE',
        reason: `Matched rule: ${rule.pattern.source}`,
      };
    }
  }

  if (aiClassifier && haystack.length > 0) {
    const aiResult = await aiClassifier(
      `Type=${input.type}, Amount=${input.amount}, Text=${haystack}`
    );
    if (aiResult && aiResult.confidence >= 0.75) {
      return {
        categoryName: aiResult.categoryName,
        confidence: aiResult.confidence,
        engine: 'AI_FALLBACK',
        reason: 'Low rule confidence; classified by AI.',
      };
    }
  }

  return {
    categoryName: input.type === 'INCOME' ? 'Other Income' : 'Other',
    confidence: 0.4,
    engine: 'RULE_ENGINE',
    reason: 'Default fallback category pending user review.',
  };
}
