/**
 * Phase 4h 1단계 · 5단계 — 관리자 빨간 띠, 기기 이름 바꾸기, 시험 알림 결과 글, 인스타그램 띠 규칙(순수 함수).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { cleanDeviceName, DEVICE_NAME_MAX, testPushResultText } from "../src/lib/push/content";
import { PUSH_BADGE_TEXT, pushStatus } from "../src/lib/push/config";
import { memoryStore } from "../src/lib/push/store";
import { pushBannerOn } from "../src/lib/admin-banner-state";
import { BANNER_EXPIRY_DAYS, instagramBanner } from "../src/lib/instagram/rules";

const DAY = 24 * 60 * 60 * 1000;

test("빨간 띠(휴대폰 알림): 알림 받는 휴대폰 0대 · 메일 설정 전일 때만", () => {
  assert.equal(pushBannerOn({ mode: "live", mailConfigured: false, devices: 0 }), true);
  assert.equal(pushBannerOn({ mode: "live", mailConfigured: false, devices: 1 }), false, "1대 있으면 사라짐");
  assert.equal(pushBannerOn({ mode: "live", mailConfigured: true, devices: 0 }), false, "메일이 켜져 있으면 사라짐");
  assert.equal(pushBannerOn({ mode: "e2e", mailConfigured: false, devices: 0 }), true, "격리 서버(메모리 기기)도 같은 규칙");
  assert.equal(pushBannerOn({ mode: "off", mailConfigured: false, devices: 0 }), false, "프리뷰 · 로컬은 그 주소에서 켤 수 없어 띠 없음");
});

test("인스타그램 띠: 연결 전 · 다시 연결 필요 · 만료 7일 안", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const at = (days: number) => new Date(now.getTime() + days * DAY).toISOString();
  assert.equal(BANNER_EXPIRY_DAYS, 7);
  assert.equal(instagramBanner(null, true, now), "disconnected", "연결 줄이 없으면 끊김");
  assert.equal(instagramBanner({ status: "needs_reconnect", token_expires_at: null }, true, now), "disconnected");
  assert.equal(instagramBanner({ status: "connected", token_expires_at: null }, true, now), null, "만료를 모르면 띠 없음");
  assert.equal(instagramBanner({ status: "connected", token_expires_at: at(6.9) }, true, now), "expiring");
  assert.equal(instagramBanner({ status: "connected", token_expires_at: at(7.1) }, true, now), null);
  assert.equal(instagramBanner({ status: "connected", token_expires_at: at(-1) }, true, now), "expiring", "이미 지났으면 곧 끊김(다음 확인 때 다시 연결 필요로 바뀜)");
  assert.equal(instagramBanner(null, false, now), null, "앱 값이 없는 주소(프리뷰 · 로컬)는 띠 없음");
});

test("기기 이름: 1–20글자, 전화번호 · 메일 주소처럼 보이면 받지 않음", () => {
  assert.deepEqual(cleanDeviceName("  대표님 아이폰 "), { ok: true, name: "대표님 아이폰" });
  assert.deepEqual(cleanDeviceName("팀장님\n갤럭시"), { ok: true, name: "팀장님 갤럭시" }, "줄바꿈은 빈칸 하나");
  assert.deepEqual(cleanDeviceName("갤럭시 S24"), { ok: true, name: "갤럭시 S24" }, "모델 번호 정도의 숫자는 된다");
  assert.deepEqual(cleanDeviceName("아이폰 15 프로"), { ok: true, name: "아이폰 15 프로" });
  assert.equal(cleanDeviceName("가".repeat(DEVICE_NAME_MAX)).ok, true);
  for (const bad of ["", "   ", "가".repeat(DEVICE_NAME_MAX + 1), "010-1234-5678", "01012345678", "대표 010 1234 5678", "대표@메일", "<b>", 3, null]) {
    assert.equal(cleanDeviceName(bad).ok, false, `막아야 함: ${String(bad)}`);
  }
});

test("기기 이름 바꾸기(메모리 기기 목록): 바꾼 이름은 같은 휴대폰이 다시 켜도 그대로", async () => {
  const box = { rows: [] };
  const store = memoryStore(box);
  const sub = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "p".repeat(80), auth: "a".repeat(16) } };
  const added = await store.add(sub, "아이폰");
  assert.ok(added.ok);
  const id = added.ok ? added.id : "";
  assert.equal(await store.rename(id, "대표님 아이폰"), true);
  assert.equal(await store.rename("00000000-0000-4000-8000-000000000000", "없는 기기"), false);
  await store.add({ ...sub, keys: { p256dh: "q".repeat(80), auth: "b".repeat(16) } }, "아이폰");
  const rows = await store.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].label, "대표님 아이폰", "다시 켜도 이름 유지");
  assert.equal(rows[0].p256dh, "q".repeat(80), "키는 새 값");
  await store.remove(id);
  assert.equal((await store.list()).length, 0);
});

test("시험 알림 결과: 쉬운 말", () => {
  assert.equal(testPushResultText({ sent: 2, accepted: 2, gone: 0, failed: 0 }), "2대 중 2대에 보냈습니다.");
  assert.equal(testPushResultText({ sent: 2, accepted: 1, gone: 1, failed: 0 }), "2대 중 1대에 보냈습니다. 1대는 알림이 꺼져 있어 지웠습니다.");
  assert.equal(
    testPushResultText({ sent: 3, accepted: 1, gone: 1, failed: 1 }),
    "3대 중 1대에 보냈습니다. 1대는 알림이 꺼져 있어 지웠습니다. 1대는 보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.",
  );
});

test("목록의 휴대폰 표시: '알림 받은 휴대폰 없음'", () => {
  assert.equal(PUSH_BADGE_TEXT[pushStatus({ push_sent_at: null }, true, 0)], "알림 받은 휴대폰 없음");
  assert.equal(PUSH_BADGE_TEXT[pushStatus({ push_sent_at: "2026-12-07T00:00:00Z" }, true, 0)], "휴대폰 보냄");
  assert.equal(PUSH_BADGE_TEXT[pushStatus({ push_sent_at: null }, false, 0)], "휴대폰 설정 전");
  assert.equal(PUSH_BADGE_TEXT[pushStatus({ push_sent_at: null }, true, 2)], "휴대폰 안 보냄");
  assert.ok(!Object.values(PUSH_BADGE_TEXT).includes("휴대폰 기기 없음"));
});
