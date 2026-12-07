-- Phase 4h 3단계 · 실제 접수 직접 넣기
-- 전화 · 카카오톡 등으로 실제로 받은 문의를 관리자가 한 줄씩 넣는다. 홈페이지 접수 목록에 실제 접수로 보인다.
-- 받는 값: 서비스(청소면 청소 형태) · 시/도 · 시/군/구 · 성 한 글자 · 받은 날짜와 시각 · 상태 · 받은 경로.
-- 전체 이름 · 전화번호 · 동 · 상세 주소 · 메모는 받지 않는다(열이 없다).
-- 받은 경로(channel)는 관리자만 본다 — 공개 뷰에 넣지 않는다.
-- 표는 서버 키로만 읽고 쓴다(RLS 켬 · 공개 정책 없음 · anon/authenticated 권한 없음).
-- 실제 배포는 is_test = false 만, 격리된 로컬 e2e 서버는 is_test = true 만 쓴다.

create table if not exists public.board_manual_entries (
  id uuid primary key default gen_random_uuid(),
  is_test boolean not null default false,
  service text not null check (service in ('clean', 'aircon', 'grout', 'coating', 'newhome')),
  -- 청소일 때만 청소 형태(30초 무료 견적의 2번 선택지)
  clean_type text check (
    clean_type is null
    or (service = 'clean' and clean_type in ('이사청소', '거주청소', '사이청소', '입주청소', '인테리어청소', '쓰레기집청소', '상가청소'))
  ),
  sido text not null check (sido in ('서울', '경기', '인천')),
  sigungu text not null check (char_length(sigungu) between 1 and 20),
  -- 성 한 글자(목록에는 '김○○' 처럼 보인다)
  surname text not null check (surname ~ '^[가-힣]$'),
  -- 받은 날짜와 시각(미래 · 60일 전보다 오래된 값은 서버가 받지 않는다)
  received_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'quote', 'active', 'done')),
  -- 받은 경로: 전화 · 카카오톡 · 네이버 · 기타(관리자만 본다)
  channel text not null check (channel in ('phone', 'kakao', 'naver', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists board_manual_entries_recent_idx on public.board_manual_entries (is_test, received_at desc);

alter table public.board_manual_entries enable row level security;
revoke all on table public.board_manual_entries from public, anon, authenticated;

-- 공개 뷰: 가린 이름 · 시/구 · 서비스 · 상태 · 시각만(quote_request_board 와 같은 6개 열). 받은 경로 · 시험 줄은 나가지 않는다
create or replace view public.board_manual_board
with (security_invoker = false)
as
select
  m.id,
  m.surname || '○○' as masked_name,
  m.sido || ' ' || m.sigungu as region,
  case
    when m.service = 'clean' and m.clean_type is not null then m.clean_type
    when m.service = 'clean' then '청소'
    when m.service = 'aircon' then '에어컨청소'
    when m.service = 'grout' then '줄눈'
    when m.service = 'coating' then '탄성코트'
    when m.service = 'newhome' then '새집증후군'
    else '기타'
  end as service_label,
  m.status,
  m.received_at as created_at
from public.board_manual_entries m
where not m.is_test;

revoke all on table public.board_manual_board from public, anon, authenticated;
grant select on table public.board_manual_board to anon, authenticated;
