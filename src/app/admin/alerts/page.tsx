import type { Metadata } from "next";
import { assertAdmin } from "@/lib/auth";
import { alertsMode, readPushConfig } from "@/lib/push/config";
import { getAlertSettings } from "@/lib/push/notify";
import { deviceStore, toDeviceView } from "@/lib/push/store";
import { AlertsPanel } from "./AlertsPanel";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "알림 설정" };

export default async function AdminAlertsPage() {
  await assertAdmin();
  const cfg = readPushConfig();
  const mode = alertsMode(cfg);
  // 설정 전(프리뷰 · 로컬)에는 기기 목록을 읽지 않는다
  const devices = mode === "off" ? [] : (await (await deviceStore()).list()).map(toDeviceView);
  const settings = await getAlertSettings();

  return (
    <>
      <header>
        <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">알림 설정</h1>
        <p className="mt-1 text-sm text-slate-600">견적 문의가 들어오면 이 휴대폰으로 바로 알려 드립니다.</p>
      </header>
      <AlertsPanel
        mode={mode}
        publicKey={mode === "off" ? null : cfg.publicKey}
        initialDevices={devices}
        initialMorningDigest={settings.morningDigest}
      />
    </>
  );
}
