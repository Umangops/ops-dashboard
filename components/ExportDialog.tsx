'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format, parseISO, isValid, subMonths } from 'date-fns';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Modal from '@/components/ui/Modal';
import { countBrand, getMaxDate } from '@/lib/query';
import { exportBrand, MAX_XLSX_ROWS, MAX_EXPORT_ROWS } from '@/lib/export';
import type { ExportFormat, ExportColumns } from '@/lib/export';
import type { BrandConfig } from '@/lib/brands/types';
import type { Filters } from '@/lib/query';

function sanitizeFilename(s: string): string {
  return s
    .replace(/[^a-zA-Z0-9 _-]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function shortDate(iso: string): string {
  try {
    const d = parseISO(iso);
    return isValid(d) ? format(d, 'ddMMMyyyy') : '';
  } catch { return ''; }
}

function buildDefaultFilename(brand: BrandConfig, filters: Filters): string {
  const parts: string[] = [brand.label];

  if (filters.q?.trim()) {
    const q = sanitizeFilename(filters.q.trim()).slice(0, 20);
    if (q) parts.push(q);
  }

  let fieldCount = 0;
  for (const col of brand.columns) {
    if (fieldCount >= 2) break;
    const val = filters[col.field];
    if (!val) continue;
    const s = sanitizeFilename(val).slice(0, 20);
    if (s) { parts.push(s); fieldCount++; }
  }

  const { dateFrom, dateTo } = filters;
  if (dateFrom || dateTo) {
    const f = dateFrom ? shortDate(dateFrom) : '';
    const t = dateTo ? shortDate(dateTo) : '';
    if (f && t) parts.push(`${f}-${t}`);
    else if (f) parts.push(f);
    else if (t) parts.push(t);
  }

  parts.push(format(new Date(), 'ddMMMyyyy'));
  return parts.join('_');
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  brand: BrandConfig;
  filters: Filters;
}

type Phase = 'idle' | 'fetching' | 'error';

export default function ExportDialog({ open, onClose, onSuccess, brand, filters }: Props) {
  const supabase = useMemo(() => createClient(), []);
  const cancelledRef = useRef(false);

  const [count, setCount] = useState<number | null>(null);
  const [fmt, setFmt] = useState<ExportFormat>('xlsx');
  const [cols, setCols] = useState<ExportColumns>('dashboard');
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState({ msg: '', pct: 0 });
  const [errorMsg, setErrorMsg] = useState('');
  const [cutoffDate, setCutoffDate] = useState<string | null>(null);
  const [latestDate, setLatestDate] = useState<string | null>(null);
  const [filename, setFilename] = useState('');

  // Effective filters: user filters + 3-month cutoff applied automatically
  const exportFilters = useMemo<Filters>(() => {
    if (!cutoffDate) return filters;
    const existing = filters.dateFrom;
    const useCutoff = !existing || existing < cutoffDate;
    return useCutoff ? { ...filters, dateFrom: cutoffDate } : filters;
  }, [filters, cutoffDate]);

  const forceCsv = (count ?? 0) > MAX_XLSX_ROWS;

  // Auto-switch to CSV when count exceeds Excel limit
  useEffect(() => {
    if (forceCsv) setFmt('csv');
  }, [forceCsv]);

  // Fetch max date + count whenever dialog opens (or filters change while open)
  useEffect(() => {
    if (!open) return;
    setCount(null);
    setCutoffDate(null);
    setLatestDate(null);
    setFilename(buildDefaultFilename(brand, filters));

    getMaxDate(supabase, brand).then((maxDate) => {
      let cutoff: string | null = null;
      if (maxDate) {
        const d = parseISO(maxDate);
        if (isValid(d)) {
          cutoff = format(subMonths(d, 3), 'yyyy-MM-dd');
          setLatestDate(format(d, 'd MMM yyyy'));
        }
      }
      setCutoffDate(cutoff);

      const effectiveFilters: Filters = cutoff
        ? { ...filters, dateFrom: (!filters.dateFrom || filters.dateFrom < cutoff) ? cutoff : filters.dateFrom }
        : filters;
      countBrand(supabase, brand, effectiveFilters).then((n) =>
        setCount(Math.min(n, MAX_EXPORT_ROWS)),
      );
    });
  }, [open, supabase, brand, filters]);

  const resetAndClose = useCallback(() => {
    if (phase === 'fetching') return;
    setPhase('idle');
    setProgress({ msg: '', pct: 0 });
    setErrorMsg('');
    onClose();
  }, [phase, onClose]);

  const handleCancel = useCallback(() => {
    cancelledRef.current = true;
    setPhase('idle');
    setProgress({ msg: '', pct: 0 });
  }, []);

  const handleExport = useCallback(async () => {
    cancelledRef.current = false;
    setPhase('fetching');
    setProgress({ msg: 'Preparing…', pct: 5 });
    try {
      await exportBrand(
        supabase,
        brand,
        exportFilters,
        { format: fmt, columns: cols },
        (msg, pct) => setProgress({ msg, pct }),
        () => cancelledRef.current,
        filename.trim() || buildDefaultFilename(brand, filters),
      );
      if (cancelledRef.current) return;
      setPhase('idle');
      setProgress({ msg: '', pct: 0 });
      onClose();
      onSuccess();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed. Please try again.');
      setPhase('error');
    }
  }, [supabase, brand, exportFilters, fmt, cols, filename, filters, onClose, onSuccess]);

  const canExport = count !== null && count > 0 && phase === 'idle';

  return (
    <Modal open={open} onClose={resetAndClose} size="md" title={`Export ${brand.label} Records`} mobileFullscreen>

      {/* ── fetching: progress + cancel ── */}
      {phase === 'fetching' && (
        <div className="flex flex-col gap-4 py-2">
          <div className="h-2 w-full overflow-hidden rounded-full bg-subtle">
            <div
              className="h-full rounded-full bg-primary transition-all duration-300"
              style={{ width: `${progress.pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between">
            <p className="text-xs text-ink-3">{progress.msg}</p>
            <p className="text-xs font-medium text-ink">{progress.pct}%</p>
          </div>
          <button
            onClick={handleCancel}
            className="flex h-9 items-center justify-center gap-2 rounded-[6px] border border-line px-4 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            <X size={14} />
            Cancel
          </button>
        </div>
      )}

      {/* ── idle / error: options ── */}
      {phase !== 'fetching' && (
        <div className="flex flex-col gap-5">
          {/* Record count */}
          <div className="rounded-[8px] bg-subtle px-4 py-3">
            {count === null ? (
              <div className="h-4 w-44 animate-pulse rounded bg-line" />
            ) : (
              <p className="text-sm text-ink">
                <span className="font-semibold">{count.toLocaleString()}</span>{' '}
                record{count !== 1 ? 's' : ''} match your current filters
              </p>
            )}
          </div>

          {/* 3-month date restriction info */}
          {cutoffDate && latestDate && (
            <div className="rounded-[8px] bg-subtle px-3 py-2.5">
              <p className="text-xs text-ink-2">
                Only last 3 months of data can be exported (up to {latestDate}).
              </p>
            </div>
          )}

          {/* 500-row cap warning */}
          {count !== null && count >= MAX_EXPORT_ROWS && (
            <div className="rounded-[8px] border border-warning-border bg-warning-soft px-3 py-2.5">
              <p className="text-xs text-ink">
                Max {MAX_EXPORT_ROWS.toLocaleString()} records per download. Use filters to narrow your selection.
              </p>
            </div>
          )}

          {/* Large export CSV-only note */}
          {forceCsv && (
            <div className="rounded-[8px] bg-subtle px-3 py-2.5">
              <p className="text-xs text-ink-2">
                Large export — downloading as CSV.
              </p>
            </div>
          )}

          {/* Error */}
          {phase === 'error' && (
            <div className="rounded-[8px] border border-danger-border bg-danger-soft px-3 py-2.5">
              <p className="text-xs text-ink">{errorMsg}</p>
            </div>
          )}

          {/* Format selector */}
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Format</p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'xlsx', label: 'Excel (.xlsx)', Icon: FileSpreadsheet },
                  { id: 'csv',  label: 'CSV (.csv)',   Icon: FileText        },
                ] as { id: ExportFormat; label: string; Icon: React.ElementType }[]
              ).map(({ id, label, Icon }) => {
                const disabled = id === 'xlsx' && forceCsv;
                return (
                  <button
                    key={id}
                    onClick={() => !disabled && setFmt(id)}
                    disabled={disabled}
                    className={`flex items-center gap-2 rounded-[6px] border px-3 py-2.5 text-sm transition-colors ${
                      disabled
                        ? 'cursor-not-allowed border-line bg-subtle text-ink-3 opacity-50'
                        : fmt === id
                        ? 'border-primary bg-primary-soft font-medium text-primary'
                        : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink'
                    }`}
                  >
                    <Icon size={16} />
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Columns selector */}
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">Columns</p>
            <div className="flex flex-col gap-2">
              {(
                [
                  {
                    id: 'dashboard',
                    label: 'Dashboard columns',
                    desc: 'Only the columns visible in the table',
                  },
                  {
                    id: 'all',
                    label: 'All columns',
                    desc: 'Includes extra raw data from the original upload',
                  },
                ] as { id: ExportColumns; label: string; desc: string }[]
              ).map(({ id, label, desc }) => (
                <button
                  key={id}
                  onClick={() => setCols(id)}
                  className={`flex flex-col rounded-[6px] border px-3 py-2.5 text-left transition-colors ${
                    cols === id
                      ? 'border-primary bg-primary-soft'
                      : 'border-line bg-surface hover:border-line-strong'
                  }`}
                >
                  <span className={`text-sm font-medium ${cols === id ? 'text-primary' : 'text-ink'}`}>
                    {label}
                  </span>
                  <span className="text-xs text-ink-3">{desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* File name input */}
          <div className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-3">File Name</p>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={buildDefaultFilename(brand, filters)}
                className="min-w-0 flex-1 h-9 rounded-[6px] border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 focus:border-primary focus:outline-none"
              />
              <span className="shrink-0 text-sm text-ink-3">.{fmt}</span>
            </div>
          </div>

          {/* Masking note */}
          <p className="text-xs text-ink-3">
            Mobile, email, address, city and state are masked in downloads.
          </p>

          {/* Export button */}
          <button
            onClick={handleExport}
            disabled={!canExport}
            className="flex h-10 items-center justify-center gap-2 rounded-[6px] bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-dark disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Download size={16} />
            {count === null
              ? 'Loading…'
              : count === 0
              ? 'No records to export'
              : `Export ${count.toLocaleString()} record${count !== 1 ? 's' : ''}`}
          </button>
        </div>
      )}
    </Modal>
  );
}
