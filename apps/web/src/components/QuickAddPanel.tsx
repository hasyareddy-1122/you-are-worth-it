'use client';

import React, { useState } from 'react';
import { PlusCircle } from 'lucide-react';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

interface QuickAddPanelProps {
  userId: string;
  onCreated: () => Promise<void> | void;
}

export function QuickAddPanel({ userId, onCreated }: QuickAddPanelProps) {
  const [activeTab, setActiveTab] = useState<'TRANSACTION' | 'SMS' | 'INVESTMENT' | 'ASSET' | 'LIABILITY'>('TRANSACTION');
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME' | 'INVESTMENT' | 'LOAN_REPAYMENT'>('EXPENSE');
  const [txAmount, setTxAmount] = useState('');
  const [txMerchant, setTxMerchant] = useState('');
  const [txDescription, setTxDescription] = useState('');

  const [smsSender, setSmsSender] = useState('VM-HDFCBK');
  const [smsBody, setSmsBody] = useState('');

  const [symbol, setSymbol] = useState('');
  const [holdingName, setHoldingName] = useState('');
  const [instrumentType, setInstrumentType] = useState<'STOCK' | 'MUTUAL_FUND' | 'ETF' | 'GOLD'>('STOCK');
  const [quantity, setQuantity] = useState('');
  const [avgBuyPrice, setAvgBuyPrice] = useState('');
  const [currentPrice, setCurrentPrice] = useState('');

  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState('BANK_ACCOUNT');
  const [assetPurchase, setAssetPurchase] = useState('');
  const [assetCurrent, setAssetCurrent] = useState('');

  const [loanName, setLoanName] = useState('');
  const [loanType, setLoanType] = useState('EDUCATION_LOAN');
  const [loanLender, setLoanLender] = useState('');
  const [loanPrincipal, setLoanPrincipal] = useState('');
  const [loanBalance, setLoanBalance] = useState('');
  const [loanRate] = useState('8.5');

  const handleTransactionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          type: txType,
          amount: Number(txAmount).toFixed(2),
          merchant: txMerchant || null,
          description: txDescription || null,
          source: 'MANUAL',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add transaction');
      setTxAmount('');
      setTxMerchant('');
      setTxDescription('');
      setStatusMsg(`Saved (${data.classification?.categoryName ?? 'Categorized'} • ${Math.round((data.classification?.confidence ?? 1) * 100)}%)`);
      await onCreated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error saving transaction');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSmsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/transactions/sms-ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, sender: smsSender, body: smsBody }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.reason || data.error || 'SMS ignored');
      if (data.duplicate) {
        setStatusMsg('Duplicate SMS detected via SHA-256 fingerprint — skipped.');
      } else {
        setSmsBody('');
        setStatusMsg(`Parsed SMS → ${data.transaction.type} ₹${data.transaction.amount} (${data.classification?.categoryName})`);
        await onCreated();
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error ingesting SMS');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInvestmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/investments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          symbol,
          name: holdingName,
          instrumentType,
          quantity: Number(quantity).toFixed(4),
          avgBuyPrice: Number(avgBuyPrice).toFixed(2),
          currentPrice: Number(currentPrice).toFixed(2),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save holding');
      setSymbol('');
      setHoldingName('');
      setQuantity('');
      setAvgBuyPrice('');
      setCurrentPrice('');
      setStatusMsg(`Saved holding ${data.symbol} (₹${data.currentValue}) and updated snapshot.`);
      await onCreated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error saving holding');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/assets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          name: assetName,
          category: assetCategory,
          purchaseValue: Number(assetPurchase).toFixed(2),
          currentValue: Number(assetCurrent).toFixed(2),
          valuationSource: 'MANUAL',
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add asset');
      setAssetName('');
      setAssetPurchase('');
      setAssetCurrent('');
      setStatusMsg(`Added asset "${data.name}" and updated net-worth snapshot.`);
      await onCreated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error saving asset');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLiabilitySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`${API_BASE}/api/liabilities`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          name: loanName,
          type: loanType,
          lender: loanLender,
          originalPrincipal: Number(loanPrincipal).toFixed(2),
          outstandingBalance: Number(loanBalance).toFixed(2),
          interestRateAnnual: Number(loanRate).toFixed(3),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add liability');
      setLoanName('');
      setLoanLender('');
      setLoanPrincipal('');
      setLoanBalance('');
      setStatusMsg(`Added liability "${data.name}" and updated net-worth snapshot.`);
      await onCreated();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Error saving liability');
    } finally {
      setSubmitting(false);
    }
  };

  const tabs: Array<{ key: typeof activeTab; label: string }> = [
    { key: 'TRANSACTION', label: '+ Transaction' },
    { key: 'SMS', label: '+ Parse SMS' },
    { key: 'INVESTMENT', label: '+ Investment' },
    { key: 'ASSET', label: '+ Asset' },
    { key: 'LIABILITY', label: '+ Liability' },
  ];

  return (
    <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-emerald-600" />
          Quick Entry
        </h2>
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-medium">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setActiveTab(t.key);
                setStatusMsg(null);
              }}
              className={`px-3 py-1.5 rounded-md transition ${
                activeTab === t.key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab === 'TRANSACTION' && (
        <form onSubmit={handleTransactionSubmit} className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <select value={txType} onChange={(e) => setTxType(e.target.value as typeof txType)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
            <option value="EXPENSE">Expense</option>
            <option value="INCOME">Income</option>
            <option value="INVESTMENT">Investment</option>
            <option value="LOAN_REPAYMENT">Loan Repayment</option>
          </select>
          <input type="number" step="0.01" min="0.01" required placeholder="Amount (₹)" value={txAmount} onChange={(e) => setTxAmount(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="text" placeholder="Merchant (e.g., Swiggy)" value={txMerchant} onChange={(e) => setTxMerchant(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="text" placeholder="Notes" value={txDescription} onChange={(e) => setTxDescription(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <button type="submit" disabled={submitting} className="bg-slate-900 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-slate-800 disabled:opacity-60">
            {submitting ? 'Saving...' : 'Add Transaction'}
          </button>
        </form>
      )}

      {activeTab === 'SMS' && (
        <form onSubmit={handleSmsSubmit} className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input type="text" required placeholder="Sender (e.g., VM-HDFCBK)" value={smsSender} onChange={(e) => setSmsSender(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="text" required placeholder="Paste bank/UPI SMS alert..." value={smsBody} onChange={(e) => setSmsBody(e.target.value)} className="md:col-span-3 border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <button type="submit" disabled={submitting} className="bg-emerald-700 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-emerald-800 disabled:opacity-60">
            {submitting ? 'Parsing...' : 'Ingest SMS'}
          </button>
        </form>
      )}

      {activeTab === 'INVESTMENT' && (
        <form onSubmit={handleInvestmentSubmit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input type="text" required placeholder="Ticker (e.g., NIFTYBEES)" value={symbol} onChange={(e) => setSymbol(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="text" required placeholder="Instrument Name" value={holdingName} onChange={(e) => setHoldingName(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <select value={instrumentType} onChange={(e) => setInstrumentType(e.target.value as typeof instrumentType)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
            <option value="STOCK">Stock</option>
            <option value="MUTUAL_FUND">Mutual Fund</option>
            <option value="ETF">ETF</option>
            <option value="GOLD">Gold</option>
          </select>
          <input type="number" step="0.0001" min="0.0001" required placeholder="Qty" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.01" min="0" required placeholder="Avg Buy (₹)" value={avgBuyPrice} onChange={(e) => setAvgBuyPrice(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <div className="flex gap-2">
            <input type="number" step="0.01" min="0" required placeholder="Current (₹)" value={currentPrice} onChange={(e) => setCurrentPrice(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm" />
            <button type="submit" disabled={submitting} className="bg-indigo-700 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-indigo-800 disabled:opacity-60">
              Add
            </button>
          </div>
        </form>
      )}

      {activeTab === 'ASSET' && (
        <form onSubmit={handleAssetSubmit} className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <input type="text" required placeholder="Asset Name" value={assetName} onChange={(e) => setAssetName(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <select value={assetCategory} onChange={(e) => setAssetCategory(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
            <option value="BANK_ACCOUNT">Bank Account</option>
            <option value="CASH">Cash</option>
            <option value="STOCK">Stocks</option>
            <option value="MUTUAL_FUND">Mutual Funds</option>
            <option value="GOLD">Gold</option>
            <option value="FIXED_DEPOSIT">Fixed Deposit</option>
            <option value="REAL_ESTATE">Real Estate</option>
            <option value="VEHICLE">Vehicle</option>
            <option value="OTHER">Other</option>
          </select>
          <input type="number" step="0.01" min="0" required placeholder="Purchase Value (₹)" value={assetPurchase} onChange={(e) => setAssetPurchase(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.01" min="0" required placeholder="Current Value (₹)" value={assetCurrent} onChange={(e) => setAssetCurrent(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <button type="submit" disabled={submitting} className="bg-blue-700 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-blue-800 disabled:opacity-60">
            {submitting ? 'Saving...' : 'Add Asset'}
          </button>
        </form>
      )}

      {activeTab === 'LIABILITY' && (
        <form onSubmit={handleLiabilitySubmit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
          <input type="text" required placeholder="Loan / Card Name" value={loanName} onChange={(e) => setLoanName(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <select value={loanType} onChange={(e) => setLoanType(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm">
            <option value="EDUCATION_LOAN">Education Loan</option>
            <option value="HOME_LOAN">Home Loan</option>
            <option value="PERSONAL_LOAN">Personal Loan</option>
            <option value="VEHICLE_LOAN">Vehicle Loan</option>
            <option value="CREDIT_CARD">Credit Card</option>
            <option value="OTHER">Other</option>
          </select>
          <input type="text" required placeholder="Lender (e.g., SBI)" value={loanLender} onChange={(e) => setLoanLender(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.01" min="0" required placeholder="Principal (₹)" value={loanPrincipal} onChange={(e) => setLoanPrincipal(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <input type="number" step="0.01" min="0" required placeholder="Outstanding (₹)" value={loanBalance} onChange={(e) => setLoanBalance(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-2 text-sm" />
          <button type="submit" disabled={submitting} className="bg-rose-700 text-white rounded-lg px-4 py-2 text-sm font-medium hover:bg-rose-800 disabled:opacity-60">
            {submitting ? 'Saving...' : 'Add Liability'}
          </button>
        </form>
      )}

      {statusMsg && (
        <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          {statusMsg}
        </p>
      )}
    </section>
  );
}