'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  TrendingUp,
  Wallet,
  CreditCard,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Sparkles,
  AlertTriangle,
  BarChart3,
  Trash2,
  Pencil,
  Download,
  PieChart,
  Search,
  Layers,
  Target,
  RotateCcw,
} from 'lucide-react';
import { formatInr } from '../lib/formatInr';
import { QuickAddPanel } from './QuickAddPanel';

interface SnapshotRecord {
  id: string;
  totalAssets: string;
  totalLiabilities: string;
  netWorth: string;
  capturedAt: string;
}

interface NetWorthPayload {
  userId: string;
  currency: string;
  totalAssets: string;
  totalLiabilities: string;
  netWorth: string;
  calculatedAt: string;
  history: SnapshotRecord[];
}

interface TransactionItem {
  id: string;
  amount: string;
  type: string;
  source: string;
  merchant: string | null;
  occurredAt: string;
  category?: { name: string } | null;
}

interface AssetItem {
  id: string;
  name: string;
  category: string;
  currentValue: string;
  valuationSource: string;
  isStale?: boolean;
  lastValuedAt?: string;
}

interface LiabilityItem {
  id: string;
  name: string;
  type: string;
  lender: string;
  outstandingBalance: string;
  interestRateAnnual: string;
  emiAmount?: string | null;
}

interface HoldingItem {
  id: string;
  symbol: string;
  name: string;
  instrumentType: string;
  quantity: string;
  avgBuyPrice: string;
  currentPrice: string;
  currentValue: string;
  isStale: boolean;
  lastSyncedAt?: string | null;
}

interface InsightFact {
  id: string;
  severity: 'INFO' | 'POSITIVE' | 'WARNING';
  title: string;
  detail: string;
  metricValue?: string;
}

