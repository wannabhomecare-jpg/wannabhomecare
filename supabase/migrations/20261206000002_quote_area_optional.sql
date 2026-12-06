-- Phase 4d (2026-12-06): 견적에서 에어컨청소 · 줄눈 · 탄성코트는 평수를 묻지 않는다(대표님 2026-12-05 요청).
-- 평수 칸(area)을 비워 둘 수 있게 NOT NULL 만 푼다.
-- 값이 있으면 지금처럼 1–30자다: 이미 있는 quote_requests_area_check(char_length 1–30)를 그대로 둔다(null 은 check 를 통과한다).
-- 이미 들어온 줄은 고치지 않는다.

alter table public.quote_requests
  alter column area drop not null;

comment on column public.quote_requests.area is
  '공급 평수(손님이 적은 글자, 1–30자). 에어컨청소 · 줄눈 · 탄성코트는 묻지 않아 null(2026-12-05 요청).';
