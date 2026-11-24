'use client';

import { useCallback, useRef, useState } from 'react';
import { Upload, CheckCircle2, AlertCircle, Trash2, Download } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { previewDelete, executeDelete } from '@/lib/delete';
import type { DeletePreview, DeleteResult } from '@/lib/delete';

type Step = 'idle' | 'parsing' | 'preview' | 'deleting' | 'done';

const BRAND_LABEL: Record<string, string> = {
  hitachi: 'Hitachi',
  godrej: 'Godrej',
  samsung: 'Samsung',
};

export default function DeletePage() {
  const [step, setStep] = useState<Step>('idle');
  const [preview, setPreview] = useState<DeletePreview | null>(null);
  const [result, setResult] = useState<DeleteResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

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
                <p><span className="font-medium">Plan ID</span> — the activation code</p>
                <p><span className="font-medium">Brand</span> — Hitachi / Godrej / Samsung</p>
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
