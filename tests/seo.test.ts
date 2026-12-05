import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { hostRedirects } from "../src/lib/host-redirects";
import {
  categoryJsonLd,
  localBusinessJsonLd,
  safeJsonLd,
  websiteJsonLd,
} from "../src/lib/seo/jsonld";
import { categoryOgImage, pageMetadata, SITE_DESCRIPTION, SITE_TITLE } from "../src/lib/seo/meta";
import { parseDate } from "../src/lib/seo/last-commit";
import { CATEGORIES } from "../src/content/categories";
import { SERVICE_KEYS } from "../src/lib/services";
import { siteConfig } from "../src/lib/env";
import sitemap from "../src/app/sitemap";

const DOMAIN = "https://wannabhomecare.com";

test("이동 규칙: 미리보기 단계에서는 꺼짐", () => {
  assert.deepEqual(hostRedirects({ stage: "preview", siteUrl: DOMAIN }), []);
  assert.deepEqual(hostRedirects({ stage: undefined, siteUrl: DOMAIN }), []);
  assert.deepEqual(hostRedirects({ stage: "", siteUrl: DOMAIN }), []);
  // 오픈이어도 대표 주소가 vercel.app 이거나 없거나 http 면 꺼짐(돌고 도는 이동 방지)
  assert.deepEqual(
    hostRedirects({ stage: "production", siteUrl: "https://wannabhomecare.vercel.app" }),
    [],
  );
  assert.deepEqual(hostRedirects({ stage: "production", siteUrl: undefined }), []);
  assert.deepEqual(hostRedirects({ stage: "production", siteUrl: "http://localhost:3000" }), []);
  assert.deepEqual(hostRedirects({ stage: "production", siteUrl: "주소 아님" }), []);
});

test("이동 규칙: 오픈 단계에서 wannabhomecare.vercel.app 만 같은 경로로 308, /api/cron 은 제외", () => {
  const rules = hostRedirects({ stage: "production", siteUrl: `${DOMAIN}/` });
  assert.equal(rules.length, 2);
  for (const r of rules) {
    assert.equal(r.permanent, true);
    assert.ok(r.destination.startsWith(`${DOMAIN}/`));
    assert.equal(r.has.length, 1);
    const re = new RegExp(r.has[0].value);
    assert.ok(re.test("wannabhomecare.vercel.app"));
    assert.ok(
      !re.test("wannabhomecare-abc123-wannabhomecare.vercel.app"),
      "커밋별 프리뷰 주소는 이동하지 않음",
    );
    assert.ok(
      !re.test("wannabhomecare-git-phase-6-wannabhomecare.vercel.app"),
      "브랜치 프리뷰 주소는 이동하지 않음",
    );
    assert.ok(!re.test("wannabhomecare.com"));
    assert.ok(!re.test("wannabhomecareXvercel.app"), "점은 글자 그대로");
  }
  const [root, rest] = rules;
  assert.equal(root.source, "/");
  assert.equal(rest.destination, `${DOMAIN}/:path`);
  const pathRe = /^(?!api\/cron\/).+$/; // source 의 :path 조건과 같은 식
  assert.ok(rest.source.includes("(?!api/cron/).+"));
  assert.ok(pathRe.test("clean") && pathRe.test("admin/login") && pathRe.test("api/board"));
  assert.ok(!pathRe.test("api/cron/sync"));
});

test("사이트맵: 메인 · 카테고리 6 · 방침 · 약관, 주소는 NEXT_PUBLIC_SITE_URL, lastmod 는 마지막 커밋", async () => {
  const items = await sitemap();
  // 작업 사례(Phase 4c 5단계)는 공개 사례가 있을 때만 붙는다(대표님이 올리면 생긴다) — 고정된 주소만 비교
  const isCase = (u: string) => u === `${siteConfig.url}/cases` || u.startsWith(`${siteConfig.url}/cases/`);
  const urls = items.map((i) => i.url).filter((u) => !isCase(u));
  for (const u of items.map((i) => i.url).filter(isCase)) assert.match(u, /\/cases(\/[1-9]\d*)?$/);
  assert.deepEqual(urls, [
    `${siteConfig.url}/`,
    ...SERVICE_KEYS.map((s) => `${siteConfig.url}/${s}`),
    `${siteConfig.url}/privacy`,
    `${siteConfig.url}/terms`,
  ]);
  for (const i of items)
    assert.ok(i.lastModified instanceof Date, "git 기록이 있으면 lastmod 가 있다");
  assert.equal(parseDate("2026-12-03T10:00:00+09:00")?.toISOString(), "2026-12-03T01:00:00.000Z");
  assert.equal(parseDate("x"), undefined);
});

