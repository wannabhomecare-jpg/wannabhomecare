"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, ExternalLink, ImagePlus, Trash2 } from "@/components/icons";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { RegionStepPicker } from "@/components/landing/RegionStepPicker";
import { loadBitmap } from "@/lib/image-resize";
import { ADMIN_MAX_EDGE, toWebp } from "@/lib/image-webp";
import {
  CASE_BODY_HINT,
  CASE_BODY_MAX,
  CASE_BUILDINGS,
  CASE_CONSENTS,
  CASE_LABEL_MAX,
  CASE_PHOTOS_MAX,
  CASE_TITLE_MAX,
  PHOTO_KINDS,
  PHOTO_KIND_LABEL,
  caseTitle,
  casePath,
  checkCaseInput,
  kstMonth,
  publishProblems,
  type CaseErrors,
  type CaseInput,
} from "@/lib/cases";
import type { CasePhotoKind } from "@/types/database";
import { createCase, deleteCase, saveCase, uploadCasePhoto } from "./actions";

export type EditorPhoto = { path: string; width: number; height: number; kind: CasePhotoKind | null; url: string };
export type EditorCase = {
  id: string;
  no: number;
  published: boolean;
  service: string;
  sido: string;
  sigungu: string;
  areaLabel: string;
  building: string;
  workMonth: string;
  title: string;
  body: string;
  photos: EditorPhoto[];
};

type Item = { key: string; kind: CasePhotoKind | null; url: string; width: number; height: number; path?: string; file?: File };

const btn =
  "inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl px-5 py-2 text-[15px] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const card = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5";
const h2 = "text-base font-extrabold text-slate-900";
const lbl = "text-[13px] font-semibold text-slate-700";
const field = "mt-1 block min-h-12 w-full rounded-xl border bg-white px-3 text-base text-slate-900";
const count = (s: string) => Array.from(s).length;

