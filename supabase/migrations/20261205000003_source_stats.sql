-- Phase 4c 3단계: 어디서 오셨나 — 들어온 곳(묶음 이름)별 숫자만 센다.
-- 방문자를 구분하는 값(IP · 쿠키 · 기기 정보 · 들어오기 전 주소 · 검색어 · 광고 키워드)은 받지도 저장하지도 않는다.
-- 견적 요청 행에는 들어온 곳을 붙이지 않는다(누가 어디서 왔는지 한 사람씩 남기지 않는다).
--   source: 묶음 이름(src/lib/source.ts 의 SOURCE_IDS. 서버가 목록 밖 값은 'other' 로 바꿔 넣는다)
--   kind:   visit · tel · kakao · quote(견적 버튼) · submit(견적 접수) · a:<질문>(견적 질문에 답함, 방문당 한 번)
create table if not exists public.source_stats (
  day date not null,
  source text not null check (source ~ '^[a-z_]{1,20}$'),
  kind text not null check (kind in ('visit', 'tel', 'kakao', 'quote', 'submit') or kind ~ '^a:[A-Za-z]{1,20}$'),
  count integer not null default 0 check (count >= 0),
  primary key (day, source, kind)
);

comment on table public.source_stats is '들어온 곳별 숫자(숫자만). 서버(/api/visit · 견적 접수)가 service_role 로 bump_source_stat 만 부른다';

-- RLS 를 켜고 정책은 만들지 않는다: 공개 키(anon · authenticated)로는 읽기 · 쓰기 모두 안 된다
alter table public.source_stats enable row level security;
revoke all on table public.source_stats from anon, authenticated;

-- 1씩 올린다: 없으면 넣고 있으면 count + 1
create or replace function public.bump_source_stat(day date, source text, kind text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.source_stats as s (day, source, kind, count)
  values (bump_source_stat.day, bump_source_stat.source, bump_source_stat.kind, 1)
  on conflict on constraint source_stats_pkey do update set count = s.count + 1;
$$;

-- 실행 권한은 service_role 에만
revoke all on function public.bump_source_stat(date, text, text) from public, anon, authenticated;
grant execute on function public.bump_source_stat(date, text, text) to service_role;
