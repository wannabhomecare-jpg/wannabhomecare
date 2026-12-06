import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { CATEGORIES, getCategory, listDrafts } from "../src/content/categories";
import { SERVICE_KEYS } from "../src/lib/services";
import { COATING_SWATCHES } from "../src/lib/theme-tokens";

const RAW = "materials/raw/phase2/content";

test("카테고리 6개, getCategory", () => {
  assert.deepEqual(Object.keys(CATEGORIES), [...SERVICE_KEYS]);
  assert.equal(getCategory("clean")?.name, "청소");
  assert.equal(getCategory("abc"), null);
});

const STEAM_VIDEO = { src: "/real/clean/video-steam.mp4", poster: "/real/clean/video-steam.jpg", label: "창틀 스팀 청소" };

/**
 * Phase 2g(2026-12-04 대표님 요청)로 바꾼 것 — 묶음 JSON 에 같은 변경을 적용한 뒤 비교한다.
 * 문구(글자)는 바꾸지 않았다. 사진 · 아이콘 · 사진 설명 · 안내 한 줄만 바뀌었다.
 */
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function applyPhase2g(slug: string, raw: Json) {
  const toIcon = (item: Json, icon: string) => {
    delete item.image;
    item.icon = icon;
  };
  if (slug === "clean") {
    // 1-1 원칙 카드 아이콘 통일
    toIcon(raw.principles.items[0], "Wrench");
    toIcon(raw.principles.items[2], "Layers");
    // 1-3 청소 범위 '현관' 사진
    raw.scope.rooms[5].image = { src: "/real/clean/scope-entry-v2.webp", alt: "청소를 마친 현관 신발장 안쪽과 바닥 타일", focus: "center", kind: "real" };
    // 2-3 전·후 안내(실제 사진 짝)
    raw.beforeAfter.note = "실제 입주청소 현장 사진입니다. 같은 자리에서 찍은 전·후 사진을 비교하기 쉽게 각도와 크기만 맞췄습니다.";
  }
  // 2-2 연출 사진만 있을 때의 제목
  const whenStaged: Record<string, string> = {
    grout: "줄눈 시공 전과 후, 한눈에 비교해 보세요",
    coating: "탄성코트 시공 전과 후, 한눈에 비교해 보세요",
    newhome: "보이지 않는 유해물질, 시공 전과 후",
  };
  if (whenStaged[slug]) raw.beforeAfter.titleWhenStaged = whenStaged[slug];
  if (slug === "aircon") {
    toIcon(raw.principles.items[1], "Wrench");
    toIcon(raw.principles.items[2], "Leaf");
    toIcon(raw.principles.items[3], "ClipboardCheck");
    // 1-2 '실제 작업 과정' 한 집 5장
    const alts = [
      "바닥에 보양 매트를 깔고 사다리와 분리한 부품을 올려 둔 모습",
      "천장형 에어컨을 열어 부품을 분리하고 매트 위에 내려놓은 모습",
      "보양 매트 위에 세워 둔 분해 부품과 세척용 압축 분무기",
      "세척을 마친 에어컨 내부의 냉각핀과 송풍팬",
      "다시 조립한 천장형 에어컨과 정리된 방",
    ];
    raw.process.gallery.note = "한 집에서 작업 순서대로 찍은 실제 사진입니다.";
    raw.process.gallery.items = raw.process.gallery.items.map((g: Json, i: number) => ({
      label: g.label,
      image: { src: `/real/aircon/process-${i + 1}.webp`, alt: alts[i], focus: "center", kind: "real" },
    }));
  }
  // 5-5 원칙 카드: AI 연출 사진 네 장(아이콘 · 문구는 그대로). 사진 경로 · 종류 · 설명 끝맺음은 '원칙 카드' 시험이 본다
  // Phase 2h(2026-12-06): 컬비 · 줄눈 · 탄성코트 · 새집증후군도 같은 방식으로 사진을 더했다(제목 · 본문 · 아이콘 · 번호는 그대로)
  if (["clean", "aircon", "kirby", "grout", "coating", "newhome"].includes(slug)) {
    raw.principles.items.forEach((item: Json, i: number) => {
      item.image = CATEGORIES[slug as keyof typeof CATEGORIES].principles.items[i].image;
    });
  }
}

