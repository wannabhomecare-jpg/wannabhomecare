"use server";

import { z } from "zod";
import { assertAdmin } from "@/lib/auth";
import { setSiteContent } from "@/lib/site-content";
import { alertsMode, readPushConfig } from "@/lib/push/config";
import { cleanDeviceName, normalizeDeviceLabel, testPushResultText } from "@/lib/push/content";
import { parseSubscription } from "@/lib/push/endpoint";
import { getAlertSettings, sendTestPush } from "@/lib/push/notify";
import { deviceStore, toDeviceView, type DeviceView } from "@/lib/push/store";

const OFF_MESSAGE = "이 주소에서는 알림을 쓸 수 없습니다(설정 전).";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

function usable() {
  return alertsMode(readPushConfig()) !== "off";
}

async function devices(): Promise<DeviceView[]> {
  const store = await deviceStore();
  return (await store.list()).map(toDeviceView);
}

// 화면은 이 함수들이 돌려준 값으로 스스로 바뀐다. 관리자 화면은 모두 요청 때마다 새로 그리므로(force-dynamic)
// revalidatePath 를 부르지 않는다(부르면 지금 화면을 한 번 더 받아 오느라 버튼이 늦게 풀린다).

/** [이 휴대폰에서 알림 받기] — 브라우저가 만든 구독을 저장한다(허용한 푸시 서비스의 https 주소만) */
export async function registerDevice(subscription: unknown, label: unknown): Promise<Result<{ devices: DeviceView[] }>> {
  await assertAdmin();
  if (!usable()) return { ok: false, error: OFF_MESSAGE };
  const sub = parseSubscription(subscription);
  if (!sub) return { ok: false, error: "이 브라우저의 알림 주소를 쓸 수 없습니다. Safari(아이폰)나 Chrome(안드로이드)에서 다시 해 주세요." };
  const store = await deviceStore();
  const r = await store.add(sub, normalizeDeviceLabel(label));
  if (!r.ok) return r;
  return { ok: true, devices: await devices() };
}

/** 목록의 [지우기] */
export async function removeDevice(id: string): Promise<Result<{ devices: DeviceView[] }>> {
  await assertAdmin();
  if (!usable()) return { ok: false, error: OFF_MESSAGE };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "잘못된 기기입니다" };
  const store = await deviceStore();
  await store.remove(id);
  return { ok: true, devices: await devices() };
}

/** 목록의 [이름 바꾸기](Phase 4h) — '대표님 아이폰'처럼 누구의 기기인지만. 전화번호 · 메일 주소는 받지 않는다 */
export async function renameDevice(id: string, name: unknown): Promise<Result<{ devices: DeviceView[] }>> {
  await assertAdmin();
  if (!usable()) return { ok: false, error: OFF_MESSAGE };
  if (!z.string().uuid().safeParse(id).success) return { ok: false, error: "잘못된 기기입니다" };
  const v = cleanDeviceName(name);
  if (!v.ok) return v;
  const store = await deviceStore();
  if (!(await store.rename(id, v.name))) return { ok: false, error: "이 기기를 찾지 못했습니다. 화면을 새로 열어 주세요." };
  return { ok: true, devices: await devices() };
}

/** [이 기기 알림 끄기] — 브라우저가 구독을 끊은 뒤 그 주소를 지운다 */
export async function removeThisDevice(endpoint: unknown): Promise<Result<{ devices: DeviceView[] }>> {
  await assertAdmin();
  if (!usable()) return { ok: false, error: OFF_MESSAGE };
  if (typeof endpoint !== "string" || endpoint.length === 0 || endpoint.length > 1000) return { ok: false, error: "잘못된 기기입니다" };
  const store = await deviceStore();
  await store.removeByEndpoint(endpoint);
  return { ok: true, devices: await devices() };
}

/** [시험 알림 보내기] — 등록된 모든 기기로 "[시험] 알림이 잘 옵니다" */
export async function sendTestPushAction(): Promise<Result<{ message: string; devices: DeviceView[] }>> {
  await assertAdmin();
  const cfg = readPushConfig();
  const mode = alertsMode(cfg);
  if (mode === "off") return { ok: false, error: OFF_MESSAGE };
  if (mode === "e2e") {
    const n = (await devices()).length;
    return n
      ? { ok: true, message: `시험 서버라 실제로 보내지 않았습니다(기기 ${n}대).`, devices: await devices() }
      : { ok: false, error: "알림 받는 기기가 없습니다. 먼저 '이 휴대폰에서 알림 받기'를 눌러 주세요." };
  }
  const r = await sendTestPush();
  if (!r.ok) {
    return {
      ok: false,
      error: r.why === "no-devices" ? "알림 받는 기기가 없습니다. 먼저 '이 휴대폰에서 알림 받기'를 눌러 주세요." : "보내지 못했습니다. 잠시 후 다시 시도해 주세요.",
    };
  }
  return { ok: true, message: testPushResultText(r), devices: await devices() };
}

/** 아침 요약 켜기 · 끄기 */
export async function saveMorningDigest(on: unknown): Promise<Result> {
  await assertAdmin();
  const v = z.boolean().safeParse(on);
  if (!v.success) return { ok: false, error: "잘못된 값" };
  const current = await getAlertSettings();
  await setSiteContent("alerts", { ...current, morningDigest: v.data });
  return { ok: true };
}
