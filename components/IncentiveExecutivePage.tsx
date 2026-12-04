'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft, ChevronDown, ChevronUp,
  Wallet, TrendingUp, CheckCircle2, Clock,
  User, IndianRupee, Download,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, Line, ComposedChart, ResponsiveContainer,
} from 'recharts';
import { buildLedger, type LedgerRow } from '@/lib/incentive-ledger';

// ─── types ────────────────────────────────────────────────────────────────────

interface EntryRow {
  id: number;
  as_on_date: string;
  executive_user_id: string;
  executive_name: string | null;
  beneficiary_name: string | null;
  bank_account_number: string | null;
  ifsc_code: string | null;
  wallet_id: string | null;
  txn_amount: number | null;
  closing_amount: number | null;
  nature_of_txn: string | null;
  warranty_id: string | null;
  serial_number: string | null;
  channel: string | null;
  business_name: string | null;
  customer_state: string | null;
  distributor_name: string | null;
  so_name: string | null;
  credit_source: string | null;
  pan_number: string | null;
  pan_status: string | null;
  remarks: string | null;
  final_status: string | null;
  bank_utr: string | null;
  month: string | null;
  transaction_id: string | null;
  transaction_date: string | null;
  status: string | null;
  status_reason: string | null;
}

interface Props {
  executiveId: string;
  entries: EntryRow[];
  uploadCount: number;
  isAdmin: boolean;
}

// ─── helpers ──────────────────────────────────────────────────────────────────

const fmtD = (s: string) => { try { return format(parseISO(s), 'd MMM yyyy'); } catch { return s; } };
const fmtCur = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtCurShort = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 });

function Initials({ name }: { name: string }) {
  const parts = name.trim().split(/\s+/);
  const letters = parts.length >= 2
    ? parts[0][0] + parts[parts.length - 1][0]
    : name.slice(0, 2);
  return (
    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-bold text-white">
      {letters.toUpperCase()}
    </div>
  );
}

function KPICard({ icon: Icon, label, value, sub, colorClass = 'text-ink' }: {
  icon: React.ElementType; label: string; value: string; sub?: string; colorClass?: string;
}) {
  return (
    <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
      <div className="flex items-center gap-2">
        <Icon size={14} className="text-ink-3" />
        <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{label}</p>
      </div>
      <p className={`mt-1.5 text-xl font-semibold tabular-nums ${colorClass}`}>{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-3">{sub}</p>}
    </div>
  );
}

function StatusBadge({ status }: { status: string | null }) {
  if (!status) return null;
  const isPaid = status === 'Paid';
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
      isPaid ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
    }`}>
      {status}
    </span>
  );
}

function LedgerKindBadge({ row }: { row: LedgerRow }) {
  const styles: Record<string, string> = {
    opening: 'bg-primary/10 text-primary',
    credit: 'bg-success/10 text-success',
    adjustment: 'bg-warning/10 text-warning',
    payout: 'bg-primary/10 text-primary',
    hold: 'bg-danger/10 text-danger',
  };
  const cls = styles[row.kind] ?? 'bg-subtle text-ink-2';
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${cls}`}>
      {row.label}
    </span>
  );
}

async function exportPassbookXLSX(rows: LedgerRow[], executiveId: string, name: string | null) {
  const XLSX = await import('xlsx');
  const headers = ['Date', 'Entry', 'Amount', 'TDS', 'Net to Bank', 'UTR', 'Balance'];
  const dataRows = rows.map((r) => [
    fmtD(r.as_on_date),
    r.label,
    r.credit > 0 ? r.credit : r.debit > 0 ? -r.debit : 0,
    r.tds > 0 ? r.tds : '',
    r.net > 0 ? r.net : '',
    r.utr ?? '',
    r.balance,
  ]);
  const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Passbook');
  const safeName = (name ?? executiveId).replace(/[^a-zA-Z0-9 _-]/g, '').trim() || executiveId;
  XLSX.writeFile(wb, `Passbook_${safeName}_${executiveId}.xlsx`);
}

const CHART_COLORS = {
  credited: '#2563EB',
  paid: '#16A34A',
  onHold: '#D97706',
  balance: '#7C3AED',
};

// ─── main component ───────────────────────────────────────────────────────────

