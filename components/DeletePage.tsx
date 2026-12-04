'use client';

import { useCallback, useRef, useState } from 'react';
import { Upload, CheckCircle2, AlertCircle, Trash2, Download, X, ShieldAlert } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { previewDelete, executeDelete } from '@/lib/delete';
import type { DeletePreview, DeleteResult } from '@/lib/delete';

type Step = 'idle' | 'parsing' | 'preview' | 'deleting' | 'done';

const BRAND_LABEL: Record<string, string> = {
  hitachi: 'Hitachi',
  godrej: 'Godrej',
  samsung: 'Samsung',
  incentive: 'Incentive',
};

const ALL_BRANDS = ['hitachi', 'godrej', 'samsung', 'incentive'] as const;

export default function DeletePage() {
  const [step, setStep] = useState<Step>('idle');
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [result, setResult] = useState<DeleteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Clear-all state ──────────────────────────────────────────────────────────
  const [clearOpen, setClearOpen] = useState(false);
  const [clearBrands, setClearBrands] = useState<Set<string>>(new Set());
  const [clearText, setClearText] = useState('');
  const [clearLoading, setClearLoading] = useState(false);
  const [clearResult, setClearResult] = useState<Record<string, number> | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);

  const openClear = () => {
    setClearBrands(new Set());
    setClearText('');
    setClearResult(null);
    setClearError(null);
    setClearOpen(true);
  };

  const toggleBrand = (b: string) =>
    setClearBrands((prev) => {
      const next = new Set(prev);
      next.has(b) ? next.delete(b) : next.add(b);
      return next;
    });

  const handleClearAll = async () => {
    if (clearBrands.size === 0 || clearText !== 'DELETE ALL') return;
    setClearLoading(true);
    setClearError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc('clear_brand_records', {
        p_brands: Array.from(clearBrands),
      });
      if (error) throw new Error(error.message);
      setClearResult(data as Record<string, number>);
    } catch (e) {
      setClearError(e instanceof Error ? e.message : 'Failed to clear data.');
    } finally {
      setClearLoading(false);
    }
  };

  const handleFile = useCallback(async (file: File) => {
    setError(null);
    setStep('parsing');
    try {
      const supabase = createClient();
      const data = await previewDelete(file, supabase);
      setPreview(data);
      setStep('preview');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to parse file.');
      setStep('idle');
    }
  }, []);

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
    e.target.value = '';
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setStep('deleting');
    setError(null);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', user!.id)
        .single();
      const res = await executeDelete(
        preview,
        supabase,
        user!.id,
        (profile as { full_name?: string } | null)?.full_name ?? user!.email ?? 'Admin',
      );
      setResult(res);
      setStep('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Delete failed.');
      setStep('preview');
    }
  };

  const reset = () => {
    setStep('idle');
    setPreview(null);
    setResult(null);
    setError(null);
  };

  // ── Idle ────────────────────────────────────────────────────────────────────
  if (step === 'idle' || step === 'parsing') {
    return (
      <div className="flex flex-col gap-4">
        {error && (
          <div className="flex items-start gap-2 rounded-[8px] border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        <div
          onClick={() => !step.startsWith('pars') && fileInputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex cursor-pointer flex-col items-center justify-center gap-4 rounded-[12px] border-2 border-dashed px-8 py-16 text-center transition-colors
            ${dragging ? 'border-primary bg-primary-soft' : 'border-line bg-surface hover:border-line-strong hover:bg-subtle'}`}
        >
          {step === 'parsing' ? (
            <div className="flex flex-col items-center gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-primary" />
              <p className="text-sm text-ink-2">Parsing file…</p>
            </div>
          ) : (
            <>
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-subtle">
                <Upload size={24} className="text-ink-3" />
              </div>
              <div>
                <p className="text-sm font-medium text-ink">Drop file here or click to browse</p>
                <p className="mt-1 text-xs text-ink-3">CSV or Excel (.xlsx)</p>
              </div>
              <div className="rounded-[8px] border border-line bg-canvas px-4 py-3 text-left text-xs text-ink-2">
                <p className="mb-1 font-semibold text-ink">Required columns:</p>
                <p><span className="font-medium">Plan ID</span> — activation code (or Executive User ID for Incentive)</p>
                <p><span className="font-medium">Brand</span> — Hitachi / Godrej / Samsung / Incentive</p>
              </div>
            </>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={onInputChange}
        />

        {/* Delete template download */}
        <div className="flex justify-end">
          <a
            href="/api/template/delete"
            download
            className="flex h-8 items-center gap-1.5 rounded-[6px] border border-line bg-surface px-3 text-xs font-medium text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
          >
            <Download size={12} />
            Download Template
          </a>
        </div>

        {/* ── Danger Zone ── */}
        <div className="rounded-[12px] border border-danger/30 bg-danger/5 px-5 py-4">
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert size={16} className="text-danger" />
            <p className="text-sm font-semibold text-danger">Danger Zone</p>
          </div>
          <p className="text-xs text-ink-2 mb-4">
            Permanently delete <strong>all records</strong> for selected brands. This cannot be undone.
            Upload history is preserved.
          </p>
          <button
            onClick={openClear}
            className="flex h-9 items-center gap-2 rounded-[8px] border border-danger/40 bg-danger/10 px-4 text-sm font-medium text-danger transition-colors hover:bg-danger/20"
          >
            <Trash2 size={14} />
            Clear Brand Data…
          </button>
        </div>

        {/* ── Clear-all modal ── */}
        {clearOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-black/40" onClick={() => !clearLoading && setClearOpen(false)} />
            <div className="relative z-10 w-full max-w-md rounded-[14px] border border-line bg-surface shadow-2xl">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-line px-5 py-4">
                <div className="flex items-center gap-2">
                  <ShieldAlert size={16} className="text-danger" />
                  <h2 className="text-sm font-semibold text-ink">Clear Brand Data</h2>
                </div>
                {!clearLoading && (
                  <button onClick={() => setClearOpen(false)} className="rounded p-1 text-ink-3 hover:text-ink">
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-4 p-5">
                {clearResult ? (
                  /* ── Done state ── */
                  <div className="flex flex-col items-center gap-4 py-4">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/10">
                      <CheckCircle2 size={24} className="text-success" />
                    </div>
                    <p className="font-semibold text-ink">Data cleared successfully</p>
                    <div className="w-full rounded-[8px] border border-line bg-canvas px-4 py-3 text-sm">
                      {Object.entries(clearResult).map(([brand, count]) => (
                        <div key={brand} className="flex justify-between py-0.5">
                          <span className="text-ink-2">{BRAND_LABEL[brand] ?? brand}</span>
                          <span className="font-semibold text-danger">{(count as number).toLocaleString('en-IN')} deleted</span>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => setClearOpen(false)}
                      className="h-9 rounded-[8px] border border-line px-4 text-sm text-ink-2 hover:bg-subtle transition-colors"
                    >
                      Close
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Brand checkboxes */}
                    <div>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-3">Select brands to clear</p>
                      <div className="grid grid-cols-2 gap-2">
                        {ALL_BRANDS.map((b) => (
                          <label
                            key={b}
                            className={`flex cursor-pointer items-center gap-2.5 rounded-[8px] border px-3 py-2.5 transition-colors ${
                              clearBrands.has(b)
                                ? 'border-danger/50 bg-danger/5'
                                : 'border-line bg-surface hover:border-line-strong'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={clearBrands.has(b)}
                              onChange={() => toggleBrand(b)}
                              className="accent-danger"
                            />
                            <span className="text-sm font-medium text-ink">{BRAND_LABEL[b]}</span>
                          </label>
                        ))}
                      </div>
                    </div>

                    {/* Warning */}
                    {clearBrands.size > 0 && (
                      <div className="rounded-[8px] border border-danger/30 bg-danger/5 px-3 py-2.5 text-xs text-danger">
                        This will permanently delete <strong>all records</strong> for{' '}
                        {Array.from(clearBrands).map((b) => BRAND_LABEL[b]).join(', ')}.
                        {clearBrands.has('samsung') && ' Samsung partner cards will also be refreshed.'}
                      </div>
                    )}

                    {/* Confirm text input */}
                    <div>
                      <p className="mb-1.5 text-xs text-ink-2">
                        Type <span className="font-mono font-bold text-danger">DELETE ALL</span> to confirm
                      </p>
                      <input
                        value={clearText}
                        onChange={(e) => setClearText(e.target.value)}
                        placeholder="DELETE ALL"
                        className="h-9 w-full rounded-[6px] border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 focus:border-danger focus:outline-none focus:ring-1 focus:ring-danger/20"
                      />
                    </div>

                    {clearError && (
                      <p className="text-xs text-danger">{clearError}</p>
                    )}

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setClearOpen(false)}
                        disabled={clearLoading}
                        className="h-9 rounded-[8px] border border-line px-4 text-sm text-ink-2 hover:bg-subtle transition-colors disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleClearAll}
                        disabled={clearBrands.size === 0 || clearText !== 'DELETE ALL' || clearLoading}
                        className="flex h-9 items-center gap-2 rounded-[8px] bg-danger px-4 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {clearLoading ? (
                          <><div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" /> Clearing…</>
                        ) : (
                          <><Trash2 size={14} /> Clear Data</>
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Preview ──────────────────────────────────────────────────────────────────
  if (step === 'preview' && preview) {
    const visibleRows = preview.rows.slice(0, 200);
    const hasMore = preview.rows.length > 200;

    return (
      <div className="flex flex-col gap-4">
        {error && (
          <div className="flex items-start gap-2 rounded-[8px] border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            {error}
          </div>
        )}

        {/* Summary tiles */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Total in File</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">
              {preview.rows.length + preview.invalidCount}
            </p>
          </div>
          <div className="rounded-[10px] border border-danger/30 bg-danger/5 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-danger">Will Delete</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-danger">
              {preview.foundCount}
            </p>
          </div>
          <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Not Found</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-warning">
              {preview.notFoundCount}
            </p>
          </div>
          {preview.invalidCount > 0 && (
            <div className="rounded-[10px] border border-line bg-surface px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Invalid Brand</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-ink-2">
                {preview.invalidCount}
              </p>
            </div>
          )}
        </div>

        {/* Preview table */}
        <div className="overflow-hidden rounded-[10px] border border-line bg-surface">
          <div className="border-b border-line px-4 py-3">
            <p className="text-sm font-medium text-ink">{preview.fileName}</p>
            {hasMore && (
              <p className="mt-0.5 text-xs text-ink-3">
                Showing first 200 of {preview.rows.length} rows
              </p>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line bg-subtle">
                  {['Plan ID', 'Brand', 'Status'].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, i) => (
                  <tr key={i} className="border-b border-line last:border-0 hover:bg-canvas">
                    <td className="px-4 py-2.5 font-mono text-xs text-ink">
                      {row.activation_code}
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">
                      {BRAND_LABEL[row.brand] ?? row.brand}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.found ? (
                        <span className="flex items-center gap-1.5 text-danger">
                          <Trash2 size={13} />
                          <span className="text-xs font-medium">Will delete</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-warning">
                          <AlertCircle size={13} />
                          <span className="text-xs font-medium">Not found</span>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={reset}
            className="h-9 rounded-[8px] border border-line bg-surface px-4 text-sm font-medium text-ink-2 hover:bg-subtle transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={preview.foundCount === 0}
            className="flex h-9 items-center gap-2 rounded-[8px] bg-danger px-4 text-sm font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 size={14} />
            Confirm Delete ({preview.foundCount.toLocaleString()} records)
          </button>
        </div>
      </div>
    );
  }

  // ── Deleting ─────────────────────────────────────────────────────────────────
  if (step === 'deleting') {
    return (
      <div className="flex flex-col items-center justify-center gap-4 rounded-[12px] border border-line bg-surface py-20">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-danger" />
        <p className="text-sm text-ink-2">Deleting records…</p>
      </div>
    );
  }

  // ── Done ─────────────────────────────────────────────────────────────────────
  if (step === 'done' && result) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col items-center gap-6 rounded-[12px] border border-line bg-surface py-16">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success/10">
            <CheckCircle2 size={28} className="text-success" />
          </div>
          <p className="text-lg font-semibold text-ink">Deletion complete</p>

          <div className="flex gap-4">
            <div className="rounded-[10px] border border-danger/30 bg-danger/5 px-6 py-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-danger">Deleted</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-danger">
                {result.deleted.toLocaleString()}
              </p>
            </div>
            <div className="rounded-[10px] border border-line bg-surface px-6 py-4 text-center">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-3">Skipped</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-warning">
                {result.skipped.toLocaleString()}
              </p>
            </div>
          </div>

          <button
            onClick={reset}
            className="h-9 rounded-[8px] border border-line bg-surface px-4 text-sm font-medium text-ink-2 hover:bg-subtle transition-colors"
          >
            Delete another file
          </button>
        </div>
      </div>
    );
  }

  return null;
}
