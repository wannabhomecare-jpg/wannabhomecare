/**
 * Phase 4c 5단계 — 작업 사례(순수 함수): 제목 미리 채우기, 입력 확인(지역 · 길이 · 사진 수), 달 표시.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {
  CASE_CONSENTS,
  CASE_PHOTOS_MAX,
  caseMetaLine,
  caseTitle,
  checkCaseInput,
  checkCasePhotos,
  isCasePhotoPath,
  kstMonth,
  monthLabel,
  normalizeArea,
  normalizeCaseRow,
  otherCases,
  parseCaseNo,
  photoAlt,
  publishProblems,
  type CaseInput,
} from "../src/lib/cases";
import { normalizePath } from "../src/lib/visit-stats";
import type { CaseRow } from "../src/types/database";

const ID = "3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f";
const OTHER = "11111111-2222-4333-8444-555555555555";
const photo = (n: number, extra: Record<string, unknown> = {}) => ({
  path: `cases/${ID}/0000000${n}-aaaa-4bbb-8ccc-dddddddddddd.webp`,
  width: 1600,
  height: 1200,
  kind: null,
  ...extra,
});
const input = (p: Partial<CaseInput> = {}): CaseInput => ({
  service: "clean",
  sido: "서울",
  sigungu: "강남구",
  areaLabel: "32평",
  building: "아파트",
  workMonth: "2026-11",
  title: "강남구 32평 청소",
  body: "",
  ...p,
});
const NOW = new Date("2026-12-05T07:00:00Z");

test("제목 미리 채우기: <시/군/구> <평수> <서비스 이름>, 빈 칸은 건너뜀, 숫자만 적은 평수에는 '평'", () => {
  assert.equal(caseTitle({ sigungu: "강남구", areaLabel: "32평", serviceName: "청소" }), "강남구 32평 청소");
  assert.equal(caseTitle({ sigungu: "강남구", areaLabel: "32", serviceName: "청소" }), "강남구 32평 청소");
  assert.equal(caseTitle({ sigungu: "수원시", areaLabel: "", serviceName: "줄눈" }), "수원시 줄눈");
  assert.equal(caseTitle({ sigungu: "", areaLabel: "", serviceName: "탄성코트" }), "탄성코트");
  assert.equal(caseTitle({}), "");
  assert.equal(normalizeArea("24.5"), "24.5평");
  assert.equal(normalizeArea("32평형"), "32평형");
  assert.equal(normalizeArea("  20 평 "), "20 평");
  assert.equal(Array.from(caseTitle({ sigungu: "가".repeat(70) })).length, 60, "60자에서 자름");
});

test("입력 확인: 지역은 견적 폼 목록 안에서만(시/도 · 시/군/구)", () => {
  assert.equal(checkCaseInput(input(), NOW).ok, true);
  for (const [sido, sigungu] of [["서울", "수원시"], ["부산", "해운대구"], ["서울", ""], ["", "강남구"], ["서울특별시", "강남구"]]) {
    const r = checkCaseInput(input({ sido, sigungu }), NOW);
    assert.ok(!r.ok && r.errors.sigungu, `${sido} ${sigungu}`);
  }
  assert.equal(checkCaseInput(input({ sido: "경기", sigungu: "수원시" }), NOW).ok, true);
  assert.equal(checkCaseInput(input({ sido: "인천", sigungu: "연수구" }), NOW).ok, true);
});

test("입력 확인: 서비스 6개 · 길이(제목 60 · 설명 800 · 평수 · 건물 20) · 작업한 달", () => {
  for (const s of ["clean", "aircon", "kirby", "grout", "coating", "newhome"]) assert.equal(checkCaseInput(input({ service: s }), NOW).ok, true, s);
  for (const s of ["", "window", "Clean"]) assert.ok(!checkCaseInput(input({ service: s }), NOW).ok, s);
  const t = (title: string) => checkCaseInput(input({ title }), NOW);
  assert.equal(t("가".repeat(60)).ok, true);
  assert.ok(!t("가".repeat(61)).ok);
  assert.ok(!t("   ").ok, "빈 제목");
  const b = (body: string) => checkCaseInput(input({ body }), NOW);
  assert.equal(b("가".repeat(800)).ok, true);
  assert.ok(!b("가".repeat(801)).ok);
  assert.ok(!checkCaseInput(input({ areaLabel: "가".repeat(21) }), NOW).ok);
  assert.ok(!checkCaseInput(input({ building: "가".repeat(21) }), NOW).ok);
  assert.equal(checkCaseInput(input({ workMonth: "" }), NOW).ok, true, "달은 비워도 됨");
  assert.equal(checkCaseInput(input({ workMonth: "2026-12" }), NOW).ok, true, "이번 달");
  assert.ok(!checkCaseInput(input({ workMonth: "2027-01" }), NOW).ok, "앞날");
  assert.ok(!checkCaseInput(input({ workMonth: "2026-13" }), NOW).ok);
  assert.ok(!checkCaseInput(input({ workMonth: "26-1" }), NOW).ok);
  const r = checkCaseInput(input({ areaLabel: "32", building: "", body: " 첫 줄\r\n\r\n\r\n\r\n둘째 줄  \n " }), NOW);
  assert.ok(r.ok);
  assert.equal(r.value.area_label, "32평");
  assert.equal(r.value.building, null);
  assert.equal(r.value.body, "첫 줄\n\n둘째 줄", "줄바꿈은 지키고 빈 줄은 하나로");
  const empty = checkCaseInput(input({ areaLabel: "", body: "", workMonth: "" }), NOW);
  assert.ok(empty.ok && empty.value.area_label === null && empty.value.body === null && empty.value.work_month === null);
});

test("사진: 12장까지 · 이 사례 폴더의 서버가 정한 이름만 · 크기 · 종류 · 대체 텍스트는 제목으로", () => {
  const ok = checkCasePhotos([photo(1, { kind: "before" }), photo(2, { kind: "after", alt: "아무 글" }), photo(3, { kind: "x" })], ID, "강남구 32평 청소");
  assert.ok(ok.ok);
  assert.deepEqual(ok.value.map((p) => p.kind), ["before", "after", null]);
  assert.deepEqual(ok.value.map((p) => p.alt), ["강남구 32평 청소 작업 전 사진 1", "강남구 32평 청소 작업 후 사진 2", "강남구 32평 청소 작업 사진 3"]);
  const many = Array.from({ length: CASE_PHOTOS_MAX + 1 }, (_, i) => ({ ...photo(1), path: `cases/${ID}/${String(i).padStart(8, "0")}-aaaa-4bbb-8ccc-dddddddddddd.webp` }));
  assert.equal(checkCasePhotos(many.slice(0, CASE_PHOTOS_MAX), ID, "t").ok, true, "12장");
  assert.equal(checkCasePhotos(many, ID, "t").ok, false, "13장");
  assert.equal(checkCasePhotos([photo(1), photo(1)], ID, "t").ok, false, "같은 사진 두 번");
  for (const path of [
    `cases/${OTHER}/00000001-aaaa-4bbb-8ccc-dddddddddddd.webp`,
    `before-after/clean/x.webp`,
    `cases/${ID}/../x.webp`,
    `cases/${ID}/photo.jpg`,
    `/photos/clean.webp`,
    "https://example.com/a.webp",
  ]) {
    assert.equal(checkCasePhotos([{ ...photo(1), path }], ID, "t").ok, false, path);
    assert.equal(isCasePhotoPath(path, ID), false, path);
  }
  for (const [w, h] of [[0, 10], [10, -1], [1.5, 10], [5000, 10], ["a", 10]]) assert.equal(checkCasePhotos([photo(1, { width: w, height: h })], ID, "t").ok, false, `${w}x${h}`);
  assert.equal(checkCasePhotos("x", ID, "t").ok, false);
  assert.equal(photoAlt("제목", "process", 2), "제목 작업 과정 사진 3");
});

test("공개하려면 사진 한 장 이상과 확인 둘", () => {
  assert.deepEqual(publishProblems([photo(1)], [true, true]), []);
  assert.equal(publishProblems([], [true, true]).length, 1);
  assert.equal(publishProblems([photo(1)], [true, false]).length, 1);
  assert.equal(publishProblems([photo(1)], [true]).length, 1);
  assert.equal(publishProblems([], [false, false]).length, 2);
  assert.equal(CASE_CONSENTS.length, 2);
});

test("달 표시 · 지역 · 이번 달(한국 시간)", () => {
  assert.equal(monthLabel("2026-12"), "2026년 12월");
  assert.equal(monthLabel("2026-01"), "2026년 1월");
  assert.equal(monthLabel(null), null);
  assert.equal(monthLabel("2026-13"), null);
  assert.equal(caseMetaLine({ sido: "서울", sigungu: "강남구", work_month: "2026-12" }), "서울 강남구 · 2026년 12월");
  assert.equal(caseMetaLine({ sido: "경기", sigungu: "수원시", work_month: null }), "경기 수원시");
  assert.equal(kstMonth(new Date("2026-11-30T15:00:00Z")), "2026-12", "12월 1일 0시(한국)");
  assert.equal(kstMonth(new Date("2026-11-30T14:59:59Z")), "2026-11");
});

test("주소의 번호 · 방문 통계는 목록과 글을 한 줄(/cases)로", () => {
  assert.equal(parseCaseNo("12"), 12);
  for (const v of ["0", "-1", "1.5", "abc", "01", "", "1e3"]) assert.equal(parseCaseNo(v), null, v);
  assert.equal(normalizePath("/cases"), "/cases");
  assert.equal(normalizePath("/cases/12"), "/cases");
  assert.equal(normalizePath("/cases/12?x=1"), "/cases");
  assert.equal(normalizePath("/cases/abc"), "(기타)");
  assert.equal(normalizePath("/cases/12/x"), "(기타)");
});

test("DB 행 정리 · 같은 서비스의 다른 사례", () => {
  const row = { id: ID, no: 3, service: "clean", photos: [photo(1), { path: "x", width: 1, height: 1 }, null] } as unknown as CaseRow;
  assert.deepEqual(normalizeCaseRow(row).photos.map((p) => p.path), [photo(1).path], "다른 폴더 · 모양이 틀린 사진은 뺌");
  const list = [1, 2, 3, 4, 5].map((no) => ({ no, service: no === 4 ? "grout" : "clean" }));
  assert.deepEqual(otherCases(list, list[0]).map((c) => c.no), [2, 3, 5]);
});
