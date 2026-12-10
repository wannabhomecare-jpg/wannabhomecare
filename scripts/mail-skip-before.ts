/** 메일을 켜기 전에 접수된 견적은 메일을 보내지 않는다(한 번만). 숫자만 출력. */
import { createSupabaseAdminClient } from "../src/lib/supabase/admin";
const db = createSupabaseAdminClient();
const now = new Date().toISOString();
const { data, error } = await db.from("quote_requests").update({ mail_skipped_at: now }).lt("created_at", now).is("notified_at", null).is("mail_skipped_at", null).select("id");
if (error) throw new Error(error.code);
const { count } = await db.from("quote_requests").select("id", { count: "exact", head: true }).is("mail_skipped_at", null);
console.log(`marked=${data?.length} stillMailable=${count}`);
