"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { AlignEditor } from "@/components/admin/AlignEditor";
import { PhotoThumb } from "@/components/admin/PhotoThumb";
import { ImageIcon, Undo2 } from "@/components/icons";
import { FRAMES, anyGap, fillLayer, type Layer } from "@/lib/align";
import { encodePhoto, loadPhoto, renderLayer, type AlignPhoto } from "@/lib/align-render";
import { MEDIA_ALT_MAX, type SlotGroup } from "@/lib/category-media-overrides";
import { resetCategoryMedia, saveCategoryMedia } from "./actions";

export type SlotView = {
  path: string;
  group: SlotGroup;
  label: string;
  crop: "4:3" | "3:4" | null;
  realOnly: boolean;
  status: "uploaded" | "default" | "icon";
  current: { src: string; alt: string; kind: "real" | "ai" } | null;
};

const HERO_MAX_EDGE = 1920;
const STATUS: Record<SlotView["status"], string> = { default: "기본 사진", uploaded: "올린 사진", icon: "그림" };
const GROUPS: { key: SlotGroup; title: string; help?: string }[] = [
  { key: "hero", title: "첫 화면 사진", help: "자르지 않고 긴 변 1920px 로 줄여 올립니다." },
  { key: "principles", title: "원칙 카드 사진", help: "올리지 않은 칸은 기본 사진(AI 연출 이미지)으로 보입니다. 네 칸을 모두 실제 사진으로 바꾸면 안내 문장이 '실제 작업 현장'으로 바뀝니다." },
  { key: "process", title: "작업 과정 사진", help: "세로 3:4 틀에 맞춰 자릅니다. 실제 현장 사진만 올립니다." },
  { key: "scope", title: "청소 범위 사진", help: "가로 4:3 틀에 맞춰 자릅니다. 실제 현장 사진만 올립니다." },
];
const btn = "inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-sm font-bold transition disabled:opacity-50";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base sm:text-sm";

type Editing = { path: string; photo: AlignPhoto; layer: Layer | null };

function SlotEditor({
  slug,
  slot,
  editing,
  onLayer,
  onCancel,
  onSaved,
}: {
  slug: string;
  slot: SlotView;
  editing: Editing;
  onLayer: (l: Layer) => void;
  onCancel: () => void;
  onSaved: (msg: string) => void;
}) {
  const [alt, setAlt] = useState(slot.current?.alt ?? "");
  const [kind, setKind] = useState<"real" | "ai" | null>(null);
  const [realOk, setRealOk] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, start] = useTransition();
  const frame = slot.crop ? FRAMES[slot.crop] : null;
  const photos = useMemo(() => [editing.photo], [editing.photo]);
  const gap = frame && editing.layer ? anyGap([editing.photo.size], frame, [editing.layer]) : false;
  const kindOk = slot.realOnly ? realOk : kind !== null;
  const canSave = alt.trim().length > 0 && alt.trim().length <= MEDIA_ALT_MAX && kindOk && !gap && !busy && !pending;

  async function save() {
    if (!canSave) return;
    setErr(null);
    setBusy(true);
    let file: File;
    try {
      const canvas = frame && editing.layer ? renderLayer(editing.photo, editing.layer, frame) : editing.photo.canvas;
      file = await encodePhoto(canvas, "photo");
    } catch (e) {
      setBusy(false);
      setErr(e instanceof Error ? e.message : "사진을 만들지 못했어요.");
      return;
    }
    setBusy(false);
    const fd = new FormData();
    fd.set("slug", slug);
    fd.set("path", slot.path);
    fd.set("alt", alt);
    fd.set("kind", slot.realOnly ? "real" : (kind ?? ""));
    if (slot.realOnly && realOk) fd.set("realConfirm", "1");
    fd.set("file", file);
    start(async () => {
      const r = await saveCategoryMedia(fd);
      if (!r.ok) return setErr(r.error);
      onSaved("저장했어요. 1분 안에 카테고리 화면에 반영됩니다.");
    });
  }

  return (
    <div className="mt-3 grid gap-3 border-t border-slate-200 pt-3" data-slot-editor>
      {frame && editing.layer ? (
        <AlignEditor photos={photos} names={["사진"]} frame={frame} layers={[editing.layer]} onLayers={(ls) => onLayer(ls[0])} label={`${slot.label} 사진 자르는 틀`} />
      ) : (
        <PhotoThumb photo={editing.photo} label="올릴 사진 미리보기" className="h-48" />
      )}
      {frame && <p className="text-xs text-slate-600">틀 안이 저장됩니다. 끌어서 옮기고, 두 손가락이나 마우스 휠로 크기를 맞춰 주세요.</p>}
      <label>
        <span className="block text-xs font-bold text-slate-700">사진 설명(화면 낭독용, 필수, {MEDIA_ALT_MAX}자 이하)</span>
        <input className={input} value={alt} maxLength={MEDIA_ALT_MAX} onChange={(e) => setAlt(e.target.value)} placeholder="예: 신발장과 현관 바닥을 닦은 모습" />
        <span className="mt-1 block text-right text-xs text-slate-500">
          {alt.trim().length}/{MEDIA_ALT_MAX}
        </span>
      </label>
      {slot.realOnly ? (
        <label className="flex items-start gap-2 text-sm font-bold text-slate-800">
          <input type="checkbox" className="mt-0.5 size-5 accent-brand-600" checked={realOk} onChange={(e) => setRealOk(e.target.checked)} />
          실제 현장 사진입니다
        </label>
      ) : (
        <fieldset className="grid gap-1">
          <legend className="text-xs font-bold text-slate-700">사진 종류</legend>
          <div className="flex flex-wrap gap-4">
            {(
              [
                ["real", "실제 현장 사진"],
                ["ai", "AI 연출 이미지"],
              ] as const
            ).map(([k, t]) => (
              <label key={k} className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <input type="radio" name={`kind-${slot.path}`} className="size-5 accent-brand-600" checked={kind === k} onChange={() => setKind(k)} />
                {t}
              </label>
            ))}
          </div>
          <span className="text-xs text-slate-600">화면의 표시가 이 값을 따릅니다.</span>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!canSave} onClick={save} className={`${btn} min-h-11 bg-brand-600 px-5 text-white hover:bg-brand-700`}>
          {busy ? "사진 만드는 중…" : pending ? "저장 중…" : "저장"}
        </button>
        <button type="button" disabled={busy || pending} onClick={onCancel} className={`${btn} min-h-11 bg-slate-100 text-slate-800`}>
          취소
        </button>
      </div>
      {gap && <p className="text-xs font-bold text-live">틀에 빈 곳이 없어야 저장할 수 있어요.</p>}
      {err && (
        <p role="alert" className="text-sm font-bold text-live">
          {err}
        </p>
      )}
    </div>
  );
}