/**
 * Phase 4d(2026-12-05 대표님 요청, 2026-12-06 반영): 컬비 전·후에 대표님이 준 필터 사진(실제 사진)을 쓴다.
 * 구역 제목만 바꿨다(프롬프트의 초안, 대표님 확인 전). 안쪽 메모(source · waiting)는 사실대로 고쳤다(화면에 안 나옴).
 */
function applyPhase4d(slug: string, raw: Json) {
  if (slug !== "kirby") return;
  raw.beforeAfter.title = "필터에 남은 먼지로 보는 컬비 케어 전과 후";
  const ours = CATEGORIES.kirby as unknown as Json;
  // 원래 메모 뒤에 이어 쓴 것만 허용
  assert.ok(String(ours.source).startsWith(raw.source), "source 는 원래 메모 뒤에 이어 쓴다");
  raw.source = ours.source;
  raw.beforeAfter.waiting = ours.beforeAfter.waiting;
}

test("문구는 묶음 JSON 과 한 글자도 다르지 않다(색 값만 토큰 이름으로)", { skip: !existsSync(RAW) && "자료 묶음이 없어 건너뜀" }, () => {
  const hexByKey = Object.fromEntries(Object.entries(COATING_SWATCHES).map(([k, v]) => [k, v]));
  for (const slug of SERVICE_KEYS) {
    const raw = JSON.parse(readFileSync(`${RAW}/${slug}.json`, "utf8"));
    // 보완 묶음(phase2-extra, 2026-11-28)으로 더한 것: 청소 영상 맨 앞 '창틀 스팀 청소' 하나
    if (slug === "clean") raw.hero.videos.unshift(STEAM_VIDEO);
    // 초안 표시(draft · draftNote)는 2026-12-04 에 모두 확정해 지웠다 — 글자 비교에서 뺀다
    const undraft = (v: unknown): void => {
      if (Array.isArray(v)) return v.forEach(undraft);
      if (v && typeof v === "object") {
        delete (v as Record<string, unknown>).draft;
        delete (v as Record<string, unknown>).draftNote;
        Object.values(v).forEach(undraft);
      }
    };
    undraft(raw);
    applyPhase2g(slug, raw);
    applyPhase4d(slug, raw);
    const ours = structuredClone(CATEGORIES[slug]) as unknown as Record<string, unknown> & {
      colors?: { swatches: { name: string; swatch: keyof typeof COATING_SWATCHES; fit: string }[] };
    };
    if (ours.colors) {
      (ours.colors as unknown as { swatches: unknown[] }).swatches = ours.colors.swatches.map((s) => ({ name: s.name, hex: hexByKey[s.swatch], fit: s.fit }));
    }
    assert.deepEqual(ours, raw, slug);
  }
});

