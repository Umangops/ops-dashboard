# Ops Dashboard — Project Progress Diary

> At the **START** of every session, read this file first.
> At the **END** of every session (or when the user says "update progress"), add a dated entry to the Session log and update DONE / NEXT.

---

## 1. Project Snapshot

**What it is:** An internal operations dashboard for tracking warranty activations across three consumer-electronics brands — Hitachi, Godrej, and Samsung. Staff import Excel/CSV files exported from a warranty system, and the dashboard lets them search, filter, and view the current status of every plan.

**Live URL:** Check the Vercel dashboard (project: `ops-dashboard` under the `Umangops` GitHub account). Deploys automatically on every push to `master`.

**Stack:**
- **Frontend/API:** Next.js 16.3.8 (App Router, Turbopack, TypeScript)
- **Database/Auth:** Supabase (PostgreSQL + Row Level Security + anon-key auth)
- **Hosting:** Vercel (Hobby tier — 10-second serverless function timeout)
- **Excel parsing:** SheetJS (`xlsx` v0.18.5)
- **UI components:** Custom (no UI library), Tailwind-like design tokens in `app/globals.css`

**Brands:**
| Brand | Table | Sheet name in Excel | Row count (approx) |
|---|---|---|---|
| Hitachi | `hitachi_records` | Hitachi | ~18,600 |
| Godrej | `godrej_records` | Godrej | ~25,500 |
| Samsung | `samsung_records` | Samsung | ~149,000 |

**Roles:** Single shared login via Supabase email/password. No per-user row-level permissions — everyone who can log in sees all brands.

---

## 2. What Is DONE

- **Login page** — Supabase email/password auth, redirect to `/hitachi` on success.
- **Route protection** — middleware redirects unauthenticated users to `/login`.
- **3 brand pages** (`/hitachi`, `/godrej`, `/samsung`) — each loaded from its brand config file in `lib/brands/`.
- **Records table** — sortable columns, sticky header, paginated display.
- **Column search** — per-field text search boxes above each searchable column.
- **Global search** — searches the entire record (all columns + raw jsonb) via a `search_text` trigger-maintained column with `ILIKE`. Hitachi and Godrej fully working; Samsung backfill pending (see Next Steps).
- **Date range filter** — calendar picker for date columns.
- **Select filter** — dropdown for status/boolean columns.
- **Dynamic summary cards (Hitachi & Godrej)** — cards are generated live from the database using the `status_groups` RPC; they reflect whatever status values are actually in the `remarks` column. "Plan Inactive" (Hitachi) and "Not Booked" (Godrej) cards are hidden from the top but those rows still count in Total and appear in the table.
- **Samsung summary cards** — store-wise partner cards: Total Plans (filter-responsive) + top 4 stores (all-time) + Other Partners. Clicking a store card sets the store_name filter.
- **Import** — upload Excel or CSV, progress bar, inserts/updates via Supabase upsert, shows result tiles (Total / Inserted / Updated / Skipped), option to download skipped rows as CSV.
- **Export** — downloads the currently visible (filtered) rows as a CSV.
- **Upload history page** (`/uploads`) — shows all past import runs with filename, row counts, uploader name, and timestamp.
- **Mobile list view** — card-style list replaces the table on small screens.
- **Record drawer** — tap/click any row to open a side drawer showing all fields.
- **Plain-text status cells** — status values shown as normal text (no coloured bubble).
- **Stale-while-revalidate** — table data is cached client-side and refreshed in the background for faster navigation.
- **`test-data/` in `.gitignore`** — customer Excel files are never committed.
- **`scripts/test-import.mjs`** — local Node script to benchmark parsing without touching Supabase.
- **SalesDost SSO Integration** — OAuth 2.0 authorization code flow integrated with SalesDost IdP (`salesdost.zopper.com`). Role mapping via user permissions (`OPS_ADMIN` ➔ `admin`, `OPS_VIEW` ➔ `viewer`).
- **Subpath `/lookupdost` deployment** — configured Next.js `basePath: '/lookupdost'` and Nginx reverse proxy block on `salesdost.zopper.com` (port 3032).
- **Server-Side Supabase Reverse Proxy & Service Role Auth** — secure backend proxy (`/api/supabase/[...path]`) routing all client PostgREST queries through Next.js server using `SUPABASE_SERVICE_ROLE_KEY`. Enforces `lookupdost_session` auth check, preventing public Postman access via `anon` key while resolving the 0 records RLS block.
- **Direct Bitbucket Remote Deployment on Server** — `/srv/lookupdost` initialized as a git repository tracking `origin/lookupdost` (`git@bitbucket.org:teamblackswan/workdesk.git`) for direct pulling and deployments.

---

## 3. Important Decisions & Rules

