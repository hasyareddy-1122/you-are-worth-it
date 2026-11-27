import crypto from 'crypto';

export interface RawSmsEvent {
  senderId: string;
  body: string;
  receivedAtIso: string;
}

export interface NormalizedSmsTransaction {
  amount: number;
  currency: 'INR';
  direction: 'DEBIT' | 'CREDIT';
  merchant: string;
  accountMask: string | null;
  referenceNo: string | null;
  occurredAt: string;
  fingerprint: string;
  confidence: number;
}

export function parseFinancialSms(event: RawSmsEvent): NormalizedSmsTransaction | null {
  const cleanText = event.body.replace(/\s+/g, ' ').trim();
  const amountMatch = cleanText.match(/(?:INR|Rs\.?)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);
  if (!amountMatch) return null;

  const amount = Number(amountMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const isDebit = /\b(debited|spent|paid|withdrawn|purchase|emi)\b/i.test(cleanText);
  const isCredit = /\b(credited|received|deposited|refund|salary)\b/i.test(cleanText);
  if (!isDebit && !isCredit) return null;

  const direction: 'DEBIT' | 'CREDIT' = isDebit ? 'DEBIT' : 'CREDIT';
  const accountMatch = cleanText.match(/(?:a\/c|acct|account|card)\s*(?:no\.?|xx|\*)?([0-9]{4})\b/i);
  const refMatch = cleanText.match(/(?:ref|upi|utr|txn)[:\s#-]*([A-Za-z0-9]{6,20})/i);
  const merchantMatch = cleanText.match(/(?:at|to|from)\s+([A-Za-z0-9 &._-]{2,35})(?=\s+(?:on|via|ref|upi|avl|bal|$))/i);

  const accountMask = accountMatch ? accountMatch[1] : null;
  const referenceNo = refMatch ? refMatch[1] : null;
  const merchant = merchantMatch ? merchantMatch[1].trim() : event.senderId;

  const fingerprint = crypto
    .createHash('sha256')
    .update(`${amount.toFixed(2)}|${direction}|${accountMask ?? ''}|${referenceNo ?? ''}|${event.receivedAtIso.slice(0, 16)}`)
    .digest('hex');

  return {
    amount,
    currency: 'INR',
    direction,
    merchant,
    accountMask,
    referenceNo,
    occurredAt: event.receivedAtIso,
    fingerprint,
    confidence: referenceNo || accountMask ? 0.9 : 0.72,
  };
}
