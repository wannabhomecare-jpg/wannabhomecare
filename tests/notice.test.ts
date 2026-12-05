/**
 * Phase 4c 4단계 — 안내 띠 · 채널 주소(순수 함수). 시각은 넣어 주는 값(now)으로 정한다(시간 주입).
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  NOTICE_MAX,
  channelLinks,
  charCount,
  checkChannelUrl,
  checkNoticeInput,
  isDay,
  kstToday,
  noticeEndMs,
  noticeState,
  noticeTarget,
  noticeVisible,
  normalizeChannels,
  normalizeNotice,
  riskyWords,
  type NoticeBar,
} from "../src/lib/notice";
import { localBusinessJsonLd } from "../src/lib/seo/jsonld";

const SLUGS = ["clean", "aircon", "kirby", "grout", "coating", "newhome"] as const;
const bar = (p: Partial<NoticeBar> = {}): NoticeBar => ({
  enabled: true,
  text: "12월 예약을 받고 있습니다",
  link: "none",
  start: null,
  end: null,
  updatedAt: "2026-12-05T07:00:00.000Z",
  ...p,
});
const at = (iso: string) => new Date(iso);

test("기간: 한국 날짜로 시작일 0시부터 끝나는 날 23:59:59 까지(시간 주입)", () => {
  const n = bar({ start: "2026-12-10", end: "2026-12-12" });
  assert.equal(noticeState(n, at("2026-12-09T14:59:59Z")), "before", "12-09 23:59:59 KST");
  assert.equal(noticeState(n, at("2026-12-09T15:00:00Z")), "on", "12-10 00:00 KST");
  assert.equal(noticeState(n, at("2026-12-12T14:59:59Z")), "on", "12-12 23:59:59 KST");
  assert.equal(noticeState(n, at("2026-12-12T15:00:00Z")), "ended", "12-13 00:00 KST");
  assert.equal(noticeEndMs("2026-12-12"), Date.parse("2026-12-12T15:00:00Z"));
  // 끝나는 시각 바로 전까지 보이고, 그 시각부터 안 보인다(화면 앞 스크립트도 같은 시각을 쓴다)
  const end = noticeEndMs("2026-12-12");
  assert.equal(noticeVisible(n, new Date(end - 1)), true);
  assert.equal(noticeVisible(n, new Date(end)), false);
  // 해가 바뀌는 날
  assert.equal(kstToday(at("2026-12-31T15:00:00Z")), "2027-01-01");
});

test("끝나는 날이 지나면 1시간 안에 내려간다: 60초마다 새로 그린 화면 · 캐시된 화면의 스크립트", () => {
  const n = bar({ end: "2026-12-12" });
  const end = noticeEndMs(n.end!);
  // 공개 화면은 60초마다 새로 그린다(revalidate 60). 끝난 뒤 처음 새로 그린 화면부터 띠가 없다
  for (const after of [0, 1000, 59_000, 60_000, 3_599_000]) assert.equal(noticeVisible(n, new Date(end + after)), false, `${after}ms`);
  // 끝나기 전에 그린(캐시된) 화면이 나가도, 스크립트가 끝나는 시각부터 숨긴다: Date.now() >= end
  const scriptHides = (nowMs: number) => end > 0 && nowMs >= end;
  assert.equal(scriptHides(end - 1), false);
  assert.equal(scriptHides(end), true);
});

test("상태: 없음 · 꺼짐 · 문구 없음 · 날짜 없으면 늘 보임", () => {
  assert.equal(noticeState(null), "none");
  assert.equal(noticeState(bar({ enabled: false })), "off");
  assert.equal(noticeState(bar({ text: "  " })), "empty");
  assert.equal(noticeState(bar(), at("2030-01-01T00:00:00Z")), "on");
  assert.equal(noticeVisible(bar({ start: "2026-12-05" }), at("2026-12-04T15:00:00Z")), true, "시작일 당일 0시");
});

test("확인하기 어려운 표현: 고객이 쓰지 않기로 한 표현 · 최상급 · 보장(적은 글자 그대로 알려 준다)", () => {
  const cases: [string, string[]][] = [
    ["이사청소 추가 비용 0원!", ["추가 비용 0원"]],
    ["추가비용0원 보장", ["추가비용0원"]],
    ["추가금 없음, 지금 예약", ["추가금 없음"]],
    ["추가요금 없어요", ["추가요금 없어"]],
    ["견적 그대로 작업합니다", ["견적 그대로"]],
    ["금액 그대로", ["금액 그대로"]],
    ["무료 방문 견적", ["방문 견적"]],
    ["출장견적 가능", ["출장견적"]],
    ["최고의 청소", ["최고"]],
    ["지역 1위 업체", ["1위"]],
    ["완벽한 마무리", ["완벽"]],
    ["무조건 깨끗하게", ["무조건"]],
    ["No.1 홈케어 · 최고 · 최고", ["최고", "No.1"]],
  ];
  for (const [text, want] of cases) assert.deepEqual(riskyWords(text).sort(), [...want].sort(), text);
  for (const ok of ["12월 예약을 받고 있습니다", "1월 15일은 쉽니다", "11위", "21위", "1일 위생 점검", "최대 30% 할인", "방문 상담", "추가 작업은 미리 알려 드립니다"]) {
    assert.deepEqual(riskyWords(ok), [], ok);
  }
});

test("저장 전 확인: 40자 · 켤 때 문구 필요 · 갈 곳 · 날짜(시작일 ≤ 끝나는 날)", () => {
  const base = { enabled: true, text: "가".repeat(NOTICE_MAX), link: "none", start: "", end: "" };
  assert.equal(checkNoticeInput(base, SLUGS).ok, true, "40자");
  assert.equal(checkNoticeInput({ ...base, text: "가".repeat(NOTICE_MAX + 1) }, SLUGS).ok, false, "41자");
  assert.equal(charCount("😀가"), 2, "이모지는 한 글자");
  const r = checkNoticeInput({ ...base, text: " 두 줄\n문구  입니다 " }, SLUGS);
  assert.ok(r.ok && r.value.text === "두 줄 문구 입니다", "줄바꿈 · 여러 칸은 한 칸");
  assert.equal(checkNoticeInput({ ...base, text: "" }, SLUGS).ok, false, "켤 때 빈 문구");
  assert.equal(checkNoticeInput({ ...base, enabled: false, text: "" }, SLUGS).ok, true, "끌 때는 빈 문구도 됨");
  for (const link of ["quote", "tel", "kakao", "cat:clean", "cat:newhome"]) assert.equal(checkNoticeInput({ ...base, link }, SLUGS).ok, true, link);
  for (const link of ["cat:nothing", "https://evil.example", "", "cat:"]) assert.equal(checkNoticeInput({ ...base, link }, SLUGS).ok, false, link);
  assert.equal(checkNoticeInput({ ...base, start: "2026-12-10", end: "2026-12-09" }, SLUGS).ok, false, "끝이 앞");
  assert.equal(checkNoticeInput({ ...base, start: "2026-12-10", end: "2026-12-10" }, SLUGS).ok, true, "하루");
  assert.equal(checkNoticeInput({ ...base, end: "2026-02-30" }, SLUGS).ok, false, "없는 날짜");
  assert.equal(isDay("2026-12-05"), true);
  assert.equal(isDay("2026-13-01"), false);
});

test("저장된 값 정리: 모양이 틀리면 null · 40자 넘으면 자름 · 모르는 갈 곳은 없음", () => {
  assert.equal(normalizeNotice(null, SLUGS), null);
  assert.equal(normalizeNotice("x", SLUGS), null);
  assert.equal(normalizeNotice([], SLUGS), null);
  const n = normalizeNotice({ enabled: "yes", text: "가".repeat(50), link: "cat:zzz", start: "bad", end: "2026-12-12" }, SLUGS)!;
  assert.equal(n.enabled, false, "true 만 켬");
  assert.equal(charCount(n.text), NOTICE_MAX);
  assert.equal(n.link, "none");
  assert.equal(n.start, null);
  assert.equal(n.end, "2026-12-12");
});

test("누르면 갈 곳 → 주소", () => {
  const ctx = { tel: "01083682552", kakaoUrl: "https://pf.kakao.com/_x/chat", slugs: SLUGS };
  assert.deepEqual(noticeTarget("quote", ctx), { href: "/#quote", external: false, track: "quote" });
  assert.deepEqual(noticeTarget("tel", ctx), { href: "tel:01083682552", external: false, track: "tel" });
  assert.deepEqual(noticeTarget("kakao", ctx), { href: "https://pf.kakao.com/_x/chat", external: true, track: "kakao" });
  assert.deepEqual(noticeTarget("cat:grout", ctx), { href: "/grout", external: false });
  assert.equal(noticeTarget("none", ctx), null);
  assert.equal(noticeTarget("tel", { ...ctx, tel: null }), null, "전화번호가 없으면 글자만");
  assert.equal(noticeTarget("cat:zzz", ctx), null);
});

test("채널 주소: 그 서비스의 호스트만 · https 로 · 아이디 · 포트 · 다른 호스트 거부", () => {
  const ok: [Parameters<typeof checkChannelUrl>[0], string, string][] = [
    ["naverPlace", "https://map.naver.com/p/entry/place/1234567890", "https://map.naver.com/p/entry/place/1234567890"],
    ["naverPlace", "m.place.naver.com/place/123/home", "https://m.place.naver.com/place/123/home"],
    ["naverPlace", "https://naver.me/AbCdEf", "https://naver.me/AbCdEf"],
    ["naverBlog", "http://blog.naver.com/wannab", "https://blog.naver.com/wannab"],
    ["naverBlog", "HTTPS://M.Blog.Naver.com/wannab", "https://m.blog.naver.com/wannab"],
    ["youtube", "https://www.youtube.com/@wannab", "https://www.youtube.com/@wannab"],
    ["youtube", "https://youtu.be/abc123", "https://youtu.be/abc123"],
    ["daangn", "https://www.daangn.com/kr/business-profiles/abc", "https://www.daangn.com/kr/business-profiles/abc"],
  ];
  for (const [key, raw, want] of ok) {
    const r = checkChannelUrl(key, raw);
    assert.ok(r.ok && r.url === want, `${raw} → ${JSON.stringify(r)}`);
  }
  assert.deepEqual(checkChannelUrl("youtube", "  "), { ok: true, url: null }, "빈 칸은 지움");
  const bad: [Parameters<typeof checkChannelUrl>[0], string][] = [
    ["naverBlog", "https://blog.naver.com.evil.example/x"],
    ["naverBlog", "https://evilnaver.com/x"],
    ["naverBlog", "https://example.com"],
    ["naverBlog", "https://www.youtube.com/@x"],
    ["youtube", "https://youtube.com.evil.example/"],
    ["daangn", "https://daangn.page.link/x"],
    ["naverPlace", "javascript:alert(1)"],
    ["naverPlace", "ftp://map.naver.com/x"],
    ["naverBlog", "https://user:@blog.naver.com/x"],
    ["naverBlog", "https://blog.naver.com:8443/x"],
    ["naverBlog", `https://blog.naver.com/${"a".repeat(300)}`],
  ];
  for (const [key, raw] of bad) assert.equal(checkChannelUrl(key, raw).ok, false, raw.slice(0, 60));
});

test("채널 정리 · 순서(네이버 플레이스 · 네이버 블로그 · 유튜브 · 당근) · sameAs", () => {
  const ch = normalizeChannels({
    daangn: "https://www.daangn.com/kr/business-profiles/abc",
    youtube: "https://evil.example/x",
    naverBlog: "https://blog.naver.com/wannab",
    extra: "https://x.example",
  });
  assert.deepEqual(ch, { naverBlog: "https://blog.naver.com/wannab", daangn: "https://www.daangn.com/kr/business-profiles/abc" });
  assert.deepEqual(channelLinks(ch).map((c) => c.label), ["네이버 블로그", "당근"]);
  assert.deepEqual(normalizeChannels(null), {});
  // 채널이 없으면 구조화 데이터는 예전과 같다
  const before = localBusinessJsonLd();
  assert.deepEqual(localBusinessJsonLd([]), before);
  const withCh = localBusinessJsonLd(channelLinks(ch).map((c) => c.url));
  assert.deepEqual((withCh as { sameAs: string[] }).sameAs, [...(before as { sameAs: string[] }).sameAs, "https://blog.naver.com/wannab", "https://www.daangn.com/kr/business-profiles/abc"]);
});