export function CategoryMediaManager({ slug, slots }: { slug: string; slots: SlotView[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [msg, setMsg] = useState<{ path: string; ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cards = useRef(new Map<string, HTMLLIElement>());

  async function pick(slot: SlotView, file: File | undefined) {
    setMsg(null);
    if (!file) return;
    setLoading(slot.path);
    try {
      const photo = await loadPhoto(file, slot.crop ? undefined : HERO_MAX_EDGE);
      setEditing({ path: slot.path, photo, layer: slot.crop ? fillLayer(photo.size, FRAMES[slot.crop]) : null });
      requestAnimationFrame(() => cards.current.get(slot.path)?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (e) {
      setMsg({ path: slot.path, ok: false, text: e instanceof Error ? e.message : "사진을 준비하지 못했어요." });
    } finally {
      setLoading(null);
    }
  }

  function reset(slot: SlotView) {
    if (!confirm(`'${slot.label}' 칸을 처음 사진으로 되돌릴까요? 올린 사진 파일도 함께 지워집니다.`)) return;
    setMsg(null);
    start(async () => {
      const r = await resetCategoryMedia(slug, slot.path);
      setMsg({ path: slot.path, ok: r.ok, text: r.ok ? "처음 사진으로 되돌렸어요." : r.error });
      if (r.ok) router.refresh();
    });
  }

  return (
    <div className="grid gap-6">
      {GROUPS.map((g) => {
        const list = slots.filter((s) => s.group === g.key);
        if (list.length === 0) return null;
        return (
          <section key={g.key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby={`g-${g.key}`} data-slot-group={g.key}>
            <h2 id={`g-${g.key}`} className="text-base font-extrabold text-slate-900">
              {g.title}
            </h2>
            {g.help && <p className="mt-1 text-sm text-slate-700">{g.help}</p>}
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((s) => {
                const isEditing = editing?.path === s.path;
                const aspect = s.crop === "3:4" ? "aspect-[3/4] max-w-[200px]" : s.crop === "4:3" ? "aspect-[4/3]" : "aspect-[16/10]";
                return (
                  <li
                    key={s.path}
                    ref={(el) => {
                      if (el) cards.current.set(s.path, el);
                      else cards.current.delete(s.path);
                    }}
                    className={`scroll-mt-20 rounded-xl border border-slate-200 p-3 ${isEditing ? "sm:col-span-2 lg:col-span-3" : ""}`}
                    data-slot={s.path}
                    data-slot-status={s.status}
                  >
                    <div className="flex gap-3">
                      <div className={`relative w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100 sm:w-32 ${aspect}`}>
                        {s.current ? (
                          <Image src={s.current.src} alt={s.current.alt} fill sizes="128px" className="object-cover" />
                        ) : (
                          <span className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-500">그림</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-extrabold break-keep text-slate-900">{s.label}</p>
                        <p className="mt-1">
                          <span
                            className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold ${s.status === "uploaded" ? "bg-success-bg text-success" : "bg-slate-100 text-slate-700"}`}
                            data-slot-badge
                          >
                            {STATUS[s.status]}
                          </span>
                          {s.current && <span className="ml-1.5 text-xs text-slate-600">{s.current.kind === "real" ? "실제 현장 사진" : "AI 연출 이미지"}</span>}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <label className={`${btn} cursor-pointer bg-brand-600 text-white focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand-600 hover:bg-brand-700`}>
                            <ImageIcon aria-hidden className="size-4" />
                            {loading === s.path ? "준비 중…" : "사진 바꾸기"}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              aria-label={`${s.label} 사진 바꾸기`}
                              className="sr-only"
                              disabled={pending || loading !== null}
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = "";
                                pick(s, f);
                              }}
                            />
                          </label>
                          {s.status === "uploaded" && (
                            <button type="button" disabled={pending} onClick={() => reset(s)} className={`${btn} bg-slate-100 text-slate-800`}>
                              <Undo2 aria-hidden className="size-4" />
                              처음 사진으로
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    {msg?.path === s.path && (
                      <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm font-bold ${msg.ok ? "text-success" : "text-live"}`}>
                        {msg.text}
                      </p>
                    )}
                    {isEditing && editing && (
                      <SlotEditor
                        slug={slug}
                        key={editing.photo.canvas.width + "x" + editing.photo.canvas.height + s.path}
                        slot={s}
                        editing={editing}
                        onLayer={(l) => setEditing({ ...editing, layer: l })}
                        onCancel={() => setEditing(null)}
                        onSaved={(text) => {
                          setEditing(null);
                          setMsg({ path: s.path, ok: true, text });
                          router.refresh();
                        }}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