/** 브라우저에서 긴 변 1600px 로 줄인다(WebP, 못 만들면 JPEG — 서버가 WebP 로 바꾼다). 다시 그리므로 사진 정보가 빠진다 */
async function preparePhoto(file: File): Promise<{ file: File; width: number; height: number }> {
  try {
    return await toWebp(file, { name: "case.webp" });
  } catch (e) {
    // WebP 로 저장하지 못하는 브라우저만 JPEG 로(서버가 WebP 로 바꾼다). 열 수 없는 사진 등 다른 오류는 그대로 알린다
    if (!(e instanceof Error) || !e.message.includes("WebP 저장")) throw e;
  }
  const src = await loadBitmap(file);
  const w0 = "naturalWidth" in src ? src.naturalWidth : src.width;
  const h0 = "naturalHeight" in src ? src.naturalHeight : src.height;
  const scale = Math.min(1, ADMIN_MAX_EDGE / Math.max(w0, h0));
  const width = Math.max(1, Math.round(w0 * scale));
  const height = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(src, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new Error("사진을 준비하지 못했어요.");
  return { file: new File([blob], "case.jpg", { type: "image/jpeg" }), width, height };
}

export function CaseEditor({
  initial,
  services,
  savedNotice,
}: {
  initial: EditorCase | null;
  services: { key: string; name: string }[];
  savedNotice?: "draft" | "published" | null;
}) {
  const router = useRouter();
  const uid = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [id, setId] = useState(initial?.id ?? null);
  const [published, setPublished] = useState(initial?.published ?? false);
  const [items, setItems] = useState<Item[]>(
    () => initial?.photos.map((p) => ({ key: p.path, kind: p.kind, url: p.url, width: p.width, height: p.height, path: p.path })) ?? [],
  );
  const [service, setService] = useState(initial?.service ?? "");
  const [sido, setSido] = useState(initial?.sido ?? "");
  const [sigungu, setSigungu] = useState(initial?.sigungu ?? "");
  const [area, setArea] = useState(initial?.areaLabel ?? "");
  const [building, setBuilding] = useState(initial?.building ?? "");
  const [thisMonth] = useState(() => kstMonth());
  const [month, setMonth] = useState(() => (initial ? initial.workMonth : kstMonth()));
  const [titleTouched, setTitleTouched] = useState(Boolean(initial));
  const [titleValue, setTitleValue] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  // 공개 전 확인: 저장할 때마다, 사진을 더할 때마다 다시 체크한다(지금 보이는 사진을 확인한 것이어야 한다)
  const noConsents = () => CASE_CONSENTS.map(() => false);
  const [consents, setConsents] = useState<boolean[]>(noConsents);
  const [errors, setErrors] = useState<CaseErrors>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(
    savedNotice === "published" ? { tone: "ok", text: "공개했습니다." } : savedNotice === "draft" ? { tone: "ok", text: "임시 저장했습니다." } : null,
  );

  const serviceName = services.find((s) => s.key === service)?.name ?? "";
  const autoTitle = caseTitle({ sigungu, areaLabel: area, serviceName });
  const title = titleTouched ? titleValue : autoTitle;

  // 새로 고른 사진의 미리보기 주소는 화면을 떠날 때 돌려준다
  const objectUrls = useRef(new Set<string>());
  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function addFiles(list: FileList | null) {
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    if (!files.length) return;
    const room = CASE_PHOTOS_MAX - items.length;
    if (room <= 0) return setMessage({ tone: "error", text: `사진은 ${CASE_PHOTOS_MAX}장까지 올릴 수 있습니다.` });
    const take = files.slice(0, room);
    setConsents(noConsents());
    setMessage(take.length < files.length ? { tone: "error", text: `사진은 ${CASE_PHOTOS_MAX}장까지라 ${take.length}장만 넣었습니다.` } : null);
    for (const [i, f] of take.entries()) {
      setBusy(`사진 준비 중 (${i + 1}/${take.length})`);
      try {
        const p = await preparePhoto(f);
        const url = URL.createObjectURL(p.file);
        objectUrls.current.add(url);
        setItems((xs) => [...xs, { key: url, kind: null, url, width: p.width, height: p.height, file: p.file }]);
      } catch (e) {
        setMessage({ tone: "error", text: e instanceof Error ? e.message : "사진을 준비하지 못했어요." });
      }
    }
    setBusy(null);
  }

  const move = (i: number, d: -1 | 1) =>
    setItems((xs) => {
      const j = i + d;
      if (j < 0 || j >= xs.length) return xs;
      const next = [...xs];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  const removeAt = (i: number) => setItems((xs) => xs.filter((_, k) => k !== i));
  const setKind = (i: number, kind: CasePhotoKind | null) => setItems((xs) => xs.map((x, k) => (k === i ? { ...x, kind } : x)));

  async function save(publish: boolean) {
    setMessage(null);
    const input: CaseInput = { service, sido, sigungu, areaLabel: area, building, workMonth: month, title, body };
    const v = checkCaseInput(input);
    if (!v.ok) {
      setErrors(v.errors);
      setMessage({ tone: "error", text: "고칠 칸이 있습니다. 칸 아래 안내를 봐 주세요." });
      return;
    }
    setErrors({});
    if (publish) {
      const problems = publishProblems(items, consents);
      if (problems.length) return setMessage({ tone: "error", text: problems.join(" ") });
    }
    let caseId = id;
    let isNew = false;
    try {
      if (!caseId) {
        setBusy("저장하는 중");
        const r = await createCase(input);
        if (!r.ok) {
          if (r.errors) setErrors(r.errors);
          throw new Error(r.error);
        }
        caseId = r.id;
        isNew = true;
        setId(r.id);
      }
      // 아직 올리지 않은 사진을 한 장씩 올린다(한 번에 보내는 크기를 작게)
      const next = [...items];
      const todo = next.filter((x) => !x.path).length;
      let done = 0;
      for (const [k, it] of next.entries()) {
        if (it.path || !it.file) continue;
        setBusy(`사진 올리는 중 (${++done}/${todo})`);
        const fd = new FormData();
        fd.set("id", caseId);
        fd.set("file", it.file);
        const r = await uploadCasePhoto(fd);
        if (!r.ok) throw new Error(r.error);
        next[k] = { ...it, path: r.photo.path, width: r.photo.width, height: r.photo.height, file: undefined };
        setItems([...next]);
      }
      setBusy("저장하는 중");
      const r = await saveCase({
        id: caseId,
        input,
        photos: next.map((x) => ({ path: x.path, width: x.width, height: x.height, kind: x.kind })),
        publish,
        consents,
      });
      if (!r.ok) {
        if (r.errors) setErrors(r.errors);
        throw new Error(r.error);
      }
      setPublished(r.published);
      setConsents(noConsents());
      setTitleValue(title);
      setTitleTouched(true);
      if (isNew) {
        router.replace(`/admin/cases/${caseId}?saved=${r.published ? "published" : "draft"}`);
        return;
      }
      setMessage({ tone: "ok", text: r.published ? (published ? "저장했습니다. 공개 화면에 바로 반영됩니다." : "공개했습니다.") : published ? "비공개로 돌렸습니다." : "임시 저장했습니다." });
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "저장하지 못했습니다. 잠시 후 다시 해 주세요." });
    } finally {
      setBusy(null);
    }
  }

  const err = (k: keyof CaseErrors) =>
    errors[k] ? (
      <p id={`${uid}-${k}-err`} className="mt-1 text-[13px] font-semibold text-live">
        {errors[k]}
      </p>
    ) : null;
  const describedBy = (k: keyof CaseErrors) => (errors[k] ? `${uid}-${k}-err` : undefined);
  const disabled = busy !== null;

  return (
    <div className="mt-5 grid gap-4" data-case-editor data-case-id={id ?? ""} data-case-published={published ? "1" : "0"}>
      <p className="rounded-xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800" data-case-state>
        {published ? "공개 중입니다. 공개 화면에 보입니다." : id ? "임시 저장 상태입니다. 공개 화면에는 보이지 않습니다." : "새 작업 사례입니다. 실제 작업 사진만 올려 주세요."}
        {published && initial && (
          <a href={casePath(initial.no)} target="_blank" rel="noopener noreferrer" className="ml-2 inline-flex items-center gap-1 text-brand-700 underline">
            공개 화면에서 보기 <ExternalLink aria-hidden size={14} />
          </a>
        )}
      </p>

      <section className={card} aria-labelledby={`${uid}-photos`}>
        <h2 id={`${uid}-photos`} className={h2}>
          1. 사진 ({items.length}/{CASE_PHOTOS_MAX})
        </h2>
        <p className="mt-1 text-[13px] text-slate-600">휴대폰에 있는 실제 작업 사진을 고릅니다. 첫 사진이 대표 사진입니다.</p>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="sr-only"
          id={`${uid}-file`}
          onChange={(e) => addFiles(e.target.files)}
          disabled={disabled || items.length >= CASE_PHOTOS_MAX}
          data-case-photo-input
        />
        <label
          htmlFor={`${uid}-file`}
          className={`${btn} mt-3 w-full cursor-pointer border-2 border-dashed border-brand-300 bg-brand-50 text-brand-900 hover:bg-brand-100 ${
            disabled || items.length >= CASE_PHOTOS_MAX ? "pointer-events-none opacity-50" : ""
          }`}
        >
          <ImagePlus aria-hidden size={20} /> 사진 고르기
        </label>
        {items.length > 0 && (
          <ol className="mt-4 grid gap-3" data-case-photos>
            {items.map((it, i) => (
              <li key={it.key} className="flex gap-3 rounded-xl border border-slate-200 p-2" data-case-photo={i}>
                <div className="relative aspect-[4/3] w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                  <Image src={it.url} alt={`사진 ${i + 1}`} fill sizes="112px" className="object-cover" unoptimized={!it.path} />
                  {i === 0 && <span className="absolute top-1 left-1 rounded bg-brand-900 px-1.5 py-0.5 text-[11px] font-bold text-white">대표</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <div role="radiogroup" aria-label={`사진 ${i + 1} 종류`} className="flex flex-wrap gap-1.5">
                    {[...PHOTO_KINDS, null].map((k) => {
                      const on = it.kind === k;
                      return (
                        <button
                          key={k ?? "none"}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          disabled={disabled}
                          onClick={() => setKind(i, k)}
                          className={`min-h-11 rounded-lg px-3 text-[14px] font-bold ${on ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-800"}`}
                          data-kind={k ?? "none"}
                        >
                          {k ? PHOTO_KIND_LABEL[k] : "없음"}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex gap-1.5">
                    <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg bg-slate-100 text-slate-800 disabled:opacity-40" onClick={() => move(i, -1)} disabled={disabled || i === 0} aria-label={`사진 ${i + 1} 앞으로`}>
                      <ArrowUp aria-hidden size={18} />
                    </button>
                    <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg bg-slate-100 text-slate-800 disabled:opacity-40" onClick={() => move(i, 1)} disabled={disabled || i === items.length - 1} aria-label={`사진 ${i + 1} 뒤로`}>
                      <ArrowDown aria-hidden size={18} />
                    </button>
                    <button type="button" className="inline-flex size-11 items-center justify-center rounded-lg bg-slate-100 text-live disabled:opacity-40" disabled={disabled} onClick={() => removeAt(i)} aria-label={`사진 ${i + 1} 빼기`}>
                      <Trash2 aria-hidden size={18} />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={card} aria-labelledby={`${uid}-info`}>
        <h2 id={`${uid}-info`} className={h2}>
          2. 서비스 · 지역
        </h2>
        <div className="mt-3 grid gap-4">
          <div>
            <label htmlFor={`${uid}-service`} className={lbl}>
              서비스
            </label>
            <select
              id={`${uid}-service`}
              value={service}
              onChange={(e) => setService(e.target.value)}
              className={`${field} ${errors.service ? "border-live" : "border-slate-300"}`}
              aria-invalid={errors.service ? true : undefined}
              aria-describedby={describedBy("service")}
              data-case-service
            >
              <option value="">골라 주세요</option>
              {services.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.name}
                </option>
              ))}
            </select>
            {err("service")}
          </div>
          <div>
            <p className={lbl} id={`${uid}-region`}>
              지역
            </p>
            <div className="mt-1 max-md:[&_button]:min-h-11" role="group" aria-labelledby={`${uid}-region`} data-case-region>
              <RegionStepPicker
                sido={sido}
                sigungu={sigungu}
                onChange={(v) => {
                  setSido(v.sido ?? "");
                  setSigungu(v.sigungu ?? "");
                }}
                invalid={Boolean(errors.sigungu)}
                errorId={describedBy("sigungu")}
              />
            </div>
            {err("sigungu")}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor={`${uid}-area`} className={lbl}>
                평수(선택)
              </label>
              <input
                id={`${uid}-area`}
                value={area}
                onChange={(e) => setArea(e.target.value)}
                maxLength={CASE_LABEL_MAX}
                placeholder="예: 32평"
                className={`${field} ${errors.areaLabel ? "border-live" : "border-slate-300"}`}
                aria-describedby={describedBy("areaLabel")}
                data-case-area
              />
              {err("areaLabel")}
            </div>
            <div>
              <label htmlFor={`${uid}-building`} className={lbl}>
                건물 형태(선택)
              </label>
              <select id={`${uid}-building`} value={building} onChange={(e) => setBuilding(e.target.value)} className={`${field} border-slate-300`} data-case-building>
                <option value="">고르지 않음</option>
                {CASE_BUILDINGS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                {building && !(CASE_BUILDINGS as readonly string[]).includes(building) && <option value={building}>{building}</option>}
              </select>
            </div>
            <div>
              <label htmlFor={`${uid}-month`} className={lbl}>
                작업한 달(선택)
              </label>
              <input
                id={`${uid}-month`}
                type="month"
                value={month}
                max={thisMonth}
                onChange={(e) => setMonth(e.target.value)}
                className={`${field} ${errors.workMonth ? "border-live" : "border-slate-300"}`}
                aria-describedby={describedBy("workMonth")}
                data-case-month
              />
              {err("workMonth")}
            </div>
          </div>
        </div>
      </section>

      <section className={card} aria-labelledby={`${uid}-text`}>
        <h2 id={`${uid}-text`} className={h2}>
          3. 제목 · 설명
        </h2>
        <div className="mt-3">
          <div className="flex items-end justify-between gap-2">
            <label htmlFor={`${uid}-title`} className={lbl}>
              제목 <span className="font-normal">({count(title)}/{CASE_TITLE_MAX}자)</span>
            </label>
            {titleTouched && autoTitle && title !== autoTitle && (
              <button type="button" className="min-h-11 rounded-lg px-2 text-[13px] font-semibold text-brand-700 underline" onClick={() => setTitleTouched(false)}>
                지역 · 서비스로 다시 채우기
              </button>
            )}
          </div>
          <input
            id={`${uid}-title`}
            value={title}
            onChange={(e) => {
              setTitleTouched(true);
              setTitleValue(e.target.value);
            }}
            maxLength={CASE_TITLE_MAX}
            placeholder="지역과 서비스를 고르면 채워집니다"
            className={`${field} ${errors.title ? "border-live" : "border-slate-300"}`}
            aria-describedby={describedBy("title")}
            data-case-title
          />
          {err("title")}
        </div>
        <div className="mt-4">
          <label htmlFor={`${uid}-body`} className={lbl}>
            설명(선택) <span className="font-normal">({count(body)}/{CASE_BODY_MAX}자)</span>
          </label>
          <textarea
            id={`${uid}-body`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={CASE_BODY_MAX}
            rows={4}
            placeholder={CASE_BODY_HINT}
            className={`${field} py-2 leading-relaxed ${errors.body ? "border-live" : "border-slate-300"}`}
            aria-describedby={describedBy("body")}
            data-case-body
          />
          {err("body")}
        </div>
      </section>

      <section className={card} aria-labelledby={`${uid}-publish`}>
        <h2 id={`${uid}-publish`} className={h2}>
          4. 공개 전 확인
        </h2>
        <div className="mt-3 grid gap-2">
          {CASE_CONSENTS.map((text, i) => (
            <label key={text} className="flex min-h-11 cursor-pointer items-start gap-3 text-[15px] leading-6 text-slate-800">
              <input
                type="checkbox"
                checked={consents[i]}
                onChange={(e) => setConsents((cs) => cs.map((c, k) => (k === i ? e.target.checked : c)))}
                className="mt-1 size-5 shrink-0 accent-brand-600"
                data-case-consent={i}
              />
              {text}
            </label>
          ))}
        </div>
        <div className="mt-4 grid gap-2 sm:flex sm:flex-wrap">
          <button type="button" className={`${btn} bg-brand-600 text-white hover:bg-brand-700`} disabled={disabled} onClick={() => save(true)} data-case-publish>
            {published ? "저장" : "공개하기"}
          </button>
          <button
            type="button"
            className={`${btn} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`}
            disabled={disabled}
            onClick={() => save(false)}
            data-case-draft
          >
            {published ? "비공개로 돌리기" : "임시 저장"}
          </button>
        </div>
        <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm font-semibold" data-case-status>
          {busy ? (
            <span className="text-slate-700">{busy}…</span>
          ) : (
            message && (
              <span className={`inline-flex items-start gap-1.5 ${message.tone === "ok" ? "text-success" : "text-live"}`}>
                {message.tone === "error" && <AlertCircle aria-hidden size={16} className="mt-0.5 shrink-0" />}
                {message.text}
              </span>
            )
          )}
        </p>
      </section>

      {id && (
        <section className={card} aria-labelledby={`${uid}-delete`}>
          <h2 id={`${uid}-delete`} className={h2}>
            지우기
          </h2>
          <p className="mt-1 text-[13px] text-slate-600">글과 사진을 모두 지웁니다. 되돌릴 수 없습니다.</p>
          <div className="mt-3" data-case-delete>
            <ConfirmButton
              label="이 작업 사례 지우기"
              confirmMessage="이 작업 사례와 사진을 모두 지울까요? 되돌릴 수 없습니다."
              onAction={() => deleteCase(id)}
              redirectTo="/admin/cases?deleted=1"
            />
          </div>
        </section>
      )}
    </div>
  );
}
