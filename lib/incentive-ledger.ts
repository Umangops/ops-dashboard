/**
 * incentive-ledger.ts
 *
 * Pure passbook logic — no Supabase, no React.
 *
 * Usage:
 *   import { buildLedger } from '@/lib/incentive-ledger';
 *   const { rows, kpi, chartData } = buildLedger(entries);
 *
 * Example (comment-only unit tests):
 *
 *   Given entries sorted by as_on_date:
 *     [{ as_on_date:'2026-10-16', closing:1200, status:'Not to release', bank_utr:null },
 *      { as_on_date:'2026-11-19', closing:2500, status:'Paid',          bank_utr:'UTR123' }]
 *
 *   Expected ledger rows (oldest first):
 *     { date:'2026-10-16', label:'Opening balance', credit:1200, debit:0,  tds:0,    net:0,    utr:null,    balance:1200 }
 *     { date:'2026-10-16', label:'On hold',         credit:0,   debit:0,  tds:0,    net:0,    utr:null,    balance:1200, reason:'...' }
 *     { date:'2026-11-19', label:'New earnings',    credit:1300, debit:0, tds:0,    net:0,    utr:null,    balance:2500 }
 *     { date:'2026-11-19', label:'Payout',          credit:0,   debit:2500, tds:50, net:2450, utr:'UTR123', balance:0   }
 *
 *   KPI:
 *     currentWallet: 0, totalEarned: 2500, totalPaid: 2450 (1 payment), onHoldNow: 0
 */

export interface EntryInput {
  as_on_date: string;
  closing_amount: number | null;
  status: string | null;
  status_reason: string | null;
  bank_utr: string | null;
  txn_amount: number | null;
  transaction_id: string | null;
  transaction_date: string | null;
}

export type LedgerRowKind =
  | 'opening'
  | 'credit'
  | 'adjustment'
  | 'payout'
  | 'hold';

export interface LedgerRow {
  as_on_date: string;
  kind: LedgerRowKind;
  label: string;
  credit: number;
  debit: number;
  tds: number;
  net: number;
  utr: string | null;
  balance: number;
  reason: string | null;
  txnSubline: string | null;
}

export interface LedgerKPI {
  currentWallet: number;
  totalEarned: number;
  totalPaid: number;
  paymentCount: number;
  onHoldAmount: number;
  onHoldReason: string | null;
}

export interface ChartPoint {
  date: string;
  credited: number;
  paid: number;
  onHold: number;
  balance: number;
}

export interface LedgerResult {
  rows: LedgerRow[];
  kpi: LedgerKPI;
  chartData: ChartPoint[];
}

function roundTwoDP(n: number): number {
  return Math.round(n * 100) / 100;
}

function tds(closing: number): number {
  return roundTwoDP(closing * 0.02);
}

function txnSubline(entry: EntryInput): string | null {
  const parts: string[] = [];
  if (entry.txn_amount != null) parts.push(`₹${entry.txn_amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`);
  if (entry.transaction_id) parts.push(`on plan ${entry.transaction_id}`);
  return parts.length > 0 ? `Last: ${parts.join(' ')}` : null;
}

export function buildLedger(rawEntries: EntryInput[]): LedgerResult {
  // Sort oldest → newest by as_on_date
  const entries = [...rawEntries].sort((a, b) => a.as_on_date.localeCompare(b.as_on_date));

  const rows: LedgerRow[] = [];
  const chartData: ChartPoint[] = [];
  const seenUtrs = new Set<string>();

  let carry = 0;
  let totalEarned = 0;
  let totalPaid = 0;
  let paymentCount = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const closing = entry.closing_amount ?? 0;
    const isFirst = i === 0;
    const isPaid = entry.status === 'Paid';
    const sub = txnSubline(entry);

    let periodCredited = 0;
    let periodPaid = 0;
    let periodOnHold = 0;

    // ── Credit / Opening row ──────────────────────────────────────────────
    const newCredit = closing - carry;

    if (isFirst) {
      // Always show opening balance row (even if 0)
      rows.push({
        as_on_date: entry.as_on_date,
        kind: 'opening',
        label: 'Opening balance',
        credit: closing,
        debit: 0,
        tds: 0,
        net: 0,
        utr: null,
        balance: closing,
        reason: null,
        txnSubline: sub,
      });
      totalEarned += closing;
      periodCredited = closing;
    } else if (newCredit > 0) {
      rows.push({
        as_on_date: entry.as_on_date,
        kind: 'credit',
        label: 'New earnings',
        credit: roundTwoDP(newCredit),
        debit: 0,
        tds: 0,
        net: 0,
        utr: null,
        balance: closing,
        reason: null,
        txnSubline: sub,
      });
      totalEarned += roundTwoDP(newCredit);
      periodCredited = roundTwoDP(newCredit);
    } else if (newCredit < 0) {
      rows.push({
        as_on_date: entry.as_on_date,
        kind: 'adjustment',
        label: 'Adjustment',
        credit: 0,
        debit: roundTwoDP(Math.abs(newCredit)),
        tds: 0,
        net: 0,
        utr: null,
        balance: closing,
        reason: null,
        txnSubline: sub,
      });
    }

    // ── Status row ────────────────────────────────────────────────────────
    if (isPaid) {
      const utr = entry.bank_utr ?? null;
      const isNewPayout = !utr || !seenUtrs.has(utr);
      if (utr) seenUtrs.add(utr);

      const t = tds(closing);
      const n = roundTwoDP(closing - t);

      rows.push({
        as_on_date: entry.as_on_date,
        kind: 'payout',
        label: 'Payout',
        credit: 0,
        debit: closing,
        tds: t,
        net: n,
        utr,
        balance: 0,
        reason: null,
        txnSubline: null,
      });

      if (isNewPayout) {
        totalPaid += n;
        paymentCount += 1;
        periodPaid = closing;
      }

      carry = 0;
    } else {
      rows.push({
        as_on_date: entry.as_on_date,
        kind: 'hold',
        label: `On hold${entry.status_reason ? ' · ' + entry.status_reason : ''}`,
        credit: 0,
        debit: 0,
        tds: 0,
        net: 0,
        utr: null,
        balance: closing,
        reason: entry.status_reason,
        txnSubline: null,
      });
      carry = closing;
      periodOnHold = closing;
    }

    // ── Chart point ───────────────────────────────────────────────────────
    const balanceAfter = isPaid ? 0 : closing;
    chartData.push({
      date: entry.as_on_date,
      credited: roundTwoDP(periodCredited),
      paid: roundTwoDP(periodPaid),
      onHold: roundTwoDP(periodOnHold),
      balance: roundTwoDP(balanceAfter),
    });
  }

  // KPI
  const lastEntry = entries[entries.length - 1];
  const latestBalance = lastEntry
    ? lastEntry.status === 'Paid'
      ? 0
      : (lastEntry.closing_amount ?? 0)
    : 0;

  const kpi: LedgerKPI = {
    currentWallet: roundTwoDP(latestBalance),
    totalEarned: roundTwoDP(totalEarned),
    totalPaid: roundTwoDP(totalPaid),
    paymentCount,
    onHoldAmount: roundTwoDP(latestBalance),
    onHoldReason: lastEntry && lastEntry.status !== 'Paid' ? lastEntry.status_reason : null,
  };

  return { rows, kpi, chartData };
}
