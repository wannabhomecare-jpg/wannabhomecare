/**
 * 휴대폰 알림 보내기 묶음(Phase 4c) — 서버 전용.
 *
 * 모든 발송은 deliver() 를 거친다. deliver() 는 readPushConfig() 가 ok 일 때만(= Vercel Production · 키 있음 ·
 * SYNC_DISABLED 아님 · 격리 서버 아님) 기기를 읽고 보낸다. 그 밖에는 기기 목록도 읽지 않고 0번 보낸다.
 */
import { kstDay } from "@/lib/visit-stats";
import { isTestPhone, TEST_QUOTE_PHONE } from "@/lib/quote";
import { contentKey } from "@/lib/content-ns";
import {
  digestPushMessage,
  normalizeAlertSettings,
  pushFieldsFromRow,
  quotePushMessage,
  testPushMessage,
  type AlertSettings,
  type PushMessage,
} from "./content";
import { alertsMode, readPushConfig, type AlertsMode, type PushConfig, type PushOff } from "./config";
import type { EndpointPolicy } from "./endpoint";
import { sendToDevices, summarize, type PushDevice } from "./send";
import { deviceStore, planResults, type DeviceStore } from "./store";

export type DeliverResult =
  | ({ ok: true } & ReturnType<typeof summarize>)
  | { ok: false; why: PushOff | "no-devices" | "done" | "off" | "already" | "none" | "error" | "test" };

export type DeliverDeps = {
  config?: PushConfig;
  store?: DeviceStore;
  fetchImpl?: typeof fetch;
  policy?: EndpointPolicy;
  log?: (line: string) => void;
  now?: Date;
};

export async function deliver(message: PushMessage, deps: DeliverDeps = {}): Promise<DeliverResult> {
  const config = deps.config ?? readPushConfig();
  if (!config.ok) return { ok: false, why: config.why };
  const store = deps.store ?? (await deviceStore());
  const rows = await store.list();
  if (rows.length === 0) return { ok: false, why: "no-devices" };
  const devices: PushDevice[] = rows.map((r) => ({ id: r.id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, fail_count: r.fail_count }));
  const results = await sendToDevices(devices, message, {
    vapid: { subject: config.subject, publicKey: config.publicKey, privateKey: config.privateKey },
    fetchImpl: deps.fetchImpl,
    policy: deps.policy,
    log: deps.log,
  });
  await store.apply(planResults(results, devices), deps.now ?? new Date());
  return { ok: true, ...summarize(results) };
}

async function admin() {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  return createSupabaseAdminClient();
}

