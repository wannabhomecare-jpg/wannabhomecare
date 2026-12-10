/** 예전 견적을 접수 순서로 '견적 문의' 탭에 옮긴다(한 번만 · 접수 번호로 중복 없음). 시험 줄은 뺀다. 값은 출력하지 않고 숫자만. */
import { createSupabaseAdminClient } from "../src/lib/supabase/admin";
import { readSyncConfig } from "../src/lib/sync/config";
import { SheetsClient } from "../src/lib/sync/sheets";
import { buildSheetRow, requestNo } from "../src/lib/sync/row";
import { isTestPhone } from "../src/lib/quote";

const COLS = "id, created_at, status, service, clean_type, building_type, building_other, business_type, business_other, rooms, bathrooms, balconies, structure, extra_services, aircon_units, area, sido, sigungu, address_detail, preferred_date, customer_name, phone, message, image_paths, consent_at, visible_on_board, sheet_synced_at";
const dry = process.argv.includes("--dry");
const cfg = readSyncConfig();
if (!cfg.sheets) throw new Error("sheets not configured");
const db = createSupabaseAdminClient();
const { data, error } = await db.from("quote_requests").select(COLS).order("created_at", { ascending: true });
if (error) throw new Error(error.code);
const all = data ?? [];
const real = all.filter((r) => !isTestPhone(r.phone) && r.customer_name !== "시험고객");
console.log(`total=${all.length} real=${real.length} test=${all.length - real.length} alreadySynced=${real.filter((r) => r.sheet_synced_at).length}`);
if (dry) process.exit(0);
const c = new SheetsClient(cfg.sheets);
await c.ensureTab();
let inserted = 0, existed = 0;
for (const r of real) {
  const res = await c.appendUnique(requestNo(r.id), buildSheetRow(r as never, cfg.siteUrl));
  if (res.inserted) inserted++;
  else existed++;
  if (!r.sheet_synced_at) await db.from("quote_requests").update({ sheet_synced_at: new Date().toISOString() }).eq("id", r.id);
  await new Promise((s) => setTimeout(s, 1200));
}
const rows = await c.values("'견적 문의'!B:B");
console.log(`inserted=${inserted} existed=${existed} sheetDataRows=${rows.length - 1}`);
