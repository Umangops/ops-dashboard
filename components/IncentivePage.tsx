'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Upload, Download, ChevronLeft, ChevronRight, ChevronDown,
  Search, X, Inbox, Users, IndianRupee, CheckCircle2, XCircle,
} from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import IncentiveImportDialog from './IncentiveImportDialog';
import { maskBankAccount, maskIFSC, maskPAN } from '@/lib/mask';

// ─── types ────────────────────────────────────────────────────────────────────

interface UploadRow { as_on_date: string; row_count: number }

interface EntryRow {
  id: number;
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
  as_on_date: string;
  status: string | null;
  status_reason: string | null;
}

interface Props {
  initialDates: UploadRow[];
  userId: string;
  userName: string;
  isAdmin: boolean;
}

// ─── helpers ──────────────────────────────────────────────────────────────────

const fmtN = (n: number) => n.toLocaleString('en-IN');
const fmtCur = (n: number | null) => {
  if (n === null) return '—';
  return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};
const tds = (c: number | null) => c !== null ? Math.round(c * 0.02 * 100) / 100 : null;
const net = (c: number | null) => { const t = tds(c); return (c !== null && t !== null) ? Math.round((c - t) * 100) / 100 : null; };

function abbreviateReason(r: string): string {
  if (!r) return 'Other';
  const low = r.toLowerCase();
  if (low.includes('ifsc')) return 'IFSC';
  if (low.includes('account')) return 'Account no.';
  if (low.includes('pan')) return 'PAN';
  if (low.includes('bank')) return 'Bank';
  if (low.includes('name')) return 'Name';
  if (low.includes('mobile') || low.includes('phone')) return 'Mobile';
  return r.split(' ')[0];
}

const PAGE_SIZE = 50;

// ─── CSV export ───────────────────────────────────────────────────────────────

function esc(v: unknown): string {
  const s = v === null || v === undefined ? '' : String(v);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
  return s;
}
function csvInject(s: string): string { return /^[=+\-@]/.test(s) ? `'${s}` : s; }

