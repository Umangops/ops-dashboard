'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { Upload, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Modal from '@/components/ui/Modal';
import { importIncentive } from '@/lib/incentive-import';
import type { IncentiveImportResult } from '@/lib/incentive-import';

function ResultTile({
  label, value, color, bg,
}: {
  label: string; value: number; color: string; bg: string;
}) {
  return (
    <div className="flex flex-col rounded-[8px] p-4" style={{ backgroundColor: bg }}>
      <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color }}>
        {label}
      </p>
      <p className="mt-1 text-3xl font-bold tabular-nums leading-none" style={{ color }}>
        {value.toLocaleString('en-IN')}
      </p>
    </div>
  );
}

function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: (date: string) => void;
  userId: string;
  userName: string;
}

type Phase = 'idle' | 'processing' | 'done' | 'error';

export default function IncentiveImportDialog({
  open, onClose, onSuccess, userId, userName,
}: Props) {
  const supabase = useMemo(() => createClient(), []);
  const fileRef = useRef<HTMLInputElement>(null);

  const [isDragOver, setIsDragOver] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState({ msg: '', pct: 0 });
  const [result, setResult] = useState<IncentiveImportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [fileName, setFileName] = useState('');
  const [asOnDate, setAsOnDate] = useState(todayISO());

  const reset = useCallback(() => {
    setPhase('idle');
    setProgress({ msg: '', pct: 0 });
    setResult(null);
    setErrorMsg('');
    setFileName('');
    setAsOnDate(todayISO());
    if (fileRef.current) fileRef.current.value = '';
  }, []);

  const handleClose = useCallback(() => {
    if (phase === 'processing') return;
    reset();
    onClose();
  }, [phase, reset, onClose]);

  const processFile = useCallback(
    async (file: File) => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (!['xlsx', 'xls', 'csv'].includes(ext)) {
        setErrorMsg('Only .xlsx, .xls, or .csv files are supported.');
        setPhase('error');
        return;
      }
      if (!asOnDate) {
        setErrorMsg('"File as on" date is required.');
        setPhase('error');
        return;
      }
      setFileName(file.name);
      setPhase('processing');
      setProgress({ msg: 'Reading file…', pct: 5 });
      try {
        const res = await importIncentive(
          file,
          asOnDate,
          supabase,
          userId,
          userName,
          (msg, pct) => setProgress({ msg, pct }),
        );
        setResult(res);
        setPhase('done');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'An unexpected error occurred.');
        setPhase('error');
      }
    },
    [asOnDate, supabase, userId, userName],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  const handleDone = useCallback(() => {
    const date = asOnDate;
    reset();
    onClose();
    onSuccess(date);
  }, [asOnDate, reset, onClose, onSuccess]);

  const title =
    phase === 'done'
      ? 'Import Complete'
      : phase === 'error'
      ? 'Import Failed'
      : 'Import Incentive Data';

  return (
    <Modal open={open} onClose={handleClose} size="md" title={title} mobileFullscreen>
      {/* ── idle ── */}
      {phase === 'idle' && (
        <div className="flex flex-col gap-4">
          {/* File as on date */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-ink-2 uppercase tracking-wide">
              File as on date <span className="text-danger">*</span>
            </label>
            <input
              type="date"
              value={asOnDate}
              onChange={(e) => setAsOnDate(e.target.value)}
              className="h-9 w-full rounded-[6px] border border-line bg-surface px-3 text-sm text-ink focus:border-primary focus:outline-none"
            />
            <p className="text-[11px] text-ink-3">
              This is the "wallet closing date" of the finance file. Re-uploading the same date will update existing rows.
            </p>
          </div>

          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            className={`flex flex-col items-center justify-center gap-3 rounded-[8px] border-2 border-dashed py-12 transition-colors ${
              isDragOver ? 'border-primary bg-primary-soft' : 'border-line hover:border-line-strong'
            }`}
          >
            <Upload size={32} className={isDragOver ? 'text-primary' : 'text-ink-3'} />
            <div className="text-center">
              <p className="text-sm font-medium text-ink">Drop the finance file here</p>
              <p className="mt-0.5 text-xs text-ink-3">
                .xlsx · .xls · .csv &nbsp;·&nbsp; Extra columns are ignored automatically
              </p>
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              className="mt-1 flex h-9 items-center gap-2 rounded-[6px] bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
            >
              Browse files
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      )}

      {/* ── processing ── */}
      {phase === 'processing' && (
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <FileText size={20} className="shrink-0 text-ink-3" />
            <p className="truncate text-sm font-medium text-ink">{fileName}</p>
          </div>
          <div className="flex flex-col gap-2">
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
          </div>
        </div>
      )}

      {/* ── done ── */}
      {phase === 'done' && result && (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-3 gap-3">
            <ResultTile label="Total Rows" value={result.total} color="#4B5563" bg="#F0F2F5" />
            <ResultTile label="Inserted" value={result.inserted} color="#2E9E5B" bg="#DDF5E7" />
            <ResultTile label="Updated" value={result.updated} color="#4F5FE8" bg="#E8EBFD" />
          </div>
          <button
            onClick={handleDone}
            className="flex h-10 items-center justify-center gap-2 rounded-[6px] bg-primary text-sm font-medium text-white transition-colors hover:bg-primary-dark"
          >
            <CheckCircle2 size={16} />
            Done — view entries
          </button>
        </div>
      )}

      {/* ── error ── */}
      {phase === 'error' && (
        <div className="flex flex-col items-center gap-4 py-4">
          <AlertCircle size={40} className="text-danger" />
          <div className="text-center">
            <p className="text-sm font-medium text-ink">Could not import file</p>
            <p className="mt-1 max-w-sm text-xs text-ink-3">{errorMsg}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={reset}
              className="flex h-9 items-center gap-2 rounded-[6px] bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary-dark"
            >
              Try Again
            </button>
            <button
              onClick={handleClose}
              className="flex h-9 items-center gap-2 rounded-[6px] border border-line px-4 text-sm text-ink-2 transition-colors hover:border-line-strong hover:text-ink"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
