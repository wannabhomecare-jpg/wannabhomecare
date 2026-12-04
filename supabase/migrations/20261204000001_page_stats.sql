-- Phase 2g: 방문 통계 — 숫자만 센다.
-- 방문자를 구분하는 값(IP · 쿠키 · 기기 정보 · 접속 경로)은 받지도 저장하지도 않는다.
-- 한국 날짜 · 화면 · 종류마다 숫자 하나만 둔다.
create table if not exists public.page_stats (
  day date not null,
  path text not null check (char_length(path) between 1 and 40),
  kind text not null check (kind in ('view', 'visit', 'tel', 'kakao', 'quote')),
  count integer not null default 0 check (count >= 0),
  primary key (day, path, kind)
);

comment on table public.page_stats is '방문 통계(숫자만). 서버(/api/visit)가 service_role 로 bump_page_stat 만 부른다';

-- RLS 를 켜고 정책은 만들지 않는다: 공개 키(anon · authenticated)로는 읽기 · 쓰기 모두 안 된다
alter table public.page_stats enable row level security;
revoke all on table public.page_stats from anon, authenticated;

-- 1씩 올린다: 없으면 넣고 있으면 count + 1
create or replace function public.bump_page_stat(day date, path text, kind text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.page_stats as s (day, path, kind, count)
  values (bump_page_stat.day, bump_page_stat.path, bump_page_stat.kind, 1)
  on conflict on constraint page_stats_pkey do update set count = s.count + 1;
$$;

-- 실행 권한은 service_role 에만
revoke all on function public.bump_page_stat(date, text, text) from public, anon, authenticated;
grant execute on function public.bump_page_stat(date, text, text) to service_role;
