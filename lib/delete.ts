import type { SupabaseClient } from '@supabase/supabase-js';

const BRAND_TABLE: Record<string, string> = {
  hitachi: 'hitachi_records',
  godrej: 'godrej_records',
  samsung: 'samsung_records',
  incentive: 'incentive_entries',
};

// Incentive entries are keyed by executive_user_id (not activation_code)
const BRAND_ID_COL: Record<string, string> = {
  hitachi: 'activation_code',
  godrej: 'activation_code',
  samsung: 'activation_code',
  incentive: 'executive_user_id',
};

export interface DeletePreviewRow {
  activation_code: string;
  brand: string;
  found: boolean;
}

export interface DeletePreview {
  rows: DeletePreviewRow[];
  foundCount: number;
  notFoundCount: number;
  invalidCount: number;
  fileName: string;
}

export interface DeleteResult {
  deleted: number;
  skipped: number;
}

function normaliseHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s_\-.]+/g, '');
}

function groupBy<T>(arr: T[], key: (t: T) => string): Record<string, T[]> {
  const result: Record<string, T[]> = {};
  for (const item of arr) {
    const k = key(item);
    (result[k] ??= []).push(item);
  }
  return result;
}

export async function previewDelete(
  file: File,
  supabase: SupabaseClient,
): Promise<DeletePreview> {
  const XLSX = await import('xlsx');
  const buffer = await file.arrayBuffer();

  const bookMeta = XLSX.read(buffer, { bookSheets: true });
  const wb = XLSX.read(buffer, {
    sheets: bookMeta.SheetNames[0],
    cellFormula: false,
    cellHTML: false,
    cellStyles: false,
    bookVBA: false,
  });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
    raw: false,
    defval: '',
  });

  if (rawRows.length === 0) throw new Error('File is empty.');

  const headers = Object.keys(rawRows[0]);
  const planIdHeader = headers.find((h) =>
    ['planid', 'plan_id', 'activationcode', 'activation_code'].includes(normaliseHeader(h)),
  );
  const brandHeader = headers.find((h) => normaliseHeader(h) === 'brand');

  if (!planIdHeader) throw new Error('Column "Plan ID" not found in file.');
  if (!brandHeader) throw new Error('Column "Brand" not found in file.');

  let invalidCount = 0;
  const validRows: { activation_code: string; brand: string }[] = [];

  for (const row of rawRows) {
    const code = String(row[planIdHeader] ?? '').trim();
    const brand = String(row[brandHeader] ?? '').trim().toLowerCase();
    if (!code) continue;
    if (!BRAND_TABLE[brand]) {
      invalidCount++;
      continue;
    }
    validRows.push({ activation_code: code, brand });
  }

  if (validRows.length === 0) {
    throw new Error(
      'No valid rows found. Ensure Brand column contains Hitachi, Godrej, Samsung, or Incentive.',
    );
  }

  // Check which IDs exist in DB, per brand, in 500-row chunks
  const foundSet = new Set<string>();
  const byBrand = groupBy(validRows, (r) => r.brand);

  for (const [brand, rows] of Object.entries(byBrand)) {
    const table = BRAND_TABLE[brand];
    const idCol = BRAND_ID_COL[brand];
    const codes = rows.map((r) => r.activation_code);
    const CHUNK = 500;
    for (let i = 0; i < codes.length; i += CHUNK) {
      const chunk = codes.slice(i, i + CHUNK);
      const { data } = await supabase
        .from(table)
        .select(idCol)
        .in(idCol, chunk);
      data?.forEach((r) => foundSet.add(`${brand}:${(r as unknown as Record<string, unknown>)[idCol]}`));
    }
  }

  const previewRows: DeletePreviewRow[] = validRows.map((r) => ({
    ...r,
    found: foundSet.has(`${r.brand}:${r.activation_code}`),
  }));

  return {
    rows: previewRows,
    foundCount: previewRows.filter((r) => r.found).length,
    notFoundCount: previewRows.filter((r) => !r.found).length,
    invalidCount,
    fileName: file.name,
  };
}

export async function executeDelete(
  preview: DeletePreview,
  supabase: SupabaseClient,
  userId: string,
  userName: string,
): Promise<DeleteResult> {
  const toDelete = preview.rows.filter((r) => r.found);
  const byBrand = groupBy(toDelete, (r) => r.brand);
  let deleted = 0;

  for (const [brand, rows] of Object.entries(byBrand)) {
    const table = BRAND_TABLE[brand];
    const idCol = BRAND_ID_COL[brand];
    const codes = rows.map((r) => r.activation_code);

    // Delete in 500-row chunks to avoid URL length limits
    const CHUNK = 500;
    for (let i = 0; i < codes.length; i += CHUNK) {
      const chunk = codes.slice(i, i + CHUNK);
      const { error } = await supabase
        .from(table)
        .delete()
        .in(idCol, chunk);
      if (error) throw new Error(`Delete failed for ${brand}: ${error.message}`);
    }

    deleted += codes.length;

    const notFoundForBrand = preview.rows.filter(
      (r) => r.brand === brand && !r.found,
    ).length;

    await supabase.from('imports').insert({
      brand,
      file_name: preview.fileName,
      total_rows: codes.length + notFoundForBrand,
      inserted: codes.length,
      updated: 0,
      skipped: notFoundForBrand,
      uploaded_by: userId,
      uploaded_by_name: userName,
      status: 'completed',
      type: 'delete',
    });
  }

  return { deleted, skipped: preview.notFoundCount };
}
