"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { useSaving } from "@/components/admin/useSaving";
import { ArrowDown, ArrowUp, ExternalLink, ImagePlus, Trash2 } from "@/components/icons";
import { toWebp } from "@/lib/image-webp";
import { MANUAL_GUIDE, MAX_MANUAL, normalizePostUrl, ALT_MAX } from "@/lib/instagram/manual";
import type { ManualAdmin } from "@/lib/instagram/manual-service";
import { addManualPost, deleteManual, moveManual, type ManualResult } from "./manual-actions";

const btn =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${btn} bg-brand-600 text-white hover:bg-brand-700`;
const small =
  "inline-flex size-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";
const input = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900";

/**
 * 게시물 직접 올리기(Phase 4g) — 메타 연결이 늦어질 때 쓰는 길.
 * @wannab.homecare 게시물 사진과 그 게시물 주소를 넣는다(최대 9개). 사진은 가운데를 1:1 로 잘라 저장한다.
 * 연결돼 있고 자동 게시물이 3개 이상이면 메인에는 자동 게시물이 보인다(이 목록은 그대로 남는다).
 */
export function ManualPosts({ initial }: { initial: ManualAdmin }) {
  const [state, setState] = useState<ManualAdmin>(initial);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, runSave] = useSaving();
  const formRef = useRef<HTMLFormElement>(null);
  const full = state.posts.length >= MAX_MANUAL;

  const apply = (r: ManualResult) => {
    setState(r.state);
    setMessage(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error });
    return r.ok;
  };

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0];
    setPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return f ? URL.createObjectURL(f) : null;
    });
  };

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get("image");
    const url = normalizePostUrl(fd.get("url"));
    if (!(file instanceof File) || file.size === 0) return setMessage({ ok: false, text: "사진을 골라 주세요." });
    if (!url.ok) return setMessage({ ok: false, text: url.error });
    void runSave(async () => {
      let prepared: File;
      try {
        prepared = (await toWebp(file, { name: "instagram.webp" })).file;
      } catch (err) {
        setMessage({ ok: false, text: err instanceof Error ? err.message : "사진을 준비하지 못했어요." });
        return;
      }
      const send = new FormData();
      send.set("image", prepared);
      send.set("url", url.href);
      send.set("alt", String(fd.get("alt") ?? ""));
      if (apply(await addManualPost(send))) {
        formRef.current?.reset();
        setPreview((old) => {
          if (old) URL.revokeObjectURL(old);
          return null;
        });
      }
    });
  };

  const move = (id: string, dir: -1 | 1) => void runSave(async () => void apply(await moveManual(id, dir)));
  const remove = (id: string, index: number) => {
    if (!window.confirm(`${index + 1}번 게시물을 지울까요?\n사진도 함께 지웁니다.`)) return;
    void runSave(async () => void apply(await deleteManual(id)));
  };

  const n = state.posts.length;
  const status = state.autoActive
    ? "지금 메인에는 자동으로 가져온 게시물이 보입니다. 연결이 끊기거나 자동 게시물이 3개보다 적을 때 아래 게시물이 보입니다."
    : n >= 3
      ? `지금 메인에 아래 게시물 ${n >= 9 ? 9 : n >= 6 ? 6 : 3}개가 보입니다.`
      : "3개 이상 넣으면 메인에 보입니다.";

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" aria-labelledby="instagram-manual" data-manual>
      <h2 id="instagram-manual" className="text-base font-extrabold text-slate-900">
        게시물 직접 올리기{" "}
        <span className="text-sm font-semibold text-slate-500" data-manual-count={n}>
          ({n} / {MAX_MANUAL})
        </span>
      </h2>
      <p className="mt-2 rounded-xl bg-brand-50 p-3 text-sm font-semibold text-slate-900" data-manual-guide>
        {MANUAL_GUIDE}
      </p>
      <p className="mt-2 text-sm text-slate-700" data-manual-status={state.autoActive ? "auto" : n >= 3 ? "manual" : "few"}>
        {status}
      </p>

      <form ref={formRef} onSubmit={submit} noValidate className="mt-4 grid gap-3 sm:grid-cols-[7rem_1fr]" data-manual-form>
        <label className="relative flex aspect-square w-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-400 bg-slate-50 text-slate-600">
          {preview ? (
            // 고른 사진을 메인과 같이 가운데 1:1 로 미리 본다(브라우저 안의 임시 주소)
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="고른 사진 미리보기" className="absolute inset-0 size-full object-cover" />
          ) : (
            <span className="flex flex-col items-center gap-1 text-xs font-semibold">
              <ImagePlus size={22} aria-hidden />
              사진 고르기
            </span>
          )}
          <input
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp"
            onChange={onFile}
            disabled={saving || full}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="게시물 사진"
            data-manual-file
          />
        </label>
        <div className="min-w-0">
          <label className="block text-sm font-bold text-slate-800">
            게시물 주소
            <input
              type="url"
              name="url"
              inputMode="url"
              placeholder="https://www.instagram.com/p/…"
              autoComplete="off"
              disabled={saving || full}
              className={input}
              data-manual-url
            />
          </label>
          <label className="mt-3 block text-sm font-bold text-slate-800">
            대체 텍스트 <span className="font-normal text-slate-500">(사진을 못 보는 분께 읽어 주는 설명, 비워도 됩니다)</span>
            <input type="text" name="alt" maxLength={ALT_MAX} placeholder="예: 욕실 줄눈 작업 사진" disabled={saving || full} className={input} data-manual-alt />
          </label>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button type="submit" className={primary} disabled={saving || full} data-manual-add>
              {saving ? "저장하는 중…" : "넣기"}
            </button>
            {full && <span className="text-sm text-slate-700">9개가 다 찼습니다. 하나를 지운 뒤 넣어 주세요.</span>}
          </div>
        </div>
      </form>

      <p role="status" aria-live="polite" className="min-h-5 pt-3 text-sm font-semibold" data-manual-message>
        {message && <span className={message.ok ? "text-success" : "text-live"}>{message.text}</span>}
      </p>

      {n > 0 && (
        <ol className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-manual-list>
          {state.posts.map((p, i) => (
            <li key={p.id} className="rounded-xl border border-slate-200 p-2" data-manual-item={p.id}>
              <a href={p.href} target="_blank" rel="noopener noreferrer" className="relative block aspect-square overflow-hidden rounded-lg bg-slate-100" title={p.href}>
                <Image src={p.src} alt={p.alt} fill sizes="(min-width: 1024px) 160px, 45vw" className="object-cover" />
                <span className="absolute top-1 left-1 rounded-md bg-brand-900/70 px-1.5 text-xs font-bold text-white">{i + 1}</span>
                <span className="sr-only"> (새 창)</span>
              </a>
              <p className="mt-1.5 truncate text-xs text-slate-600" data-manual-href>
                {p.href.replace("https://www.instagram.com", "")}
              </p>
              <p className={`truncate text-xs ${p.altSet ? "text-slate-800" : "text-slate-500"}`}>{p.alt}</p>
              <div className="mt-2 flex items-center gap-1.5">
                <button type="button" className={small} onClick={() => move(p.id, -1)} disabled={saving || i === 0} aria-label={`${i + 1}번 앞으로`} data-manual-up>
                  <ArrowUp size={16} aria-hidden />
                </button>
                <button type="button" className={small} onClick={() => move(p.id, 1)} disabled={saving || i === n - 1} aria-label={`${i + 1}번 뒤로`} data-manual-down>
                  <ArrowDown size={16} aria-hidden />
                </button>
                <button type="button" className={`${small} ml-auto text-live`} onClick={() => remove(p.id, i)} disabled={saving} aria-label={`${i + 1}번 지우기`} data-manual-delete>
                  <Trash2 size={16} aria-hidden />
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 flex items-center gap-1 text-xs text-slate-500">
        <ExternalLink size={12} aria-hidden />
        메인에서 칸을 누르면 그 게시물이 인스타그램에서 새 창으로 열립니다. 사진은 가운데를 정사각형으로 잘라 보입니다.
      </p>
    </section>
  );
}