test("구조화 데이터: 주소는 서울특별시 중구까지, 가격·평점·후기 수 없음, JSON 이 맞음", () => {
  const b = localBusinessJsonLd();
  const json = JSON.parse(safeJsonLd(b));
  assert.equal(json["@type"], "HomeAndConstructionBusiness");
  assert.deepEqual(json.address, {
    "@type": "PostalAddress",
    addressCountry: "KR",
    addressRegion: "서울특별시",
    addressLocality: "중구",
  });
  assert.deepEqual(
    json.areaServed.map((a: { name: string }) => a.name),
    ["서울특별시", "경기도", "인천광역시"],
  );
  assert.ok(json.sameAs.includes("https://www.instagram.com/wannab.homecare"));
  if (process.env.NEXT_PUBLIC_KAKAO_CHANNEL_URL)
    assert.ok(json.sameAs.some((u: string) => /^https:\/\/pf\.kakao\.com\/_\w+$/.test(u)));
  if (process.env.NEXT_PUBLIC_PHONE) assert.equal(json.telephone, "010-8368-2552");
  const text = JSON.stringify([
    b,
    websiteJsonLd(),
    ...SERVICE_KEYS.flatMap((s) => categoryJsonLd(CATEGORIES[s])),
  ]);
  for (const bad of [
    "priceRange",
    "aggregateRating",
    "review",
    "offers",
    "streetAddress",
    "postalCode",
    "geo",
  ]) {
    assert.ok(!text.includes(`"${bad}"`), bad);
  }
  assert.ok(!safeJsonLd({ x: "</script>" }).includes("</script>"));
  for (const s of SERVICE_KEYS) {
    const [crumbs, service] = JSON.parse(safeJsonLd(categoryJsonLd(CATEGORIES[s])));
    assert.equal(crumbs["@type"], "BreadcrumbList");
    assert.equal(crumbs.itemListElement[1].item, `${siteConfig.url}/${s}`);
    assert.equal(service["@type"], "Service");
    assert.equal(service.provider["@id"], `${siteConfig.url}/#business`);
  }
});

test("화면별 제목·설명이 겹치지 않고, 카테고리 공유 이미지는 상단 사진(파일 있음)", () => {
  const pages = [
    { title: SITE_TITLE, description: SITE_DESCRIPTION },
    ...SERVICE_KEYS.map((s) => ({
      title: CATEGORIES[s].seo.title,
      description: CATEGORIES[s].seo.description,
    })),
    { title: "개인정보처리방침", description: "개인정보 수집·이용 안내" },
    { title: "이용약관", description: "홈페이지 이용약관" },
  ];
  assert.equal(new Set(pages.map((p) => p.title)).size, pages.length, "제목 중복");
  assert.equal(new Set(pages.map((p) => p.description)).size, pages.length, "설명 중복");
  for (const s of SERVICE_KEYS) {
    const img = categoryOgImage(CATEGORIES[s]);
    assert.equal(img.url, `/og/${s}.jpg`);
    assert.ok(existsSync(`public${img.url}`), `${img.url} 없음(npm run build:og)`);
  }
  const m = pageMetadata({ title: "개인정보처리방침", description: "d", path: "/privacy" });
  assert.deepEqual(m.alternates, { canonical: "/privacy" });
  const og = m.openGraph as { title: string; url: string; images: { url: string }[] };
  assert.equal(og.title, "개인정보처리방침 | 워너비홈케어");
  assert.equal(og.url, "/privacy");
  assert.equal(og.images[0].url, "/og-image.png");
});
