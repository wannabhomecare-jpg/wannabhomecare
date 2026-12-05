/**
 * Phase 4c 3단계 어디서 오셨나 — 들어온 곳 정하기(순수 함수).
 * 주소의 값(검색어 · 키워드)과 들어오기 전 주소는 결과에 남지 않는다: 결과는 늘 묶음 이름 하나.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  classifySource,
  normalizeSource,
  SOURCE_IDS,
  SOURCE_LABEL,
  sourceFromHost,
  TRACKING_LINKS,
  trackingUrl,
  type SourceId,
} from "../src/lib/source";

const SITE = "https://wannabhomecare.com";
const UA = {
  chrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
  kakao:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36;KAKAOTALK 2421040",
  instagram:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 356.0.0.28.82 (iPhone15,3; iOS 18_1; ko_KR; ko; scale=3.00; 1290x2796; 654061811)",
  naverApp:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.81 Mobile Safari/537.36 NAVER(inapp; search; 2000; 12.10.1)",
  facebook:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/488.0.0.40.110;FBBV/657000000;FBDV/iPhone15,3]",
  daumApp:
    "Mozilla/5.0 (Linux; Android 14; SM-S918N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 DaumApps/6.9.0",
};

type Case = [name: string, href: string, referrer: string, ua: string, want: SourceId];

const CASES: Case[] = [
  // ① utm_source
  ["utm 인스타그램(정확히 세는 주소)", `${SITE}/?utm_source=instagram`, "", UA.iphone, "instagram"],
  ["utm 대문자 · 띄어쓰기", `${SITE}/?utm_source=%20Instagram%20`, "", UA.chrome, "instagram"],
  ["utm 네이버 플레이스", `${SITE}/?utm_source=naver_place`, "https://m.place.naver.com/", UA.iphone, "naver_place"],
  ["utm 네이버 블로그", `${SITE}/?utm_source=naver_blog`, "", UA.chrome, "naver_blog"],
  ["utm 당근", `${SITE}/?utm_source=daangn`, "", UA.iphone, "daangn"],
  ["utm 카카오톡 채널", `${SITE}/?utm_source=kakao_channel`, "", UA.kakao, "kakao"],
  ["utm 문자 · 전단", `${SITE}/?utm_source=flyer`, "", UA.iphone, "flyer"],
  ["utm 네이버 + cpc 는 네이버 광고", `${SITE}/?utm_source=naver&utm_medium=cpc&utm_term=입주청소`, "", UA.chrome, "naver_ad"],
  ["utm 구글 + paid 는 구글 광고", `${SITE}/?utm_source=google&utm_medium=paid`, "", UA.chrome, "google_ad"],
  ["utm 모르는 값은 건너뛰고 들어오기 전 주소로", `${SITE}/?utm_source=newsletter2026`, "https://search.naver.com/search.naver?query=x", UA.chrome, "naver_search"],
  ["utm 가 utm 보다 먼저(광고 표시가 있어도)", `${SITE}/?utm_source=instagram&gclid=abc`, "", UA.chrome, "instagram"],
  // ② 광고 표시
  ["네이버 검색광고 자동 추적(n_media · n_query)", `${SITE}/clean?n_media=27758&n_query=%EC%9E%85%EC%A3%BC%EC%B2%AD%EC%86%8C&n_rank=1`, "https://m.search.naver.com/", UA.iphone, "naver_ad"],
  ["네이버 광고 클릭 표시(NaPm)", `${SITE}/?NaPm=ct%3Dabc%7Cci%3D0%7Ctr%3Dsa`, "", UA.chrome, "naver_ad"],
  ["구글 광고(gclid)", `${SITE}/?gclid=Cj0KCQ`, "https://www.google.com/", UA.chrome, "google_ad"],
  ["구글 광고(iOS gbraid)", `${SITE}/aircon?gbraid=0AAAAA`, "", UA.iphone, "google_ad"],
  // ③ 들어오기 전 주소
  ["네이버 모바일 검색", `${SITE}/`, "https://m.search.naver.com/search.naver?query=%EC%A4%84%EB%88%88", UA.iphone, "naver_search"],
  ["네이버 PC 검색", `${SITE}/grout`, "https://search.naver.com/search.naver?where=nexearch&query=x", UA.chrome, "naver_search"],
  ["네이버 플레이스(모바일)", `${SITE}/`, "https://m.place.naver.com/place/1234/home", UA.iphone, "naver_place"],
  ["네이버 지도(PC)", `${SITE}/`, "https://map.naver.com/p/entry/place/1234", UA.chrome, "naver_place"],
  ["네이버 플레이스(PC 지도 안)", `${SITE}/`, "https://pcmap.place.naver.com/place/1234", UA.chrome, "naver_place"],
  ["네이버 블로그(모바일)", `${SITE}/`, "https://m.blog.naver.com/someone/223", UA.iphone, "naver_blog"],
  ["네이버 카페", `${SITE}/`, "https://cafe.naver.com/somecafe/1", UA.chrome, "naver_blog"],
  ["네이버 첫 화면", `${SITE}/`, "https://m.naver.com/", UA.iphone, "naver_other"],
  ["네이버 짧은 주소", `${SITE}/`, "https://naver.me/abcd", UA.iphone, "naver_other"],
  ["구글 검색(한국)", `${SITE}/`, "https://www.google.co.kr/", UA.chrome, "google"],
  ["구글 검색(.com)", `${SITE}/`, "https://www.google.com/", UA.iphone, "google"],
  ["다음 검색", `${SITE}/`, "https://m.search.daum.net/search?q=x", UA.iphone, "daum"],
  ["카카오톡 채널 웹", `${SITE}/`, "https://pf.kakao.com/_abc", UA.chrome, "kakao"],
  ["인스타그램 링크(l.instagram.com)", `${SITE}/`, "https://l.instagram.com/", UA.chrome, "instagram"],
  ["유튜브", `${SITE}/`, "https://www.youtube.com/", UA.chrome, "youtube"],
  ["유튜브 짧은 주소", `${SITE}/`, "https://youtu.be/", UA.iphone, "youtube"],
  ["당근", `${SITE}/`, "https://www.daangn.com/kr/", UA.iphone, "daangn"],
  ["페이스북(l.facebook.com)", `${SITE}/`, "https://l.facebook.com/", UA.chrome, "facebook"],
  ["모르는 사이트", `${SITE}/`, "https://example.org/post/1", UA.chrome, "other"],
  ["흉내 낸 호스트(naver.com.evil.example)", `${SITE}/`, "https://naver.com.evil.example/", UA.chrome, "other"],
  ["안드로이드 구글 앱", `${SITE}/`, "android-app://com.google.android.googlequicksearchbox/", UA.chrome, "google"],
  ["안드로이드 카카오톡 앱", `${SITE}/`, "android-app://com.kakao.talk/", UA.chrome, "kakao"],
  ["같은 사이트 안 이동(새 탭)", `${SITE}/aircon`, "https://wannabhomecare.com/clean", UA.chrome, "direct"],
  ["같은 사이트(www)", `${SITE}/`, "https://www.wannabhomecare.com/", UA.chrome, "direct"],
  // ④ 앱 안 브라우저
  ["카카오톡 안 브라우저(들어오기 전 주소 없음)", `${SITE}/`, "", UA.kakao, "kakao"],
  ["인스타그램 안 브라우저", `${SITE}/?igshid=abc`, "", UA.instagram, "instagram"],
  ["네이버 앱 안 브라우저", `${SITE}/`, "", UA.naverApp, "naver_other"],
  ["페이스북 앱 안 브라우저", `${SITE}/`, "", UA.facebook, "facebook"],
  ["다음 앱", `${SITE}/`, "", UA.daumApp, "daum"],
  ["들어오기 전 주소가 앱 표시보다 먼저", `${SITE}/`, "https://m.search.naver.com/", UA.kakao, "naver_search"],
  // ⑤ 공유 표시
  ["인스타그램 공유 표시(igshid)만", `${SITE}/?igshid=MzRlODBiNWFlZA==`, "", UA.chrome, "instagram"],
  ["페이스북 표시(fbclid)만", `${SITE}/?fbclid=IwAR0abc`, "", UA.chrome, "facebook"],
  // ⑥ 직접 · 이상한 값
  ["주소창에 직접", `${SITE}/`, "", UA.chrome, "direct"],
  ["이상한 들어오기 전 주소", `${SITE}/`, "not a url", UA.chrome, "direct"],
  ["javascript: 들어오기 전 주소", `${SITE}/`, "javascript:alert(1)", UA.chrome, "direct"],
  ["이상한 현재 주소", "::::", "", UA.chrome, "direct"],
  ["utm 값이 비어 있음", `${SITE}/?utm_source=`, "", UA.chrome, "direct"],
  ["utm 값이 객체 이름(__proto__)", `${SITE}/?utm_source=__proto__`, "", UA.chrome, "direct"],
  ["UA 없음", `${SITE}/`, "", "", "direct"],
];

test(`들어온 곳 정하기: ${CASES.length}가지`, () => {
  assert.ok(CASES.length >= 25);
  for (const [name, href, referrer, ua, want] of CASES) {
    assert.equal(classifySource({ href, referrer, userAgent: ua, siteHosts: ["wannabhomecare.com"] }), want, name);
  }
});

test("결과는 늘 묶음 이름 하나(검색어 · 키워드 · 들어오기 전 주소가 남지 않음)", () => {
  for (const [, href, referrer, ua] of CASES) {
    const s = classifySource({ href, referrer, userAgent: ua, siteHosts: ["wannabhomecare.com"] });
    assert.ok((SOURCE_IDS as readonly string[]).includes(s), s);
    assert.match(s, /^[a-z_]{1,20}$/);
  }
  // 모든 묶음에 화면 이름이 있다
  for (const id of SOURCE_IDS) assert.ok(SOURCE_LABEL[id]);
  assert.equal(new Set(Object.values(SOURCE_LABEL)).size, SOURCE_IDS.length);
});

test("서버가 받은 값 정리: 목록 밖은 '그 밖', 없으면 '직접/알 수 없음'", () => {
  assert.equal(normalizeSource("instagram"), "instagram");
  assert.equal(normalizeSource("naver_ad"), "naver_ad");
  assert.equal(normalizeSource("Instagram"), "other");
  assert.equal(normalizeSource("https://m.search.naver.com/?query=x"), "other");
  assert.equal(normalizeSource(42), "other");
  assert.equal(normalizeSource({}), "other");
  assert.equal(normalizeSource(undefined), "direct");
  assert.equal(normalizeSource(""), "direct");
  assert.equal(normalizeSource(null), "direct");
});

test("같은 사이트 호스트는 null(들어온 곳으로 보지 않음)", () => {
  assert.equal(sourceFromHost("wannabhomecare.com"), null);
  assert.equal(sourceFromHost("www.wannabhomecare.com"), null);
  assert.equal(sourceFromHost("localhost", ["localhost"]), null);
  assert.equal(sourceFromHost("WWW.GOOGLE.COM"), "google");
  assert.equal(sourceFromHost("google.com.evil.example"), "other");
});

test("'정확히 세는 주소' 6개는 모두 자기 묶음으로 정해진다", () => {
  const want: Record<string, SourceId> = {
    instagram: "instagram",
    naver_place: "naver_place",
    naver_blog: "naver_blog",
    daangn: "daangn",
    kakao_channel: "kakao",
    flyer: "flyer",
  };
  assert.equal(TRACKING_LINKS.length, 6);
  for (const l of TRACKING_LINKS) {
    const url = trackingUrl("https://wannabhomecare.com/", l.utm);
    assert.equal(url, `https://wannabhomecare.com/?utm_source=${l.utm}`);
    assert.equal(classifySource({ href: url, referrer: "", userAgent: UA.chrome }), want[l.utm], l.label);
  }
});
