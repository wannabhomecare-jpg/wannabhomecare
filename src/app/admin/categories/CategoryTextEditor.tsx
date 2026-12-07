"use client";

import { useMemo, useState, useTransition } from "react";
import type { TextField, TextOverrides } from "@/lib/category-text";
import { saveCategoryText } from "./actions";

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

type Props = { slug: string; name: string; fields: TextField[]; overrides: TextOverrides };

export function CategoryTextEditor({ slug, name, fields, overrides }: Props) {
  const [values, setValues] = useState<TextOverrides>(() =>
    Object.fromEntries(fields.map((f) => [f.path, overrides[f.path] ?? f.value])),
  );
  const [query, setQuery] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const defaults = useMemo(() => new Map(fields.map((f) => [f.path, f.value])), [fields]);
  const changed = fields.filter(
    (f) => (values[f.path] ?? "").trim() && values[f.path].trim() !== f.value,
  ).length;

  const sections = useMemo(() => {
    const q = query.trim();
    const list = q
      ? fields.filter(
          (f) => f.value.includes(q) || (values[f.path] ?? "").includes(q) || f.label.includes(q),
        )
      : fields;
    const out: { section: string; fields: TextField[] }[] = [];
    for (const f of list) {
      const last = out[out.length - 1];
      if (last?.section === f.section) last.fields.push(f);
      else out.push({ section: f.section, fields: [f] });
    }
    return out;
    // values 는 검색어가 있을 때만 쓰며, 입력 중에 칸이 사라지지 않도록 일부러 빼 둔다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields, query]);

  const save = () =>
    start(async () => {
      setMsg(null);
      const body = Object.fromEntries(
        Object.entries(values).filter(([p, v]) => v.trim() && v.trim() !== defaults.get(p)),
      );
      const r = await saveCategoryText(slug, body);
      setMsg(r.ok ? `저장했습니다. 고친 칸 ${r.changed}개` : r.error);
    });

  return (
    <div className="space-y-6">
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-4 shadow-sm backdrop-blur">
        <label className="min-w-48 flex-1">
          <span className="sr-only">문구 찾기</span>
          <input
            className={input}
            type="search"
            placeholder="찾을 글자"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <span className="text-sm text-slate-600">고친 칸 {changed}개</span>
        <a
          href={`/${slug}`}
          target="_blank"
          rel="noreferrer"
          className="text-brand-700 text-sm font-bold underline max-md:inline-flex max-md:min-h-11 max-md:items-center"
        >
          {name} 화면 보기
        </a>
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="bg-brand-600 hover:bg-brand-700 rounded-lg px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"
        >
          {pending ? "저장 중…" : "저장"}
        </button>
        {msg && (
          <span role="status" className="w-full text-sm font-semibold text-slate-700">
            {msg}
          </span>
        )}
      </div>

      {sections.length === 0 && <p className="text-sm text-slate-600">찾는 글자가 없습니다.</p>}

      {sections.map((s) => (
        <section
          key={s.section}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-lg font-extrabold text-slate-900">{s.section}</h2>
          <div className="mt-4 grid gap-4">
            {s.fields.map((f) => {
              const v = values[f.path] ?? "";
              const isChanged = v.trim() !== "" && v.trim() !== f.value;
              const rows = Math.min(
                8,
                Math.max(1, Math.ceil(v.length / 60) + (v.match(/\n/g)?.length ?? 0)),
              );
              return (
                <div key={f.path}>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <label htmlFor={`f-${f.path}`} className="text-xs font-bold text-slate-700">
                      {f.label}
                    </label>
                    {f.draft && (
                      <span
                        title="대표님 확인 전 초안 문구입니다"
                        className="border-brand-500 text-brand-700 rounded-full border border-dashed px-1.5 py-0.5 text-[11px] font-bold"
                      >
                        초안
                      </span>
                    )}
                    {isChanged && (
                      <>
                        <span className="bg-brand-50 text-brand-700 rounded px-1.5 py-0.5 text-[11px] font-bold">
                          고침
                        </span>
                        <button
                          type="button"
                          onClick={() => setValues((all) => ({ ...all, [f.path]: f.value }))}
                          className="text-[11px] font-bold text-slate-600 underline"
                        >
                          처음 문구로
                        </button>
                      </>
                    )}
                  </div>
                  <textarea
                    id={`f-${f.path}`}
                    className={input}
                    rows={rows}
                    maxLength={3000}
                    value={v}
                    placeholder={f.value}
                    onChange={(e) => setValues((all) => ({ ...all, [f.path]: e.target.value }))}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
