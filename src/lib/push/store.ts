/**
 * 알림 받는 기기 목록(Phase 4c) — 서버 전용.
 *
 * - 보통은 Supabase 표 admin_push_subscriptions(서버 키로만).
 * - 격리된 e2e 서버(SITE_CONTENT_NS=e2e)는 서버 메모리에만 둔다. 시험 기기를 실제 DB 에 남기지 않는다.
 * endpoint 는 화면 · 기록에 내보내지 않는다. 화면에는 endpoint 의 해시 앞 16글자(key)만 준다(이 기기 찾기용).
 */
import { createHash, randomUUID } from "node:crypto";
import { contentNamespace } from "@/lib/content-ns";
import type { AdminPushSubscription } from "@/types/database";
import { normalizeDeviceLabel } from "./content";
import type { PushSubscriptionInput } from "./endpoint";
import type { DeviceResult, PushDevice } from "./send";

export const MAX_DEVICES = 10;
export const DEVICE_FULL_MESSAGE = "기기는 10대까지 등록할 수 있습니다. 먼저 안 쓰는 기기를 지워 주세요.";

export type DeviceView = {
  id: string;
  label: string;
  created_at: string;
  last_success_at: string | null;
  fail_count: number;
  key: string;
};

export function endpointKey(endpoint: string): string {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 16);
}

export function toDeviceView(d: AdminPushSubscription): DeviceView {
  return {
    id: d.id,
    label: d.label,
    created_at: d.created_at,
    last_success_at: d.last_success_at,
    fail_count: d.fail_count,
    key: endpointKey(d.endpoint),
  };
}

/** 보낸 결과 → 할 일(순수 함수): 404 · 410 은 지우고, 받아들여지면 성공 시각 · 실패 0, 그 밖의 실패는 +1 */
export function planResults(results: DeviceResult[], devices: PushDevice[]) {
  const byId = new Map(devices.map((d) => [d.id, d]));
  const remove: string[] = [];
  const success: string[] = [];
  const fail: { id: string; fail_count: number }[] = [];
  for (const r of results) {
    if (r.outcome === "gone") remove.push(r.id);
    else if (r.outcome === "accepted") success.push(r.id);
    else if (r.outcome === "failed") fail.push({ id: r.id, fail_count: (byId.get(r.id)?.fail_count ?? 0) + 1 });
  }
  return { remove, success, fail };
}
export type ResultPlan = ReturnType<typeof planResults>;

export type AddResult = { ok: true; id: string } | { ok: false; error: string };

export interface DeviceStore {
  list(): Promise<AdminPushSubscription[]>;
  add(sub: PushSubscriptionInput, label: string): Promise<AddResult>;
  remove(id: string): Promise<void>;
  removeByEndpoint(endpoint: string): Promise<void>;
  apply(plan: ResultPlan, now: Date): Promise<void>;
}

/** 이미 있는 기기(같은 endpoint)는 키 · 이름만 고친다. 새 기기는 10대까지 */
export function canAdd(existing: { endpoint: string }[], endpoint: string): boolean {
  return existing.some((d) => d.endpoint === endpoint) || existing.length < MAX_DEVICES;
}

// ---------------------------------------------------------------- 메모리(격리된 e2e 서버)
type MemoryBox = { rows: AdminPushSubscription[] };
const g = globalThis as unknown as { __wbPushMemory?: MemoryBox };

export function memoryStore(box: MemoryBox = (g.__wbPushMemory ??= { rows: [] })): DeviceStore {
  return {
    async list() {
      return [...box.rows].sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
    async add(sub, label) {
      if (!canAdd(box.rows, sub.endpoint)) return { ok: false, error: DEVICE_FULL_MESSAGE };
      const found = box.rows.find((d) => d.endpoint === sub.endpoint);
      if (found) {
        Object.assign(found, { p256dh: sub.keys.p256dh, auth: sub.keys.auth, label: normalizeDeviceLabel(label) });
        return { ok: true, id: found.id };
      }
      const row: AdminPushSubscription = {
        id: randomUUID(),
        created_at: new Date().toISOString(),
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        label: normalizeDeviceLabel(label),
        last_success_at: null,
        fail_count: 0,
      };
      box.rows.push(row);
      return { ok: true, id: row.id };
    },
    async remove(id) {
      box.rows = box.rows.filter((d) => d.id !== id);
    },
    async removeByEndpoint(endpoint) {
      box.rows = box.rows.filter((d) => d.endpoint !== endpoint);
    },
    async apply(plan, now) {
      box.rows = box.rows.filter((d) => !plan.remove.includes(d.id));
      for (const d of box.rows) {
        if (plan.success.includes(d.id)) Object.assign(d, { last_success_at: now.toISOString(), fail_count: 0 });
        const f = plan.fail.find((x) => x.id === d.id);
        if (f) d.fail_count = f.fail_count;
      }
    },
  };
}

// ---------------------------------------------------------------- Supabase(실제)
async function dbStore(): Promise<DeviceStore> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const db = createSupabaseAdminClient();
  const table = () => db.from("admin_push_subscriptions");
  return {
    async list() {
      const { data, error } = await table().select("*").order("created_at", { ascending: true }).limit(50);
      if (error) throw new Error("기기 목록을 읽지 못했습니다");
      return data ?? [];
    },
    async add(sub, label) {
      const { data: rows, error } = await table().select("endpoint").limit(50);
      if (error) return { ok: false, error: "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
      if (!canAdd(rows ?? [], sub.endpoint)) return { ok: false, error: DEVICE_FULL_MESSAGE };
      const { data, error: e2 } = await table()
        .upsert(
          { endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, label: normalizeDeviceLabel(label) },
          { onConflict: "endpoint" },
        )
        .select("id")
        .single();
      if (e2 || !data) {
        // 10대 제한(DB 트리거)에 걸린 경우도 여기로 온다
        return { ok: false, error: e2?.code === "23514" ? DEVICE_FULL_MESSAGE : "저장하지 못했습니다. 잠시 후 다시 시도해 주세요." };
      }
      return { ok: true, id: data.id };
    },
    async remove(id) {
      await table().delete().eq("id", id);
    },
    async removeByEndpoint(endpoint) {
      await table().delete().eq("endpoint", endpoint);
    },
    async apply(plan, now) {
      const jobs: PromiseLike<unknown>[] = [];
      if (plan.remove.length) jobs.push(table().delete().in("id", plan.remove));
      if (plan.success.length) jobs.push(table().update({ last_success_at: now.toISOString(), fail_count: 0 }).in("id", plan.success));
      for (const f of plan.fail) jobs.push(table().update({ fail_count: f.fail_count }).eq("id", f.id));
      await Promise.all(jobs);
    },
  };
}

/** 지금 서버에 맞는 기기 목록 */
export async function deviceStore(): Promise<DeviceStore> {
  return contentNamespace() ? memoryStore() : dbStore();
}