type CashflowRange = '7D' | '30D' | 'ALL';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
const BUDGET_STORAGE_KEY = 'yaw_category_budgets_inr_v1';
const SNAPSHOT_NOTES_KEY = 'yaw_snapshot_notes_v1';
const NET_WORTH_GOAL_KEY = 'yaw_net_worth_goal_inr_v1';

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function NetWorthDashboard({ initialUserId }: { initialUserId?: string }) {
  const [userId, setUserId] = useState<string | null>(initialUserId ?? null);
  const [summary, setSummary] = useState<NetWorthPayload | null>(null);
  const [transactions, setTransactions] = useState<TransactionItem[]>([]);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [liabilities, setLiabilities] = useState<LiabilityItem[]>([]);
  const [holdings, setHoldings] = useState<HoldingItem[]>([]);
  const [insights, setInsights] = useState<{ facts: InsightFact[]; aiSummary: string | null }>({
    facts: [],
    aiSummary: null,
  });
  const [budgets, setBudgets] = useState<Record<string, number>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(BUDGET_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [snapshotNotes, setSnapshotNotes] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = window.localStorage.getItem(SNAPSHOT_NOTES_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [netWorthGoal, setNetWorthGoal] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(NET_WORTH_GOAL_KEY);
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    } catch {
      return null;
    }
  });
  const [snapshotNoteInput, setSnapshotNoteInput] = useState('');
  const [cashflowRange, setCashflowRange] = useState<CashflowRange>('30D');
  const [historyMode, setHistoryMode] = useState<'NET_WORTH' | 'BREAKDOWN'>('NET_WORTH');
  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshingHoldings, setRefreshingHoldings] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const persistBudgets = useCallback((next: Record<string, number>) => {
    setBudgets(next);
    try {
      window.localStorage.setItem(BUDGET_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistSnapshotNotes = useCallback((next: Record<string, string>) => {
    setSnapshotNotes(next);
    try {
      window.localStorage.setItem(SNAPSHOT_NOTES_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const persistNetWorthGoal = useCallback((next: number | null) => {
    setNetWorthGoal(next);
    try {
      if (next === null) {
        window.localStorage.removeItem(NET_WORTH_GOAL_KEY);
      } else {
        window.localStorage.setItem(NET_WORTH_GOAL_KEY, String(next));
      }
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const handleResetLocalPreferences = useCallback(() => {
    persistBudgets({});
    persistSnapshotNotes({});
    persistNetWorthGoal(null);
    setSnapshotNoteInput('');
    setTxSearch('');
    setTxTypeFilter('ALL');
    setCashflowRange('30D');
    setHistoryMode('NET_WORTH');
  }, [persistBudgets, persistSnapshotNotes, persistNetWorthGoal]);

  const resolveUserId = useCallback(async (): Promise<string> => {
    if (userId) return userId;
    const res = await fetch(`${API_BASE}/api/auth/demo-user`);
    if (res.ok) {
      const data = await res.json();
      setUserId(data.user.id);
      return data.user.id;
    }
    throw new Error('Could not resolve user ID. Seed the demo user or log in.');
  }, [userId]);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const activeUserId = await resolveUserId();

      const [nwRes, txRes, assetRes, liabRes, holdRes, insightRes] = await Promise.all([
        fetch(`${API_BASE}/api/net-worth/${encodeURIComponent(activeUserId)}`),
        fetch(`${API_BASE}/api/transactions/user/${encodeURIComponent(activeUserId)}`),
        fetch(`${API_BASE}/api/assets/user/${encodeURIComponent(activeUserId)}`),
        fetch(`${API_BASE}/api/liabilities/user/${encodeURIComponent(activeUserId)}`),
        fetch(`${API_BASE}/api/investments/user/${encodeURIComponent(activeUserId)}`),
        fetch(`${API_BASE}/api/insights/user/${encodeURIComponent(activeUserId)}`),
      ]);

      if (!nwRes.ok) {
        throw new Error(`Net worth request failed (${nwRes.status})`);
      }

      setSummary(await nwRes.json());
      if (txRes.ok) setTransactions((await txRes.json()).slice(0, 50));
      if (assetRes.ok) setAssets(await assetRes.json());
      if (liabRes.ok) setLiabilities(await liabRes.json());
      if (holdRes.ok) setHoldings(await holdRes.json());
      if (insightRes.ok) setInsights(await insightRes.json());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  }, [resolveUserId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const rangeCutoffMs = useMemo(() => {
    if (cashflowRange === 'ALL') return null;
    const days = cashflowRange === '7D' ? 7 : 30;
    return Date.now() - days * 24 * 60 * 60 * 1000;
  }, [cashflowRange]);

  const rangedTransactions = useMemo(() => {
    if (rangeCutoffMs === null) return transactions;
    return transactions.filter((tx) => {
      const ts = new Date(tx.occurredAt).getTime();
      return !Number.isFinite(ts) || ts >= rangeCutoffMs;
    });
  }, [transactions, rangeCutoffMs]);

  const cashflowMetrics = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of rangedTransactions) {
      const amt = Number(tx.amount);
      if (tx.type === 'INCOME' || tx.type === 'REFUND') income += amt;
      if (tx.type === 'EXPENSE') expense += amt;
    }
    return { income, expense, net: income - expense };
  }, [rangedTransactions]);

  const debtMetrics = useMemo(() => {
    let totalEmi = 0;
    let totalBalance = 0;
    let weightedRateSum = 0;
    for (const l of liabilities) {
      const bal = Number(l.outstandingBalance);
      const rate = Number(l.interestRateAnnual);
      const emi = Number(l.emiAmount ?? 0);
      if (Number.isFinite(bal) && bal > 0) {
        totalBalance += bal;
        if (Number.isFinite(rate)) weightedRateSum += bal * rate;
      }
      if (Number.isFinite(emi) && emi > 0) {
        totalEmi += emi;
      }
    }
    const weightedApr = totalBalance > 0 ? weightedRateSum / totalBalance : 0;
    return { totalEmi, weightedApr };
  }, [liabilities]);

  const categoryChartData = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const tx of rangedTransactions) {
      if (tx.type !== 'EXPENSE') continue;
      const name = tx.category?.name ?? 'Uncategorized';
      totals[name] = (totals[name] ?? 0) + Number(tx.amount);
    }
    return Object.entries(totals)
      .map(([category, amount]) => ({ category, amount }))
      .sort((a, b) => b.amount - a.amount);
  }, [rangedTransactions]);

  const allocationChartData = useMemo(() => {
    const totals: Record<string, number> = {};
    for (const a of assets) {
      totals[a.category] = (totals[a.category] ?? 0) + Number(a.currentValue);
    }
    for (const h of holdings) {
      const key = `HOLDINGS_${h.instrumentType}`;
      totals[key] = (totals[key] ?? 0) + Number(h.currentValue);
    }
    return Object.entries(totals)
      .map(([bucket, value]) => ({ bucket, value }))
      .filter((item) => item.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [assets, holdings]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (txTypeFilter !== 'ALL' && tx.type !== txTypeFilter) return false;
      if (!q) return true;
      const hay = `${tx.merchant ?? ''} ${tx.category?.name ?? ''} ${tx.type} ${tx.source}`.toLowerCase();
      return hay.includes(q);
    });
  }, [transactions, txSearch, txTypeFilter]);

  const handleSetNetWorthGoal = () => {
    const initial = netWorthGoal ?? 1000000;
    const raw = window.prompt('Set target Net Worth goal (₹):', String(initial));
    if (raw === null) return;
    if (raw.trim() === '') {
      persistNetWorthGoal(null);
      return;
    }
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    persistNetWorthGoal(parsed);
  };

  const handleSetBudget = (category: string) => {
    const currentVal = budgets[category] ?? 5000;
    const raw = window.prompt(`Set budget (₹) for "${category}":`, String(currentVal));
    if (!raw) return;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    persistBudgets({ ...budgets, [category]: parsed });
  };

  const handleSnapshot = async () => {
    if (!userId) return;
    const note = snapshotNoteInput.trim();
    try {
      setRefreshing(true);
      const res = await fetch(`${API_BASE}/api/net-worth/${encodeURIComponent(userId)}/snapshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(note ? { note } : {}),
      });
      if (res.ok && note) {
        try {
          const created = await res.json();
          const snapId = created?.id ?? created?.snapshot?.id;
          if (snapId) {
            persistSnapshotNotes({ ...snapshotNotes, [snapId]: note });
          } else {
            persistSnapshotNotes({ ...snapshotNotes, latest: note });
          }
        } catch {
          persistSnapshotNotes({ ...snapshotNotes, latest: note });
        }
        setSnapshotNoteInput('');
      }
      await loadData();
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshHoldings = async () => {
    if (!userId) return;
    try {
      setRefreshingHoldings(true);
      await fetch(`${API_BASE}/api/investments/user/${encodeURIComponent(userId)}/refresh`, {
        method: 'POST',
      });
      await loadData();
    } finally {
      setRefreshingHoldings(false);
    }
  };

  const handleEditAssetValue = async (asset: AssetItem) => {
    const nextRaw = window.prompt(`Update current value (₹) for "${asset.name}":`, asset.currentValue);
    if (!nextRaw) return;
    const parsed = Number(nextRaw);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    await fetch(`${API_BASE}/api/assets/${encodeURIComponent(asset.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentValue: parsed.toFixed(2) }),
    });
    await loadData();
  };

  const handleDeleteAsset = async (assetId: string) => {
    await fetch(`${API_BASE}/api/assets/${encodeURIComponent(assetId)}`, {
      method: 'DELETE',
    });
    await loadData();
  };

  const handleEditLiabilityBalance = async (liability: LiabilityItem) => {
    const nextRaw = window.prompt(
      `Update outstanding balance (₹) for "${liability.name}":`,
      liability.outstandingBalance
    );
    if (!nextRaw) return;
    const parsed = Number(nextRaw);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    await fetch(`${API_BASE}/api/liabilities/${encodeURIComponent(liability.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outstandingBalance: parsed.toFixed(2) }),
    });
    await loadData();
  };

  const handleDeleteLiability = async (liabilityId: string) => {
    await fetch(`${API_BASE}/api/liabilities/${encodeURIComponent(liabilityId)}`, {
      method: 'DELETE',
    });
    await loadData();
  };

  const handleDeleteTransaction = async (txnId: string) => {
    await fetch(`${API_BASE}/api/transactions/${encodeURIComponent(txnId)}`, {
      method: 'DELETE',
    });
    await loadData();
  };

  const handleExportTransactions = () => {
    downloadCsv(
      'transactions-inr.csv',
      ['Occurred At', 'Type', 'Source', 'Merchant', 'Category', 'Amount (INR)'],
      filteredTransactions.map((t) => [
        t.occurredAt,
        t.type,
        t.source,
        t.merchant ?? '',
        t.category?.name ?? 'Uncategorized',
        t.amount,
      ])
    );
  };

  const handleExportSnapshots = () => {
    if (!summary) return;
    downloadCsv(
      'net-worth-history-inr.csv',
      ['Captured At', 'Total Assets (INR)', 'Total Liabilities (INR)', 'Net Worth (INR)', 'Note'],
      summary.history.map((h) => [
        h.capturedAt,
        h.totalAssets,
        h.totalLiabilities,
        h.netWorth,
        snapshotNotes[h.id] ?? '',
      ])
    );
  };

  if (loading) {
    return (
      <div className="p-6 space-y-6 max-w-7xl mx-auto">
        <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 bg-slate-200 rounded-xl animate-pulse" />
          <div className="h-28 bg-slate-200 rounded-xl animate-pulse" />
          <div className="h-28 bg-slate-200 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !summary || !userId) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="bg-white border border-rose-200 rounded-xl p-6 space-y-3">
          <h2 className="text-lg font-semibold text-rose-700">Unable to load net worth</h2>
          <p className="text-sm text-slate-600">{error ?? 'No summary returned from API.'}</p>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 text-sm font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const chartData = summary.history.map((pt) => ({
    label: new Date(pt.capturedAt).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
    }),
    netWorth: Number(pt.netWorth),
    assets: Number(pt.totalAssets),
    liabilities: Number(pt.totalLiabilities),
  }));

  const latestSnapshot = summary.history[summary.history.length - 1];
  const latestNote =
    (latestSnapshot && snapshotNotes[latestSnapshot.id]) || snapshotNotes.latest || null;
  const rangeLabel =
    cashflowRange === '7D' ? '7-Day' : cashflowRange === '30D' ? '30-Day' : 'All-Time';

  const currentNetWorthNum = Number(summary.netWorth);
  const goalPct =
    netWorthGoal && netWorthGoal > 0
      ? Math.max(0, Math.min(100, Math.round((currentNetWorthNum / netWorthGoal) * 100)))
      : null;
  const goalGap = netWorthGoal && netWorthGoal > 0 ? netWorthGoal - currentNetWorthNum : null;

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">You Are Worth It</h1>
          <p className="text-sm text-slate-600">
            Updated {new Date(summary.calculatedAt).toLocaleString('en-IN')}
            {latestNote ? ` • Note: ${latestNote}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={snapshotNoteInput}
            onChange={(e) => setSnapshotNoteInput(e.target.value)}
            placeholder="Snapshot note (optional)..."
            className="px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-48"
          />
          <button
            type="button"
            onClick={handleResetLocalPreferences}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Preferences
          </button>
          <button
            type="button"
            onClick={handleExportSnapshots}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export History CSV
          </button>
          <button
            type="button"
            onClick={handleSnapshot}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? 'Snapping...' : 'Save Snapshot'}
          </button>
        </div>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-2.5">
          <div className="flex items-center justify-between text-sm text-slate-500">
            <span>Net Worth</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-semibold tabular-nums">
            {formatInr(summary.netWorth)}
          </p>
          <div className="pt-1 border-t border-slate-100 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">
                {netWorthGoal && goalPct !== null && goalGap !== null
                  ? `Goal ${formatInr(netWorthGoal)} (${goalPct}%) • ${
                      goalGap <= 0 ? 'Reached' : `${formatInr(goalGap)} to go`
                    }`
                  : 'No net-worth goal set'}
              </span>
              <button
                type="button"
                onClick={handleSetNetWorthGoal}
                className="text-indigo-600 hover:underline font-medium"
              >
                {netWorthGoal ? 'Edit Goal' : 'Set Goal'}
              </button>
            </div>
            {netWorthGoal && goalPct !== null && (
              <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between text-sm text-slate-500">
            <span>Total Assets</span>
            <Wallet className="w-4 h-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-blue-700">
            {formatInr(summary.totalAssets)}
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200">
          <div className="flex items-center justify-between text-sm text-slate-500">
            <span>Total Liabilities</span>
            <CreditCard className="w-4 h-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold tabular-nums text-rose-700">
            {formatInr(summary.totalLiabilities)}
          </p>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">{rangeLabel} Cashflow</span>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-medium">
            {(['7D', '30D', 'ALL'] as CashflowRange[]).map((rng) => (
              <button
                key={rng}
                type="button"
                onClick={() => setCashflowRange(rng)}
                className={`px-2.5 py-1 rounded-md transition ${
                  cashflowRange === rng
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {rng}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">{rangeLabel} Income</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700">
              +{formatInr(cashflowMetrics.income)}
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">{rangeLabel} Expenses</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-rose-700">
              -{formatInr(cashflowMetrics.expense)}
            </p>
          </div>
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <p className="text-xs text-slate-500">{rangeLabel} Net Cashflow</p>
            <p
              className={`mt-1 text-lg font-semibold tabular-nums ${
                cashflowMetrics.net >= 0 ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {cashflowMetrics.net >= 0 ? '+' : ''}
              {formatInr(cashflowMetrics.net)}
            </p>
          </div>
        </div>
      </section>

      <QuickAddPanel userId={userId} onCreated={loadData} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white p-5 rounded-xl border border-slate-200 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Historical Net Worth</h2>
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-xs font-medium">
              <button
                type="button"
                onClick={() => setHistoryMode('NET_WORTH')}
                className={`px-2.5 py-1 rounded-md transition ${
                  historyMode === 'NET_WORTH'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Net Worth
              </button>
              <button
                type="button"
                onClick={() => setHistoryMode('BREAKDOWN')}
                className={`px-2.5 py-1 rounded-md transition ${
                  historyMode === 'BREAKDOWN'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Assets vs Liabilities
              </button>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis
                  tickFormatter={(val) => formatInr(val, false)}
                  tick={{ fontSize: 12 }}
                  width={105}
                />
                <Tooltip formatter={(val: number) => formatInr(val)} />
                {historyMode === 'NET_WORTH' ? (
                  <Area
                    type="monotone"
                    dataKey="netWorth"
                    stroke="#059669"
                    fill="#a7f3d0"
                    fillOpacity={0.35}
                    strokeWidth={2}
                  />
                ) : (
                  <>
                    <Area
                      type="monotone"
                      dataKey="assets"
                      stroke="#2563eb"
                      fill="#93c5fd"
                      fillOpacity={0.25}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="liabilities"
                      stroke="#e11d48"
                      fill="#fda4af"
                      fillOpacity={0.25}
                      strokeWidth={2}
                    />
                  </>
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" />
            AI Financial Insights
          </h2>
          {insights.aiSummary && (
            <p className="text-xs text-slate-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
              {insights.aiSummary}
            </p>
          )}
          <div className="space-y-2.5">
            {insights.facts.length === 0 ? (
              <p className="text-sm text-slate-500">Add transactions or assets to generate insights.</p>
            ) : (
              insights.facts.map((fact) => (
                <div
                  key={fact.id}
                  className="p-3 rounded-lg border border-slate-100 bg-slate-50 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                      {fact.severity === 'WARNING' && (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                      )}
                      {fact.title}
                    </span>
                    {fact.metricValue && (
                      <span className="text-xs font-mono font-semibold text-slate-700">
                        {fact.metricValue}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{fact.detail}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <PieChart className="w-4 h-4 text-emerald-600" />
            {rangeLabel} Expense by Category
          </h2>
          {categoryChartData.length === 0 ? (
            <p className="text-sm text-slate-500">No expenses recorded for this period.</p>
          ) : (
            <>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="category" tick={{ fontSize: 12 }} />
                    <YAxis
                      tickFormatter={(val) => formatInr(val, false)}
                      tick={{ fontSize: 12 }}
                      width={105}
                    />
                    <Tooltip formatter={(val: number) => formatInr(val)} />
                    <Bar dataKey="amount" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 pt-2 border-t border-slate-100">
                {categoryChartData.map((row) => {
                  const limit = budgets[row.category];
                  const pct = limit ? Math.min(100, Math.round((row.amount / limit) * 100)) : null;
                  const over = limit ? row.amount > limit : false;
                  return (
                    <div key={row.category} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-slate-400" />
                          {row.category}: {formatInr(row.amount)}
                          {limit ? ` / ${formatInr(limit)}` : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSetBudget(row.category)}
                          className="text-indigo-600 hover:underline font-medium"
                        >
                          {limit ? 'Edit Budget' : 'Set Budget'}
                        </button>
                      </div>
                      {limit && pct !== null && (
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full transition-all ${
                              over ? 'bg-rose-600' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </section>

        <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            Asset &amp; Holdings Allocation
          </h2>
          {allocationChartData.length === 0 ? (
            <p className="text-sm text-slate-500">No active assets or holdings to display.</p>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={allocationChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis
                    tickFormatter={(val) => formatInr(val, false)}
                    tick={{ fontSize: 12 }}
                    width={105}
                  />
                  <Tooltip formatter={(val: number) => formatInr(val)} />
                  <Bar dataKey="value" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-600" />
            Investment Holdings
          </h2>
          <button
            type="button"
            onClick={handleRefreshHoldings}
            disabled={refreshingHoldings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshingHoldings ? 'animate-spin' : ''}`} />
            {refreshingHoldings ? 'Refreshing...' : 'Refresh Valuations'}
          </button>
        </div>

        {holdings.length === 0 ? (
          <p className="text-sm text-slate-500">No investment holdings recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {holdings.map((h) => {
              const qty = Number(h.quantity);
              const avg = Number(h.avgBuyPrice);
              const cur = Number(h.currentPrice);
              const pnl = (cur - avg) * qty;
              const syncedLabel = h.lastSyncedAt
                ? ` • Synced ${new Date(h.lastSyncedAt).toLocaleTimeString('en-IN', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : '';
              return (
                <div key={h.id} className="py-2.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium">
                      {h.symbol} · <span className="text-slate-600 font-normal">{h.name}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {h.instrumentType} • Qty {h.quantity} • Avg {formatInr(h.avgBuyPrice)} • LTP{' '}
                      {formatInr(h.currentPrice)}
                      {syncedLabel}
                      {h.isStale ? ' • Stale' : ''}
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-semibold text-indigo-700">
                      {formatInr(h.currentValue)}
                    </p>
                    <p className={`text-xs ${pnl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {pnl >= 0 ? '+' : ''}
                      {formatInr(pnl)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white p-5 rounded-xl border border-slate-200">
          <h2 className="text-base font-semibold mb-3">Assets</h2>
          <div className="divide-y divide-slate-100">
            {assets.map((a) => (
              <div key={a.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{a.name}</p>
                  <p className="text-xs text-slate-500">
                    {a.category} • {a.valuationSource}
                    {a.isStale ? ' • Stale' : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-blue-700">
                    {formatInr(a.currentValue)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleEditAssetValue(a)}
                    aria-label={`Edit ${a.name}`}
                    className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteAsset(a.id)}
                    aria-label={`Delete ${a.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Liabilities</h2>
            <span className="text-xs text-slate-500 tabular-nums">
              EMI {formatInr(debtMetrics.totalEmi)}/mo • Wtd APR {debtMetrics.weightedApr.toFixed(2)}%
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {liabilities.map((l) => (
              <div key={l.id} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">{l.name}</p>
                  <p className="text-xs text-slate-500">
                    {l.lender} • {l.interestRateAnnual}% p.a.
                    {l.emiAmount ? ` • EMI ${formatInr(l.emiAmount)}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-rose-700">
                    {formatInr(l.outstandingBalance)}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleEditLiabilityBalance(l)}
                    aria-label={`Edit ${l.name}`}
                    className="p-1.5 text-slate-500 hover:text-slate-800 rounded"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLiability(l.id)}
                    aria-label={`Delete ${l.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-semibold">Recent Transactions</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                placeholder="Search merchant or category..."
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <select
              value={txTypeFilter}
              onChange={(e) => setTxTypeFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">All Types</option>
              <option value="EXPENSE">Expense</option>
              <option value="INCOME">Income</option>
              <option value="INVESTMENT">Investment</option>
              <option value="LOAN_REPAYMENT">Loan Repayment</option>
            </select>
            <button
              type="button"
              onClick={handleExportTransactions}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>
        {filteredTransactions.length === 0 ? (
          <p className="text-sm text-slate-500">No matching transactions found.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => {
              const isCredit = tx.type === 'INCOME' || tx.type === 'REFUND';
              return (
                <div key={tx.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    {isCredit ? (
                      <ArrowUpRight className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <ArrowDownRight className="w-4 h-4 text-rose-600" />
                    )}
                    <div>
                      <p className="text-sm font-medium">{tx.merchant || tx.type}</p>
                      <p className="text-xs text-slate-500">
                        {tx.category?.name ?? 'Uncategorized'} • {tx.source}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        isCredit ? 'text-emerald-700' : 'text-slate-900'
                      }`}
                    >
                      {isCredit ? '+' : '-'}
                      {formatInr(tx.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDeleteTransaction(tx.id)}
                      aria-label="Delete transaction"
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}