function downloadCSV(rows: EntryRow[], filename: string) {
  const headers = [
    'Executive User ID','Executive Name','Beneficiary Name','Bank Account Number','IFSC Code',
    'Wallet ID','TXN Amount','Closing Amount','TDS (2%)','Net Payable','Nature of TXN',
    'Warranty ID','Serial Number','Channel','Business Name','Customer State','Distributor Name',
    'SO Name','Credit Source','PAN Number','PAN Status','Remarks','Final Status','Bank UTR',
    'Month','Transaction ID','Transaction Date',
  ];
  const csvRows = rows.map((r) => [
    csvInject(r.executive_user_id ?? ''),
    csvInject(r.executive_name ?? ''),
    csvInject(r.beneficiary_name ?? ''),
    csvInject(maskBankAccount(r.bank_account_number ?? '')),
    csvInject(maskIFSC(r.ifsc_code ?? '')),
    csvInject(r.wallet_id ?? ''),
    r.txn_amount ?? '',
    r.closing_amount ?? '',
    tds(r.closing_amount) ?? '',
    net(r.closing_amount) ?? '',
    csvInject(r.nature_of_txn ?? ''),
    csvInject(r.warranty_id ?? ''),
    csvInject(r.serial_number ?? ''),
    csvInject(r.channel ?? ''),
    csvInject(r.business_name ?? ''),
    csvInject(r.customer_state ?? ''),
    csvInject(r.distributor_name ?? ''),
    csvInject(r.so_name ?? ''),
    csvInject(r.credit_source ?? ''),
    csvInject(maskPAN(r.pan_number ?? '')),
    csvInject(r.pan_status ?? ''),
    csvInject(r.remarks ?? ''),
    csvInject(r.final_status ?? ''),
    csvInject(r.bank_utr ?? ''),
    csvInject(r.month ?? ''),
    csvInject(r.transaction_id ?? ''),
    r.transaction_date ? r.transaction_date.slice(0, 10) : '',
  ].map(esc).join(','));

  const blob = new Blob(
    [headers.map(esc).join(',') + '\n', ...csvRows.map((r) => r + '\n')],
    { type: 'text/csv;charset=utf-8;' },
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ─── small components ─────────────────────────────────────────────────────────

function TextFilter({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative">
      <Search size={12} className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder ?? 'Search…'}
        className="h-7 w-full rounded-[5px] border border-line bg-surface pl-6 pr-6 text-xs text-ink placeholder:text-ink-3 focus:border-primary focus:outline-none"
        style={{ minWidth: 90 }}
      />
      {value && (
        <button onClick={() => onChange('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink">
          <X size={11} />
        </button>
      )}
    </div>
  );
}

function DropFilter({ value, onChange, options, placeholder }: {
  value: string; onChange: (v: string) => void; options: string[]; placeholder?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-7 rounded-[5px] border border-line bg-surface pr-6 pl-2 text-xs text-ink focus:border-primary focus:outline-none appearance-none"
      style={{ minWidth: 90, backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%239CA3AF' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 4px center' }}
    >
      <option value="">{placeholder ?? 'All'}</option>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

// ─── main component ───────────────────────────────────────────────────────────

export default function IncentivePage({ initialDates, userId, userName, isAdmin }: Props) {
  const supabase = useMemo(() => createClient(), []);

  const [dates, setDates] = useState<UploadRow[]>(initialDates);
  const [selectedDate, setSelectedDate] = useState<string>(initialDates[0]?.as_on_date ?? '');
  const [allEntries, setAllEntries] = useState<EntryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // filters
  const [globalQ, setGlobalQ] = useState('');
  const [fId, setFId] = useState('');
  const [fName, setFName] = useState('');
  const [fUtr, setFUtr] = useState('');
  const [fChannel, setFChannel] = useState('');
  const [fDistributor, setFDistributor] = useState('');
  const [fStatus, setFStatus] = useState(''); // card-click filter

  // sort
  const [sortCol, setSortCol] = useState<string>('executive_user_id');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // pagination
  const [page, setPage] = useState(0);

  const fetchEntries = useCallback(async (date: string) => {
    if (!date) return;
    setLoading(true);
    const { data } = await supabase
      .from('incentive_entries')
      .select('*')
      .eq('as_on_date', date)
      .order('executive_user_id');
    setAllEntries((data as EntryRow[]) ?? []);
    setGlobalQ(''); setFId(''); setFName(''); setFUtr('');
    setFChannel(''); setFDistributor(''); setFStatus('');
    setPage(0);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { if (selectedDate) fetchEntries(selectedDate); }, [selectedDate, fetchEntries]);

  const refreshDates = useCallback(async () => {
    const { data } = await supabase
      .from('incentive_uploads')
      .select('as_on_date, row_count')
      .order('as_on_date', { ascending: false });
    if (data) setDates(data as UploadRow[]);
  }, [supabase]);

  const handleImportSuccess = useCallback((date: string) => {
    setSelectedDate(date);
    refreshDates();
    fetchEntries(date);
  }, [refreshDates, fetchEntries]);

  // ── derived: filter + sort ────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let rows = allEntries;

    // Global search
    if (globalQ.trim()) {
      const q = globalQ.toLowerCase();
      rows = rows.filter((r) =>
        [r.executive_user_id, r.executive_name, r.beneficiary_name, r.bank_utr, r.pan_number, r.distributor_name]
          .some((v) => v?.toLowerCase().includes(q))
      );
    }

    if (fId.trim()) rows = rows.filter((r) => r.executive_user_id.toLowerCase().includes(fId.toLowerCase()));
    if (fName.trim()) rows = rows.filter((r) => r.executive_name?.toLowerCase().includes(fName.toLowerCase()));
    if (fUtr.trim()) rows = rows.filter((r) => r.bank_utr?.toLowerCase().includes(fUtr.toLowerCase()));
    if (fChannel) rows = rows.filter((r) => r.channel === fChannel);
    if (fDistributor.trim()) rows = rows.filter((r) => r.distributor_name?.toLowerCase().includes(fDistributor.toLowerCase()));
    if (fStatus === 'Paid') rows = rows.filter((r) => r.status === 'Paid');
    else if (fStatus === 'Not to release') rows = rows.filter((r) => r.status !== 'Paid' && r.status !== null);

    // Sort
    rows = [...rows].sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortCol] ?? '';
      const bv = (b as unknown as Record<string, unknown>)[sortCol] ?? '';
      const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return rows;
  }, [allEntries, globalQ, fId, fName, fUtr, fChannel, fDistributor, fStatus, sortCol, sortDir]);

  // ── dropdown options ──────────────────────────────────────────────────────
  const channelOptions = useMemo(() => [...new Set(allEntries.map((r) => r.channel).filter(Boolean) as string[])].sort(), [allEntries]);
  const monthOptions = useMemo(() => [...new Set(allEntries.map((r) => r.month).filter(Boolean) as string[])].sort(), [allEntries]);

  // ── cards data — always from full dataset, not affected by status filter ──
  const paidRows = useMemo(() => allEntries.filter((r) => r.status === 'Paid'), [allEntries]);
  const notRelRows = useMemo(() => allEntries.filter((r) => r.status !== 'Paid' && r.status !== null), [allEntries]);

  const totalClosing = useMemo(() => filtered.reduce((s, r) => s + (r.closing_amount ?? 0), 0), [filtered]);
  const paidNet = useMemo(() => paidRows.reduce((s, r) => s + (net(r.closing_amount) ?? 0), 0), [paidRows]);
  const notRelClosing = useMemo(() => notRelRows.reduce((s, r) => s + (r.closing_amount ?? 0), 0), [notRelRows]);

  const reasonBreakdown = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of notRelRows) {
      const label = r.status_reason?.trim()
        ? abbreviateReason(r.status_reason)
        : (r.status ?? 'Other');
      counts[label] = (counts[label] ?? 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [notRelRows]);

  // ── sort toggle ───────────────────────────────────────────────────────────
  const toggleSort = (col: string) => {
    if (sortCol === col) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortCol(col); setSortDir('asc'); }
    setPage(0);
  };
  const SortIcon = ({ col }: { col: string }) => {
    if (sortCol !== col) return <ChevronDown size={12} className="text-ink-3 opacity-40" />;
    return sortDir === 'asc' ? <ChevronDown size={12} className="text-primary" /> : <ChevronLeft size={12} className="text-primary rotate-90" />;
  };

  // ── pagination ────────────────────────────────────────────────────────────
  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const pageRows = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const goPage = (p: number) => { setPage(Math.max(0, Math.min(p, totalPages - 1))); };

  const hasFilters = !!(globalQ || fId || fName || fUtr || fChannel || fDistributor || fStatus);

  const clearFilters = () => {
    setGlobalQ(''); setFId(''); setFName(''); setFUtr('');
    setFChannel(''); setFDistributor(''); setFStatus('');
    setPage(0);
  };

  // ── card click filter ─────────────────────────────────────────────────────
  const toggleCardFilter = (status: string) => {
    setFStatus((s) => (s === status ? '' : status));
    setPage(0);
  };

  return (
    <>
      <IncentiveImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onSuccess={handleImportSuccess}
        userId={userId}
        userName={userName}
      />

      <div className="flex flex-col gap-4">
        {/* ── Header ── */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            <h1 className="text-xl font-semibold text-ink">Incentive</h1>
            {/* File selector */}
            {dates.length > 0 && (
              <div className="relative flex items-center gap-1.5">
                <span className="text-xs text-ink-3 hidden sm:inline">File:</span>
                <div className="relative">
                  <select
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="h-8 rounded-[6px] border border-line bg-surface pl-3 pr-8 text-sm font-medium text-ink focus:border-primary focus:outline-none appearance-none"
                    style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239CA3AF' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`, backgroundRepeat: 'no-repeat', backgroundPosition: 'right 8px center' }}
                  >
                    {dates.map((d) => (
                      <option key={d.as_on_date} value={d.as_on_date}>
                        {format(parseISO(d.as_on_date), 'd MMM yyyy')} ({fmtN(d.row_count)} executives)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {filtered.length > 0 && (
              <button
                onClick={() => downloadCSV(filtered, `Incentive_Export_${selectedDate}.csv`)}
                className="flex h-9 items-center gap-1.5 rounded-[8px] border border-line bg-surface px-3 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
              >
                <Download size={14} />
                Export CSV
              </button>
            )}
            {isAdmin && (
              <button
                onClick={() => setImportOpen(true)}
                className="flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
              >
                <Upload size={15} />
                Import
              </button>
            )}
          </div>
        </div>

        {/* ── Empty state ── */}
        {dates.length === 0 && (
          <div className="flex flex-col items-center justify-center gap-4 rounded-[12px] border border-dashed border-line bg-surface py-24">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-subtle">
              <IndianRupee size={24} className="text-ink-3" />
            </div>
            <div className="text-center">
              <p className="text-sm font-medium text-ink">No incentive data yet</p>
              <p className="mt-1 text-xs text-ink-3">Click Import to upload the finance file.</p>
            </div>
            {isAdmin && (
              <button
                onClick={() => setImportOpen(true)}
                className="flex h-9 items-center gap-2 rounded-[8px] bg-primary px-4 text-sm font-medium text-white hover:bg-primary-dark transition-colors"
              >
                <Upload size={15} />Import
              </button>
            )}
          </div>
        )}

        {dates.length > 0 && (
          <>
            {/* ── Summary cards ── */}
            {!loading && (
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {/* Total */}
                <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Users size={14} className="text-ink-3" />
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Total Executives</p>
                  </div>
                  <p className="mt-1.5 text-2xl font-semibold tabular-nums text-ink">{fmtN(filtered.length)}</p>
                  <p className="mt-0.5 text-xs text-ink-3">{fmtCur(totalClosing)} wallet</p>
                </div>

                {/* Wallet Amount */}
                <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
                  <div className="flex items-center gap-2">
                    <IndianRupee size={14} className="text-ink-3" />
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">Wallet Amount</p>
                  </div>
                  <p className="mt-1.5 text-xl font-semibold tabular-nums text-ink">{fmtCur(totalClosing)}</p>
                  <p className="mt-0.5 text-xs text-ink-3">sum of closing balances</p>
                </div>

                {/* Paid */}
                <button
                  onClick={() => toggleCardFilter('Paid')}
                  className={`rounded-[10px] border px-4 py-3 text-left transition-colors ${
                    fStatus === 'Paid'
                      ? 'border-success bg-success/10'
                      : 'border-success/30 bg-success/5 hover:border-success/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <CheckCircle2 size={14} className="text-success" />
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-success">Paid</p>
                  </div>
                  <p className="mt-1.5 text-2xl font-semibold tabular-nums text-success">{fmtN(paidRows.length)}</p>
                  <p className="mt-0.5 text-xs text-success/80">{fmtCur(paidNet)} net</p>
                </button>

                {/* Not Released */}
                <button
                  onClick={() => toggleCardFilter('Not to release')}
                  className={`rounded-[10px] border px-4 py-3 text-left transition-colors ${
                    fStatus === 'Not to release'
                      ? 'border-danger bg-danger/10'
                      : 'border-danger/30 bg-danger/5 hover:border-danger/60'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <XCircle size={14} className="text-danger" />
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-danger">Not Released</p>
                  </div>
                  <p className="mt-1.5 text-2xl font-semibold tabular-nums text-danger">{fmtN(notRelRows.length)}</p>
                  {reasonBreakdown.length > 0 && (
                    <p className="mt-0.5 truncate text-[10px] text-danger/70">
                      {reasonBreakdown.map(([r, c]) => `${r} ${c}`).join(' · ')}
                    </p>
                  )}
                </button>
              </div>
            )}

            {/* ── Global search + filter row ── */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1" style={{ minWidth: 180 }}>
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
                <input
                  value={globalQ}
                  onChange={(e) => { setGlobalQ(e.target.value); setPage(0); }}
                  placeholder="Search by ID, name, UTR, PAN, beneficiary…"
                  className="h-9 w-full rounded-[8px] border border-line bg-surface pl-9 pr-8 text-sm text-ink placeholder:text-ink-3 focus:border-primary focus:outline-none"
                />
                {globalQ && (
                  <button onClick={() => setGlobalQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink">
                    <X size={14} />
                  </button>
                )}
              </div>
              {hasFilters && (
                <button
                  onClick={clearFilters}
                  className="flex h-9 items-center gap-1.5 rounded-[8px] border border-line px-3 text-sm text-ink-2 hover:border-line-strong hover:text-ink"
                >
                  <X size={13} /> Clear filters
                </button>
              )}
              {filtered.length !== allEntries.length && (
                <span className="text-xs text-ink-3">
                  {fmtN(filtered.length)} of {fmtN(allEntries.length)} shown
                </span>
              )}
            </div>

            {/* ── Loading ── */}
            {loading && (
              <div className="flex items-center justify-center py-20">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-primary" />
              </div>
            )}

            {/* ── Desktop table ── */}
            {!loading && (
              <div className="hidden overflow-hidden rounded-[10px] border border-line bg-surface md:block">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs" style={{ minWidth: 900 }}>
                    <thead>
                      {/* Filter row */}
                      <tr className="border-b border-line bg-canvas">
                        <td className="px-2 py-1.5"><TextFilter value={fId} onChange={(v) => { setFId(v); setPage(0); }} placeholder="ID…" /></td>
                        <td className="px-2 py-1.5"><TextFilter value={fName} onChange={(v) => { setFName(v); setPage(0); }} placeholder="Name…" /></td>
                        <td className="px-2 py-1.5">
                          <DropFilter value={fChannel} onChange={(v) => { setFChannel(v); setPage(0); }} options={channelOptions} placeholder="All channels" />
                        </td>
                        <td className="px-2 py-1.5">
                          <TextFilter value={fDistributor} onChange={(v) => { setFDistributor(v); setPage(0); }} placeholder="Distributor…" />
                        </td>
                        <td className="px-2 py-1.5" /><td className="px-2 py-1.5" /><td className="px-2 py-1.5" />
                        <td className="px-2 py-1.5">
                          <DropFilter value={fStatus} onChange={(v) => { setFStatus(v); setPage(0); }} options={['Paid', 'Not to release']} placeholder="All" />
                        </td>
                        <td className="px-2 py-1.5"><TextFilter value={fUtr} onChange={(v) => { setFUtr(v); setPage(0); }} placeholder="UTR / Reason…" /></td>
                      </tr>
                      {/* Header row */}
                      <tr className="border-b border-line bg-subtle">
                        {[
                          { col: 'executive_user_id', label: 'Executive ID' },
                          { col: 'executive_name',    label: 'Name' },
                          { col: 'channel',           label: 'Channel' },
                          { col: 'distributor_name',  label: 'Distributor Name' },
                          { col: 'closing_amount',    label: 'Closing' },
                          { col: '_tds',              label: 'TDS (2%)' },
                          { col: '_net',              label: 'Net Payable' },
                          { col: 'status',            label: 'Final Status' },
                          { col: 'bank_utr',          label: 'UTR / Reason' },
                        ].map(({ col, label }) => (
                          <th
                            key={col}
                            onClick={() => !col.startsWith('_') && toggleSort(col)}
                            className={`px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3 whitespace-nowrap select-none ${!col.startsWith('_') ? 'cursor-pointer hover:text-ink' : ''}`}
                          >
                            <span className="flex items-center gap-1">
                              {label}
                              {!col.startsWith('_') && <SortIcon col={col} />}
                            </span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.length === 0 && (
                        <tr>
                          <td colSpan={9} className="px-4 py-14 text-center">
                            <div className="flex flex-col items-center gap-3">
                              <Inbox size={28} className="text-ink-3" />
                              <p className="text-sm text-ink-3">No entries match your filters.</p>
                              {hasFilters && (
                                <button onClick={clearFilters} className="text-xs text-primary hover:underline">Clear filters</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                      {pageRows.map((row) => {
                        const t = tds(row.closing_amount);
                        const n = net(row.closing_amount);
                        const isPaid = row.status === 'Paid';
                        return (
                          <tr key={row.id} className="border-b border-line last:border-0 transition-colors hover:bg-canvas">
                            <td className="px-3 py-2 font-mono whitespace-nowrap">
                              <Link
                                href={`/incentive/${encodeURIComponent(row.executive_user_id)}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {row.executive_user_id}
                              </Link>
                            </td>
                            <td className="px-3 py-2 text-ink max-w-[140px] truncate" title={row.executive_name ?? ''}>{row.executive_name ?? '—'}</td>
                            <td className="px-3 py-2 text-ink-2 whitespace-nowrap">{row.channel ?? '—'}</td>
                            <td className="px-3 py-2 text-ink-2 max-w-[140px] truncate" title={row.distributor_name ?? ''}>{row.distributor_name ?? '—'}</td>
                            <td className="px-3 py-2 tabular-nums text-ink whitespace-nowrap">{fmtCur(row.closing_amount)}</td>
                            <td className="px-3 py-2 tabular-nums text-warning whitespace-nowrap">
                              {isPaid && t !== null ? fmtCur(t) : '—'}
                            </td>
                            <td className="px-3 py-2 tabular-nums font-medium text-primary whitespace-nowrap">
                              {isPaid && n !== null ? fmtCur(n) : '—'}
                            </td>
                            <td className="px-3 py-2">
                              {row.status ? (
                                <span className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                                  isPaid ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
                                }`}>
                                  {isPaid ? 'Paid' : 'Not to release'}
                                </span>
                              ) : '—'}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              {isPaid
                                ? <span className="font-mono text-ink-2">{row.bank_utr ?? '—'}</span>
                                : <span className="text-[10px] text-ink-3 truncate max-w-[160px] block" title={row.status_reason ?? ''}>{row.status_reason ?? '—'}</span>
                              }
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-line px-4 py-3">
                    <p className="text-xs text-ink-3">
                      {fmtN(page * PAGE_SIZE + 1)}–{fmtN(Math.min((page + 1) * PAGE_SIZE, filtered.length))} of {fmtN(filtered.length)}
                    </p>
                    <div className="flex items-center gap-1">
                      <button onClick={() => goPage(page - 1)} disabled={page === 0}
                        className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-line text-ink-3 transition-colors hover:bg-subtle disabled:opacity-40">
                        <ChevronLeft size={14} />
                      </button>
                      <span className="px-2 text-xs text-ink">{page + 1} / {totalPages}</span>
                      <button onClick={() => goPage(page + 1)} disabled={page >= totalPages - 1}
                        className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-line text-ink-3 transition-colors hover:bg-subtle disabled:opacity-40">
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* ── Mobile cards ── */}
            {!loading && (
              <div className="flex flex-col gap-3 md:hidden">
                {pageRows.length === 0 && (
                  <div className="flex flex-col items-center gap-3 py-16">
                    <Inbox size={28} className="text-ink-3" />
                    <p className="text-sm text-ink-3">No entries match your filters.</p>
                    {hasFilters && <button onClick={clearFilters} className="text-xs text-primary hover:underline">Clear filters</button>}
                  </div>
                )}
                {pageRows.map((row) => {
                  const isPaid = row.status === 'Paid';
                  const n = net(row.closing_amount);
                  return (
                    <div key={row.id} className="rounded-[10px] border border-line bg-surface p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-medium text-ink-3">Executive ID</p>
                          <Link
                            href={`/incentive/${encodeURIComponent(row.executive_user_id)}`}
                            className="font-mono text-sm font-semibold text-primary hover:underline"
                          >
                            {row.executive_user_id}
                          </Link>
                        </div>
                        {row.status && (
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            isPaid ? 'bg-success/10 text-success' : 'bg-danger/10 text-danger'
                          }`}>
                            {isPaid ? 'Paid' : 'Not released'}
                          </span>
                        )}
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5">
                        {[
                          ['Name', row.executive_name],
                          ['Channel', row.channel],
                          ['Distributor', row.distributor_name],
                          ['Closing', fmtCur(row.closing_amount)],
                          ['Net Payable', isPaid ? fmtCur(n) : '—'],
                          ['Bank UTR', row.bank_utr],
                        ].map(([label, val]) => (
                          <div key={label as string} className="min-w-0">
                            <p className="text-[10px] font-medium text-ink-3">{label}</p>
                            <p className="truncate text-sm text-ink">{val || '—'}</p>
                          </div>
                        ))}
                      </div>
                      {!isPaid && row.status_reason && (
                        <p className="mt-2 text-[11px] text-danger/80">{row.status_reason}</p>
                      )}
                    </div>
                  );
                })}

                {totalPages > 1 && (
                  <div className="flex items-center justify-center gap-2 py-2">
                    <button onClick={() => goPage(page - 1)} disabled={page === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line text-ink-3 disabled:opacity-40">
                      <ChevronLeft size={15} />
                    </button>
                    <span className="text-sm text-ink">{page + 1} / {totalPages}</span>
                    <button onClick={() => goPage(page + 1)} disabled={page >= totalPages - 1}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-line text-ink-3 disabled:opacity-40">
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );
}