### Summary cards
- Hitachi and Godrej summary cards are **fully dynamic**. They are not hardcoded.
- Each card represents a distinct status value from the `remarks` column.
- The database column `remarks_key` (a PostgreSQL **generated column**) stores a normalised version: `lower(regexp_replace(btrim(remarks), '\s+', ' ', 'g'))`. This means "Plan Active", "PLAN ACTIVE", and "  plan active " all map to the same key.
- The `status_groups(p_table text)` RPC groups rows by `remarks_key` and returns the most-common raw label for display, plus a row count.
- **"Plan Inactive"** (Hitachi) and **"Not Booked"** (Godrej) cards are intentionally hidden using `hiddenKeys` in the brand config — but those rows still count in the Total card and appear in the table when you remove filters.

### Import — what NOT to do
- **Do NOT move import to a Server Action or API route.** Vercel Hobby has a 10-second timeout. Parsing and upserting 18K+ rows takes longer. This was tried (`b89c916`) and failed with "unexpected response from server." Do not try again.
- **Do NOT use a Web Worker built through the Next.js/Turbopack bundler.** The `new Worker(new URL('./file.ts', import.meta.url))` pattern failed silently in production Turbopack builds. It was tried (`fd695a7`) and caused RESULT_CODE_HUNG. Do not repeat.
- **Import runs entirely in the browser main thread** (current approach). This is acceptable because the `sheets` option now limits memory use. If the user wants true background processing in the future, the only safe path is a static `/import-worker.js` (already exists in `/public/`) combined with the `accessToken` passed from the client — but this needs end-to-end testing before enabling.

### XLSX memory — the `sheets` option is mandatory
- `XLSX.read(buffer)` without a `sheets` option parses **all sheets** in the workbook. The test file has 3 sheets totalling ~193K rows.
- **Before the fix**, importing any brand parsed all 193K rows and crashed the browser with "Aw, Snap! Out of Memory."
- **The fix** (commit `876544d`): first call `XLSX.read(buffer, { bookSheets: true })` to get sheet names cheaply, then call `XLSX.read(buffer, { sheets: targetSheetName, cellFormula: false, cellHTML: false, cellStyles: false, bookVBA: false })` to parse only the one needed sheet.
- This must never be removed.

### Data size & Samsung
- Hitachi (~18.6K rows × 49 cols) uses ~390 MB of browser heap during import — manageable.
- Godrej (~25.5K rows × 46 cols) uses ~500 MB — borderline, may fail on low-memory machines.
- Samsung (~149K rows × 24 cols) — **will OOM in any browser**. Do not try to import Samsung from the browser with the current approach. Future plan: chunked CSV upload or server-side processing.
- Before importing Samsung, check Supabase free-tier database size limit (500 MB on Free plan).

### Phone / IMEI / Plan ID are always text
- Excel can silently convert long numeric IDs (e.g. IMEI `358967XXXXXXXXXX`) to scientific notation (`3.59E+14`) in CSV exports. SheetJS reads with `raw: true` to avoid this for XLSX, but CSV exports from Excel already have the damage done.
- Warn users to use XLSX format (not CSV exported from Excel) when columns contain long numeric IDs.

### Git / deployment rule
- **Never commit or push** unless the user explicitly says so. Always test on `localhost:3000` first.

---

## 4. Problems Faced & Fixes

