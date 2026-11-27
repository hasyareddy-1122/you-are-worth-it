import crypto from 'crypto';

export interface ParsedSmsTransaction {
  amount: string;
  currency: string;
  type: 'INCOME' | 'EXPENSE';
  accountMask: string | null;
  merchant: string | null;
  referenceNo: string | null;
  occurredAt: Date;
  fingerprint: string;
}

const PROMO_PATTERNS = [
  /\bpre-?approved\b/i,
  /\bapply now\b/i,
  /\boffer\b/i,
  /\bwin up to\b/i,
  /\botp\b/i,
  /\bverification code\b/i,
];

const AMOUNT_REGEX = /(?:INR|Rs\.?|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i;
const ACCOUNT_REGEX = /(?:A\/c|Acct|Account|Card)\s*(?:no\.?\s*)?(?:XX|X+|\*+)?(\d{3,4})/i;
const REF_REGEX = /(?:UPI(?:\s*Ref)?|Ref(?:\s*No)?|UTR|Txn\s*ID)[:\s#-]*([A-Za-z0-9]{6,24})/i;
const MERCHANT_REGEX = /(?:at|to|towards|by|from|VPA)\s+([A-Za-z0-9@._&\-\s]{2,40}?)(?:\s+(?:on|via|Ref|UPI|Avl|Bal|\.|$))/i;

export function parseFinancialSms(
  rawBody: string,
  sender: string,
  receivedAtIso?: string
): ParsedSmsTransaction | null {
  const cleaned = rawBody.trim();
  if (!cleaned) return null;

  if (PROMO_PATTERNS.some((rx) => rx.test(cleaned))) {
    return null;
  }

  const isDebit = /\b(debited|spent|paid|withdrawn|sent|purchase)\b/i.test(cleaned);
  const isCredit = /\b(credited|received|deposited|refunded)\b/i.test(cleaned);
  if (!isDebit && !isCredit) {
    return null;
  }

  const amountMatch = cleaned.match(AMOUNT_REGEX);
  if (!amountMatch) {
    return null;
  }

  const numericAmount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    return null;
  }

  const amount = numericAmount.toFixed(2);
  const type: 'INCOME' | 'EXPENSE' = isCredit && !isDebit ? 'INCOME' : 'EXPENSE';
  const accountMatch = cleaned.match(ACCOUNT_REGEX);
  const refMatch = cleaned.match(REF_REGEX);
  const merchantMatch = cleaned.match(MERCHANT_REGEX);

  const accountMask = accountMatch ? accountMatch[1] : null;
  const referenceNo = refMatch ? refMatch[1].trim() : null;
  const merchant = merchantMatch ? merchantMatch[1].trim() : null;
  const occurredAt = receivedAtIso ? new Date(receivedAtIso) : new Date();
  const minuteBucket = occurredAt.toISOString().slice(0, 16);

  const fingerprintInput = [
    sender.trim().toUpperCase(),
    amount,
    type,
    accountMask ?? '',
    referenceNo ?? '',
    minuteBucket,
  ].join('|');

  const fingerprint = crypto.createHash('sha256').update(fingerprintInput).digest('hex');

  return {
    amount,
    currency: 'INR',
    type,
    accountMask,
    merchant,
    referenceNo,
    occurredAt,
    fingerprint,
  };
}