/** 연락 전(견적접수) 건수 — 홈 화면 아이콘 배지용. 시험 번호(010-0000-0000)는 세지 않는다 */
async function pendingCount(): Promise<number | undefined> {
  const db = await admin();
  const { count, error } = await db
    .from("quote_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .neq("phone", TEST_QUOTE_PHONE);
  return error ? undefined : (count ?? undefined);
}

/**
 * 격리된 로컬 e2e 서버의 '보냈을 알림' 기록(Phase 4h) — 서버 메모리에만. 실제로 보내지 않는다.
 * 시험이 '실제 같은 접수는 알림 1건 · 시험 번호는 0건'을 셀 수 있게 /api/e2e 가 개수만 알려 준다(격리 서버에서만).
 */
type E2eAlert = { title: string; body: string };
const e2eBox = globalThis as unknown as { __wbE2eAlerts?: E2eAlert[] };
export function e2eAlerts(): E2eAlert[] {
  return (e2eBox.__wbE2eAlerts ??= []);
}

/** 새 견적 알림. 접수 응답 뒤(after)에 부른다. 한 대라도 받아들이면 push_sent_at 을 적는다 */
export async function notifyNewQuote(id: string, deps: DeliverDeps = {}): Promise<DeliverResult> {
  const config = deps.config ?? readPushConfig();
  const isolated = !config.ok && config.why === "isolated";
  if (!config.ok && !isolated) return { ok: false, why: config.why };
  const db = await admin();
  const { data: row } = await db
    .from("quote_requests")
    .select("id, service, clean_type, sido, sigungu, area, extra_services, aircon_units, push_sent_at, phone")
    .eq("id", id)
    .maybeSingle();
  if (!row || row.push_sent_at) return { ok: false, why: "done" };
  // 시험 번호(010-0000-0000)는 알리지 않는다(Phase 4h). 번호는 판단에만 쓰고 알림 글자에는 들어가지 않는다(pushFieldsFromRow)
  if (isTestPhone(row.phone)) return { ok: false, why: "test" };
  const message = quotePushMessage(pushFieldsFromRow(row), await pendingCount());
  if (!config.ok) {
    // 격리 서버: 보내지 않고 메모리에만 적는다
    e2eAlerts().push({ title: message.title, body: message.body });
    return { ok: false, why: config.why };
  }
  const r = await deliver(message, { ...deps, config });
  if (r.ok && r.accepted > 0) {
    await db.from("quote_requests").update({ push_sent_at: new Date().toISOString() }).eq("id", id).is("push_sent_at", null);
  }
  return r;
}

/** [시험 알림 보내기] */
export function sendTestPush(deps: DeliverDeps = {}): Promise<DeliverResult> {
  return deliver(testPushMessage(), deps);
}

/** 알림 설정(아침 요약 켜짐 · 꺼짐). 격리 서버는 'e2e:alerts' 를 읽는다 */
export async function getAlertSettings(): Promise<AlertSettings> {
  const { getSiteContent } = await import("@/lib/site-content");
  return normalizeAlertSettings(await getSiteContent<unknown>("alerts", {}));
}

const DIGEST_STATE_KEY = "push_digest_state";
const HOUR = 60 * 60 * 1000;

/** 아침 요약의 시간 범위: 접수 1시간 넘음 ~ 14일 안 */
export function digestWindow(now: Date): { from: string; to: string } {
  return { from: new Date(now.getTime() - 14 * 24 * HOUR).toISOString(), to: new Date(now.getTime() - HOUR).toISOString() };
}

/**
 * 아침 요약(하루 1번 Cron). 견적접수 상태로 1시간 넘게(14일 안) 남은 문의가 1건 이상이면 한 번 알린다(시험 번호는 세지 않는다).
 * '알림 설정'에서 끄면 보내지 않는다. 같은 날 Cron 이 두 번 와도 한 번만 보낸다.
 */
export async function morningDigest(now: Date = new Date(), deps: DeliverDeps = {}): Promise<DeliverResult> {
  const config = deps.config ?? readPushConfig();
  if (!config.ok) return { ok: false, why: config.why };
  const settings = await getAlertSettings();
  if (!settings.morningDigest) return { ok: false, why: "off" };
  const db = await admin();
  const day = kstDay(now);
  const { data: state } = await db.from("site_content").select("value").eq("key", contentKey(DIGEST_STATE_KEY)).maybeSingle();
  if ((state?.value as { day?: string } | null)?.day === day) return { ok: false, why: "already" };
  const { from, to } = digestWindow(now);
  const { count, error } = await db
    .from("quote_requests")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending")
    .neq("phone", TEST_QUOTE_PHONE)
    .lt("created_at", to)
    .gt("created_at", from);
  if (error) return { ok: false, why: "error" };
  if (!count) return { ok: false, why: "none" };
  await db.from("site_content").upsert({ key: contentKey(DIGEST_STATE_KEY), value: { day } as never }, { onConflict: "key" });
  return deliver(digestPushMessage(count), { ...deps, config });
}

/** 대시보드 · 견적 목록용: 알림 상태와 기기 수 */
export async function pushOverview(): Promise<{ mode: AlertsMode; configured: boolean; devices: number }> {
  const cfg = readPushConfig();
  let devices = 0;
  try {
    devices = (await (await deviceStore()).list()).length;
  } catch {
    devices = 0;
  }
  return { mode: alertsMode(cfg), configured: cfg.ok, devices };
}
