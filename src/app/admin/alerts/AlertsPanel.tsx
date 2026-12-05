"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff, Send, Share, Smartphone, SquarePlus, Trash2 } from "@/components/icons";
import type { AlertsMode } from "@/lib/push/config";
import { deviceLabelFromUA } from "@/lib/push/content";
import type { DeviceView } from "@/lib/push/store";
import { formatDateTimeYMDHM, formatDateYMD } from "@/lib/time";
import { registerDevice, removeDevice, removeThisDevice, saveMorningDigest, sendTestPushAction } from "./actions";
import { useSaving } from "@/components/admin/useSaving";

const SW_URL = "/admin-sw.js";
const SW_SCOPE = "/admin";

/** 이 브라우저에서 알림을 켤 수 있는지 */
type Env =
  | { kind: "checking" }
  | { kind: "in-app" }
  | { kind: "ios-browser" }
  | { kind: "unsupported" }
  | { kind: "ready"; permission: NotificationPermission; key: string | null; endpoint: string | null };

const IN_APP = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps/i;

function isIOS(ua: string) {
  return /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && typeof navigator !== "undefined" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function supportsPush() {
  return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function endpointKey(endpoint: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 16);
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return (await reg?.pushManager.getSubscription()) ?? null;
}

async function detect(): Promise<Env> {
  const ua = navigator.userAgent;
  if (IN_APP.test(ua)) return { kind: "in-app" };
  if (!supportsPush()) return isIOS(ua) && !isStandalone() ? { kind: "ios-browser" } : { kind: "unsupported" };
  let sub: PushSubscription | null = null;
  try {
    sub = await currentSubscription();
  } catch {
    sub = null;
  }
  return {
    kind: "ready",
    permission: Notification.permission,
    endpoint: sub?.endpoint ?? null,
    key: sub ? await endpointKey(sub.endpoint) : null,
  };
}

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${btn} bg-brand-600 text-white hover:bg-brand-700`;
const neutral = `${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;

export function AlertsPanel({
  mode,
  publicKey,
  initialDevices,
  initialMorningDigest,
}: {
  mode: AlertsMode;
  publicKey: string | null;
  initialDevices: DeviceView[];
  initialMorningDigest: boolean;
}) {
  const [env, setEnv] = useState<Env>({ kind: "checking" });
  const [devices, setDevices] = useState(initialDevices);
  const [digest, setDigest] = useState(initialMorningDigest);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  // 기기 버튼과 아침 요약 스위치는 따로 기다린다(한쪽이 늦어도 다른 쪽은 쓸 수 있게)
  const [pending, run] = useSaving();
  const [digestPending, runDigest] = useSaving();
  const off = mode === "off";

  const refresh = useCallback(async () => setEnv(await detect()), []);
  useEffect(() => {
    if (off) return;
    // 이 브라우저 상태는 화면이 열린 뒤에만 알 수 있다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [off, refresh]);

  const on = env.kind === "ready" && env.key !== null && devices.some((d) => d.key === env.key);
  const state = off
    ? "설정 전"
    : env.kind === "checking"
      ? "확인하는 중"
      : env.kind === "ready"
        ? on
          ? "알림 켜짐"
          : "알림 꺼짐"
        : "이 브라우저에서는 알림을 켤 수 없습니다";
  const canEnable = !off && env.kind === "ready" && env.permission !== "denied" && !on;

  const enable = () => {
    setMessage(null);
    // 권한 요청은 누른 그 순간에 해야 한다(아이폰). 서비스 워커 등록 → 권한 → 구독 → 저장
    const registering = navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
    const asking = Notification.requestPermission();
    void run(async () => {
      try {
        await registering;
        const permission = await asking;
        if (permission !== "granted") {
          setMessage({ tone: "error", text: "알림을 허용하지 않아 켜지 못했습니다." });
          await refresh();
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: publicKey ? base64UrlToBytes(publicKey) : undefined,
          }));
        const r = await registerDevice(sub.toJSON(), deviceLabelFromUA(navigator.userAgent));
        if (!r.ok) {
          await sub.unsubscribe().catch(() => undefined);
          setMessage({ tone: "error", text: r.error });
        } else {
          setDevices(r.devices);
          setMessage({ tone: "ok", text: "알림을 켰습니다. '시험 알림 보내기'로 확인해 보세요." });
        }
      } catch {
        setMessage({ tone: "error", text: "알림을 켜지 못했습니다. 잠시 후 다시 시도해 주세요." });
      }
      await refresh();
    });
  };

  const disable = () => {
    setMessage(null);
    void run(async () => {
      try {
        const sub = await currentSubscription();
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => undefined);
          const r = await removeThisDevice(endpoint);
          if (r.ok) setDevices(r.devices);
        }
        setMessage({ tone: "ok", text: "이 기기의 알림을 껐습니다." });
      } catch {
        setMessage({ tone: "error", text: "알림을 끄지 못했습니다. 잠시 후 다시 시도해 주세요." });
      }
      await refresh();
    });
  };

  const test = () => {
    setMessage(null);
    void run(async () => {
      const r = await sendTestPushAction();
      if (r.ok) {
        setDevices(r.devices);
        setMessage({ tone: "ok", text: r.message });
      } else setMessage({ tone: "error", text: r.error });
    });
  };

  const remove = (d: DeviceView) => {
    if (!window.confirm(`'${d.label}'(${formatDateYMD(d.created_at)} 등록) 기기를 지울까요? 이 기기로는 알림이 가지 않습니다.`)) return;
    setMessage(null);
    void run(async () => {
      const r = await removeDevice(d.id);
      if (r.ok) setDevices(r.devices);
      else setMessage({ tone: "error", text: r.error });
      await refresh();
    });
  };

  const toggleDigest = () => {
    const next = !digest;
    setDigest(next);
    void runDigest(async () => {
      const r = await saveMorningDigest(next);
      if (!r.ok) {
        setDigest(!next);
        setMessage({ tone: "error", text: "저장하지 못했습니다." });
      }
    });
  };

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="alert-state">
        <p id="alert-state" data-alert-state={state} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
          {on ? <Bell size={20} className="text-brand-600" aria-hidden /> : <BellOff size={20} className="text-slate-500" aria-hidden />}
          {state}
        </p>

        {off && <p className="mt-2 text-sm font-semibold text-slate-700">이 주소에서는 알림을 쓸 수 없습니다(설정 전).</p>}

        {env.kind === "in-app" && (
          <p className="mt-2 text-sm text-slate-700">앱 안에서는 알림을 켤 수 없습니다. Safari(아이폰)나 Chrome(안드로이드)에서 열어 주세요.</p>
        )}

        {env.kind === "ios-browser" && (
          <div className="mt-3 rounded-xl bg-brand-50 p-4" data-ios-guide>
            <p className="text-sm font-bold text-slate-900">아이폰은 홈 화면에 추가해야 알림을 받을 수 있습니다.</p>
            <ol className="mt-3 space-y-2 text-sm text-slate-800">
              <li className="flex gap-2">
                <span className="font-bold text-brand-700">1.</span>
                <span>
                  Safari의 공유 버튼(<Share size={15} className="inline align-[-2px]" aria-label="공유 아이콘" />)을 누릅니다. 안 보이면 오른쪽 아래 &apos;⋯&apos;을 먼저 누릅니다.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-brand-700">2.</span>
                <span>
                  &apos;홈 화면에 추가&apos;(<SquarePlus size={15} className="inline align-[-2px]" aria-label="더하기 아이콘" />)를 누르고, 오른쪽 위 &apos;추가&apos;를 누릅니다.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-brand-700">3.</span>
                <span>홈 화면의 &apos;워너비 관리자&apos;를 열고 로그인합니다.</span>
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-brand-700">4.</span>
                <span>&apos;이 휴대폰에서 알림 받기&apos;를 누릅니다.</span>
              </li>
            </ol>
          </div>
        )}

        {env.kind === "unsupported" && (
          <p className="mt-2 text-sm text-slate-700">Safari(아이폰, 홈 화면에 추가한 뒤)나 Chrome(안드로이드 · PC)에서 열어 주세요.</p>
        )}

        {env.kind === "ready" && env.permission === "denied" && (
          <p className="mt-2 text-sm text-slate-700" data-denied-guide>
            알림이 막혀 있습니다. 아이폰은 설정 → 알림 → &apos;워너비 관리자&apos;에서 알림 허용을 켜 주세요. 안드로이드는 Chrome 주소창 왼쪽
            아이콘 → 권한 → 알림을 허용으로 바꿔 주세요.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {on ? (
            <button type="button" className={neutral} onClick={disable} disabled={pending || off}>
              <BellOff size={16} aria-hidden />이 기기 알림 끄기
            </button>
          ) : (
            <button type="button" className={primary} onClick={enable} disabled={pending || !canEnable}>
              <Smartphone size={16} aria-hidden />이 휴대폰에서 알림 받기
            </button>
          )}
          <button type="button" className={neutral} onClick={test} disabled={pending || off || devices.length === 0}>
            <Send size={16} aria-hidden />시험 알림 보내기
          </button>
        </div>

        <p role="status" aria-live="polite" className="min-h-5 pt-3 text-sm font-semibold">
          {message && <span className={message.tone === "ok" ? "text-success" : "text-live"}>{message.text}</span>}
        </p>
      </section>

      {!off && (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm" aria-labelledby="device-list">
          <h2 id="device-list" className="border-b border-slate-200 px-5 py-3 text-base font-extrabold text-slate-900">
            알림 받는 기기 {devices.length}대
          </h2>
          {devices.length === 0 ? (
            <p className="px-5 py-6 text-sm text-slate-600">아직 없습니다. 휴대폰에서 이 화면을 열고 &apos;이 휴대폰에서 알림 받기&apos;를 눌러 주세요.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {devices.map((d) => {
                const mine = env.kind === "ready" && env.key === d.key;
                return (
                  <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm" data-device>
                    <span className="font-bold text-slate-900">
                      {d.label}
                      {mine && <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">이 기기</span>}
                    </span>
                    <span className="text-slate-600">등록 {formatDateYMD(d.created_at)}</span>
                    <span className="text-slate-600">마지막으로 보냄 {d.last_success_at ? formatDateTimeYMDHM(d.last_success_at) : "아직 없음"}</span>
                    {d.fail_count > 0 && <span className="font-semibold text-live">보내지 못함 {d.fail_count}번</span>}
                    <button
                      type="button"
                      className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-lg px-3 text-sm font-bold text-slate-700 hover:bg-slate-100"
                      onClick={() => remove(d)}
                      disabled={pending}
                    >
                      <Trash2 size={15} aria-hidden />
                      지우기
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            type="button"
            role="switch"
            aria-checked={digest}
            aria-labelledby="digest-label"
            disabled={digestPending || off}
            onClick={toggleDigest}
            className={`relative h-8 w-14 shrink-0 rounded-full transition disabled:opacity-50 ${digest ? "bg-brand-600" : "bg-slate-300"}`}
          >
            <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${digest ? "left-7" : "left-1"}`} />
          </button>
          <span id="digest-label" className="text-sm font-semibold text-slate-800">
            아침 9시쯤, 아직 연락 전인 문의가 있으면 한 번 더 알려 드립니다.
          </span>
        </div>
      </section>

      <p className="text-sm text-slate-600">알림에는 서비스 · 지역 · 평수만 나옵니다. 성함과 연락처는 알림을 눌러 들어가야 보입니다.</p>
    </div>
  );
}