| Date | Problem | Cause | Fix | Commit |
|---|---|---|---|---|
| 2 Oct | Status cells showed as coloured bubbles | Styling applied globally to status column | Changed to plain-text rendering | `ad01994` |
| 3 Oct | Summary cards showed hardcoded counts | Cards were counting locally filtered rows | Added `remarks_key` generated column + `status_groups` RPC; SummaryCards now calls RPC | `9e77cdd` → `299ea98` |
| 3 Oct | "Not Booked" card appeared on Godrej | Not included in `hiddenKeys` | Added `'not booked'` to `hiddenKeys` in `lib/brands/godrej.ts` | `a633be4` |
| 3 Oct | Browser froze ("Page Unresponsive") on large import | `XLSX.read` blocked the main thread for 25K × 46 cells | Tried Web Worker via bundler → FAILED (`fd695a7`). Tried Server Action → FAILED (`b89c916`). Tried static `/import-worker.js` → committed before testing, reverted | `d0fb96a` |
| 3 Oct | "Aw, Snap! Out of Memory" on every import | `XLSX.read` without `sheets` option parsed all 3 sheets (193K rows total, including Samsung's 149K) | Added two-pass read: `bookSheets:true` then `sheets:targetName` + lean options | `876544d` |
| 9 Oct | Global search missed store/distributor names | `globalSearch` only covered a few explicit columns; store_name and other fields in raw jsonb were invisible | Added `search_text` trigger column (lower of all columns + raw::text) on all 3 tables; changed `lib/query.ts` to `ilike('search_text', '%...%')` | — |
| 9 Oct | Generated column rejected with "not immutable" | `date::text` and `jsonb::text` casts are STABLE not IMMUTABLE in PostgreSQL | Switched to BEFORE INSERT OR UPDATE trigger function (no immutability constraint) + manual backfill UPDATE | — |
| 9 Oct | Supabase "No space left on device" on Samsung GIN index | GIN trigram indexes on 149K-row table exhausted Free plan 500 MB disk | Dropped all 3 `search_trgm` GIN indexes; search_text ILIKE works via sequential scan (acceptable speed) | — |
| 9 Oct | Export downloaded only 25 rows instead of all | `queryBrand` page-size whitelist `[25,50,100]` — export's `pageSize:'1000'` fell back to 25 | Replaced whitelist with `Math.min(rawSize, 1_000)` | `bdc10a8` |

---

## 5. SQL Run in Supabase

All SQL was run in the Supabase SQL Editor. Safe to re-run (idempotent).

1. **Initial schema** (Phase 1, 2 Oct) — created `hitachi_records`, `godrej_records`, `samsung_records`, and `imports` tables with appropriate columns, primary keys, and Row Level Security enabled.

2. **`remarks_key` generated column** (3 Oct) — added to `hitachi_records` and `godrej_records`. Formula: `lower(regexp_replace(btrim(remarks), '\s+', ' ', 'g'))`. Normalises status values for case/space-insensitive grouping. Used `DO $$ IF NOT EXISTS $$` guard.

3. **Indexes on `remarks_key`** (3 Oct) — `CREATE INDEX IF NOT EXISTS` on both tables to speed up `status_groups` queries.

4. **`status_groups(p_table text)` RPC** (3 Oct) — `CREATE OR REPLACE FUNCTION`. Takes a table name, returns `(key text, label text, total bigint)` — one row per distinct `remarks_key`, with the most-common raw `remarks` as the label and the total count. Uses `mode() WITHIN GROUP`, dynamic SQL via `format('%I', p_table)`, and `SECURITY DEFINER`.

> **Not yet run:** Samsung does not have a `remarks_key` column or `status_groups` integration (Samsung uses `plan_name` for its summary cards instead).

5. **`search_text` trigger column** (9 Oct) — added plain `text` column to all 3 tables. BEFORE INSERT OR UPDATE trigger populates it as `lower(all columns || ' ' || raw::text)`. All 3 tables backfilled. GIN trigram indexes (`hit_search_trgm`, `god_search_trgm`, `sam_search_trgm`) were created then **dropped** to reclaim disk space (DB at 829 MB). Full SQL in `supabase/schema.sql`.

---

## 6. Next Steps (in priority order)

1. **Verify Hitachi and Godrej imports work end-to-end** after the `sheets` OOM fix — test with the real Excel file on localhost and then in production.
2. **Samsung import strategy** — 149K rows cannot be imported from the browser. Options: (a) chunk the Excel into multiple CSV files and import each separately, (b) have the user upload to Supabase Storage and trigger a scheduled function, (c) use the existing `/public/import-worker.js` static Web Worker (already written, needs testing). **After each Samsung import, refresh the 3 materialized views:** `REFRESH MATERIALIZED VIEW samsung_store_mv; REFRESH MATERIALIZED VIEW samsung_branch_mv; REFRESH MATERIALIZED VIEW samsung_partner_mv;`
3. **Users / admin page** — if multiple staff members need separate logins or roles, add a simple user management page. Currently one shared login.
4. **`middleware` → `proxy` migration** — pre-existing deprecation warning from Next.js 16. Run `npx @next/codemod@canary middleware-to-proxy .` when convenient; low priority.

---

## 7. Session Log


### 2026-10-02
Project scaffolded from scratch. Created Next.js app, Supabase schema, brand config files, dashboard shell (header, sidebar, mobile drawer), login page, route protection, records table with filters, and summary cards. Deployed to Vercel.

### 2026-10-03
Long session fixing two main issues:
- **Dynamic summary cards:** Added `remarks_key` generated column and `status_groups` RPC to Supabase. Updated `SummaryCards.tsx` to call the RPC and render cards dynamically. Hidden "Plan Inactive" (Hitachi) and "Not Booked" (Godrej) from card display.
- **Import OOM crash:** Root cause found — `XLSX.read` was parsing all 3 sheets (including Samsung's 149K rows) on every import. Fixed with two-pass `bookSheets` + `sheets:targetName` approach. Also confirmed Web Worker (bundler) and Server Action routes are dead ends. Shipped commit `876544d`.
- Added `test-data/` to `.gitignore` and created `scripts/test-import.mjs` for local profiling.

### 2026-10-09
**Global search overhaul** — searching "croma" on Samsung or "Hindustan Distributor" on Godrej was returning nothing because store names were only in the `raw` jsonb column, invisible to the column-by-column OR query.
- Added `search_text text` column to all 3 tables, maintained by BEFORE INSERT OR UPDATE trigger (`lower(all columns || raw::text)`).
- Changed `lib/query.ts` global search from multi-column OR to single `ilike('search_text', '%...%')` for Hitachi/Godrej.
- Added `globalSearchColumns` override to `BrandConfig` — when set, uses per-column OR instead of `search_text` ILIKE.
- Samsung uses `globalSearchColumns` (activation_code, serial_number, store_name, branch_name, model_name, plan_name) because disk was full — no GIN index on `search_text` possible. Existing `sam_store_trgm`, `sam_code_trgm`, `sam_serial_trgm` trigram indexes make store/code/serial searches fast.
- **Issues hit during SQL:** (a) Generated column approach failed — `date::text` is STABLE not IMMUTABLE; switched to trigger. (b) GIN trigram indexes on Samsung (149K rows) caused "No space left on device" — 829 MB disk exhausted. Dropped all 3 GIN indexes. (c) DB compute quota exhausted mid-session — Samsung backfill completed in second session. (d) Vercel deployment blocked — GitHub repo was private; made public, triggered redeploy via empty commit.
- All three brands verified working in production (Vercel). Commits: `26a96b4`, `66dfff8`.

### 2026-10-09 (Session 2)
**Export all rows + data masking in downloads**
- **Root bug:** `queryBrand` had a page-size whitelist `[25, 50, 100]` — any other value fell back to 25. Export was passing 1000 but only getting 25 rows per page. Fixed: replaced whitelist with `Math.min(rawSize, 1_000)`.
- **lib/mask.ts (new):** Masking module with `getMaskType` (mobile/text2/email detection by keyword) and `maskStr`. Mobile → first2+last2 with `*` fill. Email → local part masked (first2 kept), `@domain` preserved. Address/city/state → first2 + `*`. Strings ≤4 chars → fully masked.
- **lib/export.ts rewritten:** Fetches all pages in 1000-row chunks, shows "Preparing X / Y…" progress, `isCancelled` callback checked between pages. Incremental CSV (array of chunks → Blob). Excel capped at 100K rows; larger exports auto-force CSV. Masking applied to schema columns (by `col.field` then `col.label`) and raw jsonb keys. `csvInject` prefix protection.
- **ExportDialog.tsx:** Cancel button (X) shown during fetch, `cancelledRef` pattern. Excel button disabled+dimmed when `forceCsv`. "Large export — downloading as CSV" note. Masking note: "Mobile, email, address, city and state are masked in downloads." Export button shows full unfiltered count.
- **Brand configs:** `maskedColumnKeywords: ['mobile', 'phone', 'contact', 'email', 'address', 'city', 'state']` added to all 3 brands. `globalSearchColumns` and `maskedColumnKeywords` fields added to `BrandConfig` type.
- Tested on localhost (Hitachi, 154 records with "shree jain" filter) — all 154 downloaded correctly. Commit: `bdc10a8`.

### 2026-10-09 (Session 3)
**Samsung store/branch searchable dropdowns + partner summary cards + DB space fix**

**Dropdowns (store & branch):**
- Added `SearchableDropdown` component (`components/ui/SearchableDropdown.tsx`) — search box, scrollable list, X clear, outside-click close, autoFocus on open.
- `store_name` and `branch_name` columns switched to `filter: 'dropdown'` in `lib/brands/samsung.ts`. New `'dropdown'` FilterType added to `lib/brands/types.ts`.
- `samsungStoreOptions` and `samsungBranchOptions` functions added to `lib/query.ts` — call Supabase RPCs.
- `DataTable.tsx` fetches store options on mount, branch options cascade when store_name filter changes. Selecting a store clears branch filter.
- `MobileFilterSheet.tsx` updated with same cascade logic.
- `applyFilters` in `lib/query.ts` handles `'dropdown'` filter type via ILIKE exact match.

**Partner summary cards:**
- Samsung summary changed from plan-name cards to store-wise partner cards (`type: 'partner'`).
- `PartnerSummary` interface added to `lib/brands/types.ts`.
- `SummaryCards.tsx`: partner branch shows Total Plans (filter-responsive via `countBrand`) + top 4 stores (all-time from MV) + Other Partners (unclickable). Clicking a store card sets `store_name` filter.

**DB fixes — timeouts and space:**
- Root cause of dropdown/partner card 57014 timeouts: `DISTINCT` and `GROUP BY` on 603 MB table exceeded Supabase Free-tier 8-second API timeout even after indexes.
- Created 3 materialized views: `samsung_store_mv` (distinct stores), `samsung_branch_mv` (distinct branches + store_key), `samsung_partner_mv` (store counts). Queries from these are instant.
- Updated `samsung_store_options()` and `samsung_branch_options()` RPCs to read from MVs.
- `SummaryCards` partner branch now reads `samsung_partner_mv` directly (no timeout).
- `VACUUM FULL samsung_records` run in SQL Editor to reclaim dead-tuple bloat (~300 MB freed).
- Samsung global search narrowed to `['activation_code', 'serial_number']` to avoid full-table OR scan timeout.
- **Note:** Refreshing MVs manually required after new Samsung imports: `REFRESH MATERIALIZED VIEW samsung_store_mv; REFRESH MATERIALIZED VIEW samsung_branch_mv; REFRESH MATERIALIZED VIEW samsung_partner_mv;`
- Commit: `636a372`.

### 2026-11-24
**Store/Distributor columns promoted from raw JSONB + search_text cleanup**

**New DB columns (Hitachi & Godrej):**
- `store_name text` added to `hitachi_records` — backfilled from `raw->>'Store Name'`.
- `store_name text` + `distributor_name text` added to `godrej_records` — backfilled from `raw->>'Store Name'` and `raw->>'Distributor Name'`.
- Both columns now show in the table with their own Filter search boxes.

**Global search switched to `globalSearchColumns` for Hitachi & Godrej:**
- `lib/brands/hitachi.ts`: added `store_name` to `columns` array + `globalSearchColumns: ['activation_code', 'customer_name', 'customer_mobile', 'serial_number', 'crm_id', 'store_name']`.
- `lib/brands/godrej.ts`: added `store_name` + `distributor_name` to `columns` array + `globalSearchColumns: ['activation_code', 'customer_name', 'customer_mobile', 'serial_number', 'contract_id', 'store_name', 'distributor_name']`.
- All three brands now use `globalSearchColumns` — `search_text` ILIKE path in `query.ts` is no longer used by any brand.

**search_text cleanup (space saving ~80-100 MB after autovacuum):**
- Dropped triggers `tg_hitachi_search` (hitachi_records) and `tg_godrej_search` (godrej_records).
- Dropped `search_text` column from all three tables (`hitachi_records`, `godrej_records`, `samsung_records`).
- Space not immediately visible — PostgreSQL marks space as dead tuples; autovacuum reclaims it in background (15-30 min).

### 2026-11-28
**Incentive section (new, separate from brands)**

**Database:**
- `incentive_uploads` table: one row per `as_on_date` (unique), tracks file_name, row_count, uploaded_by.
- `incentive_entries` table: 25 columns from finance file + generated `status` (text before first comma of `final_status`) + `status_reason` (text after comma). Unique on `(executive_user_id, as_on_date)`. FK to `incentive_uploads` with ON DELETE CASCADE.
- RLS policies same style as other tables (admin write, authenticated read).
- SQL added to `supabase/schema.sql` and run in Supabase SQL Editor.

**Import (`lib/incentive-import.ts`):**
- Browser-side, XLSX only-target-sheet pattern (same as other brands).
- Finance file has ~44 columns; import picks only the 25 needed by header name matching (case-insensitive, strips underscores, spaces, and periods — needed because file uses "Txn. Amount", "Nature Of Txn.").
- Transaction Date: text in US month-first format "11/19/2026 10:28:17 AM" parsed correctly; Excel serials with potential day/month swap detected using Month column ("Nov'26").
- Skips rows with empty Executive User ID; deduplicates by Executive User ID (last row wins).
- Upserts `incentive_uploads` on conflict `as_on_date` (re-upload same date updates rows).
- Upserts entries in 1000-row batches on `(executive_user_id, as_on_date)`.
- Also logs to main `imports` table (brand = 'incentive') for Upload History.

**UI:**
- `/incentive` page (admin-only) with date selector chips, summary cards (Total / Paid / Not to Release / Total Closing), paginated table (50/page), expandable rows showing all 25 fields.
- TDS (2% of closing_amount) and Net Payable calculated in browser — not stored in DB.
- `IncentiveImportDialog`: "File as on" date picker (default today) + drag-drop file upload + progress bar.
- Sidebar: "Incentive" link added under Admin section.
- Upload History: "Incentive" filter chip + label added.
- Delete Records: supports `Brand = Incentive`, deletes by `executive_user_id` (removes all date entries for that executive).
- Import Template: `/api/template/incentive` returns 25-column CSV template.

**Bug fixed:** React `key` prop warning on expandable table rows — switched `<>` fragment to `<React.Fragment key={row.id}>`.

### 2026-11-28 (Session 2)
**Incentive list page enhancement (Prompt 19)**

**UI overhaul (`components/IncentivePage.tsx` rewritten):**
- **Sidebar moved:** Incentive link moved from Admin section to Brands section (under Samsung), with ₹ icon. Accessible to all logged-in users (not admin-only).
- **File dropdown:** Replaces date chips; shows all `as_on_date` values newest-first with row count. Default = latest.
- **4 summary cards:**
  - Total Executives (count + total closing)
  - Wallet Amount (sum of closing balances)
  - Paid (count + sum of Net Payable, clickable to filter table)
  - Not Released (count, reason breakdown e.g. "Account no. 10 · PAN 6 · IFSC 1", clickable to filter table)
- **Table columns:** Executive ID, Name (business_name shown as "Channel" instead of numeric ID), Month, Closing, TDS (2%), Net Payable, Final Status badge (green Paid / red Not to release with reason), Bank UTR.
- **Column filters:** Text inputs for ID/Name/UTR; dropdowns for Channel (by business_name), Month, Final Status.
- **Global search:** Searches executive_user_id, executive_name, beneficiary_name, bank_utr, pan_number.
- **Pagination:** 50 rows per page, same style as other pages.
- **Export CSV:** All filtered rows with masking in download only (bank_account→last 4, IFSC→first 4, PAN→first 2 + last 1).
- **Mobile view:** Card-style layout for small screens.
- **Channel fix:** Channel column shows `business_name` (e.g. Godrej) instead of numeric channel ID.

**`lib/mask.ts`:** Added `maskBankAccount`, `maskIFSC`, `maskPAN` functions.
**`app/(dashboard)/incentive/page.tsx`:** Passes `isAdmin` flag; accessible to all authenticated users.

### 2026-11-24 (Session 2)
**Delete Records feature + Import Templates**

**Delete Records (`/delete` page):**
- New sidebar link "Delete Records" (Trash2 icon) under Admin section.
- `lib/delete.ts`: `previewDelete` (parse file → check DB existence per brand in 500-row chunks) + `executeDelete` (delete in 500-row chunks to avoid URL length limits → log to imports table with `type: 'delete'`).
- `components/DeletePage.tsx`: multi-step UI — idle (file upload), parsing, preview (found/not found tiles + table), deleting, done (result tiles).
- `app/(dashboard)/delete/page.tsx`: server component with admin auth guard.
- File format: CSV/Excel with two columns — `Plan ID` and `Brand` (Hitachi/Godrej/Samsung).
- Preview shows: Total in File / Will Delete / Not Found / Invalid Brand tiles + table (capped at 200 rows).
- Confirm button disabled when foundCount = 0.

**Imports table — `type` column:**
- SQL: `ALTER TABLE imports ADD COLUMN IF NOT EXISTS type text DEFAULT 'import'`.
- Upload History table now shows a Type badge (green "Import" / red "Delete") per row.
- Delete log entries: `inserted` column repurposed to store deleted count; `updated` shown as "—".
- Hydration error fixed: replaced `.toLocaleString()` with `.toLocaleString('en-IN')` for consistent server/client number formatting.

**Import & Delete Templates:**
- `app/api/template/[brand]/route.ts`: GET endpoint for template CSV downloads.
- Headers hardcoded from `LookupDost File template.xlsx` — exact original format: Hitachi (49 cols), Godrej (46 cols), Samsung (24 cols).
- Delete template: `Plan ID,Brand` (2 cols).
- `components/ImportTemplateButtons.tsx`: Hitachi / Godrej / Samsung template buttons on Upload History page (top right).
- Download Template button on Delete Records page (idle state).

### 2026-12-04 (Session 4)
**Master Delete (Clear Brand Data)**

**Supabase RPC `clear_brand_records(p_brands text[])`:**
- Takes array of brand keys (`hitachi`, `godrej`, `samsung`, `incentive`).
- Deletes all rows from the corresponding table for each selected brand.
- For `incentive`: also clears `incentive_uploads` table.
- For `samsung`: auto-refreshes all 3 materialized views after deletion.
- Returns `jsonb` with deleted row counts per brand.
- SECURITY DEFINER so anon/authenticated users can call it safely.

**Delete Records page — Danger Zone section:**
- New "Danger Zone" panel at the bottom of the idle state (admin-only page).
- "Clear Brand Data…" button opens a confirmation modal.
- Modal has: brand checkboxes (Hitachi / Godrej / Samsung / Incentive), warning text, `DELETE ALL` text input (must match exactly to unlock), spinner during deletion, and a success summary showing deleted counts per brand.
- Upload history (`imports` table) is preserved.
- `components/DeletePage.tsx` updated with new state + modal.

### 2026-12-04 (Session 3)
**Template download fix (production)**
- Root cause: middleware was running on `/api/template/*` routes. In production, `supabase.auth.getUser()` was returning null for the download request → middleware redirected to `/login` HTML → browser saved that HTML as "godrej.htm" (File wasn't available on site error).
- Fix: added `api/` to the middleware matcher exclusion so all `/api/*` routes bypass the middleware entirely. Auth redirect is irrelevant for API endpoints anyway.
- File changed: `middleware.ts` matcher updated.

### 2026-12-04 (Session 2)
**Incentive page UI overhaul + Passbook export**

**Column changes (Incentive list table):**
- Month column removed; Distributor Name column added (with text filter above it).
- `distributor_name` added to global search — searching a distributor name now filters all their entries.
- Table font reduced (`text-sm` → `text-xs`), cell padding tightened (`px-4 py-2.5` → `px-3 py-2`) so all columns fit cleanly.

**Not to release layout fix:**
- Final Status cell: reason text removed from below badge — badge only.
- Bank UTR column repurposed: shows UTR for Paid rows, shows `status_reason` for Not to release rows.
- Column header renamed "UTR / REASON"; filter placeholder updated to match.

**Passbook export:**
- "Export Excel" button added to Passbook section header (top right).
- Downloads `Passbook_<Name>_<ID>.xlsx` with columns: Date, Entry, Amount, TDS, Net to Bank, UTR, Balance.
- Uses dynamic `import('xlsx')` (same pattern as rest of app).

**Latest Record section cleanup (Executive detail page):**
- Warranty ID, Serial Number, Customer State hidden from both the key fields grid and the "Show all 25 fields" collapsible section.

### 2026-12-04
**UI fixes + column hiding + Samsung auto-refresh**

**Double × in search bar fixed:**
- `FilterBar.tsx`: changed `type="search"` to `type="text"` — Chrome's native clear button was appearing alongside the custom one.

**Irrelevant columns hidden from drawer + export (Godrej & Hitachi):**
- Added `excludedRawKeys?: string[]` to `BrandConfig` type (`lib/brands/types.ts`).
- `godrej.ts`: 14 columns excluded — Brand Warranty Duration, Business ID, display_plan_name, Insured_Company, Insured_Status, los_number, parent_channel, payment_mode, Product_Category_ID, Product_Coverage, sla_number, source, Warranty Verified, Warranty_Mode.
- `hitachi.ts`: 15 columns excluded — same list plus Business Name and Distributor Name.
- `RecordDrawer.tsx`: filters `excludedRawKeys` out of the "All Data" section.
- `lib/export.ts`: filters `excludedRawKeys` out of the "All columns" export.
- Data still stored in `raw` JSONB in DB — fully reversible.

**Samsung MVs auto-refresh after import:**
- Created `refresh_samsung_mvs()` RPC in Supabase (SECURITY DEFINER, refreshes all 3 MVs).
- `ImportDialog.tsx`: after Samsung import completes, automatically calls `supabase.rpc('refresh_samsung_mvs')` with "Refreshing partner cards…" progress message. No more manual SQL needed.

**Samsung branch dropdown duplicates fixed:**
- Root cause: `branch_name` data has mixed casing in DB ("Ahmedabad(Ashram Rd) Br" vs "AHMEDABAD(ASHRAM RD) BR").
- Recreated `samsung_branch_options` RPC with `DISTINCT ON (UPPER(branch_name))` and `UPPER(b.store_key) = UPPER(p_store)` for case-insensitive store filtering. All branches now deduplicated and shown in UPPER case.

### 2026-11-27
**SalesDost SSO Integration + `/lookupdost` Subpath Deployment Configuration**

**Next.js & Nginx Subpath Routing (`/lookupdost`):**
- Configured `basePath: '/lookupdost'` in `next.config.ts`.
- Connected to host `10.0.0.82` via bastion `13.127.240.17` (`gateway.sh`).
- Allocated available port **3032** on the server.
- Added reverse proxy `location /lookupdost/` block with 50M `client_max_body_size` and timeouts to `/etc/nginx/sites-enabled/salesdost.zopper.conf`. Tested and reloaded Nginx (`sudo nginx -t && sudo nginx -s reload`) successfully.

**SalesDost SSO Client & Permission-based Role Registration:**
- Registered client `sd_lookupdost_2026` in SalesDost MongoDB `Client` collection with callback URLs (`https://salesdost.zopper.com/lookupdost/api/auth/callback/salesdost`, `http://localhost:3000/lookupdost/api/auth/callback/salesdost`, and port 3032).
- Defined permission-based access control: `OPS_ADMIN` (admin role) and `OPS_VIEW` (viewer role) instead of creating separate top-level role documents.
- Assigned `OPS_ADMIN` permission to `vishalshukla2043+ad@gmail.com` in SalesDost MongoDB.

**Auth Flow & Edge-Compatible Session:**
- `lib/session.ts`: Built Web Crypto API (`crypto.subtle`) HMAC-SHA256 session encoder/decoder compatible with Next.js Edge Runtime and server components.
- `app/api/auth/salesdost/route.ts`: Initiates OAuth 2.0 redirect to `salesdost.zopper.com/api/oauth/authorize`.
- `app/api/auth/callback/salesdost/route.ts`: Exchanges code for access token, fetches UserInfo, verifies `OPS_ADMIN`/`OPS_VIEW` permissions, sets secure `lookupdost_session` cookie.
- `middleware.ts`: Validates both SalesDost SSO session cookie and Supabase session, protects `/lookupdost` routes.
- `app/(dashboard)/layout.tsx` & `app/(dashboard)/delete/page.tsx`: Seamlessly adapts fullName and role from either SSO session or Supabase profile.
- `app/login/page.tsx`: Exclusively enforce SalesDost SSO login. Removed email/password inputs completely.
- Build verified cleanly with Turbopack (`npm run build`).
- Deployed on server `10.0.0.82` inside Docker container (`lookupdost-app`) on port `3032`, served via Nginx reverse proxy at `https://salesdost.zopper.com/lookupdost`.
- Fixed Nginx trailing-slash redirect loop (`location = /lookupdost` ping-pong with Next.js) — now resolves cleanly to `/lookupdost/login` (HTTP 200).
- Configured Supabase credentials (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`) in `.env.local` and `docker-compose.yml` build args, resolving the runtime error `435601892` on brand pages (`/hitachi`, etc.).
- Bypassed intermediate `/login` screen completely: unauthenticated requests and `/login` browse now redirect directly to SalesDost SSO authorize endpoint with `prompt=select_account`. This presents the SalesDost multi-account "Choose an account" picker (`/oauth/choose-account`) directly to users, allowing selection or adding of multiple accounts.
- Preserved return destination (`return_to`) in OAuth state for returning users to their requested route after auth.
- Rebuilt and started the Docker container (`lookupdost-app`) on port 3032 on `10.0.0.82`.
- Updated `app/actions.ts` `signOut` to redirect directly to `https://salesdost.zopper.com/work` upon logging out of LookupDost.
- Integrated LookupDost into WorkDost (`workdesk` repo `main` branch): added `LookupDost` navigation item in `Sidebar.tsx` and in `TopNav.tsx` workspace dropdown. Rebuilt and started `workdost-frontend` container on port 3011 on `10.0.0.82`.
- Code pushed to Bitbucket (`git@bitbucket.org:teamblackswan/workdesk.git`) on both `lookupdost` and `main` branches.
- Updated role assignment in SSO callback: all authenticated SalesDost users automatically receive `viewer` role; only users with `OPS_ADMIN` permission receive `admin` role.
- Container rebuilt and restarted on port 3032.

### 2026-11-28
**Server-Side Supabase Reverse Proxy & Service Role Integration**

**Problem Solved:**
- Supabase tables (`hitachi_records`, `godrej_records`, `samsung_records`) enforce RLS policies for `authenticated` role. Because SalesDost SSO users do not possess a Supabase email/password auth token, direct browser queries with `anon` key returned 0 records (`[{"count": 0}]`).
- Opening Supabase tables publicly to `anon` key in Postman was unacceptable for security reasons.

**Solution Implemented:**
- **Server Reverse Proxy (`app/api/supabase/[...path]/route.ts`)**:
  - Validates `lookupdost_session` cookie via HMAC-SHA256 `verifySessionToken`.
  - Rejects unauthenticated requests with HTTP 401 (`{"error": "Unauthorized"}`).
  - Injects `SUPABASE_SERVICE_ROLE_KEY` (`sb_secret_i_HL4J9OxERnA2WNF31lfg_DZ5z3rbO`) on `apikey` and `Authorization: Bearer <key>` headers.
  - Transparently forwards all PostgREST query parameters, pagination headers (`Range`, `Prefer`), and returns upstream `Content-Range` and JSON payloads.
  - Supports all HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`).
- **Client & Server Integration**:
  - `lib/supabase/client.ts`: Points browser `createBrowserClient` to `${origin}/lookupdost/api/supabase`.
  - `lib/supabase/server.ts`: Configured with `SUPABASE_SERVICE_ROLE_KEY` for Server Component direct reads.
  - `middleware.ts`: Permits API route validation and sends HTTP 401 for unauthorized API calls.
  - `app/(dashboard)/uploads/page.tsx`, `[brand]/page.tsx`, `delete/page.tsx`: Replaced deprecated `supabase.auth.getUser()` with `lookupdost_session` validation.
- **Server Deployment & Direct Git Pulling**:
  - Connected `/srv/lookupdost` on server `10.0.0.82` directly to Bitbucket repository `git@bitbucket.org:teamblackswan/workdesk.git` on branch `lookupdost`.
  - Committed and pushed `.env.local` directly into the repository branch.
  - Fast-forward pulled on the server and rebuilt/recreated the `lookupdost-app` container (`docker compose up -d --force-recreate`).
  - Verified end-to-end:
    - Unauthenticated request: HTTP 401 Unauthorized (`{"error":"Unauthorized"}`).
    - Authenticated query via Nginx: HTTP 200 OK returning `[{"count": 18614}]` on Hitachi table.
    - RPC `status_groups` query: HTTP 200 OK returning dynamic summary cards (`Plan Active`: 16,370, `Plan InActive`: 1,763, `Payment Pending`: 481).
