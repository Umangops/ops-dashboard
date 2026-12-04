import type { SupabaseClient } from '@supabase/supabase-js';
import { toText } from './clean';

export interface IncentiveImportResult {
  total: number;
  inserted: number;
  updated: number;
}

export type ProgressFn = (msg: string, pct: number) => void;

// ─── header → db field map ───────────────────────────────────────────────────

function normH(h: unknown): string {
  return String(h ?? '').toLowerCase().trim().replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// The 25 columns we extract from the finance file (which may have ~44 columns)
const FIELD_MAP: Record<string, { field: string; type: 'text' | 'numeric' | 'txn_date' | 'month_col' }> = {
  'transaction id':    { field: 'transaction_id',    type: 'text' },
  'transaction date':  { field: 'transaction_date',  type: 'txn_date' },
  'month':             { field: 'month',             type: 'month_col' },
  'executive user id': { field: 'executive_user_id', type: 'text' },
  'executive name':    { field: 'executive_name',    type: 'text' },
  'beneficiary name':  { field: 'beneficiary_name',  type: 'text' },
  'bank account number': { field: 'bank_account_number', type: 'text' },
  'ifsc code':         { field: 'ifsc_code',         type: 'text' },
  'wallet id':         { field: 'wallet_id',         type: 'text' },
  'txn amount':        { field: 'txn_amount',        type: 'numeric' },
  'closing amount':    { field: 'closing_amount',    type: 'numeric' },
  'nature of txn':     { field: 'nature_of_txn',     type: 'text' },
  'warranty id':       { field: 'warranty_id',       type: 'text' },
  'serial number':     { field: 'serial_number',     type: 'text' },
  'channel':           { field: 'channel',           type: 'text' },
  'business name':     { field: 'business_name',     type: 'text' },
  'customer state':    { field: 'customer_state',    type: 'text' },
  'distributor name':  { field: 'distributor_name',  type: 'text' },
  'so name':           { field: 'so_name',           type: 'text' },
  'credit source':     { field: 'credit_source',     type: 'text' },
  'pan number':        { field: 'pan_number',        type: 'text' },
  'pan status':        { field: 'pan_status',        type: 'text' },
  'remarks':           { field: 'remarks',           type: 'text' },
  'final status':      { field: 'final_status',      type: 'text' },
  'bank utr':          { field: 'bank_utr',          type: 'text' },
};

const REQUIRED_FIELDS = new Set(Object.keys(FIELD_MAP));

// ─── date helpers ─────────────────────────────────────────────────────────────

const MON_IDX: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function fmtISO(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function parseMonthCol(val: string): number | null {
  // "Nov'26" or "Nov 26" or "November 2026"
  const abbr = val.trim().toLowerCase().slice(0, 3);
  return MON_IDX[abbr] ?? null;
}

// Transaction Date comes in two forms:
// 1. Text (US month-first): "11/19/2026 10:28:17 AM"
// 2. JS Date from SheetJS (Excel serial, may have day/month swapped when day ≤ 12)
// monthColVal: raw string from "Month" column e.g. "Nov'26"
function parseTxnDate(val: unknown, monthColVal: string | undefined): string | null {
  if (val === null || val === undefined) return null;

  const expectedMonth = monthColVal ? parseMonthCol(String(monthColVal)) : null;

  function maybeSwap(d: Date): Date {
    if (expectedMonth === null) return d;
    const dm = d.getUTCMonth() + 1;
    const dd = d.getUTCDate();
    if (dm !== expectedMonth && dd <= 12) {
      // Swap day and month
      return new Date(Date.UTC(d.getUTCFullYear(), dd - 1, dm));
    }
    return d;
  }

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return null;
    return fmtISO(maybeSwap(val));
  }

  if (typeof val === 'number') {
    if (val < 1 || val > 2958465) return null;
    const d = new Date((val - 25569) * 86400 * 1000);
    return fmtISO(maybeSwap(d));
  }

  if (typeof val === 'string') {
    const s = val.trim();
    if (!s) return null;
    // US format month-first: "11/19/2026 10:28:17 AM" or "11/19/2026"
    const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (us) {
      const month = parseInt(us[1], 10);
      const day = parseInt(us[2], 10);
      const year = parseInt(us[3], 10);
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
    // ISO fallback
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : fmtISO(maybeSwap(d));
  }

  return null;
}

function parseNumeric(val: unknown): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return isFinite(val) ? val : null;
  const s = String(val).trim().replace(/,/g, '');
  if (!s) return null;
  const n = parseFloat(s);
  return isFinite(n) ? n : null;
}

// ─── main export ─────────────────────────────────────────────────────────────

export async function importIncentive(
  file: File,
  asOnDate: string,
  supabase: SupabaseClient,
  userId: string,
  userName: string,
  onProgress?: ProgressFn,
): Promise<IncentiveImportResult> {
  onProgress?.('Reading file…', 5);

  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();

  const bookMeta = XLSX.read(buffer, { bookSheets: true });
  const wb = XLSX.read(buffer, {
    sheets: bookMeta.SheetNames[0],
    cellDates: true,
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
  });

  const ws = wb.Sheets[wb.SheetNames[0]];
  onProgress?.('Parsing rows…', 10);

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    raw: true,
    defval: null,
  });

  if (rows.length === 0) return { total: 0, inserted: 0, updated: 0 };

  onProgress?.('Validating headers…', 15);

  // Build normalised file header → FIELD_MAP key
  const fileHeaders = Object.keys(rows[0]);
  const headerToKey = new Map<string, string>();
  for (const h of fileHeaders) {
    const norm = normH(h);
    if (FIELD_MAP[norm]) headerToKey.set(h, norm);
  }

  // Check all 25 required fields are present
  const foundKeys = new Set(headerToKey.values());
  const missing = [...REQUIRED_FIELDS].filter((k) => !foundKeys.has(k));
  if (missing.length > 0) {
    throw new Error(
      `Missing required columns in file: ${missing.map((k) => k.replace(/ /g, '_').toUpperCase()).join(', ')}`,
    );
  }

  // Find the raw header for the "month" column (needed for txn_date swap logic)
  const monthRawHeader = fileHeaders.find((h) => normH(h) === 'month');

  onProgress?.('Processing rows…', 20);

  // Map rows → db records; last row with same executive_user_id wins (dedup)
  const recordMap = new Map<string, Record<string, unknown>>();

  for (const row of rows) {
    const record: Record<string, unknown> = { as_on_date: asOnDate };
    let monthColVal: string | undefined;

    // First pass: grab month column value for txn_date parsing
    if (monthRawHeader) {
      const mv = row[monthRawHeader];
      if (mv !== null && mv !== undefined) monthColVal = String(mv);
    }

    for (const [rawH, rawVal] of Object.entries(row)) {
      const key = headerToKey.get(rawH);
      if (!key) continue;
      const def = FIELD_MAP[key];

      if (def.type === 'txn_date') {
        record[def.field] = parseTxnDate(rawVal, monthColVal);
      } else if (def.type === 'numeric') {
        record[def.field] = parseNumeric(rawVal);
      } else {
        // 'text' and 'month_col' — use toText which handles scientific notation
        record[def.field] = toText(rawVal);
      }
    }

    const execId = record['executive_user_id'];
    if (!execId || String(execId).trim() === '') continue;

    recordMap.set(String(execId), record);
  }

  const records = Array.from(recordMap.values());
  const total = records.length;

  if (total === 0) {
    throw new Error('No valid rows found — all rows had empty Executive User ID.');
  }

  // ── Upsert incentive_uploads ──────────────────────────────────────────────
  onProgress?.('Saving upload record…', 25);

  const { data: uploadRow, error: uploadErr } = await supabase
    .from('incentive_uploads')
    .upsert(
      { as_on_date: asOnDate, file_name: file.name, row_count: total, uploaded_by: userId },
      { onConflict: 'as_on_date' },
    )
    .select('id')
    .single();

  if (uploadErr || !uploadRow) {
    throw new Error(uploadErr?.message ?? 'Failed to create upload record.');
  }

  const uploadId = uploadRow.id;

  // ── Count existing entries for this date (to split insert vs update) ──────
  const { count: existBefore } = await supabase
    .from('incentive_entries')
    .select('*', { count: 'exact', head: true })
    .eq('as_on_date', asOnDate);

  // ── Upsert entries in 1000-row batches ───────────────────────────────────
  const BATCH = 1000;
  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    const pct = 30 + Math.round((i / Math.max(records.length, 1)) * 60);
    onProgress?.(
      `Uploading rows ${i + 1}–${Math.min(i + BATCH, records.length)}…`,
      pct,
    );

    const { error } = await supabase
      .from('incentive_entries')
      .upsert(
        batch.map((r) => ({ ...r, upload_id: uploadId })),
        { onConflict: 'executive_user_id,as_on_date' },
      );

    if (error) throw new Error(error.message);
  }

  const existing = existBefore ?? 0;
  const inserted = Math.max(0, total - existing);
  const updated = total - inserted;

  // ── Log to main imports table (for Upload History) ───────────────────────
  onProgress?.('Finalising…', 95);

  await supabase.from('imports').insert({
    brand: 'incentive',
    file_name: `${file.name} (as on ${asOnDate})`,
    total_rows: total,
    inserted,
    updated,
    skipped: 0,
    uploaded_by: userId,
    uploaded_by_name: userName,
    status: 'completed',
    type: 'import',
  });

  onProgress?.('Done!', 100);

  return { total, inserted, updated };
}
