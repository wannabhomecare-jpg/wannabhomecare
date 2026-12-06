"use client";

import Image from "next/image";
import { useState } from "react";
import { useSaving } from "@/components/admin/useSaving";
import { Copy, ExternalLink, Play } from "@/components/icons";
import { InstagramGlyph } from "@/components/icons/BrandLogos";
import type { AdminState } from "@/lib/instagram/service";
import { formatDateTimeYMDHM } from "@/lib/time";
import { disconnectInstagram, refreshInstagram } from "./actions";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${btn} bg-brand-600 text-white hover:bg-brand-700`;
const neutral = `${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;

const LABEL: Record<AdminState["kind"], string> = {
  unconfigured: "설정 전",
  disconnected: "연결 전",
  connected: "연결됨",
  reconnect: "다시 연결 필요",
};

const CONNECT_HREF = "/api/instagram/connect";

/** 연결 전: 안내 두 줄. 다시 연결 필요: 브라우저 안내 한 줄(초대는 이미 수락했다) */
function Guide({ invite }: { invite: boolean }) {
  return (
    <ul className="mt-3 space-y-1.5 rounded-xl bg-brand-50 p-4 text-sm text-slate-800" data-instagram-guide>
      {invite && <li>먼저 인스타그램 웹(instagram.com)에서 초대를 수락해 주세요: 설정 › 웹사이트 권한 › 앱 및 웹사이트 › 테스터 초대.</li>}
      <li>카카오톡 안에서 연 화면이 아니라 사파리 · 크롬에서 눌러 주세요.</li>
    </ul>
  );
}

const ERROR_KIND: Record<string, string> = {
  token: "접근 권한이 끝났습니다",
  permission: "권한이 없습니다",
  rate: "메타 호출이 많습니다. 잠시 뒤 다시 됩니다",
  account: "계정을 찾지 못했습니다",
  network: "메타에 연결하지 못했습니다",
  invalid: "메타 응답이 다릅니다",
  key: "암호화 열쇠가 맞지 않습니다",
};

/** 'token:190/463' → '접근 권한이 끝났습니다(메타 코드 190/463)' */
function errorText(label: string): string {
  const [kind, code] = label.split(":");
  const text = ERROR_KIND[kind] ?? "가져오지 못했습니다";
  return code ? `${text}(메타 코드 ${code})` : text;
}

export function InstagramPanel({ initial }: { initial: AdminState }) {
  const [state, setState] = useState<AdminState>(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, runRefresh] = useSaving();
  const [disconnecting, runDisconnect] = useSaving();
  const busy = refreshing || disconnecting;

  const refresh = () =>
    void runRefresh(async () => {
      const r = await refreshInstagram();
      setState(r.state);
      setMessage({ ok: r.ok, text: r.message });
    });

  const cut = () => {
    if (!window.confirm("인스타그램 연결을 끊을까요?\n옮겨 둔 게시물과 사진을 지우고, 메인 화면의 인스타그램 구역이 숨겨집니다.")) return;
    void runDisconnect(async () => {
      const r = await disconnectInstagram();
      setState(r.state);
      setMessage({ ok: r.ok, text: r.message });
    });
  };

  const linked = state.kind === "connected" || state.kind === "reconnect";

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="instagram-state">
        <p id="instagram-state" data-instagram-state={state.kind} className="flex items-center gap-2 text-lg font-extrabold text-slate-900">
          <InstagramGlyph aria-hidden className={`size-5 ${state.kind === "connected" ? "text-brand-600" : "text-slate-500"}`} />
          {LABEL[state.kind]}
        </p>

        {state.kind === "unconfigured" && (
          <p className="mt-2 text-sm text-slate-700">
            메타 앱 값이 아직 없습니다({state.missing.join(" · ")}). 팀장님이 값을 넣으면 연결할 수 있습니다.
          </p>
        )}

        {state.kind === "disconnected" && (
          <>
            <p className="mt-2 text-sm text-slate-700">아래 단추를 누르고 인스타그램으로 로그인해 허용하면 연결됩니다.</p>
            <Guide invite />
          </>
        )}

        {linked && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-slate-600">계정</dt>
            <dd className="font-bold text-slate-900" data-instagram-username>
              @{state.username}
            </dd>
            <dt className="text-slate-600">마지막으로 가져온 때</dt>
            <dd className="text-slate-900" data-instagram-synced>
              {state.syncedAt ? formatDateTimeYMDHM(state.syncedAt) : "아직 없음"}
            </dd>
            {state.expiresAt && (
              <>
                <dt className="text-slate-600">연결이 끝나는 날</dt>
                <dd className={state.expiringSoon ? "font-bold text-live" : "text-slate-900"}>{formatDateTimeYMDHM(state.expiresAt)}</dd>
              </>
            )}
            {state.lastError && (
              <>
                <dt className="text-slate-600">마지막 오류</dt>
                <dd className="text-slate-900" data-instagram-error={state.lastError}>
                  {errorText(state.lastError)}
                </dd>
              </>
            )}
          </dl>
        )}

        {state.kind === "reconnect" && (
          <>
            <p className="mt-3 text-sm font-bold text-live" data-instagram-reconnect>
              인스타그램 연결이 끊겼습니다. 아래 단추로 다시 연결해 주세요.
            </p>
            <p className="mt-1 text-sm text-slate-700">그동안 홈페이지에는 마지막으로 가져온 게시물이 그대로 보입니다.</p>
            <Guide invite={false} />
          </>
        )}

        {state.kind === "connected" && state.expiringSoon && (
          <p className="mt-3 text-sm font-bold text-live">연결이 곧 끝납니다. 끝나기 전에 다시 연결해 주세요.</p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {(state.kind === "disconnected" || state.kind === "reconnect" || (state.kind === "connected" && state.expiringSoon)) && (
            <a href={CONNECT_HREF} className={primary} data-instagram-connect>
              <InstagramGlyph aria-hidden className="size-4" />
              인스타그램 연결하기
            </a>
          )}
          {linked && (
            <button type="button" className={state.kind === "connected" ? primary : neutral} onClick={refresh} disabled={busy} data-instagram-refresh>
              {refreshing ? "가져오는 중…" : "지금 새로 가져오기"}
            </button>
          )}
          {linked && (
            <button type="button" className={neutral} onClick={cut} disabled={busy} data-instagram-disconnect>
              {disconnecting ? "끊는 중…" : "연결 끊기"}
            </button>
          )}
        </div>

        <p role="status" aria-live="polite" className="min-h-5 pt-3 text-sm font-semibold" data-instagram-message>
          {message && <span className={message.ok ? "text-success" : "text-live"}>{message.text}</span>}
        </p>
      </section>

      {linked && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="instagram-posts">
          <h2 id="instagram-posts" className="text-base font-extrabold text-slate-900">
            메인에 보이는 게시물 <span className="text-sm font-semibold text-slate-500">({state.posts.length}개)</span>
          </h2>
          {state.posts.length < 3 && (
            <p className="mt-2 text-sm text-slate-700">게시물이 3개보다 적으면 메인 화면에 구역이 보이지 않습니다.</p>
          )}
          <ul className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-9" data-instagram-preview>
            {state.posts.map((p) => (
              <li key={p.id}>
                <a
                  href={p.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="relative block aspect-square overflow-hidden rounded-lg bg-slate-100"
                  title={p.alt}
                >
                  <Image src={p.src} alt={p.alt} fill sizes="(min-width: 1024px) 96px, 30vw" className="object-cover" />
                  {p.kind !== "IMAGE" && (
                    <span className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-brand-900/60 text-white" aria-hidden>
                      {p.kind === "VIDEO" ? <Play size={11} fill="currentColor" /> : <Copy size={11} />}
                    </span>
                  )}
                  <span className="sr-only"> (새 창)</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex items-center gap-1 text-xs text-slate-500">
            <ExternalLink size={12} aria-hidden />
            사진을 누르면 인스타그램의 그 게시물이 새 창으로 열립니다.
          </p>
        </section>
      )}
    </div>
  );
}