test("콘텐츠 파일에 색 값(#…)이 없다", () => {
  for (const slug of SERVICE_KEYS) {
    const text = readFileSync(`src/content/categories/${slug}.ts`, "utf8");
    assert.doesNotMatch(text, /#[0-9a-fA-F]{6}\b/, slug);
  }
});

test("초안 목록: 2026-12-04 에 모두 확정 — 남은 초안 0건, 파일에 draft 표시 없음", () => {
  assert.deepEqual(listDrafts(), []);
  for (const slug of Object.keys(CATEGORIES)) {
    const text = readFileSync(`src/content/categories/${slug}.ts`, "utf8");
    assert.doesNotMatch(text, /"draft(Note)?":/, slug);
  }
});

test("히어로: backgroundVideo 가 있으면 영상, '@service:' 는 서비스 사진, 없으면 남색 바탕", async () => {
  const { resolveHeroMedia } = await import("../src/lib/category-media");
  const services = [
    { key: "grout" as const, image: "/photos/service-4-grout.webp", alt: "줄눈 사진" },
    { key: "kirby" as const, image: null, alt: "" },
  ];
  const base = CATEGORIES.grout.hero;
  assert.deepEqual(resolveHeroMedia({ ...base, backgroundVideo: { src: "/real/x.mp4", poster: "/real/x.jpg" } }, services), {
    type: "video",
    src: "/real/x.mp4",
    poster: "/real/x.jpg",
    kind: "ai",
  });
  const img = resolveHeroMedia(base, services);
  assert.equal(img.type, "image");
  assert.equal(img.type === "image" && img.src, "/photos/service-4-grout.webp");
  assert.equal(img.type === "image" && img.alt, "줄눈 사진");
  assert.deepEqual(resolveHeroMedia(CATEGORIES.kirby.hero, services), { type: "none" });
  assert.equal(resolveHeroMedia(CATEGORIES.clean.hero, services).type, "image");
});

test("원칙 카드: 사진 4장 또는 아이콘 4개(섞지 않음), 모든 칸에 아이콘 이름이 있다", async () => {
  const { principlesMode } = await import("../src/lib/category-media");
  const { CATEGORY_ICONS } = await import("../src/components/category/icons");
  const img = (kind: "real" | "ai") => ({ src: "/x.webp", alt: "x", focus: "center", kind });
  assert.deepEqual(principlesMode([{ image: img("real") }, {}, { image: img("real") }, {}]), { photo: false });
  assert.deepEqual(principlesMode([{ image: img("real") }, { image: img("real") }]), { photo: true, lead: "사진은 실제 작업 현장입니다." });
  assert.deepEqual(principlesMode([{ image: img("real") }, { image: img("ai") }]), { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." });
  assert.deepEqual(principlesMode([]), { photo: false });
  for (const slug of SERVICE_KEYS) {
    const items = CATEGORIES[slug].principles.items;
    assert.equal(items.length, 4, slug);
    for (const it of items) assert.ok(it.icon && CATEGORY_ICONS[it.icon], `${slug} ${it.title} 아이콘`);
    const mode = principlesMode(items);
    assert.ok(!mode.photo || items.every((it) => it.image), slug);
    // 여섯 화면 모두 AI 연출 사진 카드(청소 · 에어컨 2g 5-5, 나머지 네 화면 2h). 아이콘 이름은 문구 파일에 그대로 남는다
    assert.deepEqual(mode, { photo: true, lead: "사진은 이해를 돕기 위한 AI 연출 이미지입니다." }, slug);
    items.forEach((it, i) => {
      assert.equal(it.image?.src, `/photos/ai/principle-${slug}-${i + 1}.webp`);
      assert.equal(it.image?.kind, "ai");
      assert.ok(it.image?.alt.endsWith("(AI 연출 이미지)"), it.image?.alt);
      // 컬비 1번만 솔이 위쪽에 있어 위를 더 보이게(README-cards-16.md)
      assert.equal(it.image?.focus, slug === "kirby" && i === 0 ? "center 30%" : "center", `${slug} ${i + 1} focus`);
    });
  }
});

test("원칙 카드 사진 파일: 여섯 화면 24장이 public/photos/ai 에 있고 1200×900 · WebP · 200KB 이하 · 메타데이터 없음", async () => {
  const { statSync } = await import("node:fs");
  const sharp = (await import("sharp")).default;
  for (const slug of SERVICE_KEYS) {
    for (const it of CATEGORIES[slug].principles.items) {
      const file = `public${it.image?.src}`;
      const m = await sharp(file).metadata();
      assert.deepEqual([m.format, m.width, m.height], ["webp", 1200, 900], file);
      assert.ok(!m.exif && !m.xmp && !m.iptc && !m.icc, `${file} 메타데이터`);
      assert.ok(statSync(file).size <= 200 * 1024, `${file} 200KB 넘음`);
    }
  }
});

test("에어컨 '실제 작업 과정'은 한 집 5장(process-1..5), 청소 범위 '현관'은 새 사진", () => {
  const g = CATEGORIES.aircon.process?.gallery;
  assert.deepEqual(g?.items.map((x) => x.image.src), [1, 2, 3, 4, 5].map((i) => `/real/aircon/process-${i}.webp`));
  assert.ok(g?.items.every((x) => x.image.kind === "real"));
  for (const x of g?.items ?? []) assert.ok(existsSync(`public${x.image.src}`), x.image.src);
  const entry = CATEGORIES.clean.scope?.rooms.find((r) => r.name === "현관");
  assert.equal(entry?.image.src, "/real/clean/scope-entry-v2.webp");
  assert.ok(existsSync("public/real/clean/scope-entry-v2.webp"));
  // 모든 카테고리 사진 파일이 있다
  for (const slug of SERVICE_KEYS) {
    const c = CATEGORIES[slug];
    const srcs = [
      ...c.principles.items.flatMap((x) => (x.image ? [x.image.src] : [])),
      ...(c.process?.gallery?.items.map((x) => x.image.src) ?? []),
      ...(c.scope?.rooms.map((r) => r.image.src) ?? []),
      ...(c.hero.image.src.startsWith("/") ? [c.hero.image.src] : []),
    ];
    for (const src of srcs) assert.ok(existsSync(`public${src}`), `${slug} ${src}`);
  }
});