export default function IncentiveExecutivePage({ executiveId, entries, uploadCount }: Props) {
  const [allDataOpen, setAllDataOpen] = useState(false);

  // Use latest entry for header info (most recent upload date)
  const sortedEntries = useMemo(
    () => [...entries].sort((a, b) => a.as_on_date.localeCompare(b.as_on_date)),
    [entries],
  );
  const latest = sortedEntries[sortedEntries.length - 1];
  const first = sortedEntries[0];

  // Passbook
  const { rows: ledgerRows, kpi, chartData } = useMemo(
    () => buildLedger(sortedEntries.map((e) => ({
      as_on_date: e.as_on_date,
      closing_amount: e.closing_amount,
      status: e.status,
      status_reason: e.status_reason,
      bank_utr: e.bank_utr,
      txn_amount: e.txn_amount,
      transaction_id: e.transaction_id,
      transaction_date: e.transaction_date,
    }))),
    [sortedEntries],
  );

  const panStatus = latest?.pan_status ?? null;
  const panOperative = panStatus?.toLowerCase().includes('operative') && !panStatus?.toLowerCase().includes('inoperative');

  // All-fields grid for latest entry
  const allFields: [string, string | number | null][] = [
    ['Executive User ID', latest?.executive_user_id],
    ['Executive Name', latest?.executive_name],
    ['Beneficiary Name', latest?.beneficiary_name],
    ['Bank Account', latest?.bank_account_number],
    ['IFSC Code', latest?.ifsc_code],
    ['Wallet ID', latest?.wallet_id],
    ['TXN Amount', latest?.txn_amount],
    ['Closing Amount', latest?.closing_amount],
    ['Nature of TXN', latest?.nature_of_txn],
    ['Channel', latest?.business_name ?? latest?.channel],
    ['Business Name', latest?.business_name],
    ['Distributor Name', latest?.distributor_name],
    ['SO Name', latest?.so_name],
    ['Credit Source', latest?.credit_source],
    ['PAN Number', latest?.pan_number],
    ['PAN Status', latest?.pan_status],
    ['Remarks', latest?.remarks],
    ['Final Status', latest?.final_status],
    ['Bank UTR', latest?.bank_utr],
    ['Month', latest?.month],
    ['Transaction ID', latest?.transaction_id],
    ['Transaction Date', latest?.transaction_date ? latest.transaction_date.slice(0, 10) : null],
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* ── Back button ── */}
      <div>
        <Link
          href="/incentive"
          className="inline-flex items-center gap-1.5 text-sm text-ink-2 hover:text-ink transition-colors"
        >
          <ArrowLeft size={15} />
          Back to Incentive Records
        </Link>
      </div>

      {/* ── 1. HEADER CARD ── */}
      <div className="rounded-[12px] border border-line bg-surface p-5">
        <div className="flex flex-wrap items-start gap-4">
          <Initials name={latest?.executive_name ?? executiveId} />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-ink">{latest?.executive_name ?? '—'}</h1>
              <span className="rounded-full bg-subtle px-2.5 py-0.5 text-xs font-mono font-semibold text-ink-2">
                ID {executiveId}
              </span>
              {panStatus && (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  panOperative ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
                }`}>
                  {panOperative ? 'PAN Operative' : 'PAN ' + (panStatus || 'Missing')}
                </span>
              )}
              <StatusBadge status={latest?.status ?? null} />
            </div>

            {/* One-liner: channel, distributor, SO, state */}
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-ink-2">
              {latest?.business_name && <span>{latest.business_name}</span>}
              {latest?.distributor_name && <><span className="text-line-strong">·</span><span>{latest.distributor_name}</span></>}
              {latest?.so_name && <><span className="text-line-strong">·</span><span>SO: {latest.so_name}</span></>}
              {latest?.customer_state && <><span className="text-line-strong">·</span><span>{latest.customer_state}</span></>}
            </p>

            {/* Beneficiary · wallet */}
            <p className="mt-0.5 text-xs text-ink-3">
              {[latest?.beneficiary_name, latest?.wallet_id ? `Wallet ${latest.wallet_id}` : null]
                .filter(Boolean).join(' · ') || '—'}
            </p>
          </div>

          {/* Right: tracked since */}
          <div className="text-right text-xs text-ink-3 shrink-0">
            <p>Tracked since {fmtD(first?.as_on_date)}</p>
            <p>{uploadCount} upload{uploadCount !== 1 ? 's' : ''} total · {entries.length} entr{entries.length !== 1 ? 'ies' : 'y'}</p>
          </div>
        </div>
      </div>

      {/* ── 3. KPI CARDS ── */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KPICard
          icon={Wallet}
          label="Current Wallet"
          value={fmtCur(kpi.currentWallet)}
          sub="balance after latest upload"
          colorClass={kpi.currentWallet > 0 ? 'text-warning' : 'text-ink'}
        />
        <KPICard
          icon={TrendingUp}
          label="Total Earned"
          value={fmtCur(kpi.totalEarned)}
          sub="opening + new earnings"
        />
        <KPICard
          icon={CheckCircle2}
          label="Total Paid (Net)"
          value={fmtCur(kpi.totalPaid)}
          sub={`${kpi.paymentCount} payment${kpi.paymentCount !== 1 ? 's' : ''}`}
          colorClass="text-success"
        />
        <KPICard
          icon={Clock}
          label="On Hold Now"
          value={kpi.onHoldAmount > 0 ? fmtCur(kpi.onHoldAmount) : '₹0.00'}
          sub={kpi.onHoldReason ?? (kpi.onHoldAmount === 0 ? 'Nothing on hold' : 'Unknown reason')}
          colorClass={kpi.onHoldAmount > 0 ? 'text-danger' : 'text-ink-3'}
        />
      </div>

      {/* ── 4. CHART ── */}
      {chartData.length > 1 && (
        <div className="rounded-[12px] border border-line bg-surface p-5">
          <h2 className="mb-4 text-sm font-semibold text-ink">Upload History</h2>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--color-line)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(d) => { try { return format(parseISO(d), 'd MMM'); } catch { return d; } }}
                  tick={{ fontSize: 11, fill: 'var(--color-ink-3)' }}
                />
                <YAxis
                  tickFormatter={(v) => fmtCurShort(v as number)}
                  tick={{ fontSize: 11, fill: 'var(--color-ink-3)' }}
                  width={70}
                />
                <Tooltip
                  formatter={(val, name) => [fmtCur(Number(val ?? 0)), String(name)]}
                  labelFormatter={(l) => { try { return format(parseISO(l as string), 'd MMM yyyy'); } catch { return l; } }}
                  contentStyle={{ fontSize: 12, border: '1px solid var(--color-line)', borderRadius: 8 }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="credited" name="Credited" fill={CHART_COLORS.credited} radius={[3, 3, 0, 0]} />
                <Bar dataKey="paid" name="Paid" fill={CHART_COLORS.paid} radius={[3, 3, 0, 0]} />
                <Bar dataKey="onHold" name="On Hold" fill={CHART_COLORS.onHold} radius={[3, 3, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="balance"
                  name="Wallet balance"
                  stroke={CHART_COLORS.balance}
                  strokeWidth={2}
                  strokeDasharray="5 3"
                  dot={{ r: 3, fill: CHART_COLORS.balance }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ── 2 + 5. PASSBOOK TABLE ── */}
      <div className="rounded-[12px] border border-line bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink">Passbook</h2>
            <p className="text-xs text-ink-3">Oldest first · all upload files</p>
          </div>
          <button
            onClick={() => exportPassbookXLSX(ledgerRows, executiveId, latest?.executive_name ?? null)}
            className="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-xs text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            <Download size={13} />
            Export Excel
          </button>
        </div>

        {/* Desktop passbook */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-sm" style={{ minWidth: 820 }}>
            <thead>
              <tr className="border-b border-line bg-subtle">
                {['Date · File', 'Entry', 'Amount', 'TDS', 'Net to Bank', 'UTR', 'Balance'].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ledgerRows.map((row, i) => (
                <tr key={i} className="border-b border-line last:border-0 hover:bg-canvas transition-colors">
                  <td className="px-4 py-2.5 text-xs text-ink-3 whitespace-nowrap">{fmtD(row.as_on_date)}</td>
                  <td className="px-4 py-2.5">
                    <LedgerKindBadge row={row} />
                    {row.txnSubline && (
                      <p className="mt-0.5 text-[10px] text-ink-3">{row.txnSubline}</p>
                    )}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums whitespace-nowrap">
                    {row.credit > 0 && (
                      <span className="text-success font-medium">+{fmtCur(row.credit)}</span>
                    )}
                    {row.debit > 0 && row.kind !== 'payout' && (
                      <span className="text-danger font-medium">−{fmtCur(row.debit)}</span>
                    )}
                    {row.kind === 'payout' && (
                      <span className="text-ink font-medium">−{fmtCur(row.debit)}</span>
                    )}
                    {row.credit === 0 && row.debit === 0 && '—'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-warning whitespace-nowrap">
                    {row.tds > 0 ? fmtCur(row.tds) : '—'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums font-medium text-primary whitespace-nowrap">
                    {row.net > 0 ? fmtCur(row.net) : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-ink-2 whitespace-nowrap">
                    {row.utr ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums font-semibold text-ink whitespace-nowrap">
                    {fmtCur(row.balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile passbook cards */}
        <div className="flex flex-col gap-3 p-4 md:hidden">
          {ledgerRows.map((row, i) => (
            <div key={i} className="rounded-[8px] border border-line bg-canvas p-3">
              <div className="flex items-start justify-between gap-2">
                <LedgerKindBadge row={row} />
                <span className="text-xs text-ink-3">{fmtD(row.as_on_date)}</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                {row.credit > 0 && (
                  <div><p className="text-[10px] text-ink-3">Amount</p>
                    <p className="font-medium text-success">+{fmtCur(row.credit)}</p></div>
                )}
                {row.debit > 0 && (
                  <div><p className="text-[10px] text-ink-3">Paid out</p>
                    <p className="font-medium text-ink">−{fmtCur(row.debit)}</p></div>
                )}
                {row.tds > 0 && (
                  <div><p className="text-[10px] text-ink-3">TDS</p>
                    <p className="text-warning">{fmtCur(row.tds)}</p></div>
                )}
                {row.net > 0 && (
                  <div><p className="text-[10px] text-ink-3">Net to bank</p>
                    <p className="font-medium text-primary">{fmtCur(row.net)}</p></div>
                )}
                <div><p className="text-[10px] text-ink-3">Balance</p>
                  <p className="font-semibold text-ink">{fmtCur(row.balance)}</p></div>
                {row.utr && (
                  <div><p className="text-[10px] text-ink-3">UTR</p>
                    <p className="font-mono text-xs text-ink-2">{row.utr}</p></div>
                )}
              </div>
              {row.txnSubline && <p className="mt-1 text-[10px] text-ink-3">{row.txnSubline}</p>}
            </div>
          ))}
        </div>
      </div>

      {/* ── 6. LATEST RECORD ── */}
      <div className="rounded-[12px] border border-line bg-surface">
        <div className="border-b border-line px-5 py-4">
          <div className="flex items-center gap-2">
            <User size={15} className="text-ink-3" />
            <h2 className="text-sm font-semibold text-ink">Latest Record</h2>
            <span className="text-xs text-ink-3">({fmtD(latest?.as_on_date)})</span>
          </div>
        </div>
        <div className="p-5">
          {/* Key fields grid */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
            {[
              ['Transaction ID', latest?.transaction_id],
              ['Transaction Date', latest?.transaction_date ? latest.transaction_date.slice(0, 10) : null],
              ['Credit Source', latest?.credit_source],
              ['Bank Account', latest?.bank_account_number],
              ['IFSC Code', latest?.ifsc_code],
              ['PAN Number', latest?.pan_number],
            ].map(([label, val]) => (
              <div key={label as string}>
                <p className="text-[10px] font-medium uppercase tracking-wide text-ink-3">{label}</p>
                <p className="mt-0.5 text-sm font-medium text-ink break-all">{val || '—'}</p>
              </div>
            ))}
          </div>

          {/* Collapsible all 25 fields */}
          <div className="mt-5 border-t border-line pt-4">
            <button
              onClick={() => setAllDataOpen((o) => !o)}
              className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
            >
              {allDataOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              {allDataOpen ? 'Hide' : 'Show'} all 25 fields
            </button>

            {allDataOpen && (
              <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-4">
                {allFields.map(([label, val]) => (
                  <div key={label as string}>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-ink-3">{label}</p>
                    <p className="mt-0.5 text-sm text-ink break-all">{val !== null && val !== undefined ? String(val) : '—'}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom spacer */}
      <div className="h-6" />
    </div>
  );
}
